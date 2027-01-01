'use server';

import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit } from '@/lib/rateLimit';
import { isOwnerLikeRole } from '@/lib/types';
import { formatUserFriendlyError } from '@/lib/supabaseErrors';
import {
  PRO_MAX_STAFF_SEATS,
  TRIAL_VERIFICATION_AMOUNT_NGN,
  SUBSCRIPTION_PAUSE_MIN_MONTHS,
  SUBSCRIPTION_PAUSE_MAX_MONTHS,
  encodeSubscriptionPlan,
  getBespokeTierPricing,
  getTierPricing,
  hasBusinessAccess,
  inferIntervalFromAmountKobo,
  isDowngradeToProScheduled,
  normalizePlanTier,
  normalizeUpgradeSource,
  type PaidTierLevel,
  type UpgradeTriggerSource,
} from '@/lib/subscription';
import { recordSubscriptionEvent } from '@/lib/subscriptionEvents';
import { validateBillingEnvironment, getBillingEnv } from '@/lib/billing/environment';
import {
  chargeSavedAuthorization,
  computeNextPeriodEnd,
  disablePaystackSubscription,
  findExistingPaystackSubscription,
  isValidPaystackPlanCode,
  resolveOrCreatePaystackPlan,
  schedulePaystackSubscription,
} from '@/lib/billing/paystackHelpers';
import {
  activateTrialFromVerifiedTransaction,
  resolveValidPlanCode,
  resumePausedSubscriptionCore,
} from '@/lib/billing/trialAndResume';
import { hasUsedTrialInHistory } from '@/lib/billing/trialHistory';

async function resolveOrgBillingShop(admin: ReturnType<typeof createAdminClient>, shopId: string) {
  const { data: callerShop } = await admin
    .from('shops')
    .select(
      'id, org_id, is_primary, business_mode, subscription_status, subscription_plan, trial_plan_code, trial_used_at, trial_ends_at, current_period_end, paystack_customer_code, paystack_subscription_code, paystack_authorization_code'
    )
    .eq('id', shopId)
    .single();
  if (!callerShop) return null;

  if (callerShop.is_primary) {
    return callerShop;
  }

  const { data: primaryShop } = await admin
    .from('shops')
    .select(
      'id, org_id, is_primary, business_mode, subscription_status, subscription_plan, trial_plan_code, trial_used_at, trial_ends_at, current_period_end, paystack_customer_code, paystack_subscription_code, paystack_authorization_code'
    )
    .eq('org_id', callerShop.org_id)
    .eq('is_primary', true)
    .maybeSingle();

  if (primaryShop) {
    return primaryShop;
  }

  await admin.from('shops').update({ is_primary: true }).eq('id', callerShop.id);
  return { ...callerShop, is_primary: true };
}

/** Starts a Paystack recurring checkout for the current owner's shop, returning the
 *  authorization URL to redirect the browser to. Always enforces a valid recurring
 *  Paystack Plan code matching the shop's business_mode and selected interval — never
 *  falls back to a non-recurring one-time charge. */
export async function initializeSubscription(
  interval: 'monthly' | 'yearly' = 'monthly',
  returnPath: string = '/settings/billing?payment=success',
  tierLevel: PaidTierLevel = 'pro',
  upgradeSource?: UpgradeTriggerSource | string
): Promise<{ authorizationUrl: string; accessCode: string; reference: string; error?: string }> {
  const normalizedSource = normalizeUpgradeSource(upgradeSource);
  try {
    const supabase = await createClient();
    validateBillingEnvironment();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'Not authenticated' };
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('shop_id, role')
      .eq('id', user.id)
      .single();

    if (!profile?.shop_id) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'No shop profile found' };
    }
    if (!isOwnerLikeRole(profile.role)) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'Only the Owner can manage billing' };
    }

    const { allowed } = await checkRateLimit(`checkout-init:${user.id}`, { limit: 60, windowSeconds: 3600 });
    if (!allowed) {
      console.error(`Unusually high checkout-init volume for user ${user.id} — not blocking, just flagging.`);
    }

    const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY?.trim();
    if (!PAYSTACK_SECRET) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'Server configuration error' };
    }

    const admin = createAdminClient();
    const billingShop = await resolveOrgBillingShop(admin, profile.shop_id);
    if (!billingShop) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'Shop not found' };
    }

    const businessMode = normalizePlanTier(billingShop.business_mode);
    const effectiveTierLevel: PaidTierLevel =
      businessMode === 'bespoke' && tierLevel === 'business' ? 'business' : 'pro';
    const pricing =
      businessMode === 'bespoke' && effectiveTierLevel === 'business'
        ? getBespokeTierPricing('business', interval)
        : getTierPricing(businessMode, interval);

    const planCode = await resolveValidPlanCode(
      interval,
      businessMode,
      PAYSTACK_SECRET,
      effectiveTierLevel
    );
    if (!isValidPaystackPlanCode(planCode)) {
      return {
        authorizationUrl: '',
        accessCode: '',
        reference: '',
        error: 'Could not resolve a valid recurring billing plan. Please try again shortly.',
      };
    }

    const headersList = await headers();
    const host = headersList.get('host');
    const proto = headersList.get('x-forwarded-proto') || (host?.startsWith('localhost') ? 'http' : 'https');
    const origin = host ? `${proto}://${host}` : undefined;

    const buildInitPayload = (planToUse: string) => ({
      email: user.email,
      amount: pricing.amountKobo,
      currency: 'NGN',
      plan: planToUse,
      channels: ['card'],
      ...(origin
        ? {
            callback_url: `${origin}${returnPath.startsWith('/') ? returnPath : `/${returnPath}`}`,
          }
        : {}),
      metadata: {
        shop_id: billingShop.id,
        user_id: user.id,
        plan_code: planToUse,
        interval,
        business_mode: businessMode,
        tier_level: effectiveTierLevel,
        upgrade_source: normalizedSource,
      },
    });

    let response = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${PAYSTACK_SECRET}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildInitPayload(planCode)),
    });

    let data = await response.json();

    // If the configured plan code does not exist in this Paystack environment,
    // attempt to resolve/create a different valid plan code. Never retry with plan=null.
    if (!response.ok || !data.status) {
      const resolvedPlan = await resolveOrCreatePaystackPlan(
        interval,
        businessMode,
        PAYSTACK_SECRET,
        effectiveTierLevel
      );
      if (isValidPaystackPlanCode(resolvedPlan) && resolvedPlan !== planCode) {
        response = await fetch('https://api.paystack.co/transaction/initialize', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${PAYSTACK_SECRET}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(buildInitPayload(resolvedPlan)),
        });
        data = await response.json();
      }
    }

    if (!response.ok || !data.status) {
      console.error('Paystack init failed:', data);
      return {
        authorizationUrl: '',
        accessCode: '',
        reference: '',
        error: data.message || 'Payment initialization failed',
      };
    }

    // Best-effort intent attribution (tracks which paywall gate prompted checkout)
    await recordSubscriptionEvent(admin, {
      shopId: billingShop.id,
      eventType: `upgrade.intent:${normalizedSource}`,
      status: 'active',
    });

    return {
      authorizationUrl: data.data.authorization_url as string,
      accessCode: data.data.access_code as string,
      reference: data.data.reference as string,
    };
  } catch (err) {
    console.error('initializeSubscription failed:', err);
    return {
      authorizationUrl: '',
      accessCode: '',
      reference: '',
      error: err instanceof Error ? err.message : 'Payment initialization failed',
    };
  }
}

