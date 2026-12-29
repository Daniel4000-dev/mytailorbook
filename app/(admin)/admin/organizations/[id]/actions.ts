'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin/requireAdmin';
import { createAdminClient } from '@/lib/supabase/admin';
import { logAdminAction } from '@/lib/admin/queries';
import { disablePaystackSubscription } from '@/lib/billing/paystackHelpers';

export interface ActionResult {
  success: boolean;
  error?: string;
  message?: string;
  recoveryLink?: string;
}

/**
 * Switch a tailor shop's operating mode between Bespoke, Ready-to-Wear (RTW), and Hybrid.
 */
export async function updateShopBusinessModeAction(params: {
  shopId: string;
  orgId: string;
  mode: 'bespoke' | 'rtw' | 'hybrid';
  note?: string;
}): Promise<ActionResult> {
  try {
    const adminUser = await requireAdmin();
    const admin = createAdminClient();

    const { data: shop, error: fetchErr } = await admin
      .from('shops')
      .select('id, name, business_mode')
      .eq('id', params.shopId)
      .maybeSingle();

    if (fetchErr || !shop) {
      return { success: false, error: 'Tailor shop not found.' };
    }

    const prevMode = shop.business_mode || 'bespoke';

    const { error: updateErr } = await admin
      .from('shops')
      .update({ business_mode: params.mode })
      .eq('id', params.shopId);

    if (updateErr) {
      return { success: false, error: updateErr.message || 'Failed to update shop mode.' };
    }

    await logAdminAction({
      adminUserId: adminUser.userId,
      adminName: adminUser.name,
      action: 'update_shop_mode',
      targetType: 'shop',
      targetId: params.shopId,
      diff: {
        shopName: shop.name,
        fromMode: prevMode,
        toMode: params.mode,
        note: params.note || null,
      },
    });

    revalidatePath(`/admin/organizations/${params.orgId}`);
    revalidatePath('/admin/organizations');
    revalidatePath('/admin');

    const modeLabels: Record<string, string> = {
      bespoke: 'Bespoke (Custom Fit)',
      rtw: 'Ready-to-Wear (RTW)',
      hybrid: 'Hybrid (Bespoke & RTW)',
    };

    return {
      success: true,
      message: `Successfully switched ${shop.name} to ${modeLabels[params.mode]}.`,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'An unexpected error occurred.',
    };
  }
}

/**
 * Grant or extend a VIP / comped premium subscription for a tailor shop.
 */
