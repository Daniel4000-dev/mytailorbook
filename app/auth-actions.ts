'use server';

import { cookies } from 'next/headers';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { logAudit } from '@/lib/audit';
import { isOrgPremium } from '@/lib/subscription';
import { isOwnerLikeRole, type AtelierCraftRole } from '@/lib/types';
import { isXpSystemEnabled, recordServerXpLedger } from '@/lib/xp';
import { formatUserFriendlyError } from '@/lib/supabaseErrors';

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
  monthlyRevenueTarget?: number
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

  const isBespoke = (businessMode || 'bespoke') === 'bespoke';

  const shopPayload: Record<string, unknown> = {
    name: shopName,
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

  await attributeReferral(admin, orgId);
  return {};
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
  tempPassword: string,
  role: 'Staff' | 'BranchManager' | 'Accountant' = 'Staff',
  craftRole: AtelierCraftRole = 'general'
): Promise<{ userId?: string; error?: string }> {
  // This function had no caller-authorization check at all — only the admin
  // bypass above, which is about RLS on the *insert* having nothing to
  // check against, not about who's allowed to call this in the first
  // place. Any caller could previously invoke this Server Action directly
  // (it's just a POST endpoint; the client only hiding the "Add staff" UI
  // from non-owners is not a security boundary) with an arbitrary shopId
  // and role, creating an account with attacker-chosen credentials inside
  // any org — including 'Accountant', which has financial-report access.
  // Mirrors the same auth + org-membership pattern every other
  // Owner-gated mutation in this codebase already uses (e.g.
  // addBranchAction in app/actions.ts).
  if (!(['Staff', 'BranchManager', 'Accountant'] as const).includes(role)) {
    return { error: 'Invalid role' };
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
    .select('org_id')
    .eq('id', shopId)
    .single();
  if (!targetShop || targetShop.org_id !== callerProfile.org_id) {
    return { error: 'Only the Owner can add staff' };
  }

  const premium = await isOrgPremium(admin, shopId);
  if (!premium) {
    return { error: 'Adding staff requires a premium subscription. Upgrade from Settings to add team members.' };
  }

  const normalizedEmail = email.trim().toLowerCase();

  const { data: authData, error: authError } = await admin.auth.admin.createUser({
    email: normalizedEmail,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { name: name.trim() },
  });
  if (authError || !authData.user) {
    const rawMsg = authError?.message || '';
    if (/already\s+(been\s+)?registered|already\s+exists|duplicate/i.test(rawMsg)) {
      return {
        error:
          'This email is already registered on MyStitchBook. Ask them to use another email or leave their current workshop first.',
      };
    }
    return { error: formatUserFriendlyError(authError, 'Could not create staff account. Please try again.') };
  }

  const { error: profileError } = await admin
    .from('profiles')
    .insert({
      id: authData.user.id,
      shop_id: shopId,
      name: name.trim(),
      role,
      email: normalizedEmail,
      craft_role: craftRole,
    });
  if (profileError) {
    // Roll back the newly created auth user so we never leave an orphaned account
    // that blocks future retries or drops the user into owner onboarding.
    await admin.auth.admin.deleteUser(authData.user.id).catch(() => { });
    return { error: formatUserFriendlyError(profileError, 'Could not save staff profile. Please try again.') };
  }

  const { data: actorProfile } = await admin.from('profiles').select('name').eq('id', caller.id).single();
  await logAudit({
    shopId,
    actorId: caller.id,
    actorName: actorProfile?.name || 'Unknown',
    action: 'staff.created',
    entityType: 'profile',
    entityId: authData.user.id,
    diff: { staffName: name.trim(), email: normalizedEmail, role },
  });

  return { userId: authData.user.id };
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