async function verifyPaystackTransactionWithRetry(reference: string, secret: string) {
  const callVerify = async () => {
    const res = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${secret}` } }
    );
    const json = await res.json();
    return { res, json };
  };

  let { res, json } = await callVerify();
  const txStatus = String(json?.data?.status || '').toLowerCase();
  if (res.ok && json?.status && (txStatus === 'pending' || txStatus === 'ongoing')) {
    await new Promise((r) => setTimeout(r, 900));
    ({ res, json } = await callVerify());
  }
  return { verifyResponse: res, verifyData: json };
}

/** Server-to-server verification right after Paystack redirects back to the app.
 *  Verifies transaction status, expected NGN kobo amount for the shop's tier,
 *  billing shop ownership, and valid recurring plan before granting active access. */
export async function confirmSubscriptionPayment(
  reference: string
): Promise<{ success: boolean; error?: string; trialEndsAt?: string; subscriptionScheduled?: boolean; refundStatus?: string }> {
  try {
    const supabase = await createClient();
    validateBillingEnvironment();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: 'Please sign in again to finish confirming your subscription.' };
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('shop_id, role')
      .eq('id', user.id)
      .single();

    if (!profile?.shop_id) {
      return { success: false, error: 'No workshop profile was found for your account.' };
    }
    if (!isOwnerLikeRole(profile.role)) {
      return { success: false, error: 'Only the shop owner can confirm billing.' };
    }

    const { allowed } = await checkRateLimit(`confirm-payment:${user.id}`, { limit: 10, windowSeconds: 3600 });
    if (!allowed) {
      return { success: false, error: 'Too many confirmation attempts — please wait a few minutes and refresh.' };
    }

    const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY?.trim();
    if (!PAYSTACK_SECRET) {
      return { success: false, error: 'Billing is temporarily unavailable. Please try again shortly.' };
    }

    const admin = createAdminClient();
    const dedupeKey = `paystack_ref:${reference}`;
    let claimedDedupe = false;

    try {
      const { verifyResponse, verifyData } = await verifyPaystackTransactionWithRetry(reference, PAYSTACK_SECRET);
      const billingShop = await resolveOrgBillingShop(admin, profile.shop_id);
      if (!billingShop) throw new Error('Shop not found');

      if (!verifyResponse.ok || !verifyData.status || verifyData.data?.status !== 'success') {
        // Strict security check: NEVER grant access on an unverified payment and
        // NEVER claim paystack_ref: before verification succeeds (prevents dedupe poisoning
        // and Pro->Business upgrade self-DoS when Paystack is momentarily pending).
        throw new Error('We could not verify this payment with Paystack. If you were debited, please wait a moment and refresh.');
      }

    const metadataShopId = verifyData.data.metadata?.shop_id;
    let isShopAllowed = metadataShopId === profile.shop_id || metadataShopId === billingShop.id;
    if (!isShopAllowed && metadataShopId) {
      const { data: metaShop } = await admin.from('shops').select('org_id').eq('id', metadataShopId).maybeSingle();
      if (metaShop?.org_id === billingShop.org_id) {
        isShopAllowed = true;
      }
    }
    if (!isShopAllowed) {
      throw new Error('Payment does not belong to this workshop');
    }

    // Claim unified dedupe key ONLY after Paystack confirms success and workshop ownership
    const { error: dedupeError } = await admin
      .from('payment_webhook_events')
      .insert({ body_hash: dedupeKey, event_type: 'confirm_subscription_payment' });
    if (dedupeError) {
      if (dedupeError.code === '23505') {
        return { success: true };
      }
      console.error('confirmSubscriptionPayment dedupe insert failed:', dedupeError);
      return { success: false, error: 'Could not process payment confirmation right now. Please refresh to check your plan.' };
    }
    claimedDedupe = true;

    const businessMode = normalizePlanTier(billingShop.business_mode);
    const shopIdsToUpdate = Array.from(new Set([billingShop.id, profile.shop_id]));

    // Route trial verification transactions through the shared trial activator
    if (verifyData.data.metadata?.trial) {
      const trialResult = await activateTrialFromVerifiedTransaction({
        admin,
        shopIdsToUpdate,
        primaryShopId: billingShop.id,
        reference,
        amountKobo: Number(verifyData.data.amount || 0),
        currency: String(verifyData.data.currency || 'NGN'),
        customerCode: verifyData.data.customer?.customer_code || null,
        customerEmail: verifyData.data.customer?.email || user.email || null,
        authorization: verifyData.data.authorization,
        trialPlanCode: verifyData.data.metadata?.trial_plan_code || null,
        interval: verifyData.data.metadata?.interval === 'yearly' ? 'yearly' : 'monthly',
        businessMode,
      });
      return trialResult;
    }

    // Paid subscription verification: assert currency, exact expected amount, and plan
    const currency = String(verifyData.data.currency || '').toUpperCase();
    if (currency !== 'NGN') {
      throw new Error(`Unsupported payment currency: ${currency || 'unknown'}`);
    }

    const amountKobo = Number(verifyData.data.amount || 0);
    const metaInterval =
      verifyData.data.metadata?.interval === 'yearly'
        ? 'yearly'
        : verifyData.data.metadata?.interval === 'monthly'
          ? 'monthly'
          : undefined;
    const metaTierLevel: PaidTierLevel =
      verifyData.data.metadata?.tier_level === 'business' ? 'business' : 'pro';
    const matchedInterval = inferIntervalFromAmountKobo(
      businessMode,
      amountKobo,
      metaInterval,
      metaTierLevel
    );
    if (!matchedInterval) {
      throw new Error('Verified payment amount does not match the workshop plan price');
    }

    const planCode =
      (typeof verifyData.data.plan === 'string'
        ? verifyData.data.plan
        : verifyData.data.plan?.plan_code) ||
      verifyData.data.metadata?.plan_code ||
      null;

    if (!isValidPaystackPlanCode(planCode)) {
      throw new Error('Payment is missing a valid recurring Paystack plan');
    }

    const customerCode = verifyData.data.customer?.customer_code || null;
    const authorization = verifyData.data.authorization;
    const authorizationCode =
      authorization?.authorization_code && (getBillingEnv() === 'test' || authorization?.reusable)
        ? (authorization.authorization_code as string)
        : undefined;

    // Look up the Paystack subscription code created by this checkout if available
    const previousSubCode = billingShop.paystack_subscription_code || null;
    let subscriptionCode = previousSubCode;
    let nextPaymentDate: string | null = null;
    if (customerCode) {
      const existingSub = await findExistingPaystackSubscription(customerCode, planCode, PAYSTACK_SECRET);
      if (existingSub?.subscription_code) {
        subscriptionCode = existingSub.subscription_code;
        nextPaymentDate = existingSub.next_payment_date || null;
      }
    }

    // Prevent double-billing when upgrading/switching plans (e.g. Pro -> Business):
    // disable the previous Paystack subscription once a distinct new one is active.
    if (previousSubCode && subscriptionCode && previousSubCode !== subscriptionCode) {
      const disableOld = await disablePaystackSubscription(previousSubCode, PAYSTACK_SECRET);
      if (!disableOld.ok) {
        console.error(
          `Failed to disable superseded Paystack subscription ${previousSubCode} after switching to ${subscriptionCode}:`,
          disableOld.error
        );
      }
    }

    const paidAtRaw = verifyData.data.paid_at || verifyData.data.paidAt || null;
    const paidAtDate = paidAtRaw && !Number.isNaN(new Date(paidAtRaw).getTime())
      ? new Date(paidAtRaw)
      : new Date();
    const computedNextEnd = computeNextPeriodEnd(paidAtDate, matchedInterval);
    if (new Date(computedNextEnd).getTime() <= Date.now()) {
      throw new Error('This payment reference has already expired and cannot be reused.');
    }
    const finalPeriodEnd =
      nextPaymentDate && new Date(nextPaymentDate).getTime() > Date.now()
        ? nextPaymentDate
        : computedNextEnd;

    const { error: activateError } = await admin
      .from('shops')
      .update({
        paystack_customer_code: customerCode,
        ...(authorizationCode ? { paystack_authorization_code: authorizationCode } : {}),
        ...(subscriptionCode ? { paystack_subscription_code: subscriptionCode } : {}),
        subscription_status: 'active',
        subscription_plan: encodeSubscriptionPlan(planCode, metaTierLevel),
        current_period_end: finalPeriodEnd,
        trial_ends_at: null,
        trial_canceled_at: null,
        grace_expires_at: null,
        status_transition_started_at: null,
        subscription_paused_at: null,
        subscription_pause_ends_at: null,
        subscription_pause_months: null,
        subscription_pause_reason: null,
        catalogue_photos_purge_warning_sent_at: null,
        paystack_environment: getBillingEnv(),
      })
      .eq('id', billingShop.id);

    if (activateError) {
      console.error(`confirmSubscriptionPayment shop update failed for ${billingShop.id}:`, activateError);
      throw new Error(`Could not activate your subscription in our database: ${activateError.message}`);
    }

    // Best-effort upgrade trigger attribution for Admin "Upgrade Drivers" telemetry
    const convertedSource = normalizeUpgradeSource(
      typeof verifyData.data.metadata?.upgrade_source === 'string'
        ? verifyData.data.metadata.upgrade_source
        : undefined
    );
    await recordSubscriptionEvent(admin, {
      shopId: billingShop.id,
      eventType: `upgrade.converted:${convertedSource}`,
      status: 'active',
      amountKobo: typeof verifyData.data.amount === 'number' ? verifyData.data.amount : undefined,
    });

    // Best-effort clear of migration 0073 tracking column
    await admin
      .from('shops')
      .update({ trial_subscription_scheduled_at: null })
      .eq('id', billingShop.id);

    return { success: true };
  } catch (err) {
    if (claimedDedupe) {
      await admin.from('payment_webhook_events').delete().eq('body_hash', dedupeKey);
    }
    throw err;
  }
  } catch (err) {
    console.error('confirmSubscriptionPayment failed:', err);
    return {
      success: false,
      error: formatUserFriendlyError(
        err,
        'Could not confirm your payment right now. Please refresh to check your subscription status.'
      ),
    };
  }
}

/** Starts a 30-day free trial by initializing a nominal ₦50 (5,000 kobo) card-verification
 *  charge that is refunded in full once verified, and schedules the Paystack recurring
 *  subscription for trial_ends_at. Rejects invalid plan placeholders upfront. */
export async function startFreeTrial(
  interval: 'monthly' | 'yearly' = 'monthly',
  returnPath: string = '/settings/billing?trial=success',
  upgradeSource?: UpgradeTriggerSource | string
): Promise<{ authorizationUrl: string; accessCode: string; reference: string; error?: string }> {
  const normalizedSource = normalizeUpgradeSource(upgradeSource);
  try {
    const supabase = await createClient();
    validateBillingEnvironment();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'Not authenticated' };
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('shop_id, role')
      .eq('id', user.id)
      .single();
    if (!profile?.shop_id) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'No shop profile found' };
    }
    if (!isOwnerLikeRole(profile.role)) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'Only the Owner can start a free trial' };
    }

    const admin = createAdminClient();
    const billingShop = await resolveOrgBillingShop(admin, profile.shop_id);
    if (!billingShop) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'Shop not found' };
    }

    if (billingShop.trial_used_at) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'This shop has already used its free trial' };
    }
    if (billingShop.subscription_status !== 'free') {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'This shop is not eligible for a free trial' };
    }
    const priorTrial = await hasUsedTrialInHistory(admin, { email: user.email });
    if (priorTrial) {
      return {
        authorizationUrl: '',
        accessCode: '',
        reference: '',
        error: 'This account has already used its 30-day free trial. Please subscribe directly to continue.',
      };
    }

    const { allowed } = await checkRateLimit(`trial-init:${user.id}`, { limit: 60, windowSeconds: 3600 });
    if (!allowed) {
      console.error(`Unusually high trial-init volume for user ${user.id} — not blocking, just flagging.`);
    }

    const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY?.trim();
    if (!PAYSTACK_SECRET) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'Server configuration error' };
    }

    const businessMode = normalizePlanTier(billingShop.business_mode);
    const planCode = await resolveValidPlanCode(interval, businessMode, PAYSTACK_SECRET);
    if (!isValidPaystackPlanCode(planCode)) {
      return {
        authorizationUrl: '',
        accessCode: '',
        reference: '',
        error: 'Could not configure a valid recurring plan for your trial. Please try again shortly.',
      };
    }

    const headersList = await headers();
    const host = headersList.get('host');
    const proto = headersList.get('x-forwarded-proto') || (host?.startsWith('localhost') ? 'http' : 'https');
    const origin = host ? `${proto}://${host}` : undefined;

    const response = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${PAYSTACK_SECRET}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: user.email,
        amount: TRIAL_VERIFICATION_AMOUNT_NGN * 100,
        currency: 'NGN',
        channels: ['card'],
        ...(origin
          ? {
              callback_url: `${origin}${returnPath.startsWith('/') ? returnPath : `/${returnPath}`}`,
            }
          : {}),
        metadata: {
          shop_id: billingShop.id,
          user_id: user.id,
          trial: true,
          trial_plan_code: planCode,
          interval,
          business_mode: businessMode,
          upgrade_source: normalizedSource,
        },
      }),
    });

    const data = await response.json();
    if (!response.ok || !data.status) {
      console.error('Paystack trial init failed:', data);
      return {
        authorizationUrl: '',
        accessCode: '',
        reference: '',
        error: data.message || 'Trial initialization failed',
      };
    }

    // Best-effort trial intent attribution
    await recordSubscriptionEvent(admin, {
      shopId: billingShop.id,
      eventType: `upgrade.intent:${normalizedSource}`,
      status: 'trialing',
    });

    return {
      authorizationUrl: data.data.authorization_url as string,
      accessCode: data.data.access_code as string,
      reference: data.data.reference as string,
    };
  } catch (err) {
    console.error('startFreeTrial failed:', err);
    return {
      authorizationUrl: '',
      accessCode: '',
      reference: '',
      error: err instanceof Error ? err.message : 'Trial initialization failed',
    };
  }
}