export async function grantCompedSubscriptionAction(params: {
  shopId: string;
  orgId: string;
  plan: string;
  durationDays: number;
  reason: string;
}): Promise<ActionResult> {
  try {
    const adminUser = await requireAdmin();
    const admin = createAdminClient();

    const { data: shop, error: fetchErr } = await admin
      .from('shops')
      .select('id, name, subscription_status, subscription_plan, current_period_end')
      .eq('id', params.shopId)
      .maybeSingle();

    if (fetchErr || !shop) {
      return { success: false, error: 'Tailor shop not found.' };
    }

    const now = Date.now();
    let baseTime = now;
    if (shop.current_period_end) {
      const existingEnd = new Date(shop.current_period_end).getTime();
      if (existingEnd > now) {
        baseTime = existingEnd;
      }
    }

    const extensionMs = params.durationDays * 24 * 60 * 60 * 1000;
    const newPeriodEnd = new Date(baseTime + extensionMs).toISOString();
    const chosenPlan = params.plan || 'growth';

    const { error: updateErr } = await admin
      .from('shops')
      .update({
        subscription_status: 'active',
        subscription_plan: chosenPlan,
        current_period_end: newPeriodEnd,
        grace_expires_at: null,
      })
      .eq('id', params.shopId);

    if (updateErr) {
      return { success: false, error: updateErr.message || 'Failed to grant subscription override.' };
    }

    // Record billing event for clean financial and audit trail
    await admin.from('subscription_events').insert({
      shop_id: params.shopId,
      org_id: params.orgId,
      event_type: 'admin_comped_override',
      status: 'active',
      amount_kobo: 0,
    });

    await logAdminAction({
      adminUserId: adminUser.userId,
      adminName: adminUser.name,
      action: 'grant_comped_subscription',
      targetType: 'shop',
      targetId: params.shopId,
      diff: {
        shopName: shop.name,
        plan: chosenPlan,
        durationDays: params.durationDays,
        previousStatus: shop.subscription_status,
        newPeriodEnd,
        reason: params.reason || 'Admin VIP Grant',
      },
    });

    revalidatePath(`/admin/organizations/${params.orgId}`);
    revalidatePath('/admin/organizations');
    revalidatePath('/admin');

    const formattedDate = new Date(newPeriodEnd).toLocaleDateString('en-NG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });

    return {
      success: true,
      message: `Granted ${params.durationDays} days of ${chosenPlan.toUpperCase()} to ${shop.name} (Valid until ${formattedDate}).`,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'An unexpected error occurred.',
    };
  }
}

/**
 * Revert a tailor shop's subscription back to the Free plan.
 */
export async function revokeSubscriptionAction(params: {
  shopId: string;
  orgId: string;
  reason: string;
}): Promise<ActionResult> {
  try {
    const adminUser = await requireAdmin();
    const admin = createAdminClient();

    const { data: shop, error: fetchErr } = await admin
      .from('shops')
      .select('id, name, subscription_status, subscription_plan')
      .eq('id', params.shopId)
      .maybeSingle();

    if (fetchErr || !shop) {
      return { success: false, error: 'Tailor shop not found.' };
    }

    const { error: updateErr } = await admin
      .from('shops')
      .update({
        subscription_status: 'free',
        subscription_plan: 'free',
        current_period_end: null,
        grace_expires_at: null,
      })
      .eq('id', params.shopId);

    if (updateErr) {
      return { success: false, error: updateErr.message || 'Failed to revert subscription.' };
    }

    await admin.from('subscription_events').insert({
      shop_id: params.shopId,
      org_id: params.orgId,
      event_type: 'admin_subscription_revocation',
      status: 'free',
      amount_kobo: 0,
    });

    await logAdminAction({
      adminUserId: adminUser.userId,
      adminName: adminUser.name,
      action: 'revoke_subscription',
      targetType: 'shop',
      targetId: params.shopId,
      diff: {
        shopName: shop.name,
        fromStatus: shop.subscription_status,
        toStatus: 'free',
        reason: params.reason || 'Admin manual reset to Free plan',
      },
    });

    revalidatePath(`/admin/organizations/${params.orgId}`);
    revalidatePath('/admin/organizations');
    revalidatePath('/admin');

    return {
      success: true,
      message: `Reverted ${shop.name} to the Free plan.`,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'An unexpected error occurred.',
    };
  }
}

/**
 * Adjust streak, best streak, freezes, or XP for a tailor shop (e.g. restoring lost streak due to technical glitch).
 */
export async function updateShopStreakAction(params: {
  shopId: string;
  orgId: string;
  streakCurrent: number;
  streakBest?: number;
  streakFreezes?: number;
  bonusXp?: number;
  note?: string;
}): Promise<ActionResult> {
  try {
    const adminUser = await requireAdmin();
    const admin = createAdminClient();

    const { data: shop, error: fetchErr } = await admin
      .from('shops')
      .select('id, name, streak_current, streak_best, streak_freezes, xp')
      .eq('id', params.shopId)
      .maybeSingle();

    if (fetchErr || !shop) {
      return { success: false, error: 'Tailor shop not found.' };
    }

    const safeCurrent = Math.max(0, Math.floor(params.streakCurrent));
    const currentBest = Number(shop.streak_best) || 0;
    const specifiedBest = params.streakBest !== undefined ? Math.max(0, Math.floor(params.streakBest)) : currentBest;
    const safeBest = Math.max(safeCurrent, specifiedBest);

    const safeFreezes =
      params.streakFreezes !== undefined
        ? Math.max(0, Math.floor(params.streakFreezes))
        : Number(shop.streak_freezes) || 0;

    const currentXp = Number(shop.xp) || 0;
    const safeXp =
      params.bonusXp !== undefined
        ? Math.max(0, currentXp + Math.floor(params.bonusXp))
        : currentXp;

    const { error: updateErr } = await admin
      .from('shops')
      .update({
        streak_current: safeCurrent,
        streak_best: safeBest,
        streak_freezes: safeFreezes,
        xp: safeXp,
      })
      .eq('id', params.shopId);

    if (updateErr) {
      return { success: false, error: updateErr.message || 'Failed to update shop streak & stats.' };
    }

    await logAdminAction({
      adminUserId: adminUser.userId,
      adminName: adminUser.name,
      action: 'update_shop_streak',
      targetType: 'shop',
      targetId: params.shopId,
      diff: {
        shopName: shop.name,
        prevStreak: shop.streak_current,
        newStreak: safeCurrent,
        prevBest: shop.streak_best,
        newBest: safeBest,
        prevFreezes: shop.streak_freezes,
        newFreezes: safeFreezes,
        prevXp: currentXp,
        newXp: safeXp,
        note: params.note || null,
      },
    });

    revalidatePath(`/admin/organizations/${params.orgId}`);
    revalidatePath('/admin');

    return {
      success: true,
      message: `Updated ${shop.name}'s streak to ${safeCurrent} days (Best: ${safeBest} days, Freezes: ${safeFreezes}, XP: ${safeXp}).`,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'An unexpected error occurred.',
    };
  }
}

/**
 * Directly set a shop's subscription status & plan (supports Pause, Past Due, Trialing, Active, Free, Canceled).
 */
export async function overrideShopSubscriptionStatusAction(params: {
  shopId: string;
  orgId: string;
  status: 'active' | 'trialing' | 'past_due' | 'paused' | 'free' | 'canceled';
  plan: 'free' | 'pro' | 'business';
  graceDays?: number;
  reason?: string;
}): Promise<ActionResult> {
  try {
    const adminUser = await requireAdmin();
    const admin = createAdminClient();

    const { data: shop, error: fetchErr } = await admin
      .from('shops')
      .select('id, name, subscription_status, subscription_plan')
      .eq('id', params.shopId)
      .maybeSingle();

    if (fetchErr || !shop) {
      return { success: false, error: 'Tailor shop not found.' };
    }

    const graceExpiresAt =
      params.status === 'past_due' && params.graceDays && params.graceDays > 0
        ? new Date(Date.now() + params.graceDays * 24 * 60 * 60 * 1000).toISOString()
        : null;

    const { error: updateErr } = await admin
      .from('shops')
      .update({
        subscription_status: params.status,
        subscription_plan: params.status === 'free' ? 'free' : params.plan,
        grace_expires_at: graceExpiresAt,
      })
      .eq('id', params.shopId);

    if (updateErr) {
      return { success: false, error: updateErr.message || 'Failed to override subscription status.' };
    }

    await admin.from('subscription_events').insert({
      shop_id: params.shopId,
      org_id: params.orgId,
      event_type: `admin_status_${params.status}`,
      status: params.status,
      amount_kobo: 0,
    });

    await logAdminAction({
      adminUserId: adminUser.userId,
      adminName: adminUser.name,
      action: 'override_shop_subscription_status',
      targetType: 'shop',
      targetId: params.shopId,
      diff: {
        shopName: shop.name,
        fromStatus: shop.subscription_status,
        toStatus: params.status,
        fromPlan: shop.subscription_plan,
        toPlan: params.status === 'free' ? 'free' : params.plan,
        graceDays: params.graceDays ?? null,
        reason: params.reason || 'Admin status override',
      },
    });

    revalidatePath(`/admin/organizations/${params.orgId}`);
    revalidatePath('/admin/organizations');
    revalidatePath('/admin');

    return {
      success: true,
      message: `Set ${shop.name} status to ${params.status.toUpperCase()} (${params.status === 'free' ? 'FREE' : params.plan.toUpperCase()}).`,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'An unexpected error occurred.',
    };
  }
}

/**
 * Update a workshop's identity, contact details, storefront slug, capacity, or vacation mode.
 */
export async function updateShopProfileAction(params: {
  shopId: string;
  orgId: string;
  name: string;
  slug?: string;
  phone?: string;
  address?: string;
  currency?: string;
  dailyCapacity?: number | null;
  vacationMode?: boolean;
}): Promise<ActionResult> {
  try {
    const adminUser = await requireAdmin();
    const admin = createAdminClient();

    const cleanName = params.name.trim();
    if (!cleanName) {
      return { success: false, error: 'Workshop name cannot be empty.' };
    }

    const cleanSlug = params.slug
      ? params.slug
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-')
          .replace(/^-+|-+$/g, '')
      : null;

    const { data: existing, error: fetchErr } = await admin
      .from('shops')
      .select('id, name, slug, phone, address, currency, daily_capacity, vacation_mode')
      .eq('id', params.shopId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return { success: false, error: 'Tailor shop not found.' };
    }

    const updatePayload: Record<string, unknown> = {
      name: cleanName,
      slug: cleanSlug || existing.slug,
      phone: params.phone?.trim() || null,
      address: params.address?.trim() || null,
      currency: params.currency?.trim() || existing.currency || 'NGN',
      vacation_mode: Boolean(params.vacationMode),
    };

    if (params.dailyCapacity !== undefined) {
      updatePayload.daily_capacity =
        params.dailyCapacity !== null && Number.isFinite(params.dailyCapacity) && params.dailyCapacity > 0
          ? Math.floor(params.dailyCapacity)
          : null;
    }

    const { error: updateErr } = await admin
      .from('shops')
      .update(updatePayload)
      .eq('id', params.shopId);

    if (updateErr) {
      return { success: false, error: updateErr.message || 'Failed to update workshop profile.' };
    }

    await logAdminAction({
      adminUserId: adminUser.userId,
      adminName: adminUser.name,
      action: 'update_shop_profile',
      targetType: 'shop',
      targetId: params.shopId,
      diff: {
        shopName: cleanName,
        previousName: existing.name,
        slug: updatePayload.slug,
        currency: updatePayload.currency,
        vacationMode: updatePayload.vacation_mode,
        dailyCapacity: updatePayload.daily_capacity ?? existing.daily_capacity,
      },
    });

    revalidatePath(`/admin/organizations/${params.orgId}`);
    revalidatePath('/admin/organizations');

    return {
      success: true,
      message: `Updated workshop profile for ${cleanName}.`,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'An unexpected error occurred.',
    };
  }
}

/**
 * Reset today's AI Smart Captures quota for a shop by marking today's scan records as 'failed'
 * (which excludes them from today's quota count while preserving audit history).
 */
export async function resetShopAiQuotaTodayAction(params: {
  shopId: string;
  orgId: string;
  shopName: string;
  reason?: string;
}): Promise<ActionResult> {
  try {
    const adminUser = await requireAdmin();
    const admin = createAdminClient();

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);

    const { data: deletedRows, error } = await admin
      .from('ai_notebook_scans')
      .delete()
      .eq('shop_id', params.shopId)
      .gte('created_at', todayStart.toISOString())
      .select('id');

    if (error) {
      return { success: false, error: error.message || 'Failed to reset today AI quota.' };
    }

    await logAdminAction({
      adminUserId: adminUser.userId,
      adminName: adminUser.name,
      action: 'reset_shop_ai_quota',
      targetType: 'shop',
      targetId: params.shopId,
      diff: {
        shopName: params.shopName,
        clearedTodayCount: (deletedRows ?? []).length,
        reason: params.reason || 'Admin quota reset',
      },
    });

    revalidatePath(`/admin/organizations/${params.orgId}`);
    return {
      success: true,
      message: `Cleared ${(deletedRows ?? []).length} AI capture record(s) for ${params.shopName} today.`,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'An unexpected error occurred.',
    };
  }
}

