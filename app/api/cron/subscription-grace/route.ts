import { NextResponse, type NextRequest } from 'next/server';
import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { createAtelierNotification } from '@/lib/notifications';
import { recordSubscriptionEvent } from '@/lib/subscriptionEvents';
import { validateCronEnvironment, getBillingEnv } from '@/lib/billing/environment';
import {
  getTierPricing,
  normalizePlanTier,
} from '@/lib/subscription';
import { refundTrialChargeOnce } from '@/lib/paystackRefund';
import {
  chargeSavedAuthorization,
  computeNextPeriodEnd,
  disablePaystackSubscription,
  findExistingPaystackSubscription,
  isValidPaystackPlanCode,
  schedulePaystackSubscription,
} from '@/lib/billing/paystackHelpers';
import {
  getConfiguredPlanCodeSafe,
  resumePausedSubscriptionCore,
} from '@/lib/billing/trialAndResume';

export const maxDuration = 60;

const DAY_MS = 24 * 60 * 60 * 1000;
const UPCOMING_RENEWAL_WINDOW_MS = 3 * DAY_MS;
const GRACE_PERIOD_MS = 3 * DAY_MS;
const STUCK_TRANSITION_MS = 15 * 60 * 1000;

export async function GET(request: NextRequest) {
  try {
    validateCronEnvironment();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Cron environment validation failed';
    console.error('Cron environment validation failed:', msg);
    return NextResponse.json({ error: msg }, { status: 403 });
  }

  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    console.error('CRON_SECRET is not configured');
    return NextResponse.json({ error: 'Cron secret not configured' }, { status: 500 });
  }

  const authHeader = request.headers.get('authorization');
  const expected = `Bearer ${cronSecret}`;
  const authBuf = Buffer.from(authHeader ?? '');
  const expectedBuf = Buffer.from(expected);
  const isAuthorized =
    authBuf.length === expectedBuf.length && crypto.timingSafeEqual(authBuf, expectedBuf);

  if (!isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createAdminClient();
  const now = new Date();
  const todayStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  ).toISOString();

  let remindedUpcoming = 0;
  let overdueRenewalsFlagged = 0;
  let remindedPastDue = 0;
  let remindedCanceled = 0;
  let demoted = 0;
  let demotedCanceled = 0;
  let trialsConverted = 0;
  let trialsFailed = 0;
  let trialsRecovered = 0;
  let refundsRecovered = 0;
  let stuckTransitionsRecovered = 0;

  const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY?.trim() || '';
  const billingEnv = getBillingEnv();
  const CONVERSION_ENABLED = process.env.SUBSCRIPTION_CONVERSION_ENABLED === 'true';
  // In live mode, also include legacy/migrated shops whose paystack_environment is NULL
  // so overdue subscriptions from an older Paystack account still enter 3-day grace and revert to Free.
  const envFilter =
    billingEnv === 'live'
      ? 'paystack_environment.eq.live,paystack_environment.is.null'
      : 'paystack_environment.eq.test';

  // 00. Watchdog: recover shops stuck in transitional states ('converting' or 'resuming')
  // for more than 15 minutes (e.g. serverless timeout or crash mid-transition).
  // Track recovered IDs so Section 7 does NOT immediately re-charge a shop in the same run.
  const watchdogRecoveredIds = new Set<string>();
  const stuckCutoffIso = new Date(now.getTime() - STUCK_TRANSITION_MS).toISOString();
  const { data: stuckShopsRaw } = await admin
    .from('shops')
    .select('id, subscription_status, status_transition_started_at, paystack_environment')
    .eq('is_primary', true)
    .in('subscription_status', ['converting', 'resuming'])
    .or(`status_transition_started_at.lte.${stuckCutoffIso},status_transition_started_at.is.null`);

  const stuckShops = (stuckShopsRaw || []).filter((s) =>
    billingEnv === 'live'
      ? s.paystack_environment === 'live' || s.paystack_environment === null
      : s.paystack_environment === 'test'
  );

  for (const shop of stuckShops || []) {
    try {
      if (shop.subscription_status === 'converting') {
        const { data: recovered } = await admin
          .from('shops')
          .update({
            subscription_status: 'past_due',
            grace_expires_at: new Date(now.getTime() + GRACE_PERIOD_MS).toISOString(),
            status_transition_started_at: null,
          })
          .eq('id', shop.id)
          .eq('subscription_status', 'converting')
          .select('id')
          .maybeSingle();
        if (recovered) {
          watchdogRecoveredIds.add(shop.id);
          await recordSubscriptionEvent(admin, {
            shopId: shop.id,
            eventType: 'stuck_converting_recovered',
            status: 'past_due',
          });
          stuckTransitionsRecovered++;
        }
      } else if (shop.subscription_status === 'resuming') {
        const { data: recovered } = await admin
          .from('shops')
          .update({
            subscription_status: 'paused',
            status_transition_started_at: null,
          })
          .eq('id', shop.id)
          .eq('subscription_status', 'resuming')
          .select('id')
          .maybeSingle();
        if (recovered) {
          watchdogRecoveredIds.add(shop.id);
          await recordSubscriptionEvent(admin, {
            shopId: shop.id,
            eventType: 'stuck_resuming_recovered',
            status: 'paused',
          });
          stuckTransitionsRecovered++;
        }
      }
    } catch (err) {
      console.error(`Watchdog recovery failed for shop ${shop.id}:`, err);
    }
  }

  // 0a. Recover any active trials whose ₦50 refund failed halfway
  const { data: failedRefundTrials } = await admin
    .from('shops')
    .select('id, trial_verification_reference')
    .eq('trial_refund_status', 'failed')
    .eq('paystack_environment', billingEnv)
    .not('trial_verification_reference', 'is', null);

  for (const shop of failedRefundTrials || []) {
    if (!shop.trial_verification_reference) continue;
    try {
      const res = await refundTrialChargeOnce(admin, shop.trial_verification_reference, shop.id);
      if (res.ok) refundsRecovered++;
    } catch (err) {
      console.error(`Refund recovery failed for shop ${shop.id}:`, err);
    }
  }

  // 0b. Recover any active trials (trial_ends_at > now) whose deferred subscription scheduling failed halfway.
  // Exclude trials explicitly canceled on Paystack (trial_canceled_at IS NOT NULL).
  const { data: unscheduledActiveTrials } = await admin
    .from('shops')
    .select('id, paystack_customer_code, paystack_authorization_code, trial_plan_code, trial_ends_at')
    .eq('subscription_status', 'trialing')
    .eq('paystack_environment', billingEnv)
    .is('paystack_subscription_code', null)
    .is('trial_canceled_at', null)
    .gt('trial_ends_at', now.toISOString());

  for (const shop of unscheduledActiveTrials || []) {
    if (
      !PAYSTACK_SECRET ||
      !shop.paystack_customer_code ||
      !shop.paystack_authorization_code ||
      !isValidPaystackPlanCode(shop.trial_plan_code) ||
      !shop.trial_ends_at
    ) {
      continue;
    }
    try {
      const sched = await schedulePaystackSubscription({
        customerCode: shop.paystack_customer_code,
        planCode: shop.trial_plan_code,
        authorizationCode: shop.paystack_authorization_code,
        startDateIso: shop.trial_ends_at,
        secretKey: PAYSTACK_SECRET,
      });
      if (sched.ok && sched.subscriptionCode) {
        await admin
          .from('shops')
          .update({
            paystack_subscription_code: sched.subscriptionCode,
            trial_subscription_scheduled_at: now.toISOString(),
          })
          .eq('id', shop.id);
        trialsRecovered++;
      }
    } catch (err) {
      console.error(`Trial reschedule failed for shop ${shop.id}:`, err);
    }
  }

  // 0c. Handle ended trials (trial_ends_at <= now)
  const { data: endingTrials, error: endingTrialsError } = await admin
    .from('shops')
    .select(
      'id, owner_id, business_mode, paystack_customer_code, paystack_authorization_code, paystack_subscription_code, trial_plan_code, trial_ends_at, trial_canceled_at'
    )
    .eq('is_primary', true)
    .eq('subscription_status', 'trialing')
    .or(envFilter)
    .lte('trial_ends_at', now.toISOString());

  if (endingTrialsError) {
    return NextResponse.json({ ok: false, error: endingTrialsError.message }, { status: 500 });
  }

  if (endingTrials && endingTrials.length > 0) {
    for (const shop of endingTrials) {
      try {
      // If the user explicitly canceled the trial on Paystack, revert to free without charging!
      if (shop.trial_canceled_at) {
        await admin
          .from('shops')
          .update({
            subscription_status: 'free',
            trial_ends_at: null,
            paystack_subscription_code: null,
            status_transition_started_at: null,
          })
          .eq('id', shop.id)
          .eq('subscription_status', 'trialing');
        demotedCanceled++;
        continue;
      }
      // NEVER create a second subscription if one is already scheduled on Paystack!
      if (shop.paystack_subscription_code) {
        // Give Paystack 24h after trial_ends_at for the scheduled debit webhook to arrive.
        // If still 'trialing' >24h after trial_ends_at, move to past_due with 3-day grace.
        const trialEndedMs = shop.trial_ends_at ? new Date(shop.trial_ends_at).getTime() : 0;
        if (now.getTime() - trialEndedMs > DAY_MS) {
          await admin
            .from('shops')
            .update({
              subscription_status: 'past_due',
              grace_expires_at: new Date(now.getTime() + GRACE_PERIOD_MS).toISOString(),
            })
            .eq('id', shop.id)
            .eq('subscription_status', 'trialing');
          await recordSubscriptionEvent(admin, {
            shopId: shop.id,
            eventType: 'trial_scheduled_debit_overdue',
            status: 'past_due',
          });
        }
        continue;
      }

      if (!CONVERSION_ENABLED) {
        console.log('SUBSCRIPTION_CONVERSION_ENABLED is false. Skipping legacy trial conversion.');
        continue;
      }

      // Legacy unscheduled trial: atomically claim 'converting' with watchdog timestamp
      const { data: claimed, error: claimError } = await admin
        .from('shops')
        .update({
          subscription_status: 'converting',
          status_transition_started_at: now.toISOString(),
        })
        .eq('id', shop.id)
        .eq('subscription_status', 'trialing')
        .or(envFilter)
        .select('id')
        .single();

      if (claimError || !claimed) {
        console.log(`Failed to claim trial conversion for shop ${shop.id} — skipping.`);
        continue;
      }

      if (
        !PAYSTACK_SECRET ||
        !shop.paystack_customer_code ||
        !shop.paystack_authorization_code ||
        !isValidPaystackPlanCode(shop.trial_plan_code)
      ) {
        console.error(`Trial ${shop.id} missing valid billing details at conversion — dropping to conversion_failed`);
        await admin
          .from('shops')
          .update({
            subscription_status: 'conversion_failed',
            trial_ends_at: null,
            status_transition_started_at: null,
          })
          .eq('id', shop.id);
        trialsFailed++;
        continue;
      }

      // Check Paystack first in case a subscription already exists for this customer+plan
      const existingSub = await findExistingPaystackSubscription(
        shop.paystack_customer_code,
        shop.trial_plan_code,
        PAYSTACK_SECRET
      );
      if (existingSub?.subscription_code) {
        await admin
          .from('shops')
          .update({
            subscription_status: 'trialing',
            paystack_subscription_code: existingSub.subscription_code,
            trial_subscription_scheduled_at: now.toISOString(),
            status_transition_started_at: null,
          })
          .eq('id', shop.id);
        trialsRecovered++;
        continue;
      }

      // Resolve owner email to charge the first billing period immediately
      let ownerEmail: string | null = null;
      if (shop.owner_id) {
        const { data: ownerProfile } = await admin
          .from('profiles')
          .select('email')
          .eq('id', shop.owner_id)
          .maybeSingle();
        ownerEmail = ownerProfile?.email || null;
      }

      if (!ownerEmail) {
        await admin
          .from('shops')
          .update({
            subscription_status: 'conversion_failed',
            status_transition_started_at: null,
          })
          .eq('id', shop.id);
        trialsFailed++;
        continue;
      }

      const businessMode = normalizePlanTier(shop.business_mode);
      const yearlyCode = getConfiguredPlanCodeSafe('yearly', businessMode);
      const interval: 'monthly' | 'yearly' =
        yearlyCode && shop.trial_plan_code === yearlyCode ? 'yearly' : 'monthly';
      const pricing = getTierPricing(businessMode, interval);

      const chargeRef = `trial_conv_${shop.id.replace(/-/g, '')}_${now.toISOString().slice(0, 10).replace(/-/g, '')}`;
      const chargeRes = await chargeSavedAuthorization({
        email: ownerEmail,
        amountKobo: pricing.amountKobo,
        authorizationCode: shop.paystack_authorization_code,
        reference: chargeRef,
        expectedShopId: shop.id,
        metadata: {
          shop_id: shop.id,
          plan_code: shop.trial_plan_code,
          interval,
          business_mode: businessMode,
          trial_conversion: true,
        },
        secretKey: PAYSTACK_SECRET,
      });

      if (!chargeRes.ok) {
        await admin
          .from('shops')
          .update({
            subscription_status: 'past_due',
            grace_expires_at: new Date(now.getTime() + GRACE_PERIOD_MS).toISOString(),
            status_transition_started_at: null,
          })
          .eq('id', shop.id);
        await recordSubscriptionEvent(admin, {
          shopId: shop.id,
          eventType: 'trial_conversion_failed',
          status: 'past_due',
        });
        await createAtelierNotification({
          shopId: shop.id,
          category: 'system',
          tone: 'alert',
          badgeIcon: 'credit_card_off',
          badgeBg: '#FEE2E2',
          badgeColor: '#DC2626',
          title: 'Free trial ended',
          subtitle:
            "Your trial ended and we couldn't charge your card. Please update your payment method within 3 days to keep Pro.",
          actionLabel: 'Update Payment',
          actionHref: '/settings/billing',
        });
        trialsFailed++;
        continue;
      }

      const nextPeriodEnd = computeNextPeriodEnd(now, interval);
      const sched = await schedulePaystackSubscription({
        customerCode: shop.paystack_customer_code,
        planCode: shop.trial_plan_code,
        authorizationCode: shop.paystack_authorization_code,
        startDateIso: nextPeriodEnd,
        secretKey: PAYSTACK_SECRET,
      });

      await admin
        .from('shops')
        .update({
          paystack_subscription_code: sched.ok ? sched.subscriptionCode : null,
          subscription_plan: shop.trial_plan_code,
          subscription_status: 'active',
          current_period_end: nextPeriodEnd,
          trial_ends_at: null,
          grace_expires_at: null,
          status_transition_started_at: null,
        })
        .eq('id', shop.id);

      await recordSubscriptionEvent(admin, {
        shopId: shop.id,
        eventType: 'trial_converted',
        status: 'active',
        amountKobo: pricing.amountKobo,
      });
      await createAtelierNotification({
        shopId: shop.id,
        category: 'system',
        tone: 'info',
        badgeIcon: 'verified',
        badgeBg: '#D1FAE5',
        badgeColor: '#059669',
        title: "Trial ended — you're on Premium",
        subtitle:
          'Your free trial ended and your card was charged for your first Premium billing period.',
        actionLabel: 'View Plan',
        actionHref: '/settings/billing',
      });
      trialsConverted++;
      } catch (err) {
        console.error(`Trial end handling failed for shop ${shop.id}:`, err);
      }
    }
  }

  // 1. Upcoming renewal reminder
  const { data: renewingSoon } = await admin
    .from('shops')
    .select('id, current_period_end, last_billing_reminder_sent_at')
    .eq('subscription_status', 'active')
    .eq('paystack_environment', billingEnv)
    .not('paystack_subscription_code', 'is', null)
    .not('current_period_end', 'is', null)
    .lte('current_period_end', new Date(now.getTime() + UPCOMING_RENEWAL_WINDOW_MS).toISOString())
    .gt('current_period_end', now.toISOString());

  for (const shop of renewingSoon || []) {
    if (shop.last_billing_reminder_sent_at && shop.last_billing_reminder_sent_at >= todayStart) continue;
    await createAtelierNotification({
      shopId: shop.id,
      category: 'system',
      tone: 'warning',
      badgeIcon: 'schedule',
      badgeBg: '#FEF3C7',
      badgeColor: '#D97706',
      title: 'Subscription renewing soon',
      subtitle: 'Your MyStitchBook subscription renews in the next few days. Make sure your card on file is up to date.',
      actionLabel: 'View Settings',
      actionHref: '/settings/billing',
    });
    await admin.from('shops').update({ last_billing_reminder_sent_at: now.toISOString() }).eq('id', shop.id);
    remindedUpcoming++;
  }

  // 1b. Overdue active renewals (current_period_end > 24h in the past without a renewal charge)
  // Catches missed Paystack webhooks or subscriptions left behind on a previous Paystack account:
  // moves them to past_due with a 3-day grace banner, after which Section 3 reverts them to Free.
  const overdueCutoffIso = new Date(now.getTime() - DAY_MS).toISOString();
  const { data: overdueActive } = await admin
    .from('shops')
    .select('id')
    .eq('subscription_status', 'active')
    .or(envFilter)
    .not('paystack_subscription_code', 'is', null)
    .not('current_period_end', 'is', null)
    .lte('current_period_end', overdueCutoffIso);

  for (const shop of overdueActive || []) {
    try {
      const graceEndIso = new Date(now.getTime() + GRACE_PERIOD_MS).toISOString();
      const { data: updated } = await admin
        .from('shops')
        .update({
          subscription_status: 'past_due',
          grace_expires_at: graceEndIso,
          last_billing_reminder_sent_at: now.toISOString(),
        })
        .eq('id', shop.id)
        .eq('subscription_status', 'active')
        .select('id')
        .maybeSingle();

      if (!updated) continue;

      await recordSubscriptionEvent(admin, {
        shopId: shop.id,
        eventType: 'renewal_payment_overdue',
        status: 'past_due',
      });
      await createAtelierNotification({
        shopId: shop.id,
        category: 'system',
        tone: 'alert',
        badgeIcon: 'credit_card_off',
        badgeBg: '#FEE2E2',
        badgeColor: '#DC2626',
        title: 'Payment failed',
        subtitle:
          "We couldn't renew your subscription. You have 3 days left before your plan reverts to Free.",
        actionLabel: 'Update Payment',
        actionHref: '/settings/billing',
      });
      overdueRenewalsFlagged++;
    } catch (err) {
      console.error(`Overdue renewal flagging failed for shop ${shop.id}:`, err);
    }
  }

  // 2. Past-due reminder
  const { data: pastDue } = await admin
    .from('shops')
    .select('id, grace_expires_at, last_billing_reminder_sent_at')
    .eq('subscription_status', 'past_due')
    .or(envFilter)
    .not('grace_expires_at', 'is', null)
    .gt('grace_expires_at', now.toISOString());

  for (const shop of pastDue || []) {
    if (shop.last_billing_reminder_sent_at && shop.last_billing_reminder_sent_at >= todayStart) continue;
    try {
      const daysLeft = Math.max(1, Math.ceil((new Date(shop.grace_expires_at).getTime() - now.getTime()) / DAY_MS));
      await createAtelierNotification({
        shopId: shop.id,
        category: 'system',
        tone: 'alert',
        badgeIcon: 'credit_card_off',
        badgeBg: '#FEE2E2',
        badgeColor: '#DC2626',
        title: 'Payment failed',
        subtitle: `We couldn't renew your subscription. You have ${daysLeft} day${daysLeft === 1 ? '' : 's'} left before your plan reverts to Free.`,
        actionLabel: 'Update Payment',
        actionHref: '/settings/billing',
      });
      await admin.from('shops').update({ last_billing_reminder_sent_at: now.toISOString() }).eq('id', shop.id);
      remindedPastDue++;
    } catch (err) {
      console.error(`Past-due reminder failed for shop ${shop.id}:`, err);
    }
  }

  // 3. Grace expired (or missing grace_expires_at on past_due) -> free
  // Guarded with .eq('subscription_status', 'past_due') to prevent TOCTOU clobbering newly-paid shops.
  const { data: expiredRaw } = await admin
    .from('shops')
    .select('id, paystack_subscription_code, grace_expires_at, paystack_environment')
    .eq('is_primary', true)
    .eq('subscription_status', 'past_due')
    .or(`grace_expires_at.lte.${now.toISOString()},grace_expires_at.is.null`);

  const expired = (expiredRaw || []).filter((s) =>
    billingEnv === 'live'
      ? s.paystack_environment === 'live' || s.paystack_environment === null
      : s.paystack_environment === 'test'
  );

  if (expired.length > 0) {
    for (const shop of expired) {
      try {
        if (shop.paystack_subscription_code && PAYSTACK_SECRET) {
          await disablePaystackSubscription(shop.paystack_subscription_code, PAYSTACK_SECRET).catch(() => undefined);
        }
        const { data: demotedRow } = await admin
          .from('shops')
          .update({
            subscription_status: 'free',
            grace_expires_at: null,
            paystack_subscription_code: null,
          })
          .eq('id', shop.id)
          .eq('subscription_status', 'past_due')
          .select('id')
          .maybeSingle();

        if (!demotedRow) continue;
        demoted++;

        await createAtelierNotification({
          shopId: shop.id,
          category: 'system',
          tone: 'alert',
          badgeIcon: 'lock',
          badgeBg: '#FEE2E2',
          badgeColor: '#DC2626',
          title: 'Reverted to Free plan',
          subtitle: 'Your grace period ended without a successful payment, so your account is now on the Free plan.',
          actionLabel: 'Resubscribe',
          actionHref: '/settings/billing',
        });
      } catch (err) {
        console.error(`Grace-expired demotion failed for shop ${shop.id}:`, err);
      }
    }
  }

  // 4. Canceled, period ending soon reminder
  const { data: canceledSoon } = await admin
    .from('shops')
    .select('id, current_period_end, last_billing_reminder_sent_at')
    .eq('subscription_status', 'active')
    .eq('paystack_environment', billingEnv)
    .is('paystack_subscription_code', null)
    .not('current_period_end', 'is', null)
    .lte('current_period_end', new Date(now.getTime() + UPCOMING_RENEWAL_WINDOW_MS).toISOString())
    .gt('current_period_end', now.toISOString());

  for (const shop of canceledSoon || []) {
    if (shop.last_billing_reminder_sent_at && shop.last_billing_reminder_sent_at >= todayStart) continue;
    await createAtelierNotification({
      shopId: shop.id,
      category: 'system',
      tone: 'warning',
      badgeIcon: 'schedule',
      badgeBg: '#FEF3C7',
      badgeColor: '#D97706',
      title: 'Premium ending soon',
      subtitle: 'Your canceled subscription keeps Premium until your current billing period ends in the next few days.',
      actionLabel: 'View Settings',
      actionHref: '/settings/billing',
    });
    await admin.from('shops').update({ last_billing_reminder_sent_at: now.toISOString() }).eq('id', shop.id);
    remindedCanceled++;
  }

  // 5. Canceled expired -> free (guarded to avoid clobbering shops that just resubscribed)
  const { data: canceledExpired } = await admin
    .from('shops')
    .select('id')
    .eq('is_primary', true)
    .eq('subscription_status', 'active')
    .or(envFilter)
    .is('paystack_subscription_code', null)
    .not('current_period_end', 'is', null)
    .lte('current_period_end', now.toISOString());

  if (canceledExpired && canceledExpired.length > 0) {
    const { data: demotedRows } = await admin
      .from('shops')
      .update({ subscription_status: 'free' })
      .in('id', canceledExpired.map((s) => s.id))
      .eq('subscription_status', 'active')
      .is('paystack_subscription_code', null)
      .lte('current_period_end', now.toISOString())
      .select('id');

    const actuallyDemoted = demotedRows || [];
    demotedCanceled += actuallyDemoted.length;
    await Promise.all(
      actuallyDemoted.map((shop) =>
        createAtelierNotification({
          shopId: shop.id,
          category: 'system',
          tone: 'alert',
          badgeIcon: 'lock',
          badgeBg: '#FEE2E2',
          badgeColor: '#DC2626',
          title: 'Reverted to Free plan',
          subtitle: "Your canceled subscription's billing period has ended.",
          actionLabel: 'Resubscribe',
          actionHref: '/settings/billing',
        })
      )
    );
  }

  // 6. Paused subscriptions expiring soon reminder (7 days window)
  let remindedPaused = 0;
  let pausedResumed = 0;
  let pausedFailed = 0;
  const SEVEN_DAYS_MS = 7 * DAY_MS;

  const { data: pausedExpiringSoon } = await admin
    .from('shops')
    .select('id, subscription_pause_ends_at, last_billing_reminder_sent_at')
    .eq('subscription_status', 'paused')
    .eq('paystack_environment', billingEnv)
    .not('subscription_pause_ends_at', 'is', null)
    .lte('subscription_pause_ends_at', new Date(now.getTime() + SEVEN_DAYS_MS).toISOString())
    .gt('subscription_pause_ends_at', now.toISOString());

  for (const shop of pausedExpiringSoon || []) {
    if (shop.last_billing_reminder_sent_at && shop.last_billing_reminder_sent_at >= todayStart) continue;
    const daysLeft = Math.max(
      1,
      Math.ceil((new Date(shop.subscription_pause_ends_at).getTime() - now.getTime()) / DAY_MS)
    );
    await createAtelierNotification({
      shopId: shop.id,
      category: 'system',
      tone: 'warning',
      badgeIcon: 'pause_circle',
      badgeBg: '#FEF3C7',
      badgeColor: '#D97706',
      title: 'Subscription pause ends soon',
      subtitle: `Your workshop pause ends in ${daysLeft} day(s). Your subscription will resume to preserve your active catalogues.`,
      actionLabel: 'Billing Settings',
      actionHref: '/settings/billing',
    });
    await admin.from('shops').update({ last_billing_reminder_sent_at: now.toISOString() }).eq('id', shop.id);
    remindedPaused++;
  }

  // 7. Paused subscriptions reached subscription_pause_ends_at -> race-safe auto-resume or drop to free
  const { data: pausedEnded } = await admin
    .from('shops')
    .select('id, owner_id')
    .eq('is_primary', true)
    .eq('subscription_status', 'paused')
    .or(envFilter)
    .not('subscription_pause_ends_at', 'is', null)
    .lte('subscription_pause_ends_at', now.toISOString());

  for (const shop of pausedEnded || []) {
    if (watchdogRecoveredIds.has(shop.id)) continue;
    try {
      let ownerEmail: string | null = null;
      if (shop.owner_id) {
        const { data: ownerProfile } = await admin
          .from('profiles')
          .select('email')
          .eq('id', shop.owner_id)
          .maybeSingle();
        ownerEmail = ownerProfile?.email || null;
      }

      const res = PAYSTACK_SECRET
        ? await resumePausedSubscriptionCore({
            admin,
            billingShopId: shop.id,
            ownerEmail,
            secretKey: PAYSTACK_SECRET,
            mode: billingEnv,
            source: 'cron',
          })
        : { ok: false as const, error: 'Missing PAYSTACK_SECRET_KEY' };

      if (res.ok) {
        await createAtelierNotification({
          shopId: shop.id,
          category: 'system',
          tone: 'info',
          badgeIcon: 'check_circle',
          badgeBg: '#D1FAE5',
          badgeColor: '#059669',
          title: 'Welcome back! Subscription resumed',
          subtitle:
            'Your workshop pause has completed. Your catalogues and premium features are fully active.',
          actionLabel: 'Open Dashboard',
          actionHref: '/dashboard',
        });
        pausedResumed++;
      } else if (!res.alreadyResuming) {
        await admin
          .from('shops')
          .update({
            subscription_status: 'free',
            subscription_paused_at: null,
            subscription_pause_ends_at: null,
            subscription_pause_months: null,
            subscription_pause_reason: null,
            status_transition_started_at: null,
            catalogue_photos_purge_warning_sent_at: now.toISOString(),
          })
          .eq('id', shop.id);

        await createAtelierNotification({
          shopId: shop.id,
          category: 'system',
          tone: 'alert',
          badgeIcon: 'warning',
          badgeBg: '#FEE2E2',
          badgeColor: '#DC2626',
          title: 'Pause ended — 14-day catalogue grace',
          subtitle:
            "Your pause ended and we couldn't renew your plan. You have 14 days of safe storage before catalogue photos are archived from the server.",
          actionLabel: 'Renew Plan',
          actionHref: '/settings/billing',
        });
        pausedFailed++;
      }
    } catch (err) {
      console.error(`Paused auto-resume failed for shop ${shop.id}:`, err);
    }
  }

  return NextResponse.json({
    ok: true,
    stuckTransitionsRecovered,
    trialsConverted,
    trialsFailed,
    trialsRecovered,
    refundsRecovered,
    remindedUpcoming,
    overdueRenewalsFlagged,
    remindedPastDue,
    remindedCanceled,
    remindedPaused,
    pausedResumed,
    pausedFailed,
    demoted,
    demotedCanceled,
  });
}