/** Server-to-server verification after Paystack redirects back from the ₦50 trial
 *  verification charge. Persists the 30-day trial, requests full ₦50 refund, and
 *  schedules the Paystack recurring subscription with start_date = trial_ends_at. */
export async function confirmFreeTrial(reference: string): Promise<{
  success: boolean;
  trialEndsAt?: string;
  subscriptionScheduled?: boolean;
  refundStatus?: string;
  error?: string;
}> {
  try {
    const supabase = await createClient();
    validateBillingEnvironment();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: 'Please sign in again to finish activating your free trial.' };
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('shop_id, role')
      .eq('id', user.id)
      .single();
    if (!profile?.shop_id) {
      return { success: false, error: 'No workshop profile was found for your account.' };
    }
    if (!isOwnerLikeRole(profile.role)) {
      return { success: false, error: 'Only the shop owner can confirm a free trial.' };
    }

    const { allowed } = await checkRateLimit(`confirm-trial:${user.id}`, { limit: 10, windowSeconds: 3600 });
    if (!allowed) {
      return { success: false, error: 'Too many attempts — please wait a few minutes and refresh.' };
    }

    const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY?.trim();
    if (!PAYSTACK_SECRET) {
      return { success: false, error: 'Billing is temporarily unavailable. Please try again shortly.' };
    }

    const admin = createAdminClient();
    const dedupeKey = `paystack_ref:${reference}`;
    let claimedDedupe = false;

    try {
      const { verifyResponse, verifyData } = await verifyPaystackTransactionWithRetry(reference, PAYSTACK_SECRET);
      const billingShop = await resolveOrgBillingShop(admin, profile.shop_id);
      if (!billingShop) throw new Error('Workshop not found.');

      if (!verifyResponse.ok || !verifyData.status || verifyData.data?.status !== 'success') {
        // Strict security check: NEVER grant trial access on an unverified payment.
        // Only treat as success if our HMAC-verified Paystack webhook ALREADY activated
        // the trial, and NEVER leave a claimed dedupe key behind on unverified payments.
        const trialEndsMs = billingShop.trial_ends_at ? new Date(billingShop.trial_ends_at).getTime() : 0;
        const alreadyActivatedByWebhook =
          (billingShop.subscription_status === 'trialing' && trialEndsMs > Date.now()) ||
          billingShop.subscription_status === 'active';
        if (alreadyActivatedByWebhook) {
          return {
            success: true,
            trialEndsAt: billingShop.trial_ends_at || new Date().toISOString(),
            subscriptionScheduled: true,
            refundStatus: 'already_requested',
          };
        }
        throw new Error('Your card verification payment did not complete. Your 30-day free trial was not activated — please try again.');
      }

      const metadataShopId = verifyData.data.metadata?.shop_id;
      let isShopAllowed = metadataShopId === profile.shop_id || metadataShopId === billingShop.id;
      if (!isShopAllowed && metadataShopId) {
        const { data: metaShop } = await admin.from('shops').select('org_id').eq('id', metadataShopId).maybeSingle();
        if (metaShop?.org_id === billingShop.org_id) {
          isShopAllowed = true;
        }
      }
      if (!isShopAllowed || !verifyData.data.metadata?.trial) {
        throw new Error("Payment does not belong to this workshop's trial signup.");
      }

      const { error: dedupeError } = await admin
        .from('payment_webhook_events')
        .insert({ body_hash: dedupeKey, event_type: 'confirm_free_trial' });
      if (dedupeError) {
        if (dedupeError.code === '23505') {
          const { data: existing } = await admin
            .from('shops')
            .select('trial_ends_at')
            .eq('id', profile.shop_id)
            .maybeSingle();
          return {
            success: true,
            trialEndsAt: existing?.trial_ends_at || new Date().toISOString(),
            subscriptionScheduled: true,
            refundStatus: 'already_requested',
          };
        }
        console.error('confirmFreeTrial dedupe insert failed:', dedupeError);
        return { success: false, error: 'Could not process trial confirmation right now. Please refresh to check your status.' };
      }
      claimedDedupe = true;

      const shopIdsToUpdate = Array.from(new Set([billingShop.id, profile.shop_id]));
      const businessMode = normalizePlanTier(billingShop.business_mode);

      const trialSource = normalizeUpgradeSource(
        typeof verifyData.data.metadata?.upgrade_source === 'string'
          ? verifyData.data.metadata.upgrade_source
          : undefined
      );
      const trialResult = await activateTrialFromVerifiedTransaction({
        admin,
        shopIdsToUpdate,
        primaryShopId: billingShop.id,
        reference,
        amountKobo: Number(verifyData.data.amount || 0),
        currency: String(verifyData.data.currency || 'NGN'),
        customerCode: verifyData.data.customer?.customer_code || null,
        customerEmail: verifyData.data.customer?.email || user.email || null,
        authorization: verifyData.data.authorization,
        trialPlanCode: verifyData.data.metadata?.trial_plan_code || null,
        interval: verifyData.data.metadata?.interval === 'yearly' ? 'yearly' : 'monthly',
        businessMode,
      });

      if (trialResult.success) {
        await recordSubscriptionEvent(admin, {
          shopId: billingShop.id,
          eventType: `upgrade.converted:${trialSource}`,
          status: 'trialing',
          amountKobo: Number(verifyData.data.amount || 0),
        });
      }
      return trialResult;
    } catch (err) {
      if (claimedDedupe) {
        await admin.from('payment_webhook_events').delete().eq('body_hash', dedupeKey);
      }
      throw err;
    }
  } catch (err) {
    console.error('confirmFreeTrial failed:', err);
    return {
      success: false,
      error: formatUserFriendlyError(
        err,
        'Could not confirm your 30-day free trial right now. Please refresh to check your subscription status.'
      ),
    };
  }
}