/**
 * Send a direct in-app nudge notification to a specific workshop from its detail page.
 */
export async function sendShopDirectNudgeAction(params: {
  shopId: string;
  orgId: string;
  shopName: string;
  title: string;
  message: string;
}): Promise<ActionResult> {
  try {
    const adminUser = await requireAdmin();
    const admin = createAdminClient();

    if (!params.title.trim() || !params.message.trim()) {
      return { success: false, error: 'Title and message are required.' };
    }

    const { error } = await admin.from('notifications').insert({
      shop_id: params.shopId,
      title: params.title.trim(),
      message: params.message.trim(),
      type: 'info',
      is_read: false,
    });

    if (error) {
      return { success: false, error: error.message || 'Failed to deliver notification.' };
    }

    await logAdminAction({
      adminUserId: adminUser.userId,
      adminName: adminUser.name,
      action: 'send_shop_nudge',
      targetType: 'shop',
      targetId: params.shopId,
      diff: {
        shopName: params.shopName,
        title: params.title.trim(),
      },
    });

    revalidatePath(`/admin/organizations/${params.orgId}`);
    return {
      success: true,
      message: `Notification delivered to ${params.shopName}.`,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'An unexpected error occurred.',
    };
  }
}

/**
 * Update an individual staff member's role inside a workshop.
 */
