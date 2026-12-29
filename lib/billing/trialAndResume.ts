import 'server-only';
import type { createAdminClient } from '@/lib/supabase/admin';
import {
  TRIAL_LENGTH_DAYS,
  TRIAL_VERIFICATION_AMOUNT_NGN,
  encodeSubscriptionPlan,
  extractPaystackPlanCode,
  getBespokeTierPricing,
  getTierPricing,
  isBusinessPlanIdentifier,
  isDowngradeToProScheduled,
  normalizePlanTier,
  type PaidTierLevel,
  type PlanTierType,
} from '@/lib/subscription';
import { getBillingEnv, getPlanCode } from '@/lib/billing/environment';
import { refundTrialChargeOnce } from '@/lib/paystackRefund';
import { hasUsedTrialInHistory, recordTrialHistory } from '@/lib/billing/trialHistory';
import {
  chargeSavedAuthorization,
  computeNextPeriodEnd,
  isValidPaystackPlanCode,
  resolveOrCreatePaystackPlan,
  schedulePaystackSubscription,
} from '@/lib/billing/paystackHelpers';

type AdminClient = ReturnType<typeof createAdminClient>;

export function getConfiguredPlanCodeSafe(
  interval: 'monthly' | 'yearly',
  businessMode: PlanTierType = 'bespoke',
  tierLevel: PaidTierLevel = 'pro'
): string | null {
  try {
    const code = getPlanCode(interval, businessMode, tierLevel);
    return isValidPaystackPlanCode(code) ? code : null;
  } catch {
    return null;
  }
}

export async function resolveValidPlanCode(
  interval: 'monthly' | 'yearly',
  businessMode: PlanTierType,
  secretKey: string,
  tierLevel: PaidTierLevel = 'pro'
): Promise<string | null> {
  const configured = getConfiguredPlanCodeSafe(interval, businessMode, tierLevel);
  if (configured) return configured;
  return resolveOrCreatePaystackPlan(interval, businessMode, secretKey, tierLevel);
}

/** Shared idempotent trial activation used by both confirmFreeTrial (client return)
 *  and handlePaystackWebhook (charge.success).
 *  1. Verifies ₦50 (5,000 kobo) NGN payment.
 *  2. Requests full ₦50 refund unconditionally (recoverable on failure).
 *  3. Validates reusable card authorization (relaxed in test mode).
 *  4. Persists a single 30-day trial (preserves existing trial_ends_at on race/retry).
 *  5. Schedules the Paystack recurring subscription with start_date = trial_ends_at,
 *     while keeping subscription_status = 'trialing' until the first paid charge clears. */