/** Cancels the caller's own org subscription or trial.
 *  - During a trial: disables the scheduled Paystack subscription so no debit fires
 *    at trial_ends_at, then reverts to 'free' while keeping trial_used_at intact.
 *  - During an active paid period: disables Paystack auto-renewal and clears
 *    paystack_subscription_code while keeping subscription_status = 'active' until
 *    current_period_end. */
export async function cancelSubscriptionAction(): Promise<{ success: true; accessUntil: string | null } | { error: string }> {
  const supabase = await createClient();
  validateBillingEnvironment();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated' };

  const { data: profile } = await supabase
    .from('profiles')
    .select('shop_id, role')
    .eq('id', user.id)
    .single();
  if (!profile?.shop_id) return { error: 'No shop profile found' };
  if (!isOwnerLikeRole(profile.role)) {
    return { error: 'Only the Owner can cancel the subscription' };
  }

  const { allowed } = await checkRateLimit(`cancel-subscription:${user.id}`, { limit: 10, windowSeconds: 3600 });
  if (!allowed) return { error: 'Too many attempts — please try again in a few minutes.' };

  const admin = createAdminClient();
  const billingShop = await resolveOrgBillingShop(admin, profile.shop_id);
  if (!billingShop) return { error: 'Shop not found' };

  const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY?.trim();

  // Trialing shops now have a scheduled Paystack subscription (start_date = trial_ends_at).
  // We MUST disable it on Paystack so the scheduled debit never fires.
  if (billingShop.subscription_status === 'trialing') {
    let subCodeToDisable = billingShop.paystack_subscription_code || null;
    if (!subCodeToDisable && billingShop.paystack_customer_code && PAYSTACK_SECRET) {
      const existingSub = await findExistingPaystackSubscription(
        billingShop.paystack_customer_code,
        billingShop.trial_plan_code || null,
        PAYSTACK_SECRET
      );
      subCodeToDisable = existingSub?.subscription_code || null;
    }

    if (subCodeToDisable) {
      if (!PAYSTACK_SECRET) return { error: 'Server configuration error' };
      const disableRes = await disablePaystackSubscription(subCodeToDisable, PAYSTACK_SECRET);
      if (!disableRes.ok) {
        console.error('Failed to cancel scheduled trial subscription on Paystack:', disableRes.error);
        return { error: 'Could not stop the scheduled Paystack debit — please try again' };
      }
    }

    await admin
      .from('shops')
      .update({
        subscription_status: 'free',
        trial_ends_at: null,
        trial_canceled_at: new Date().toISOString(),
        paystack_subscription_code: null,
      })
      .eq('org_id', billingShop.org_id);
    await admin
      .from('shops')
      .update({ trial_subscription_scheduled_at: null })
      .eq('org_id', billingShop.org_id);
    return { success: true, accessUntil: null };
  }

  if (!billingShop.paystack_subscription_code) {
    return { error: 'No active subscription to cancel' };
  }
  if (!PAYSTACK_SECRET) return { error: 'Server configuration error' };

  const disableRes = await disablePaystackSubscription(billingShop.paystack_subscription_code, PAYSTACK_SECRET);
  if (!disableRes.ok) {
    console.error('Paystack subscription disable failed:', disableRes.error);
    return { error: 'Could not cancel your subscription — please try again' };
  }

  // Keep subscription_status = 'active' through current_period_end; clearing
  // paystack_subscription_code tells the webhook and cron that renewal is turned off.
  // Also strip any pending ':to_pro' downgrade suffix so Billing UI never shows a
  // phantom scheduled switch after cancellation.
  const cleanedPlan = isDowngradeToProScheduled(billingShop.subscription_plan)
    ? (billingShop.subscription_plan as string).replace(/:to_pro$/i, '')
    : undefined;

  const periodEndMs = billingShop.current_period_end
    ? new Date(billingShop.current_period_end).getTime()
    : 0;
  const hasFuturePaidPeriod = Number.isFinite(periodEndMs) && periodEndMs > Date.now();

  await admin
    .from('shops')
    .update({
      paystack_subscription_code: null,
      ...(!hasFuturePaidPeriod ? { subscription_status: 'free' } : {}),
      ...(cleanedPlan ? { subscription_plan: cleanedPlan } : {}),
    })
    .eq('org_id', billingShop.org_id);

  return { success: true, accessUntil: billingShop.current_period_end };
}