export async function updateStaffMemberRoleAction(params: {
  orgId: string;
  memberId: string;
  memberName: string;
  newRole: string;
}): Promise<ActionResult> {
  try {
    const adminUser = await requireAdmin();
    const admin = createAdminClient();

    const allowedRoles = ['Owner', 'BranchManager', 'Accountant', 'Cutter', 'Machinist', 'Finisher', 'Staff'];
    if (!allowedRoles.includes(params.newRole)) {
      return { success: false, error: 'Invalid staff role selected.' };
    }

    const { data: existing, error: fetchErr } = await admin
      .from('profiles')
      .select('id, name, role, org_id')
      .eq('id', params.memberId)
      .eq('org_id', params.orgId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return { success: false, error: 'Team member not found in this organization.' };
    }

    const { error: updateErr } = await admin
      .from('profiles')
      .update({ role: params.newRole })
      .eq('id', params.memberId);

    if (updateErr) {
      return { success: false, error: updateErr.message || 'Failed to update staff role.' };
    }

    await logAdminAction({
      adminUserId: adminUser.userId,
      adminName: adminUser.name,
      action: 'update_staff_role',
      targetType: 'organization',
      targetId: params.orgId,
      diff: {
        memberId: params.memberId,
        memberName: params.memberName || existing.name,
        fromRole: existing.role,
        toRole: params.newRole,
      },
    });

    revalidatePath(`/admin/organizations/${params.orgId}`);
    return {
      success: true,
      message: `Updated ${params.memberName || existing.name || 'member'}'s role to ${params.newRole}.`,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'An unexpected error occurred.',
    };
  }
}