export async function activateTrialFromVerifiedTransaction(params: {
  admin: AdminClient;
  shopIdsToUpdate: string[];
  primaryShopId: string;
  reference: string;
  amountKobo: number;
  currency: string;
  customerCode: string | null;
  customerEmail?: string | null;
  authorization?: { authorization_code?: string; reusable?: boolean; signature?: string } | null;
  trialPlanCode?: string | null;
  interval?: 'monthly' | 'yearly';
  businessMode?: PlanTierType;
  mode?: 'live' | 'test';
}): Promise<{
  success: true;
  trialEndsAt: string;
  subscriptionScheduled: boolean;
  refundStatus: string;
}> {
  const {
    admin,
    shopIdsToUpdate,
    primaryShopId,
    reference,
    amountKobo,
    currency,
    customerCode,
    customerEmail,
    authorization,
    trialPlanCode,
    interval = 'monthly',
    businessMode = 'bespoke',
  } = params;
  const mode = params.mode ?? getBillingEnv();
  const expectedVerificationKobo = TRIAL_VERIFICATION_AMOUNT_NGN * 100;

  if (amountKobo !== expectedVerificationKobo) {
    throw new Error(`Unexpected trial verification amount: expected ${expectedVerificationKobo} kobo`);
  }
  if (String(currency || '').toUpperCase() !== 'NGN') {
    throw new Error(`Unexpected currency for trial verification: ${currency}`);
  }

  // Always refund the ₦50 verification charge once confirmed successful, even if
  // the card is rejected below as non-reusable.
  const refundResult = await refundTrialChargeOnce(admin, reference, primaryShopId);

  const isTestMode = mode === 'test';
  if (!authorization?.authorization_code || (!isTestMode && !authorization?.reusable)) {
    throw new Error(
      `This card does not support recurring billing — try a different card. Your ₦${TRIAL_VERIFICATION_AMOUNT_NGN} verification charge will be refunded within a few business days.`
    );
  }
  const authorizationCode = authorization.authorization_code;

  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim() || '';
  // Always resolve the expected plan for the shop's CURRENT businessMode to prevent
  // pre-payment business_mode switching (e.g. initializing on bespoke then flipping to hybrid).
  let resolvedPlanCode: string | null = null;
  if (secretKey) {
    resolvedPlanCode = await resolveValidPlanCode(interval, businessMode, secretKey);
  }
  if (!resolvedPlanCode && isValidPaystackPlanCode(trialPlanCode)) {
    resolvedPlanCode = trialPlanCode;
  }
  if (!resolvedPlanCode) {
    throw new Error('Could not resolve a valid Paystack recurring plan for this trial');
  }

  // Read existing shop state to avoid extending trial_ends_at or overwriting an active paid state.
  // Only select core columns guaranteed to exist across all migrations so a pending 0073
  // migration never causes this lookup to fail silently.
  const { data: existingShop } = await admin
    .from('shops')
    .select('org_id, subscription_status, trial_ends_at, trial_used_at, paystack_subscription_code')
    .eq('id', primaryShopId)
    .maybeSingle();

  if (existingShop?.subscription_status === 'active') {
    // Already paid and active — do not downgrade back to trialing
    return {
      success: true,
      trialEndsAt: existingShop.trial_ends_at || new Date().toISOString(),
      subscriptionScheduled: Boolean(existingShop.paystack_subscription_code),
      refundStatus: refundResult.status,
    };
  }

  // Block repeat free trials on the same shop (e.g., parallel trial checkout replay after cancel)
  // while still allowing idempotent confirmation of an already-running trial.
  if (
    existingShop?.trial_used_at &&
    existingShop.subscription_status !== 'trialing'
  ) {
    throw new Error(
      'This workshop has already used its 30-day free trial. Your ₦50 verification charge will be refunded.'
    );
  }

  // Block delete-and-resignup or multi-account trial farming via persistent SHA-256 email/card hashes
  const alreadyUsedInHistory = await hasUsedTrialInHistory(admin, {
    email: customerEmail,
    cardSignature: authorization?.signature,
    excludeShopId: existingShop?.subscription_status === 'trialing' ? primaryShopId : null,
  });
  if (alreadyUsedInHistory) {
    throw new Error(
      'A free trial has already been used with this email or card. Please subscribe directly to Pro. Your ₦50 verification charge will be refunded.'
    );
  }

  const nowIso = new Date().toISOString();
  const trialEndsAt =
    existingShop?.trial_ends_at ||
    new Date(Date.now() + TRIAL_LENGTH_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const trialUsedAt = existingShop?.trial_used_at || nowIso;

  const refundStatusForColumn =
    refundResult.status === 'processed'
      ? 'processed'
      : refundResult.status === 'failed'
        ? 'failed'
        : 'processing';

  // Persist the core trial state BEFORE scheduling Paystack subscription so a transient
  // scheduling error never loses the customer's trial or forces another ₦50 payment.
  const { error: coreTrialError } = await admin
    .from('shops')
    .update({
      paystack_customer_code: customerCode,
      paystack_authorization_code: authorizationCode,
      trial_plan_code: resolvedPlanCode,
      subscription_plan: resolvedPlanCode,
      subscription_status: 'trialing',
      trial_ends_at: trialEndsAt,
      trial_used_at: trialUsedAt,
      grace_expires_at: null,
      paystack_environment: mode,
    })
    .eq('id', primaryShopId);

  if (coreTrialError) {
    console.error(`Core trial activation update failed for shop ${primaryShopId}:`, coreTrialError);
    throw new Error(`Could not activate your free trial in our database: ${coreTrialError.message}`);
  }

  // Best-effort tracking columns added in migration 0073/0079 — never block trial activation
  // if a staging/dev database has not applied them yet.
  await admin
    .from('shops')
    .update({
      trial_verification_reference: reference,
      trial_refund_status: refundStatusForColumn,
      trial_canceled_at: null,
    })
    .eq('id', primaryShopId);

  await recordTrialHistory(admin, {
    email: customerEmail,
    cardSignature: authorization?.signature,
    shopId: primaryShopId,
    orgId: existingShop?.org_id || null,
  });

  // Schedule the Paystack recurring subscription with start_date = trial_ends_at.
  // Kept in 'trialing' until the first verified paid charge lands.
  let subscriptionScheduled = Boolean(existingShop?.paystack_subscription_code);
  if (!subscriptionScheduled && customerCode && secretKey) {
    const schedResult = await schedulePaystackSubscription({
      customerCode,
      planCode: resolvedPlanCode,
      authorizationCode,
      startDateIso: trialEndsAt,
      secretKey,
    });

    if (schedResult.ok && schedResult.subscriptionCode) {
      subscriptionScheduled = true;
      await admin
        .from('shops')
        .update({ paystack_subscription_code: schedResult.subscriptionCode })
        .eq('id', primaryShopId);
      await admin
        .from('shops')
        .update({ trial_subscription_scheduled_at: new Date().toISOString() })
        .eq('id', primaryShopId);
    } else {
      console.error(
        `Trial subscription scheduling deferred for shop ${primaryShopId} (recoverable by cron):`,
        schedResult.error
      );
    }
  }

  return {
    success: true,
    trialEndsAt,
    subscriptionScheduled,
    refundStatus: refundResult.status,
  };
}

/** Race-safe resume logic shared by manual resume (resumeSubscriptionAction) and
 *  scheduled auto-resume (app/api/cron/subscription-grace).
 *  Uses an atomic `paused -> resuming` status claim so concurrent manual + cron
 *  resumes cannot create duplicate charges or duplicate Paystack subscriptions. */
export async function resumePausedSubscriptionCore(params: {
  admin: AdminClient;
  billingShopId: string;
  ownerEmail: string | null;
  secretKey: string;
  mode?: 'live' | 'test';
  source: 'manual' | 'cron';
}): Promise<
  | { ok: true; renewed: boolean; charged: boolean; nextPaymentDate: string | null }
  | { ok: false; needsCheckout?: boolean; alreadyResuming?: boolean; error: string }
> {
  const { admin, billingShopId, ownerEmail, secretKey, source } = params;
  const mode = params.mode ?? getBillingEnv();

  // Atomic lock: only one caller can transition paused -> resuming
  const { data: claimed, error: claimError } = await admin
    .from('shops')
    .update({
      subscription_status: 'resuming',
      status_transition_started_at: new Date().toISOString(),
    })
    .eq('id', billingShopId)
    .eq('subscription_status', 'paused')
    .select(
      'id, business_mode, paystack_customer_code, paystack_authorization_code, subscription_plan, trial_plan_code, current_period_end, subscription_pause_ends_at'
    )
    .maybeSingle();

  if (claimError || !claimed) {
    return {
      ok: false,
      alreadyResuming: true,
      error: 'Subscription is not paused or is already being resumed',
    };
  }

  const revertToPaused = async () => {
    await admin
      .from('shops')
      .update({ subscription_status: 'paused' })
      .eq('id', billingShopId)
      .eq('subscription_status', 'resuming');
  };

  try {
    const businessMode = normalizePlanTier(claimed.business_mode);
    const savedPlan = claimed.subscription_plan || claimed.trial_plan_code;
    const savedTierLevel: PaidTierLevel =
      isBusinessPlanIdentifier(savedPlan) && !isDowngradeToProScheduled(savedPlan)
        ? 'business'
        : 'pro';
    const rawSavedPlanCode = extractPaystackPlanCode(savedPlan);
    const yearlyEnvCode = getConfiguredPlanCodeSafe('yearly', businessMode, savedTierLevel);
    const interval: 'monthly' | 'yearly' =
      rawSavedPlanCode && yearlyEnvCode && rawSavedPlanCode === yearlyEnvCode ? 'yearly' : 'monthly';
    const pricing =
      businessMode === 'bespoke' && savedTierLevel === 'business'
        ? getBespokeTierPricing('business', interval)
        : getTierPricing(businessMode, interval);

    let planCode = isValidPaystackPlanCode(rawSavedPlanCode) ? rawSavedPlanCode : null;
    if (!planCode) {
      planCode = await resolveValidPlanCode(interval, businessMode, secretKey, savedTierLevel);
    }
    const storedPlanValue = planCode ? encodeSubscriptionPlan(planCode, savedTierLevel) : null;

    if (!planCode || !claimed.paystack_customer_code || !claimed.paystack_authorization_code) {
      if (source === 'manual') await revertToPaused();
      return {
        ok: false,
        needsCheckout: true,
        error: 'Saved payment method or plan is missing',
      };
    }

    const now = new Date();
    const existingPeriodEnd = claimed.current_period_end ? new Date(claimed.current_period_end) : null;
    const stillWithinPaidPeriod = Boolean(existingPeriodEnd && existingPeriodEnd.getTime() > now.getTime());

    // Case A: Remaining paid period still active -> do NOT charge again; schedule first
    // post-pause debit explicitly at current_period_end.
    if (stillWithinPaidPeriod && existingPeriodEnd) {
      const startDateIso = existingPeriodEnd.toISOString();
      const sched = await schedulePaystackSubscription({
        customerCode: claimed.paystack_customer_code,
        planCode,
        authorizationCode: claimed.paystack_authorization_code,
        startDateIso,
        secretKey,
      });

      if (!sched.ok || !sched.subscriptionCode) {
        if (source === 'manual') await revertToPaused();
        return {
          ok: false,
          needsCheckout: true,
          error: sched.error || 'Could not schedule resumed subscription',
        };
      }

      const { error: caseAUpdateErr } = await admin
        .from('shops')
        .update({
          subscription_status: 'active',
          subscription_plan: storedPlanValue ?? planCode,
          paystack_subscription_code: sched.subscriptionCode,
          current_period_end: startDateIso,
          status_transition_started_at: null,
          subscription_paused_at: null,
          subscription_pause_ends_at: null,
          subscription_pause_months: null,
          subscription_pause_reason: null,
          catalogue_photos_purge_warning_sent_at: null,
          paystack_environment: mode,
        })
        .eq('id', billingShopId);
      if (caseAUpdateErr) {
        throw new Error(`Failed to save resumed subscription state: ${caseAUpdateErr.message}`);
      }

      return { ok: true, renewed: true, charged: false, nextPaymentDate: startDateIso };
    }

    // Case B: Past paid-through date -> require a verified charge on the saved card
    // BEFORE granting a new paid period, then schedule next renewal explicitly.
    if (!ownerEmail) {
      if (source === 'manual') await revertToPaused();
      return { ok: false, needsCheckout: true, error: 'Missing billing email for saved card charge' };
    }

    const dayStamp = now.toISOString().slice(0, 10).replace(/-/g, '');
    const fullShopSlug = billingShopId.replace(/-/g, '');
    // Use full shop UUID (no 8-char collision) and allow manual same-day retries with a unique suffix
    const chargeRef =
      source === 'manual'
        ? `resume_${fullShopSlug}_${dayStamp}_${Date.now().toString(36)}`
        : `resume_${fullShopSlug}_${dayStamp}`;
    const chargeRes = await chargeSavedAuthorization({
      email: ownerEmail,
      amountKobo: pricing.amountKobo,
      authorizationCode: claimed.paystack_authorization_code,
      reference: chargeRef,
      expectedShopId: billingShopId,
      metadata: {
        shop_id: billingShopId,
        plan_code: planCode,
        interval,
        business_mode: businessMode,
        resume_charge: true,
      },
      secretKey,
    });

    if (!chargeRes.ok) {
      if (source === 'manual') await revertToPaused();
      return {
        ok: false,
        needsCheckout: true,
        error: chargeRes.error || 'Saved card charge failed',
      };
    }

    const nextPeriodEnd = computeNextPeriodEnd(now, interval);
    const sched = await schedulePaystackSubscription({
      customerCode: claimed.paystack_customer_code,
      planCode,
      authorizationCode: claimed.paystack_authorization_code,
      startDateIso: nextPeriodEnd,
      secretKey,
    });

    const { error: caseBUpdateErr } = await admin
      .from('shops')
      .update({
        subscription_status: 'active',
        subscription_plan: storedPlanValue ?? planCode,
        paystack_subscription_code: sched.ok ? sched.subscriptionCode : null,
        current_period_end: nextPeriodEnd,
        grace_expires_at: null,
        status_transition_started_at: null,
        subscription_paused_at: null,
        subscription_pause_ends_at: null,
        subscription_pause_months: null,
        subscription_pause_reason: null,
        catalogue_photos_purge_warning_sent_at: null,
        paystack_environment: mode,
      })
      .eq('id', billingShopId);
    if (caseBUpdateErr) {
      console.error(
        `CRITICAL: Saved card was charged (${chargeRef}) for shop ${billingShopId} but DB activation failed:`,
        caseBUpdateErr
      );
      throw new Error(`Payment succeeded but database update failed: ${caseBUpdateErr.message}`);
    }

    return {
      ok: true,
      renewed: true,
      charged: true,
      nextPaymentDate: nextPeriodEnd,
    };
  } catch (err) {
    if (source === 'manual') await revertToPaused();
    return {
      ok: false,
      needsCheckout: true,
      error: err instanceof Error ? err.message : 'Resume failed',
    };
  }
}