/** Switches an active Bespoke Business workshop down to Bespoke Pro (₦2,699/mo or
 *  ₦26,990/yr) without double-billing:
 *  1. Verifies active non-owner staff count is within Pro's 3-staff (+ Owner) limit.
 *  2. Disables the active Business Paystack subscription so ₦5,000 will not recur.
 *  3. Schedules the Pro subscription starting at `current_period_end` using the saved
 *     card authorization so the workshop keeps Business for days already paid for.
 *     Falls back cleanly to checkout if no saved card is on file. */
export async function downgradeBusinessToProAction(
  interval: 'monthly' | 'yearly' = 'monthly'
): Promise<
  | { success: true; mode: 'scheduled' | 'immediate' | 'needs_checkout'; effectiveAt: string | null }
  | { error: string }
> {
  try {
    const supabase = await createClient();
    validateBillingEnvironment();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { error: 'Not authenticated' };

    const { data: profile } = await supabase
      .from('profiles')
      .select('shop_id, role')
      .eq('id', user.id)
      .single();
    if (!profile?.shop_id) return { error: 'No shop profile found' };
    if (!isOwnerLikeRole(profile.role)) {
      return { error: 'Only the Owner can change the subscription plan' };
    }

    const { allowed } = await checkRateLimit(`downgrade-subscription:${user.id}`, {
      limit: 10,
      windowSeconds: 3600,
    });
    if (!allowed) return { error: 'Too many attempts — please try again in a few minutes.' };

    const admin = createAdminClient();
    const billingShop = await resolveOrgBillingShop(admin, profile.shop_id);
    if (!billingShop) return { error: 'Shop not found' };

    if (!hasBusinessAccess(billingShop)) {
      return { error: 'Your workshop is not currently on the Business plan.' };
    }

    if (isDowngradeToProScheduled(billingShop.subscription_plan)) {
      return {
        error: 'Your switch to Bespoke Pro is already scheduled for the end of your current billing period.',
      };
    }

    // Enforce Pro's 3-staff (+ Owner) limit before switching so nobody is randomly locked out
    const { count: activeStaffCount } = await admin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('org_id', billingShop.org_id)
      .neq('role', 'OrgAdmin')
      .eq('active', true);

    const excessCount = (activeStaffCount ?? 0) - PRO_MAX_STAFF_SEATS;
    if (excessCount > 0) {
      return {
        error: `You currently have ${activeStaffCount} active staff. Please deactivate ${excessCount} staff member${excessCount === 1 ? '' : 's'} in Staff Settings (down to ${PRO_MAX_STAFF_SEATS} staff + Owner) before switching to Pro.`,
      };
    }

    const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY?.trim();
    if (!PAYSTACK_SECRET) return { error: 'Server configuration error' };

    const proPlanCode = await resolveValidPlanCode(interval, 'bespoke', PAYSTACK_SECRET, 'pro');
    if (!isValidPaystackPlanCode(proPlanCode)) {
      return { error: 'Could not resolve the Bespoke Pro plan right now. Please try again shortly.' };
    }

    // 1. Disable active Business subscription on Paystack so ₦5,000 never recurs
    if (billingShop.paystack_subscription_code) {
      const disableRes = await disablePaystackSubscription(
        billingShop.paystack_subscription_code,
        PAYSTACK_SECRET
      );
      if (!disableRes.ok) {
        console.error('Failed to disable Business subscription before downgrade:', disableRes.error);
        return { error: 'Could not stop your current Business renewal on Paystack — please try again.' };
      }
    }

    const nowMs = Date.now();
    const periodEndMs = billingShop.current_period_end
      ? new Date(billingShop.current_period_end).getTime()
      : 0;
    const hasFuturePeriodEnd = Number.isFinite(periodEndMs) && periodEndMs > nowMs;

    // 2. If still inside paid Business period and we have a saved card, schedule Pro at period end
    if (
      hasFuturePeriodEnd &&
      billingShop.current_period_end &&
      billingShop.paystack_customer_code &&
      billingShop.paystack_authorization_code
    ) {
      const sched = await schedulePaystackSubscription({
        customerCode: billingShop.paystack_customer_code,
        planCode: proPlanCode,
        authorizationCode: billingShop.paystack_authorization_code,
        startDateIso: billingShop.current_period_end,
        secretKey: PAYSTACK_SECRET,
      });

      if (sched.ok && sched.subscriptionCode) {
        await admin
          .from('shops')
          .update({
            paystack_subscription_code: sched.subscriptionCode,
            subscription_plan: `business:${proPlanCode}:to_pro`,
          })
          .eq('org_id', billingShop.org_id);
        return {
          success: true,
          mode: 'scheduled',
          effectiveAt: billingShop.current_period_end,
        };
      }
    }

    // 3. No Paystack subscription / admin-granted Business plan -> switch immediately to Pro
    if (!billingShop.paystack_customer_code && !billingShop.paystack_subscription_code) {
      await admin
        .from('shops')
        .update({ subscription_plan: encodeSubscriptionPlan(proPlanCode, 'pro') })
        .eq('org_id', billingShop.org_id);
      await admin
        .from('profiles')
        .update({ role: 'Staff' })
        .eq('org_id', billingShop.org_id)
        .in('role', ['BranchManager', 'Accountant']);
      return {
        success: true,
        mode: 'immediate',
        effectiveAt: null,
      };
    }

    // 4. Fallback: Business auto-renewal is now turned off; send owner through Pro checkout
    await admin
      .from('shops')
      .update({ paystack_subscription_code: null })
      .eq('org_id', billingShop.org_id);

    return {
      success: true,
      mode: 'needs_checkout',
      effectiveAt: billingShop.current_period_end || null,
    };
  } catch (err) {
    console.error('downgradeBusinessToProAction failed:', err);
    return {
      error: formatUserFriendlyError(
        err,
        'Could not switch to Pro right now. Please try again shortly.'
      ),
    };
  }
}