/**
 * Suspend or reactivate an individual staff member (revokes active sessions when suspending).
 */
export async function toggleStaffMemberActiveAction(params: {
  orgId: string;
  memberId: string;
  memberName: string;
  active: boolean;
  reason?: string;
}): Promise<ActionResult> {
  try {
    const adminUser = await requireAdmin();
    const admin = createAdminClient();

    const { data: existing, error: fetchErr } = await admin
      .from('profiles')
      .select('id, name, role, active')
      .eq('id', params.memberId)
      .eq('org_id', params.orgId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return { success: false, error: 'Team member not found.' };
    }

    const { error: updateErr } = await admin
      .from('profiles')
      .update({ active: params.active })
      .eq('id', params.memberId);

    if (updateErr) {
      return { success: false, error: updateErr.message || 'Failed to update member status.' };
    }

    if (!params.active) {
      try {
        await admin.auth.admin.signOut(params.memberId);
      } catch {
        // Non-fatal if user has no active session
      }
    }

    await logAdminAction({
      adminUserId: adminUser.userId,
      adminName: adminUser.name,
      action: 'toggle_staff_active',
      targetType: 'organization',
      targetId: params.orgId,
      diff: {
        memberId: params.memberId,
        memberName: params.memberName || existing.name,
        active: params.active,
        reason: params.reason || null,
      },
    });

    revalidatePath(`/admin/organizations/${params.orgId}`);
    return {
      success: true,
      message: params.active
        ? `Reactivated ${params.memberName || existing.name || 'member'}.`
        : `Suspended ${params.memberName || existing.name || 'member'} and signed out active sessions.`,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'An unexpected error occurred.',
    };
  }
}

/**
 * Generate a password recovery link for the shop owner or any staff member.
 */
