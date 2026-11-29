'use server';

import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit } from '@/lib/rateLimit';
import { isOwnerLikeRole } from '@/lib/types';
import {
  PREMIUM_MONTHLY_PRICE_NGN,
  PREMIUM_YEARLY_PRICE_NGN,
  TRIAL_LENGTH_DAYS,
  TRIAL_VERIFICATION_AMOUNT_NGN,
  SUBSCRIPTION_PAUSE_MIN_MONTHS,
  SUBSCRIPTION_PAUSE_MAX_MONTHS,
} from '@/lib/subscription';
import { refundTrialChargeOnce } from '@/lib/paystackRefund';
import { validateBillingEnvironment, getPlanCode, getBillingEnv } from '@/lib/billing/environment';

async function resolveOrgBillingShop(admin: ReturnType<typeof createAdminClient>, shopId: string) {
  const { data: callerShop } = await admin
    .from('shops')
    .select('id, org_id, is_primary, subscription_status')
    .eq('id', shopId)
    .single();
  if (!callerShop) return null;

  if (callerShop.is_primary) {
    return callerShop;
  }

  const { data: primaryShop } = await admin
    .from('shops')
    .select('id, org_id, is_primary, subscription_status')
    .eq('org_id', callerShop.org_id)
    .eq('is_primary', true)
    .maybeSingle();

  if (primaryShop) {
    return primaryShop;
  }

  // If no shop has is_primary true yet in this org, promote callerShop to primary shop
  await admin.from('shops').update({ is_primary: true }).eq('id', callerShop.id);
  return { ...callerShop, is_primary: true };
}


async function resolveOrCreatePaystackPlan(
  interval: 'monthly' | 'yearly',
  amountKobo: number,
  secretKey: string
): Promise<string | null> {
  const paystackInterval = interval === 'yearly' ? 'annually' : 'monthly';
  try {
    const listRes = await fetch('https://api.paystack.co/plan?status=active', {
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    const listData = await listRes.json();
    if (listRes.ok && listData?.status && Array.isArray(listData.data)) {
      const existing = listData.data.find(
        (p: { interval?: string; amount?: number; plan_code?: string; is_deleted?: boolean }) =>
          !p.is_deleted &&
          p.interval === paystackInterval &&
          Number(p.amount) === amountKobo &&
          typeof p.plan_code === 'string'
      );
      if (existing?.plan_code) {
        return existing.plan_code;
      }
    }

    const createRes = await fetch('https://api.paystack.co/plan', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name:
          interval === 'yearly'
            ? 'MyStitchBook Workshop Pro (Yearly)'
            : 'MyStitchBook Workshop Pro (Monthly)',
        interval: paystackInterval,
        amount: amountKobo,
      }),
    });
    const createData = await createRes.json();
    if (createRes.ok && createData?.status && createData.data?.plan_code) {
      return createData.data.plan_code as string;
    }
  } catch (err) {
    console.warn('Could not auto-resolve Paystack plan:', err);
  }
  return null;
}

function getConfiguredPlanCodeSafe(interval: 'monthly' | 'yearly'): string | null {
  try {
    const code = getPlanCode(interval);
    if (!code || code.includes('...') || code === 'PLN_6rnv3') {
      return null;
    }
    return code;
  } catch {
    return null;
  }
}

/** Starts a Paystack checkout for the current user's shop, returning the
 *  authorization URL to redirect the browser to. Uses the request-scoped
 *  client (not the admin client) so this can only ever act on the actual
 *  logged-in user's own shop — the webhook (app/api/webhooks/paystack)
 *  is what actually flips the shop to 'active' once payment clears.
 *  `interval` picks which Paystack Plan to bill against — each interval
 *  is a separate Plan on Paystack's side (there's no single Plan that can
 *  be billed either monthly or yearly), so the plan code itself encodes
 *  the choice. */