/** Pauses the caller's paid subscription for 1, 2, or 3 months.
 *  - Disables recurring auto-renewal on Paystack so no future debits occur.
 *  - Preserves current_period_end so the shop keeps full Pro access through the
 *    period already paid for; the N-month pause runs after current_period_end. */
export async function pauseSubscriptionAction(
  months: number,
  reason?: string
): Promise<{ success: true; pauseEndsAt: string; paidThrough: string | null } | { error: string }> {
  const supabase = await createClient();
  validateBillingEnvironment();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated' };

  const { data: profile } = await supabase
    .from('profiles')
    .select('shop_id, role')
    .eq('id', user.id)
    .single();
  if (!profile?.shop_id) return { error: 'No shop profile found' };
  if (!isOwnerLikeRole(profile.role)) {
    return { error: 'Only the Owner can pause the subscription' };
  }

  const { allowed } = await checkRateLimit(`pause-sub:${user.id}`, { limit: 10, windowSeconds: 3600 });
  if (!allowed) return { error: 'Too many attempts — please try again in a few minutes.' };

  const validatedMonths = Math.round(months);
  if (validatedMonths < SUBSCRIPTION_PAUSE_MIN_MONTHS || validatedMonths > SUBSCRIPTION_PAUSE_MAX_MONTHS) {
    return { error: `Pause duration must be between ${SUBSCRIPTION_PAUSE_MIN_MONTHS} and ${SUBSCRIPTION_PAUSE_MAX_MONTHS} months.` };
  }

  const admin = createAdminClient();
  const billingShop = await resolveOrgBillingShop(admin, profile.shop_id);
  if (!billingShop) return { error: 'Shop not found' };

  if (billingShop.subscription_status === 'paused') {
    return { error: 'Your subscription is already paused.' };
  }
  if (billingShop.subscription_status === 'trialing') {
    return { error: 'Free trials cannot be paused. Subscription pause is only available on an active paid subscription.' };
  }
  if (billingShop.subscription_status !== 'active') {
    return { error: 'Subscription pause is only available on an active paid subscription.' };
  }

  const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY?.trim();

  if (billingShop.paystack_subscription_code) {
    if (!PAYSTACK_SECRET) return { error: 'Server configuration error' };
    const disableRes = await disablePaystackSubscription(billingShop.paystack_subscription_code, PAYSTACK_SECRET);
    if (!disableRes.ok) {
      return { error: 'Could not pause recurring Paystack billing — please try again.' };
    }
  }

  const nowMs = Date.now();
  const existingPeriodEndMs = billingShop.current_period_end
    ? new Date(billingShop.current_period_end).getTime()
    : 0;
  // Preserve already-paid access: N-month pause runs AFTER current_period_end if still in the future
  const pauseBaseMs = existingPeriodEndMs > nowMs ? existingPeriodEndMs : nowMs;
  const pauseEndsAt = new Date(pauseBaseMs + validatedMonths * 30 * 24 * 60 * 60 * 1000).toISOString();

  const { error: updateError } = await admin
    .from('shops')
    .update({
      subscription_status: 'paused',
      subscription_paused_at: new Date(nowMs).toISOString(),
      subscription_pause_ends_at: pauseEndsAt,
      subscription_pause_months: validatedMonths,
      subscription_pause_reason: reason?.trim() || 'seasonal_lull',
      paystack_subscription_code: null,
      grace_expires_at: null,
      catalogue_photos_purge_warning_sent_at: null,
    })
    .eq('id', billingShop.id);

  if (updateError) {
    console.error('Failed to update shop to paused:', updateError);
    return { error: 'Could not pause subscription — please try again.' };
  }

  return {
    success: true,
    pauseEndsAt,
    paidThrough: existingPeriodEndMs > nowMs ? billingShop.current_period_end : null,
  };
}

