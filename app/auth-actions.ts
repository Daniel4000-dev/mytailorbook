'use server';

import { cookies, headers } from 'next/headers';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/rateLimit';
import { logAudit } from '@/lib/audit';
import {
  PRO_ALLOWED_CRAFT_ROLES,
  getOrgSubscriptionRecord,
  getStaffSeatLimit,
  hasBusinessAccess,
} from '@/lib/subscription';
import { isOwnerLikeRole, type AtelierCraftRole } from '@/lib/types';
import { isXpSystemEnabled, recordServerXpLedger } from '@/lib/xp';
import { MAX_SHOP_NAME_LENGTH } from '@/lib/validations';
import { formatUserFriendlyError } from '@/lib/supabaseErrors';
import { APP_CONFIG } from '@/lib/config';
import { ROUTES } from '@/lib/routes';

async function resolveAppOrigin(): Promise<string> {
  try {
    const h = await headers();
    const origin = h.get('origin');
    if (origin && /^https?:\/\//i.test(origin)) return origin.replace(/\/$/, '');
    const host = h.get('x-forwarded-host') || h.get('host');
    const proto = h.get('x-forwarded-proto') || (host?.startsWith('localhost') ? 'http' : 'https');
    if (host) return `${proto}://${host}`;
  } catch {
    // Fallback when called outside a request context (e.g. unit tests)
  }
  return APP_CONFIG.baseUrl;
}

/**
 * Runs for every first-time sign-in, Google or email — neither gives us a
 * form to collect a shop name before the auth account exists (Google has no
 * form at all; email signup no longer asks, to avoid asking twice), so we
 * let Supabase create the (profile-less) account first, then complete the
 * bootstrap here once they tell us their shop's name. `name` comes from
 * whatever the auth account already has in its metadata (Google profile
 * name, or the name given at email signup) rather than being asked again.
 *
 * Uses the request-scoped server client to confirm who's actually calling
 * (never trust a client-supplied user id for this), then the admin client
 * to do the actual insert — same bootstrap reasoning as new-shop signup.
 */
/** Returns `{ error }` rather than throwing — same reasoning as
 *  createStaffAccount below: Next.js redacts a thrown Server Action error
 *  to a generic "omitted in production" message before it reaches the
 *  client, which left users stuck on a dead-end "Finish Setup" screen with
 *  no idea why (confirmed from a user's screenshot showing exactly that
 *  redacted message, with no way to tell what actually failed).
 *
 *  Also idempotent against a retried/double-tapped submit: a slow network
 *  plus an impatient re-tap can fire this twice before the first call's
 *  profile insert commits. Both attempts now resolve to the same
 *  outcome — reusing an already-created shop, and treating an
 *  already-inserted profile as success — instead of one succeeding and
 *  the other crashing on a duplicate-key error the user can't interpret. */
export async function completeOnboarding(
  shopName: string,
  goal?: string,
  nameOverride?: string,
  businessMode?: string,
  weeklyCapacity?: string,
  rtwSourcingMethod?: string,
  monthlyRevenueTarget?: number,
  marketingOptIn?: boolean
): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { error: 'Not signed in' };
  }

  const admin = createAdminClient();

  const { data: existing } = await admin.from('profiles').select('id').eq('id', user.id).single();
  if (existing) {
    return {};
  }

  const name = nameOverride || user.user_metadata?.name || user.user_metadata?.full_name || '';

  const { data: orphanedShop } = await admin
    .from('shops')
    .select('id, org_id')
    .eq('owner_id', user.id)
    .limit(1)
    .maybeSingle();

  const cookieStore = await cookies();
  const refCode = cookieStore.get('mtb_ref_code')?.value;
  let referredByShopId: string | null = null;
  if (refCode) {
    const { data: refShop } = await admin
      .from('shops')
      .select('id')
      .eq('referral_code', refCode.trim().toUpperCase())
      .single();
    if (refShop) {
      referredByShopId = refShop.id;
    }
  }

  const cleanShopName = (shopName || '').trim();
  if (cleanShopName.length < 2) {
    return { error: 'Shop name is too short' };
  }
  if (cleanShopName.length > MAX_SHOP_NAME_LENGTH) {
    return { error: `Shop name must be ${MAX_SHOP_NAME_LENGTH} characters or less` };
  }

  const isBespoke = (businessMode || 'bespoke') === 'bespoke';

  const shopPayload: Record<string, unknown> = {
    name: cleanShopName,
    onboarding_goal: goal || null,
    business_mode: businessMode || 'bespoke',
    weekly_capacity: weeklyCapacity ? parseInt(weeklyCapacity, 10) : null,
    rtw_sourcing_method: rtwSourcingMethod || null,
    monthly_revenue_target: monthlyRevenueTarget && monthlyRevenueTarget > 0 ? monthlyRevenueTarget : null,
    xp: isBespoke && isXpSystemEnabled() ? 50 : 0, // Welcome craft bonus is reserved strictly for bespoke tailoring
  };

  if (referredByShopId) {
    shopPayload.referred_by_shop_id = referredByShopId;
  }

  let shopId: string;
  let orgId: string;
  if (orphanedShop) {
    shopId = orphanedShop.id;
    orgId = orphanedShop.org_id;
    await admin.from('shops').update(shopPayload).eq('id', shopId);
  } else {
    const { data: shop, error: shopError } = await admin
      .from('shops')
      .insert({ ...shopPayload, owner_id: user.id })
      .select()
      .single();
    if (shopError || !shop) {
      return { error: formatUserFriendlyError(shopError, 'Could not create your shop — please try again.') };
    }
    shopId = shop.id;
    orgId = shop.org_id;
  }

  if (isBespoke) {
    // Record Welcome XP in ledger (via standalone XP module — no-ops when xpSystem is false)
    await recordServerXpLedger(admin, {
      shop_id: shopId,
      amount: 50,
      action_type: 'onboarding_complete',
      description: 'Welcome bonus: Studio profile completed (+50 XP)',
    });
  }

  const { error: profileError } = await admin
    .from('profiles')
    .insert({ id: user.id, shop_id: shopId, name, role: 'OrgAdmin', email: user.email });
  if (profileError) {
    // 23505 = unique violation — a racing duplicate submit already
    // inserted this exact profile a moment earlier. That's a success.
    if (profileError.code === '23505') {
      return {};
    }
    return { error: formatUserFriendlyError(profileError, 'Could not finish setting up your profile — please try again.') };
  }

  // Persist marketing email consent to both auth user_metadata (for immediate reads)
  // and profiles (best-effort for migration 0075 broadcast filtering).
  const finalOptIn =
    marketingOptIn !== undefined
      ? Boolean(marketingOptIn)
      : Boolean(user.user_metadata?.marketing_opt_in);
  const optInAt = finalOptIn
    ? (typeof user.user_metadata?.marketing_opt_in_at === 'string'
        ? user.user_metadata.marketing_opt_in_at
        : new Date().toISOString())
    : null;

  if (marketingOptIn !== undefined) {
    await supabase.auth.updateUser({
      data: {
        marketing_opt_in: finalOptIn,
        marketing_opt_in_at: optInAt,
      },
    });
  }

  await admin
    .from('profiles')
    .update({ marketing_opt_in: finalOptIn, marketing_opt_in_at: optInAt })
    .eq('id', user.id);

  await attributeReferral(admin, orgId);
  return {};
}