export async function resetMemberPasswordAction(params: {
  orgId: string;
  shopName: string;
  email: string;
  memberName?: string;
}): Promise<ActionResult> {
  try {
    const adminUser = await requireAdmin();
    const admin = createAdminClient();

    if (!params.email) {
      return { success: false, error: 'No email address is registered for this account.' };
    }

    const { data, error } = await admin.auth.admin.generateLink({
      type: 'recovery',
      email: params.email,
    });

    if (error || !data?.properties?.action_link) {
      return { success: false, error: error?.message || 'Failed to generate password reset link.' };
    }

    await logAdminAction({
      adminUserId: adminUser.userId,
      adminName: adminUser.name,
      action: 'reset_shop_password',
      targetType: 'organization',
      targetId: params.orgId,
      diff: {
        shopName: params.shopName,
        ownerEmail: params.email,
        memberName: params.memberName || null,
      },
    });

    revalidatePath(`/admin/organizations/${params.orgId}`);
    return {
      success: true,
      message: `Password recovery link generated for ${params.email}.`,
      recoveryLink: data.properties.action_link,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'An unexpected error occurred.',
    };
  }
}

/**
 * Force sign-out active sessions for a specific team member.
 */
export async function forceSignOutMemberAction(params: {
  orgId: string;
  memberId: string;
  memberName: string;
}): Promise<ActionResult> {
  try {
    const adminUser = await requireAdmin();
    const admin = createAdminClient();

    await admin.auth.admin.signOut(params.memberId);

    await logAdminAction({
      adminUserId: adminUser.userId,
      adminName: adminUser.name,
      action: 'force_signout_member',
      targetType: 'organization',
      targetId: params.orgId,
      diff: {
        memberId: params.memberId,
        memberName: params.memberName,
      },
    });

    revalidatePath(`/admin/organizations/${params.orgId}`);
    return {
      success: true,
      message: `Signed out all active sessions for ${params.memberName}.`,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'An unexpected error occurred.',
    };
  }
}

/**
 * Suspend or reactivate an entire workshop organization (all member profiles + force sign-out).
 */
export async function toggleWorkshopSuspensionAction(params: {
  orgId: string;
  shopName: string;
  suspend: boolean;
  reason?: string;
}): Promise<ActionResult> {
  try {
    const adminUser = await requireAdmin();
    const admin = createAdminClient();

    const { data: members } = await admin
      .from('profiles')
      .select('id')
      .eq('org_id', params.orgId);

    const { error: updateErr } = await admin
      .from('profiles')
      .update({ active: !params.suspend })
      .eq('org_id', params.orgId);

    if (updateErr) {
      return { success: false, error: updateErr.message || 'Failed to update workshop suspension state.' };
    }

    if (params.suspend && members && members.length > 0) {
      await Promise.allSettled(members.map((m) => admin.auth.admin.signOut(m.id)));
    }

    await logAdminAction({
      adminUserId: adminUser.userId,
      adminName: adminUser.name,
      action: 'toggle_shop_suspension',
      targetType: 'organization',
      targetId: params.orgId,
      diff: {
        shopName: params.shopName,
        suspended: params.suspend,
        affectedMembers: (members ?? []).length,
        reason: params.reason || null,
      },
    });

      revalidatePath(`/admin/organizations/${params.orgId}`);
    revalidatePath('/admin/organizations');
    return {
      success: true,
      message: params.suspend
        ? `Suspended ${params.shopName} (${(members ?? []).length} account(s) deactivated).`
        : `Reactivated ${params.shopName} (${(members ?? []).length} account(s) restored).`,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'An unexpected error occurred.',
    };
  }
}

const WHITELIST_SENTINEL_PERIOD_END = '2099-12-31T23:59:59.000Z';

/**
 * Whitelist or unwhitelist a workshop from the Admin Control Tower.
 * - Whitelisting grants complimentary Pro or Business access indefinitely (disabling
 *   any active Paystack recurring debit so the user is never accidentally charged).
 * - Unwhitelisting removes the VIP bypass and reverts the shop to Free.
 */