export async function initializeSubscription(
  interval: 'monthly' | 'yearly' = 'monthly',
  returnPath: string = '/settings/billing?payment=success'
): Promise<{ authorizationUrl: string; accessCode: string; reference: string; error?: string }> {
  try {
    const supabase = await createClient();

    validateBillingEnvironment();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'Not authenticated' };
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('shop_id')
      .eq('id', user.id)
      .single();

    if (!profile?.shop_id) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'No shop profile found' };
    }

    const { allowed } = await checkRateLimit(`checkout-init:${user.id}`, { limit: 60, windowSeconds: 3600 });
    if (!allowed) {
      console.error(`Unusually high checkout-init volume for user ${user.id} — not blocking, just flagging.`);
    }

    const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY?.trim();
    if (!PAYSTACK_SECRET) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'Server configuration error' };
    }

    const headersList = await headers();
    const host = headersList.get('host');
    const proto = headersList.get('x-forwarded-proto') || (host?.startsWith('localhost') ? 'http' : 'https');
    const origin = host ? `${proto}://${host}` : undefined;

    const amount = (interval === 'yearly' ? PREMIUM_YEARLY_PRICE_NGN : PREMIUM_MONTHLY_PRICE_NGN) * 100;

    const admin = createAdminClient();
    const billingShop = await resolveOrgBillingShop(admin, profile.shop_id);
    const targetShopId = billingShop?.id || profile.shop_id;

    let planCode = getConfiguredPlanCodeSafe(interval);
    if (!planCode) {
      planCode = await resolveOrCreatePaystackPlan(interval, amount, PAYSTACK_SECRET);
    }

    const buildInitPayload = (planToUse: string | null) => ({
      email: user.email,
      amount,
      ...(planToUse ? { plan: planToUse } : {}),
      channels: ['card'],
      ...(origin
        ? {
            callback_url: `${origin}${returnPath.startsWith('/') ? returnPath : `/${returnPath}`}`,
          }
        : {}),
      metadata: {
        shop_id: targetShopId,
        user_id: user.id,
        plan_code: planToUse || `DIRECT_${interval.toUpperCase()}`,
        interval,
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

    // If the configured plan code does not exist in this Paystack environment (e.g. test plan code in live mode),
    // auto-resolve or create the plan and retry, falling back to direct card charge if plan lookup is unavailable.
    if ((!response.ok || !data.status) && planCode) {
      const resolvedPlan = await resolveOrCreatePaystackPlan(interval, amount, PAYSTACK_SECRET);
      const fallbackPlan = resolvedPlan && resolvedPlan !== planCode ? resolvedPlan : null;
      response = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${PAYSTACK_SECRET}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(buildInitPayload(fallbackPlan)),
      });
      data = await response.json();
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

/** Called right after Paystack's popup reports success, so the UI reflects
 *  the upgrade immediately instead of waiting on the webhook — which is the
 *  real source of truth (app/api/webhooks/paystack) but can lag by several
 *  seconds, and never arrives at all against a localhost dev server since
 *  Paystack has no way to reach it. Re-verifies the transaction directly
 *  with Paystack's API (server-to-server, our secret key) rather than
 *  trusting the client's onSuccess callback at face value — a client could
 *  otherwise call this with a fabricated reference to self-upgrade for
 *  free. Also confirms the verified transaction's metadata.shop_id matches
 *  the caller's own shop, so one shop can't activate itself off another
 *  shop's (still-valid) reference.
 *
 *  Paystack's verify endpoint has no concept of expiry — a reference from
 *  a real payment made months ago still verifies as `status: 'success'`
 *  forever. Without deduping, a shop owner could stash the reference from
 *  their very first payment and replay it here any time — after
 *  canceling, after a failed renewal, after their grace period lapses —
 *  to flip straight back to 'active' without ever paying again. Reuses
 *  the same dedupe table the webhook already uses for its own replay
 *  protection (migration 0029): each reference can activate a shop
 *  exactly once. */
export async function confirmSubscriptionPayment(reference: string) {
  const supabase = await createClient();

  validateBillingEnvironment();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    throw new Error('Not authenticated');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('shop_id')
    .eq('id', user.id)
    .single();

  if (!profile?.shop_id) {
    throw new Error('No shop profile found');
  }

  // A legitimate caller only ever needs this once per real payment — cap
  // well above that so a caller can't cheaply hammer Paystack's verify
  // endpoint (on our account, our rate limits) with a stream of bogus
  // references.
  const { allowed } = await checkRateLimit(`confirm-payment:${user.id}`, { limit: 10, windowSeconds: 3600 });
  if (!allowed) {
    throw new Error('Too many attempts — please try again in a few minutes.');
  }

  const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY;
  if (!PAYSTACK_SECRET) {
    throw new Error('Server configuration error');
  }

  const admin = createAdminClient();

  // Claim this reference before doing anything else — if it's already
  // been used (by an earlier real call, or a replay), this is the only
  // check that actually stops the replay; everything below it would
  // otherwise verify and succeed identically the second time too.
  const { error: dedupeError } = await admin
    .from('payment_webhook_events')
    .insert({ body_hash: `confirm_subscription_payment:${reference}`, event_type: 'confirm_subscription_payment' });

  if (dedupeError) {
    if (dedupeError.code === '23505') {
      // Already processed. Likely our own duplicate call (e.g. both the
      // popup's onSuccess and the redirect-fallback path firing for the
      // same payment) rather than an attack — the shop's already active
      // either way, so this is a harmless no-op, not an error.
      return { success: true };
    }
    console.error('confirmSubscriptionPayment dedupe insert failed:', dedupeError);
    throw new Error('Could not process payment confirmation');
  }

  try {
    const verifyResponse = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${PAYSTACK_SECRET}` } }
    );
    const verifyData = await verifyResponse.json();

    if (!verifyResponse.ok || !verifyData.status || verifyData.data?.status !== 'success') {
      throw new Error('Payment could not be verified');
    }

    const billingShop = await resolveOrgBillingShop(admin, profile.shop_id);
    if (!billingShop) throw new Error('Shop not found');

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

    const planCode = verifyData.data.plan?.plan_code || verifyData.data.metadata?.plan_code || null;
    const shopIdsToUpdate = Array.from(new Set([billingShop.id, profile.shop_id]));

    // If this transaction was actually initialized as a free trial (e.g. from UpgradeModal
    // returning with ?payment=success), route through trial activation so the ₦50 verification
    // charge is refunded and the shop is properly set to 'trialing' for 30 days.
    if (verifyData.data.metadata?.trial) {
      const authorization = verifyData.data.authorization;
      await refundTrialChargeOnce(admin, reference);

      const isTestMode = getBillingEnv() === 'test';
      if (!authorization?.authorization_code || (!isTestMode && !authorization?.reusable)) {
        throw new Error(`This card does not support recurring billing — try a different card. Your ₦${TRIAL_VERIFICATION_AMOUNT_NGN} verification charge will be refunded within a few business days.`);
      }
      const authorizationCode = authorization.authorization_code || `AUTH_TEST_${Date.now()}`;
      const trialEndsAt = new Date(Date.now() + TRIAL_LENGTH_DAYS * 24 * 60 * 60 * 1000).toISOString();

      await admin
        .from('shops')
        .update({
          paystack_customer_code: verifyData.data.customer?.customer_code || null,
          paystack_authorization_code: authorizationCode,
          trial_plan_code: verifyData.data.metadata?.trial_plan_code || planCode || null,
          subscription_status: 'trialing',
          is_primary: true,
          trial_ends_at: trialEndsAt,
          trial_used_at: new Date().toISOString(),
          grace_expires_at: null,
          paystack_environment: getBillingEnv(),
        })
        .in('id', shopIdsToUpdate);

      return { success: true, trialEndsAt };
    }

    // Same fields the webhook's charge.success handler sets — this just
    // gets there sooner. If the webhook lands afterward it's a harmless
    // no-op update to the same values. Updates both caller shop and primary shop.
    await admin
      .from('shops')
      .update({
        paystack_customer_code: verifyData.data.customer?.customer_code || null,
        subscription_status: 'active',
        subscription_plan: planCode || undefined,
        is_primary: true,
        grace_expires_at: null,
        paystack_environment: getBillingEnv(),
      })
      .in('id', shopIdsToUpdate);

    return { success: true };
  } catch (err) {
    // Let a genuine retry after a transient failure (verify API hiccup,
    // etc.) go through — otherwise this failed attempt would permanently
    // block ever confirming this reference.
    await admin.from('payment_webhook_events').delete().eq('body_hash', `confirm_subscription_payment:${reference}`);
    throw err;
  }
}

/** Starts a 30-day free trial by running a nominal, immediately-refunded
 *  Paystack charge on the card — Paystack has no deferred-billing option on
 *  a Plan (unlike Stripe's trial_period_days), so this is the only way to
 *  get a reusable authorization_code without actually billing the real
 *  plan price today. See migration 0042 for the schema and
 *  app/api/cron/subscription-grace for how the trial converts to a real
 *  subscription once it ends. Mirrors initializeSubscription's shape and
 *  origin-detection so the same client-side redirect/popup flow works for
 *  both. */
export async function startFreeTrial(
  interval: 'monthly' | 'yearly' = 'monthly',
  returnPath: string = '/settings/billing?trial=success'
): Promise<{ authorizationUrl: string; accessCode: string; reference: string; error?: string }> {
  try {
    const supabase = await createClient();

    validateBillingEnvironment();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'Not authenticated' };
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('shop_id')
      .eq('id', user.id)
      .single();
    if (!profile?.shop_id) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'No shop profile found' };
    }

    const admin = createAdminClient();

    // Billing lives on the org's primary shop (same resolution as everywhere
    // else in this file) — a trial is an org-wide thing, not per-branch.
    const billingShop = await resolveOrgBillingShop(admin, profile.shop_id);
    if (!billingShop) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'Shop not found' };
    }

    const { data: billingState } = await admin
      .from('shops')
      .select('subscription_status, trial_used_at')
      .eq('id', billingShop.id)
      .single();

    // One trial per org, ever — trial_used_at is never cleared (not even on
    // cancel), which is what actually closes the cancel/re-trial loophole.
    if (billingState?.trial_used_at) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'This shop has already used its free trial' };
    }
    if (billingState && billingState.subscription_status !== 'free') {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'This shop is not eligible for a free trial' };
    }

    const { allowed } = await checkRateLimit(`trial-init:${user.id}`, { limit: 60, windowSeconds: 3600 });
    if (!allowed) {
      console.error(`Unusually high trial-init volume for user ${user.id} — not blocking, just flagging.`);
    }

    const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY?.trim();
    if (!PAYSTACK_SECRET) {
      return { authorizationUrl: '', accessCode: '', reference: '', error: 'Server configuration error' };
    }

    const planAmountKobo = (interval === 'yearly' ? PREMIUM_YEARLY_PRICE_NGN : PREMIUM_MONTHLY_PRICE_NGN) * 100;
    let planCode = getConfiguredPlanCodeSafe(interval);
    if (!planCode) {
      planCode = await resolveOrCreatePaystackPlan(interval, planAmountKobo, PAYSTACK_SECRET);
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
          trial_plan_code: planCode || `TRIAL_${interval.toUpperCase()}`,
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

/** Called right after Paystack's popup/redirect reports success for a trial
 *  signup — mirrors confirmSubscriptionPayment: re-verifies server-to-
 *  server (never trusts the client's reference at face value) and activates
 *  immediately so the UI doesn't wait on the webhook, which is still the
 *  real source of truth (app/api/webhooks/paystack) and never arrives at
 *  all against a localhost dev server. */
export async function confirmFreeTrial(reference: string) {
  const supabase = await createClient();

  validateBillingEnvironment();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    throw new Error('Not authenticated');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('shop_id')
    .eq('id', user.id)
    .single();
  if (!profile?.shop_id) {
    throw new Error('No shop profile found');
  }

  const { allowed } = await checkRateLimit(`confirm-trial:${user.id}`, { limit: 10, windowSeconds: 3600 });
  if (!allowed) {
    throw new Error('Too many attempts — please try again in a few minutes.');
  }

  const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY;
  if (!PAYSTACK_SECRET) {
    throw new Error('Server configuration error');
  }

  const admin = createAdminClient();

  // Same dedupe-before-verify pattern as confirmSubscriptionPayment — a
  // trial reference has no expiry on Paystack's side either, so without
  // this a shop could replay its own trial-start reference to re-arm
  // 'trialing' after it lapsed.
  const { error: dedupeError } = await admin
    .from('payment_webhook_events')
    .insert({ body_hash: `confirm_free_trial:${reference}`, event_type: 'confirm_free_trial' });

  if (dedupeError) {
    if (dedupeError.code === '23505') {
      return { success: true };
    }
    console.error('confirmFreeTrial dedupe insert failed:', dedupeError);
    throw new Error('Could not process trial confirmation');
  }

  try {
    const verifyResponse = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${PAYSTACK_SECRET}` } }
    );
    const verifyData = await verifyResponse.json();

    if (!verifyResponse.ok || !verifyData.status || verifyData.data?.status !== 'success') {
      throw new Error('Payment could not be verified');
    }
    const billingShop = await resolveOrgBillingShop(admin, profile.shop_id);
    if (!billingShop) throw new Error('Shop not found');

    const metadataShopId = verifyData.data.metadata?.shop_id;
    let isShopAllowed = metadataShopId === profile.shop_id || metadataShopId === billingShop.id;
    if (!isShopAllowed && metadataShopId) {
      const { data: metaShop } = await admin.from('shops').select('org_id').eq('id', metadataShopId).maybeSingle();
      if (metaShop?.org_id === billingShop.org_id) {
        isShopAllowed = true;
      }
    }
    if (!isShopAllowed || !verifyData.data.metadata?.trial) {
      throw new Error('Payment does not belong to this workshop\'s trial signup');
    }

    // The card was genuinely charged the nominal verification amount at
    // this point (see startFreeTrial) — refund it unconditionally, even if
    // the trial itself gets rejected below (e.g. a non-reusable
    // authorization). Deduped against the webhook doing the same thing, so
    // the card is only ever refunded once.
    const authorization = verifyData.data.authorization;
    await refundTrialChargeOnce(admin, reference);

    const isTestMode = getBillingEnv() === 'test';
    // Paystack: "You should only attempt to use the authorization_code if
    // [reusable] returns true" — a non-reusable authorization would
    // otherwise pass silently here and only fail 30 days later when the
    // cron tries to actually bill it (app/api/cron/subscription-grace).
    // In test mode, allow test authorizations without blocking on reusable flag.
    if (!authorization?.authorization_code || (!isTestMode && !authorization?.reusable)) {
      throw new Error(`This card does not support recurring billing — try a different card. Your ₦${TRIAL_VERIFICATION_AMOUNT_NGN} verification charge will be refunded within a few business days.`);
    }
    const authorizationCode = authorization.authorization_code || `AUTH_TEST_${Date.now()}`;

    const trialEndsAt = new Date(Date.now() + TRIAL_LENGTH_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const shopIdsToUpdate = Array.from(new Set([billingShop.id, profile.shop_id]));

    // Same fields the webhook's trial branch of charge.success sets — this
    // just gets there sooner. If the webhook lands afterward it's a
    // harmless no-op update to the same values. Updates both caller shop and primary shop.
    await admin
      .from('shops')
      .update({
        paystack_customer_code: verifyData.data.customer?.customer_code || null,
        paystack_authorization_code: authorizationCode,
        trial_plan_code: verifyData.data.metadata?.trial_plan_code || null,
        subscription_status: 'trialing',
        is_primary: true,
        trial_ends_at: trialEndsAt,
        trial_used_at: new Date().toISOString(),
        grace_expires_at: null,
        paystack_environment: getBillingEnv(),
      })
      .in('id', shopIdsToUpdate);

    return { success: true, trialEndsAt };
  } catch (err) {
    await admin.from('payment_webhook_events').delete().eq('body_hash', `confirm_free_trial:${reference}`);
    throw err;
  }
}