/** Updates the signed-in user's marketing email consent preference (opt-in / opt-out).
 *  Writes to auth user_metadata (primary source of truth) and mirrors best-effort to
 *  `profiles.marketing_opt_in` + `marketing_opt_in_at` (migration 0075). */
export async function updateMarketingConsentAction(
  optIn: boolean
): Promise<{ success: true; marketingOptIn: boolean; marketingOptInAt: string | null } | { error: string }> {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { error: 'Not signed in' };
  }

  const normalized = Boolean(optIn);
  const optInAt = normalized ? new Date().toISOString() : null;

  const { error: authErr } = await supabase.auth.updateUser({
    data: {
      marketing_opt_in: normalized,
      marketing_opt_in_at: optInAt,
    },
  });
  if (authErr) {
    return { error: formatUserFriendlyError(authErr, 'Could not save your email preference right now.') };
  }

  const admin = createAdminClient();
  await admin
    .from('profiles')
    .update({ marketing_opt_in: normalized, marketing_opt_in_at: optInAt })
    .eq('id', user.id);

  return { success: true, marketingOptIn: normalized, marketingOptInAt: optInAt };
}

/**
 * Best-effort affiliate attribution, kept out of the shop/profile insert
 * above deliberately: `organizations` is created implicitly by the
 * `shops_auto_create_org()` trigger (see
 * supabase/migrations/0020_org_branch_tenant_redesign.sql), not an
 * explicit insert this function controls, so the referral code can only
 * be attached as a follow-up update once `shop.org_id` comes back. Never
 * throws — a missing/invalid ref code should never block onboarding.
 */