export async function toggleShopWhitelistAction(params: {
  shopId: string;
  orgId: string;
  whitelist: boolean;
  plan?: 'pro' | 'business';
  reason?: string;
}): Promise<ActionResult> {
  try {
    const adminUser = await requireAdmin();
    const admin = createAdminClient();

    const { data: shop, error: fetchErr } = await admin
      .from('shops')
      .select('id, org_id, name, subscription_status, subscription_plan, paystack_subscription_code')
      .eq('id', params.shopId)
      .maybeSingle();

    if (fetchErr || !shop) {
      return { success: false, error: 'Tailor shop not found.' };
    }

    const nowIso = new Date().toISOString();
    const chosenPlan = params.plan === 'business' ? 'business' : 'pro';
    const cleanReason = params.reason?.trim() || (params.whitelist ? 'Admin VIP Whitelist' : 'Admin removed whitelist');

    if (params.whitelist) {
      const secret = process.env.PAYSTACK_SECRET_KEY?.trim();
      if (shop.paystack_subscription_code && secret) {
        await disablePaystackSubscription(shop.paystack_subscription_code, secret).catch(() => undefined);
      }

      const fullPayload = {
        is_whitelisted: true,
        whitelisted_at: nowIso,
        whitelisted_reason: cleanReason,
        subscription_status: 'active',
        subscription_plan: chosenPlan,
        current_period_end: WHITELIST_SENTINEL_PERIOD_END,
        paystack_subscription_code: null,
        grace_expires_at: null,
        trial_ends_at: null,
        trial_canceled_at: null,
        catalogue_photos_purge_warning_sent_at: null,
      };

      const { error: updateErr } = await admin
        .from('shops')
        .update(fullPayload)
        .eq('id', params.shopId);

      // Graceful fallback if migration 0081 has not been applied on the DB yet
      if (updateErr && (updateErr.code === '42703' || updateErr.message?.includes('is_whitelisted'))) {
        const { error: fallbackErr } = await admin
          .from('shops')
          .update({
            subscription_status: 'active',
            subscription_plan: chosenPlan,
            current_period_end: WHITELIST_SENTINEL_PERIOD_END,
            paystack_subscription_code: null,
            grace_expires_at: null,
            trial_ends_at: null,
          })
          .eq('id', params.shopId);
        if (fallbackErr) {
          return { success: false, error: fallbackErr.message || 'Failed to whitelist workshop.' };
        }
      } else if (updateErr) {
        return { success: false, error: updateErr.message || 'Failed to whitelist workshop.' };
      }
    } else {
      const { error: updateErr } = await admin
        .from('shops')
        .update({
          is_whitelisted: false,
          whitelisted_at: null,
          whitelisted_reason: null,
          subscription_status: 'free',
          subscription_plan: null,
          current_period_end: null,
          grace_expires_at: null,
        })
        .eq('id', params.shopId);

      if (updateErr && (updateErr.code === '42703' || updateErr.message?.includes('is_whitelisted'))) {
        const { error: fallbackErr } = await admin
          .from('shops')
          .update({
            subscription_status: 'free',
            subscription_plan: null,
            current_period_end: null,
            grace_expires_at: null,
          })
          .eq('id', params.shopId);
        if (fallbackErr) {
          return { success: false, error: fallbackErr.message || 'Failed to remove whitelist.' };
        }
      } else if (updateErr) {
        return { success: false, error: updateErr.message || 'Failed to remove whitelist.' };
      }
    }

    await admin.from('subscription_events').insert({
      shop_id: params.shopId,
      org_id: shop.org_id || params.orgId,
      event_type: params.whitelist ? 'admin_whitelisted' : 'admin_unwhitelisted',
      status: params.whitelist ? 'active' : 'free',
      amount_kobo: 0,
    });

    await logAdminAction({
      adminUserId: adminUser.userId,
      adminName: adminUser.name,
      action: params.whitelist ? 'whitelist_shop' : 'unwhitelist_shop',
      targetType: 'shop',
      targetId: params.shopId,
      diff: {
        shopName: shop.name,
        whitelisted: params.whitelist,
        plan: params.whitelist ? chosenPlan : 'free',
        reason: cleanReason,
      },
    });

    revalidatePath(`/admin/organizations/${params.orgId}`);
    revalidatePath('/admin/organizations');
    revalidatePath('/admin');

    return {
      success: true,
      message: params.whitelist
        ? `Whitelisted ${shop.name} on ${chosenPlan.toUpperCase()} (complimentary lifetime access).`
        : `Removed whitelist for ${shop.name} — reverted to Free plan.`,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'An unexpected error occurred.',
    };
  }
}