/** Resumes a paused subscription immediately using the shared race-safe core.
 *  - If still within the already-paid period, schedules the first debit explicitly at
 *    current_period_end with no duplicate charge.
 *  - If past the paid period, charges the saved card automatically via Paystack
 *    charge_authorization (no need to re-enter card details), and falls back to
 *    { needsCheckout: true } only if the saved card fails or is missing. */
export async function resumeSubscriptionAction(): Promise<
  { success: true; renewed: boolean; charged?: boolean } | { error: string } | { needsCheckout: true }
> {
  const supabase = await createClient();
  validateBillingEnvironment();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated' };

  const { data: profile } = await supabase
    .from('profiles')
    .select('shop_id, role')
    .eq('id', user.id)
    .single();
  if (!profile?.shop_id) return { error: 'No shop profile found' };
  if (!isOwnerLikeRole(profile.role)) {
    return { error: 'Only the Owner can manage subscription' };
  }

  const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!PAYSTACK_SECRET) return { error: 'Server configuration error' };

  const admin = createAdminClient();
  const billingShop = await resolveOrgBillingShop(admin, profile.shop_id);
  if (!billingShop) return { error: 'Shop not found' };

  if (billingShop.subscription_status !== 'paused') {
    return { error: 'Subscription is not currently paused' };
  }

  const res = await resumePausedSubscriptionCore({
    admin,
    billingShopId: billingShop.id,
    ownerEmail: user.email || null,
    secretKey: PAYSTACK_SECRET,
    source: 'manual',
  });

  if (res.ok) {
    return { success: true, renewed: res.renewed, charged: res.charged };
  }
  if (res.needsCheckout) {
    return { needsCheckout: true };
  }
  return { error: res.error };
}

/** Attempts to immediately charge the workshop's saved card on file for a past-due
 *  subscription (e.g. after the owner funded their card).
 *  - If no saved card exists, returns `{ needsCheckout: true }` so the UI opens checkout.
 *  - If the saved card charge succeeds, immediately restores `active` Pro/Business access
 *    and schedules recurring Paystack billing.
 *  - If the card is still declined, returns `{ needsCheckout: true, error }` so the user
 *    can enter a new card immediately. */
export async function retryPastDuePaymentAction(): Promise<
  | { success: true; charged: true }
  | { needsCheckout: true; error?: string }
  | { error: string }