async function attributeReferral(admin: ReturnType<typeof createAdminClient>, orgId: string) {
  const ref = (await cookies()).get('mtb_ref')?.value;
  if (!ref) return;

  const { data: affiliate } = await admin
    .from('affiliates')
    .select('id')
    .eq('code', ref)
    .eq('active', true)
    .maybeSingle();

  await admin
    .from('organizations')
    .update({ referred_by_affiliate_id: affiliate?.id ?? null, referral_code_raw: ref })
    .eq('id', orgId);
}

/**
 * Runs when an Owner registers a new staff member from Settings. Uses the
 * admin client because a brand-new staff account has no profile yet, so
 * the normal Row Level Security policies (which check "is this your shop?")
 * have nothing to check against — this is a deliberate, narrow bypass.
 * (Owner signup itself is handled differently: see
 * supabase/migrations/0004_signup_trigger.sql — it goes through Supabase's
 * real signUp() so a genuine confirmation email gets sent.)
 */
/** Returns `{ error }` rather than throwing for expected failures (e.g. a
 *  duplicate email) — Next.js redacts thrown Server Action errors to a
 *  generic "omitted in production" message before they reach the client,
 *  so a real, actionable message can only get through as a return value. */
export async function createStaffAccount(
  shopId: string,
  name: string,
  email: string,
  _tempPassword?: string,
  role: 'Staff' | 'BranchManager' | 'Accountant' = 'Staff',
  craftRole: AtelierCraftRole = 'general'
): Promise<{ userId?: string; invited?: boolean; error?: string }> {
  if (!(['Staff', 'BranchManager', 'Accountant'] as const).includes(role)) {
    return { error: 'Invalid role' };
  }

  const trimmedStaffName = (name || '').trim();
  const normalizedStaffEmail = (email || '').trim().toLowerCase();
  const strictEmailRe =
    /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;
  if (!trimmedStaffName) {
    return { error: 'Please enter the team member full name.' };
  }
  if (!strictEmailRe.test(normalizedStaffEmail) || normalizedStaffEmail.includes('..')) {
    return { error: 'Please enter a valid email address (e.g. chioma.eze@gmail.com).' };
  }

  const supabase = await createClient();
  const { data: { user: caller } } = await supabase.auth.getUser();
  if (!caller) return { error: 'Not authenticated' };

  const { data: callerProfile } = await supabase
    .from('profiles')
    .select('org_id, role')
    .eq('id', caller.id)
    .single();
  if (!callerProfile || !isOwnerLikeRole(callerProfile.role)) {
    return { error: 'Only the Owner can add staff' };
  }

  const admin = createAdminClient();

  const { data: targetShop } = await admin
    .from('shops')
    .select('org_id, name')
    .eq('id', shopId)
    .single();
  if (!targetShop || targetShop.org_id !== callerProfile.org_id) {
    return { error: 'Only the Owner can add staff' };
  }

  const subRecord = await getOrgSubscriptionRecord(admin, shopId);
  const seatLimit = getStaffSeatLimit(subRecord);
  const isBusiness = hasBusinessAccess(subRecord);

  if (seatLimit === 0) {
    return {
      error: 'Adding staff requires a Pro or Business subscription. Upgrade from Settings to add team members.',
    };
  }

  if (seatLimit !== null) {
    const { count: activeStaffCount } = await admin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('org_id', callerProfile.org_id)
      .neq('role', 'OrgAdmin')
      .eq('active', true);

    if ((activeStaffCount ?? 0) >= seatLimit) {
      return {
        error: `Your Pro plan includes up to ${seatLimit} staff (+ Owner). Upgrade to Business for unlimited staff.`,
      };
    }
  }

  if (!isBusiness && (role === 'BranchManager' || role === 'Accountant')) {
    return {
      error: 'Branch Manager and Accountant roles require the Business plan. Upgrade in Billing Settings.',
    };
  }

  if (!isBusiness && !(PRO_ALLOWED_CRAFT_ROLES as readonly string[]).includes(craftRole)) {
    return {
      error: 'Specialized craft department roles require the Business plan. Choose Workshop Assistant, Front Desk, or Apprentice on Pro.',
    };
  }

  const { allowed: inviteAllowed } = await checkRateLimit(`staff-invite:${caller.id}`, {
    limit: 20,
    windowSeconds: 3600,
  });
  if (!inviteAllowed) {
    return { error: 'Too many staff invitations sent recently. Please wait a bit before trying again.' };
  }

  const origin = await resolveAppOrigin();
  const inviteRedirectTo = `${origin}${ROUTES.authConfirm(`${ROUTES.resetPassword}?welcome=1`)}`;

  // Invite via Supabase Auth + Resend SMTP so the team member verifies their
  // email address and chooses their own private password on first login.
  // NOTE: Do NOT pass `shop_name` in user_metadata — legacy trigger
  // `handle_new_owner_signup` (0004_signup_trigger.sql) fires whenever
  // `raw_user_meta_data ? 'shop_name'` and tries to insert role='Owner',
  // which violates `profiles_role_check` (0022_rbac_expansion.sql) with HTTP 500.
  const { data: authData, error: authError } = await admin.auth.admin.inviteUserByEmail(
    normalizedStaffEmail,
    {
      redirectTo: inviteRedirectTo,
      data: {
        name: trimmedStaffName,
        invited_shop_name: targetShop.name || APP_CONFIG.name,
        role,
      },
    }
  );

  let targetUserId: string | null = authData.user?.id || null;
  let reusedDetachedAuthUser = false;

  if (authError || !targetUserId) {
    const rawMsg = authError?.message || '';
    if (/already\s+(been\s+)?registered|already\s+exists|duplicate/i.test(rawMsg)) {
      // Check whether this existing auth user currently belongs to any workshop.
      // If they previously left another workshop (so they have no `profiles` row),
      // we can cleanly attach them to this workshop instead of blocking them.
      const { data: existingProfile } = await admin
        .from('profiles')
        .select('id, shop_id')
        .ilike('email', normalizedStaffEmail)
        .maybeSingle();

      if (existingProfile) {
        return {
          error:
            'This email is already registered on MyStitchBook. Ask them to use another email or leave their current workshop first.',
        };
      }

      // Paginate safely across auth.users so detached former staff are always found
      // even as the platform grows past 1,000 total users.
      let detachedUser: { id: string; email?: string } | undefined;
      for (let page = 1; page <= 20; page++) {
        const { data: listed } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
        const users = listed?.users || [];
        detachedUser = users.find((u) => u.email?.toLowerCase() === normalizedStaffEmail);
        if (detachedUser || users.length < 1000) break;
      }
      if (!detachedUser) {
        return {
          error:
            'This email is already registered on MyStitchBook. Ask them to use another email or leave their current workshop first.',
        };
      }

      targetUserId = detachedUser.id;
      reusedDetachedAuthUser = true;
    } else {
      console.error('[createStaffAccount] inviteUserByEmail failed:', {
        status: (authError as { status?: number } | null)?.status,
        code: (authError as { code?: string } | null)?.code,
        message: authError?.message,
      });
      return { error: formatUserFriendlyError(authError, 'Could not send team invite. Please try again.') };
    }
  }

  const { error: profileError } = await admin
    .from('profiles')
    .insert({
      id: targetUserId,
      shop_id: shopId,
      org_id: callerProfile.org_id,
      name: trimmedStaffName,
      role,
      email: normalizedStaffEmail,
      craft_role: craftRole,
    });
  if (profileError) {
    // Only roll back if we just created this auth user — never delete an existing
    // detached user's auth account on a transient profile insert error.
    if (!reusedDetachedAuthUser) {
      await admin.auth.admin.deleteUser(targetUserId).catch(() => { });
    }
    return { error: formatUserFriendlyError(profileError, 'Could not save staff profile. Please try again.') };
  }

  if (reusedDetachedAuthUser) {
    // Notify the returning user via a password/welcome link so they can jump straight in
    // (or sign in with their existing password). Best-effort so it never fails the invite.
    await admin.auth
      .resetPasswordForEmail(normalizedStaffEmail, { redirectTo: inviteRedirectTo })
      .catch(() => { });
  }

  const { data: actorProfile } = await admin.from('profiles').select('name').eq('id', caller.id).single();
  await logAudit({
    shopId,
    actorId: caller.id,
    actorName: actorProfile?.name || 'Unknown',
    action: 'staff.invited',
    entityType: 'profile',
    entityId: targetUserId,
    diff: { staffName: trimmedStaffName, email: normalizedStaffEmail, role, reusedDetachedAuthUser },
  });

  return { userId: targetUserId, invited: true };
}