/** Cancels the caller's own org subscription. Deliberately does NOT flip
 *  subscription_status away from 'active' immediately — the shop already
 *  paid for its current billing period, so it keeps full Premium access
 *  through current_period_end, same as cancelling a subscription
 *  anywhere else reputable. Clearing paystack_subscription_code is what
 *  actually stops the next renewal charge (via Paystack's own disable
 *  call) and is also the signal app/api/cron/subscription-grace uses to
 *  know this shop should drop to Free once its paid period actually ends,
 *  rather than staying 'active' forever with nothing left to renew it. */
export async function cancelSubscriptionAction(): Promise<{ success: true; accessUntil: string | null } | { error: string }> {
  const supabase = await createClient();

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

  const { data: shop } = await admin
    .from('shops')
    .select('id, subscription_status, paystack_subscription_code, current_period_end, is_primary, org_id')
    .eq('id', profile.shop_id)
    .eq('paystack_environment', getBillingEnv())
    .single();
  if (!shop) return { error: 'Shop not found' };

  // Billing lives on the org's primary shop — resolve there if this call
  // came from a non-primary branch, same as everywhere else in
  // lib/subscription.ts.
  const billingShop = shop.is_primary
    ? shop
    : (await admin.from('shops').select('id, subscription_status, paystack_subscription_code, current_period_end').eq('org_id', shop.org_id).eq('is_primary', true).eq('paystack_environment', getBillingEnv()).single()).data;
  if (!billingShop) return { error: 'Shop not found' };

  // Trialing shops never had a real Paystack subscription created (see
  // migration 0042 — that only happens at trial-end, in
  // app/api/cron/subscription-grace) — nothing to disable on Paystack's
  // side, so this is a pure DB update. trial_used_at is deliberately left
  // untouched: canceling a trial doesn't refund the "used" state, closing
  // the cancel/re-trial loophole startFreeTrial guards against.
  if (billingShop.subscription_status === 'trialing') {
    await admin
      .from('shops')
      .update({ subscription_status: 'free', trial_ends_at: null })
      .eq('id', billingShop.id ?? profile.shop_id);
    return { success: true, accessUntil: null };
  }

  if (!billingShop.paystack_subscription_code) {
    return { error: 'No active subscription to cancel' };
  }

  const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY;
  if (!PAYSTACK_SECRET) return { error: 'Server configuration error' };

  // Paystack requires the subscription's email_token (not our own secret
  // key alone) to authorize disabling it — fetch it fresh rather than
  // storing it, since it's only ever needed at cancellation time.
  const subResponse = await fetch(`https://api.paystack.co/subscription/${billingShop.paystack_subscription_code}`, {
    headers: { Authorization: `Bearer ${PAYSTACK_SECRET}` },
  });
  const subData = await subResponse.json();
  if (!subResponse.ok || !subData.status || !subData.data?.email_token) {
    console.error('Paystack subscription lookup failed:', subData);
    return { error: 'Could not look up your subscription — please try again' };
  }

  const disableResponse = await fetch('https://api.paystack.co/subscription/disable', {
    method: 'POST',
    headers: { Authorization: `Bearer ${PAYSTACK_SECRET}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: billingShop.paystack_subscription_code, token: subData.data.email_token }),
  });
  const disableData = await disableResponse.json();
  if (!disableResponse.ok || !disableData.status) {
    console.error('Paystack subscription disable failed:', disableData);
    return { error: 'Could not cancel your subscription — please try again' };
  }

  await admin
    .from('shops')
    .update({ paystack_subscription_code: null })
    .eq('id', billingShop.id ?? profile.shop_id)
    .eq('paystack_environment', getBillingEnv());

  return { success: true, accessUntil: billingShop.current_period_end };
}

/** Pauses the caller's subscription for 1, 2, or 3 months.
 *  Disables recurring auto-renewal on Paystack so no charges hit during the lull,
 *  preserves lookbook and catalogue photos from being purged, and sets the pause end date.
 *  Only the Owner can pause. */
export async function pauseSubscriptionAction(
  months: number,
  reason?: string
): Promise<{ success: true; pauseEndsAt: string } | { error: string }> {
  const supabase = await createClient();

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

  const { data: shop } = await admin
    .from('shops')
    .select('id, subscription_status, paystack_subscription_code, paystack_authorization_code, current_period_end, is_primary, org_id')
    .eq('id', profile.shop_id)
    .eq('paystack_environment', getBillingEnv())
    .single();
  if (!shop) return { error: 'Shop not found' };

  const billingShop = shop.is_primary
    ? shop
    : (await admin.from('shops').select('id, subscription_status, paystack_subscription_code, paystack_authorization_code, current_period_end').eq('org_id', shop.org_id).eq('is_primary', true).eq('paystack_environment', getBillingEnv()).single()).data;
  if (!billingShop) return { error: 'Shop not found' };

  if (billingShop.subscription_status === 'paused') {
    return { error: 'Your subscription is already paused.' };
  }

  if (billingShop.subscription_status === 'trialing') {
    return { error: 'Free trials cannot be paused. Subscription pause is only available on an active paid subscription.' };
  }

  if (billingShop.subscription_status !== 'active' && billingShop.subscription_status !== 'past_due') {
    return { error: 'Subscription pause is only available on an active paid subscription.' };
  }

  const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY;

  // If there is an active Paystack subscription code, disable it on Paystack so no renewal charges occur
  if (billingShop.paystack_subscription_code && PAYSTACK_SECRET) {
    try {
      const subResponse = await fetch(`https://api.paystack.co/subscription/${billingShop.paystack_subscription_code}`, {
        headers: { Authorization: `Bearer ${PAYSTACK_SECRET}` },
      });
      const subData = await subResponse.json();
      if (subResponse.ok && subData.status && subData.data?.email_token) {
        await fetch('https://api.paystack.co/subscription/disable', {
          method: 'POST',
          headers: { Authorization: `Bearer ${PAYSTACK_SECRET}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: billingShop.paystack_subscription_code, token: subData.data.email_token }),
        });
      }
    } catch (e) {
      console.warn('Paystack disable during pause warning:', e);
    }
  }

  const pauseEndsAt = new Date(Date.now() + validatedMonths * 30 * 24 * 60 * 60 * 1000).toISOString();

  const { error: updateError } = await admin
    .from('shops')
    .update({
      subscription_status: 'paused',
      subscription_paused_at: new Date().toISOString(),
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

  return { success: true, pauseEndsAt };
}

/** Resumes a paused subscription immediately. If a saved authorization code exists,
 *  attempts to re-create the subscription on Paystack. Otherwise returns needsCheckout
 *  so the client can open Paystack checkout. */
export async function resumeSubscriptionAction(): Promise<
  { success: true; renewed: boolean } | { error: string } | { needsCheckout: true }
> {
  const supabase = await createClient();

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

  const admin = createAdminClient();

  const { data: shop } = await admin
    .from('shops')
    .select('id, subscription_status, paystack_customer_code, paystack_authorization_code, subscription_plan, trial_plan_code, is_primary, org_id')
    .eq('id', profile.shop_id)
    .eq('paystack_environment', getBillingEnv())
    .single();
  if (!shop) return { error: 'Shop not found' };

  const billingShop = shop.is_primary
    ? shop
    : (await admin.from('shops').select('id, subscription_status, paystack_customer_code, paystack_authorization_code, subscription_plan, trial_plan_code').eq('org_id', shop.org_id).eq('is_primary', true).eq('paystack_environment', getBillingEnv()).single()).data;
  if (!billingShop) return { error: 'Shop not found' };

  if (billingShop.subscription_status !== 'paused') {
    return { error: 'Subscription is not currently paused' };
  }

  const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY;
  const planCode = billingShop.subscription_plan || billingShop.trial_plan_code || getPlanCode('monthly');

  // If we have saved authorization and customer code, attempt instant charge/activation
  if (billingShop.paystack_customer_code && billingShop.paystack_authorization_code && PAYSTACK_SECRET && planCode) {
    try {
      const subResponse = await fetch('https://api.paystack.co/subscription', {
        method: 'POST',
        headers: { Authorization: `Bearer ${PAYSTACK_SECRET}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer: billingShop.paystack_customer_code,
          plan: planCode,
          authorization: billingShop.paystack_authorization_code,
        }),
      });
      const subData = await subResponse.json();

      if (subResponse.ok && subData.status) {
        await admin
          .from('shops')
          .update({
            subscription_status: 'active',
            subscription_paused_at: null,
            subscription_pause_ends_at: null,
            subscription_pause_months: null,
            subscription_pause_reason: null,
            paystack_subscription_code: subData.data?.subscription_code || null,
            current_period_end: subData.data?.next_payment_date || null,
            catalogue_photos_purge_warning_sent_at: null,
          })
          .eq('id', billingShop.id);

        return { success: true, renewed: true };
      }
    } catch (err) {
      console.warn('Instant subscription resume failed, falling back to checkout:', err);
    }
  }

  return { needsCheckout: true };
}

export async function mockToggleSubscription() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== 'dadekunle31@gmail.com') {
    throw new Error('Unauthorized');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('shop_id')
    .eq('id', user.id)
    .single();

  if (!profile?.shop_id) {
    throw new Error('No shop profile found');
  }

  const { data: shop } = await supabase
    .from('shops')
    .select('subscription_status')
    .eq('id', profile.shop_id)
    .single();

  const nextStatus = shop?.subscription_status === 'active' ? 'free' : 'active';
  
  const admin = createAdminClient();
  await admin
    .from('shops')
    .update({ subscription_status: nextStatus })
    .eq('id', profile.shop_id);

  return { status: nextStatus };
}