> {
  try {
    const supabase = await createClient();
    validateBillingEnvironment();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { error: 'Not authenticated' };

    const { data: profile } = await supabase
      .from('profiles')
      .select('shop_id, role')
      .eq('id', user.id)
      .single();
    if (!profile?.shop_id) return { error: 'No workshop profile found' };
    if (!isOwnerLikeRole(profile.role)) {
      return { error: 'Only the workshop owner can retry billing.' };
    }

    const { allowed } = await checkRateLimit(`retry-past-due:${user.id}`, { limit: 6, windowSeconds: 3600 });
    if (!allowed) {
      return { error: 'Too many retry attempts — please wait a few minutes or enter a new card.' };
    }

    const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY?.trim();
    if (!PAYSTACK_SECRET) return { error: 'Billing is temporarily unavailable.' };

    const admin = createAdminClient();
    const billingShop = await resolveOrgBillingShop(admin, profile.shop_id);
    if (!billingShop) return { error: 'Workshop not found.' };

    // No saved card or customer on file -> go straight to checkout modal
    if (!billingShop.paystack_authorization_code || !billingShop.paystack_customer_code || !user.email) {
      return { needsCheckout: true };
    }

    const businessMode = normalizePlanTier(billingShop.business_mode);
    const tierLevel: PaidTierLevel = hasBusinessAccess(billingShop) ? 'business' : 'pro';
    const interval: 'monthly' | 'yearly' = 'monthly';
    const pricing =
      tierLevel === 'business'
        ? getBespokeTierPricing('business', interval)
        : getTierPricing(businessMode, interval);
    const planCode = await resolveValidPlanCode(interval, businessMode, PAYSTACK_SECRET, tierLevel);
    if (!isValidPaystackPlanCode(planCode)) {
      return { needsCheckout: true };
    }

    const now = new Date();
    const dayStamp = now.toISOString().slice(0, 10).replace(/-/g, '');
    const chargeRef = `retry_${billingShop.id.replace(/-/g, '')}_${dayStamp}_${Date.now().toString(36)}`;

    const chargeRes = await chargeSavedAuthorization({
      email: user.email,
      amountKobo: pricing.amountKobo,
      authorizationCode: billingShop.paystack_authorization_code,
      reference: chargeRef,
      expectedShopId: billingShop.id,
      metadata: {
        shop_id: billingShop.id,
        plan_code: planCode,
        interval,
        tier_level: tierLevel,
        business_mode: businessMode,
        past_due_retry: true,
      },
      secretKey: PAYSTACK_SECRET,
    });

    if (!chargeRes.ok) {
      return {
        needsCheckout: true,
        error: chargeRes.error || 'We could not charge your saved card. Please enter a new card.',
      };
    }

    const nextPeriodEnd = computeNextPeriodEnd(now, interval);
    const previousSubCode = billingShop.paystack_subscription_code || null;
    const sched = await schedulePaystackSubscription({
      customerCode: billingShop.paystack_customer_code,
      planCode,
      authorizationCode: billingShop.paystack_authorization_code,
      startDateIso: nextPeriodEnd,
      secretKey: PAYSTACK_SECRET,
    });

    if (previousSubCode && sched.ok && sched.subscriptionCode && previousSubCode !== sched.subscriptionCode) {
      await disablePaystackSubscription(previousSubCode, PAYSTACK_SECRET).catch(() => undefined);
    }

    const { error: updateErr } = await admin
      .from('shops')
      .update({
        subscription_status: 'active',
        subscription_plan: encodeSubscriptionPlan(planCode, tierLevel),
        ...(sched.ok && sched.subscriptionCode ? { paystack_subscription_code: sched.subscriptionCode } : {}),
        current_period_end: nextPeriodEnd,
        grace_expires_at: null,
        trial_ends_at: null,
        trial_canceled_at: null,
        status_transition_started_at: null,
        catalogue_photos_purge_warning_sent_at: null,
        paystack_environment: getBillingEnv(),
      })
      .eq('id', billingShop.id);

    if (updateErr) {
      console.error(`retryPastDuePaymentAction DB activation failed for ${billingShop.id}:`, updateErr);
      return { error: 'Payment succeeded but updating your plan failed. Please refresh in a moment.' };
    }

    await recordSubscriptionEvent(admin, {
      shopId: billingShop.id,
      eventType: 'past_due_retry_succeeded',
      status: 'active',
      amountKobo: pricing.amountKobo,
    });

    return { success: true, charged: true };
  } catch (err) {
    console.error('retryPastDuePaymentAction failed:', err);
    return {
      needsCheckout: true,
      error: formatUserFriendlyError(err, 'Could not charge your saved card — please enter a new card.'),
    };
  }
}

/** Returns a Paystack-hosted card management link (`GET /subscription/:code/manage/link`)
 *  so an active subscriber can swap or update their debit card without double-billing.
 *  Falls back to `{ needsCheckout: true }` if no Paystack subscription code exists. */
export async function getPaymentCardManageLinkAction(): Promise<
  { success: true; manageUrl: string } | { needsCheckout: true } | { error: string }
> {
  try {
    const supabase = await createClient();
    validateBillingEnvironment();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { error: 'Not authenticated' };

    const { data: profile } = await supabase
      .from('profiles')
      .select('shop_id, role')
      .eq('id', user.id)
      .single();
    if (!profile?.shop_id) return { error: 'No workshop profile found' };
    if (!isOwnerLikeRole(profile.role)) {
      return { error: 'Only the workshop owner can update payment methods.' };
    }

    const { allowed } = await checkRateLimit(`manage-card:${user.id}`, { limit: 10, windowSeconds: 3600 });
    if (!allowed) return { error: 'Too many attempts — please wait a few minutes.' };

    const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY?.trim();
    if (!PAYSTACK_SECRET) return { error: 'Billing is temporarily unavailable.' };

    const admin = createAdminClient();
    const billingShop = await resolveOrgBillingShop(admin, profile.shop_id);
    if (!billingShop) return { error: 'Workshop not found.' };

    if (!billingShop.paystack_subscription_code) {
      return { needsCheckout: true };
    }

    const res = await fetch(
      `https://api.paystack.co/subscription/${encodeURIComponent(billingShop.paystack_subscription_code)}/manage/link`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${PAYSTACK_SECRET}` },
      }
    );
    const data = await res.json();
    if (res.ok && data?.status && data?.data?.link) {
      return { success: true, manageUrl: data.data.link as string };
    }

    return { needsCheckout: true };
  } catch (err) {
    console.error('getPaymentCardManageLinkAction failed:', err);
    return { needsCheckout: true };
  }
}

/** Disabled: developer-only bypass removed so no unauthorized path can toggle Pro status. */
export async function mockToggleSubscription(): Promise<never> {
  throw new Error('Unauthorized: developer subscription toggle is disabled');
}