/**
 * Re-sends the verification invitation email to a team member who has not yet
 * accepted their invite and verified their email address.
 */
export async function resendStaffInviteAction(
  staffUid: string
): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data: { user: caller } } = await supabase.auth.getUser();
  if (!caller) return { error: 'Not authenticated' };

  const { data: callerProfile } = await supabase
    .from('profiles')
    .select('org_id, role')
    .eq('id', caller.id)
    .single();
  if (!callerProfile || !isOwnerLikeRole(callerProfile.role)) {
    return { error: 'Only the Owner can resend team invitations' };
  }

  const admin = createAdminClient();
  const { data: targetProfile } = await admin
    .from('profiles')
    .select('id, email, name, role, shop_id, org_id, active')
    .eq('id', staffUid)
    .single();

  if (!targetProfile || targetProfile.org_id !== callerProfile.org_id) {
    return { error: 'Team member not found' };
  }

  if (targetProfile.active === false) {
    return { error: 'Reactivate this team member before resending their invitation.' };
  }

  const subRecord = await getOrgSubscriptionRecord(admin, targetProfile.shop_id);
  if (getStaffSeatLimit(subRecord) === 0) {
    return {
      error: 'Resending staff invitations requires an active Pro or Business subscription.',
    };
  }

  const { allowed: resendAllowed } = await checkRateLimit(`staff-resend:${caller.id}:${staffUid}`, {
    limit: 5,
    windowSeconds: 3600,
  });
  if (!resendAllowed) {
    return { error: 'Too many resend attempts for this team member. Please wait a few minutes.' };
  }

  const { data: authUserRes } = await admin.auth.admin.getUserById(staffUid);
  if (authUserRes?.user?.email_confirmed_at) {
    return {
      error:
        'This team member has already verified their email. Use Send Password Reset Email if they need help signing in.',
    };
  }

  const { data: targetShop } = await admin
    .from('shops')
    .select('name')
    .eq('id', targetProfile.shop_id)
    .single();

  const origin = await resolveAppOrigin();
  const inviteRedirectTo = `${origin}${ROUTES.authConfirm(`${ROUTES.resetPassword}?welcome=1`)}`;

  const { error: inviteErr } = await admin.auth.admin.inviteUserByEmail(
    targetProfile.email,
    {
      redirectTo: inviteRedirectTo,
      data: {
        name: targetProfile.name,
        invited_shop_name: targetShop?.name || APP_CONFIG.name,
        role: targetProfile.role,
      },
    }
  );

  if (inviteErr) {
    return { error: formatUserFriendlyError(inviteErr, 'Could not resend invite email. Please try again.') };
  }

  return {};
}

/**
 * Returns the UIDs of staff members in `shopId` who have not yet verified
 * their email address (i.e. pending invitation), so Staff Settings can display
 * a clear "Pending Invite" badge and only show "Resend Invite Email" when needed.
 */
export async function getPendingStaffInviteIdsAction(
  shopId: string
): Promise<{ pendingIds: string[] }> {
  const supabase = await createClient();
  const { data: { user: caller } } = await supabase.auth.getUser();
  if (!caller) return { pendingIds: [] };

  const { data: callerProfile } = await supabase
    .from('profiles')
    .select('org_id, role')
    .eq('id', caller.id)
    .single();
  if (!callerProfile || !isOwnerLikeRole(callerProfile.role)) {
    return { pendingIds: [] };
  }

  const admin = createAdminClient();
  const { data: targetShop } = await admin
    .from('shops')
    .select('org_id')
    .eq('id', shopId)
    .single();
  if (!targetShop || targetShop.org_id !== callerProfile.org_id) {
    return { pendingIds: [] };
  }

  const { data: profiles } = await admin
    .from('profiles')
    .select('id, role')
    .eq('shop_id', shopId)
    .neq('role', 'OrgAdmin');

  if (!profiles || profiles.length === 0) return { pendingIds: [] };

  const checks = await Promise.all(
    profiles.map(async (p) => {
      const { data } = await admin.auth.admin.getUserById(p.id).catch(() => ({ data: null }));
      return data?.user && !data.user.email_confirmed_at ? p.id : null;
    })
  );

  return { pendingIds: checks.filter((id): id is string => Boolean(id)) };
}

/**
 * Allows any non-owner team member (`Staff`, `BranchManager`, or `Accountant` —
 * whether currently active or deactivated by their former employer) to cleanly
 * detach from their employer's workshop while keeping their exact same email,
 * password, and auth account intact so they can immediately complete `/onboarding`
 * and open their own workshop as an `OrgAdmin`.
 *
 * Historical orders and audit logs in the employer's shop remain completely intact.
 */
export async function leaveWorkshopForOwnShopAction(): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data: { user: caller }, error: authErr } = await supabase.auth.getUser();
  if (authErr || !caller) {
    return { error: 'Not signed in' };
  }

  const admin = createAdminClient();
  const { data: profile, error: profileErr } = await admin
    .from('profiles')
    .select('id, shop_id, org_id, name, role')
    .eq('id', caller.id)
    .single();

  if (profileErr || !profile) {
    // Already detached — ready for onboarding.
    return {};
  }

  if (profile.role === 'OrgAdmin') {
    return {
      error:
        'Shop owners cannot leave their own workshop. To close your workshop, use Delete My Shop in Account Settings.',
    };
  }

  await logAudit({
    shopId: profile.shop_id,
    actorId: caller.id,
    actorName: profile.name || 'Team Member',
    action: 'staff.left_for_own_shop',
    entityType: 'profile',
    entityId: caller.id,
    diff: { staffName: profile.name, previousRole: profile.role },
  });

  if (profile.name) {
    await admin.auth.admin
      .updateUserById(caller.id, {
        user_metadata: { ...(caller.user_metadata || {}), name: profile.name },
      })
      .catch(() => { });
  }

  const { error: deleteErr } = await admin
    .from('profiles')
    .delete()
    .eq('id', caller.id);

  if (deleteErr) {
    return { error: formatUserFriendlyError(deleteErr, 'Could not detach from current workshop. Please try again.') };
  }

  return {};
}
