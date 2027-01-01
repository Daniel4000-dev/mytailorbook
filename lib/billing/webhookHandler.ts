import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { createAtelierNotification } from '@/lib/notifications';
import { recordSubscriptionEvent } from '@/lib/subscriptionEvents';
import {
  encodeSubscriptionPlan,
  extractPaystackPlanCode,
  inferIntervalFromAmountKobo,
  isBusinessPlanIdentifier,
  isDowngradeToProScheduled,
  normalizePlanTier,
  type PaidTierLevel,
} from '@/lib/subscription';
import { validateWebhookEnvironment } from '@/lib/billing/environment';
import {
  computeNextPeriodEnd,
  disablePaystackSubscription,
  isValidPaystackPlanCode,
} from '@/lib/billing/paystackHelpers';
import { activateTrialFromVerifiedTransaction } from '@/lib/billing/trialAndResume';

const GRACE_PERIOD_MS = 3 * 24 * 60 * 60 * 1000;

export async function handlePaystackWebhook(req: Request, mode: 'live' | 'test') {
  try {
    validateWebhookEnvironment(mode);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Environment validation failed';
    console.error('Webhook environment validation failed:', msg);
    return NextResponse.json({ error: msg }, { status: 403 });
  }

  const secret = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secret) return NextResponse.json({ error: 'Missing secret' }, { status: 500 });

  const rawBody = await req.text();
  const signature = req.headers.get('x-paystack-signature');

  const expectedHash = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  const signatureBuf = signature ? Buffer.from(signature, 'hex') : null;
  const isValid =
    signatureBuf !== null &&
    signatureBuf.length === expectedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, signatureBuf);

  if (!isValid) return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });

  const event = JSON.parse(rawBody);
  const supabaseAdmin = createAdminClient();

  const bodyHash = crypto.createHash('sha256').update(rawBody).digest('hex');
  const { error: dedupeError } = await supabaseAdmin
    .from('payment_webhook_events')
    .insert({ body_hash: bodyHash, event_type: event.event });

  if (dedupeError) {
    if (dedupeError.code === '23505') return NextResponse.json({ received: true, duplicate: true });
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 500 });
  }

  const findShopForCustomer = async (customerCode?: string | null) => {
    if (!customerCode) return null;
    const { data: primary } = await supabaseAdmin
      .from('shops')
      .select(
        'id, org_id, business_mode, subscription_status, subscription_plan, trial_plan_code, current_period_end, grace_expires_at, paystack_subscription_code, paystack_environment'
      )
      .eq('paystack_customer_code', customerCode)
      .eq('paystack_environment', mode)
      .eq('is_primary', true)
      .maybeSingle();
    if (primary) return primary;

    const { data: fallback } = await supabaseAdmin
      .from('shops')
      .select(
        'id, org_id, business_mode, subscription_status, subscription_plan, trial_plan_code, current_period_end, grace_expires_at, paystack_subscription_code, paystack_environment'
      )
      .eq('paystack_customer_code', customerCode)
      .eq('paystack_environment', mode)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    return fallback;
  };

  let claimedRefKey: string | null = null;
  try {
    switch (event.event) {
      case 'charge.success': {
        const { customer, metadata, amount, currency, authorization, reference, plan, paid_at } = event.data;
        let targetShop = null;

        if (metadata?.shop_id) {
          const { data } = await supabaseAdmin
            .from('shops')
            .select(
              'id, org_id, business_mode, subscription_status, subscription_plan, trial_plan_code, current_period_end, paystack_subscription_code, paystack_environment'
            )
            .eq('id', metadata.shop_id)
            .maybeSingle();
          targetShop = data;
        }
        if (!targetShop && customer?.customer_code) {
          targetShop = await findShopForCustomer(customer.customer_code);
        }
        if (!targetShop) break;

        if (targetShop.paystack_environment && targetShop.paystack_environment !== mode) {
          throw new Error('Environment mismatch on charge.success');
        }

        const businessMode = normalizePlanTier(targetShop.business_mode);

        // 1. Trial verification charge (₦50 / 5,000 kobo)
        if (metadata?.trial) {
          if (reference) {
            const refKey = `paystack_ref:${reference}`;
            const { error: refDedupeErr } = await supabaseAdmin
              .from('payment_webhook_events')
              .insert({ body_hash: refKey, event_type: 'charge.success.trial.ref' });
            if (refDedupeErr?.code === '23505') {
              break;
            }
            if (!refDedupeErr) {
              claimedRefKey = refKey;
            }
          }

          try {
            await activateTrialFromVerifiedTransaction({
              admin: supabaseAdmin,
              shopIdsToUpdate: [targetShop.id],
              primaryShopId: targetShop.id,
              reference,
              amountKobo: Number(amount || 0),
              currency: String(currency || 'NGN'),
              customerCode: customer?.customer_code || null,
              customerEmail: customer?.email || null,
              authorization,
              trialPlanCode: metadata.trial_plan_code || null,
              interval: metadata.interval === 'yearly' ? 'yearly' : 'monthly',
              businessMode,
              mode,
            });
          } catch (trialErr) {
            const msg = trialErr instanceof Error ? trialErr.message : '';
            // Permanent business rejections (already used trial, non-reusable card)
            // should NOT trigger a 24h Paystack 500 retry storm.
            if (
              msg.includes('already used its 30-day free trial') ||
              msg.includes('does not support recurring billing')
            ) {
              console.warn(`Permanent trial rejection for shop ${targetShop.id}: ${msg}`);
              break;
            }
            throw trialErr;
          }

          await recordSubscriptionEvent(supabaseAdmin, {
            shopId: targetShop.id,
            eventType: 'trial_started',
            status: 'trialing',
            amountKobo: Number(amount || 0),
          });
          break;
        }

        // 2. Paid subscription charge (checkout, first trial-end debit, renewal, or grace recovery)
        // Unified reference dedupe key shared with confirmSubscriptionPayment so neither
        // duplicate webhooks nor client replay can extend a subscription twice.
        if (reference) {
          const refKey = `paystack_ref:${reference}`;
          const { error: refDedupeErr } = await supabaseAdmin
            .from('payment_webhook_events')
            .insert({ body_hash: refKey, event_type: 'charge.success.ref' });
          if (refDedupeErr?.code === '23505') {
            break;
          }
          if (!refDedupeErr) {
            claimedRefKey = refKey;
          }
        }

        if (String(currency || '').toUpperCase() !== 'NGN') {
          console.warn(`Ignoring charge.success with non-NGN currency (${currency}) for shop ${targetShop.id}`);
          break;
        }

        const amountKobo = Number(amount || 0);
        const metaInterval =
          metadata?.interval === 'yearly'
            ? 'yearly'
            : metadata?.interval === 'monthly'
              ? 'monthly'
              : undefined;
        const wasBusiness = isBusinessPlanIdentifier(targetShop.subscription_plan);
        let resolvedTierLevel: PaidTierLevel =
          metadata?.tier_level === 'business' || wasBusiness
            ? 'business'
            : 'pro';
        let matchedInterval = inferIntervalFromAmountKobo(
          businessMode,
          amountKobo,
          metaInterval,
          resolvedTierLevel
        );
        if (!matchedInterval && businessMode === 'bespoke') {
          const fallbackTier: PaidTierLevel = resolvedTierLevel === 'business' ? 'pro' : 'business';
          const fallbackMatch = inferIntervalFromAmountKobo(
            businessMode,
            amountKobo,
            metaInterval,
            fallbackTier
          );
          if (fallbackMatch) {
            matchedInterval = fallbackMatch;
            resolvedTierLevel = fallbackTier;
          }
        }
        if (!matchedInterval) {
          console.warn(
            `Ignoring charge.success with unexpected amount ${amountKobo} kobo for ${businessMode} shop ${targetShop.id}`
          );
          break;
        }

        const rawIncomingPlan =
          (typeof plan === 'string' ? plan : plan?.plan_code) ||
          metadata?.plan_code ||
          targetShop.subscription_plan ||
          targetShop.trial_plan_code ||
          null;
        const incomingPlanCode = extractPaystackPlanCode(rawIncomingPlan);

        if (!isValidPaystackPlanCode(incomingPlanCode) && !targetShop.paystack_subscription_code) {
          console.warn(`Ignoring charge.success without valid plan or subscription for shop ${targetShop.id}`);
          break;
        }

        const paidAtDate = paid_at ? new Date(paid_at) : new Date();
        const candidatePeriodEnd = computeNextPeriodEnd(paidAtDate, matchedInterval);
        const existingPeriodEndMs = targetShop.current_period_end
          ? new Date(targetShop.current_period_end).getTime()
          : 0;
        const candidateEndMs = new Date(candidatePeriodEnd).getTime();
        // Monotonic advancement: out-of-order older webhook never moves current_period_end backward
        const nextPeriodEnd =
          existingPeriodEndMs > candidateEndMs ? targetShop.current_period_end : candidatePeriodEnd;

        const authorizationCode =
          authorization?.authorization_code && (mode === 'test' || authorization?.reusable)
            ? (authorization.authorization_code as string)
            : undefined;

        const { error: activateErr } = await supabaseAdmin
          .from('shops')
          .update({
            paystack_customer_code: customer?.customer_code || undefined,
            ...(authorizationCode ? { paystack_authorization_code: authorizationCode } : {}),
            ...(isValidPaystackPlanCode(incomingPlanCode)
              ? { subscription_plan: encodeSubscriptionPlan(incomingPlanCode, resolvedTierLevel) }
              : {}),
            subscription_status: 'active',
            current_period_end: nextPeriodEnd,
            trial_ends_at: null,
            trial_canceled_at: null,
            grace_expires_at: null,
            subscription_paused_at: null,
            subscription_pause_ends_at: null,
            subscription_pause_months: null,
            subscription_pause_reason: null,
            catalogue_photos_purge_warning_sent_at: null,
            status_transition_started_at: null,
            paystack_environment: mode,
          })
          .eq('id', targetShop.id);

        if (activateErr) {
          throw new Error(`charge.success shop activation failed: ${activateErr.message}`);
        }

        // When a scheduled Business -> Pro downgrade renews on Pro, revert
        // Business-only management roles to standard Workshop Staff access.
        if (wasBusiness && resolvedTierLevel === 'pro' && targetShop.org_id) {
          await supabaseAdmin
            .from('profiles')
            .update({ role: 'Staff' })
            .eq('org_id', targetShop.org_id)
            .in('role', ['BranchManager', 'Accountant']);
        }

        await recordSubscriptionEvent(supabaseAdmin, {
          shopId: targetShop.id,
          eventType: event.event,
          status: 'active',
          amountKobo,
        });
        break;
      }

      case 'subscription.create': {
        // Treat subscription.create as confirmation that a subscription is scheduled.
        // Do NOT flip a 'trialing' shop to 'active' until the first verified paid charge clears.
        const { customer, subscription_code, plan, next_payment_date } = event.data;
        const targetShop = await findShopForCustomer(customer?.customer_code);
        if (!targetShop) break;

        const incomingPlanCode = typeof plan === 'string' ? plan : plan?.plan_code || null;
        const downgradePending = isDowngradeToProScheduled(targetShop.subscription_plan);
        const existingTierLevel: PaidTierLevel = isBusinessPlanIdentifier(targetShop.subscription_plan)
          ? 'business'
          : 'pro';
        const encodedIncomingPlan = isValidPaystackPlanCode(incomingPlanCode)
          ? downgradePending
            ? `business:${incomingPlanCode}:to_pro`
            : encodeSubscriptionPlan(incomingPlanCode, existingTierLevel)
          : null;

        if (targetShop.subscription_status === 'trialing') {
          await supabaseAdmin
            .from('shops')
            .update({
              paystack_subscription_code: subscription_code,
              ...(encodedIncomingPlan
                ? { subscription_plan: encodedIncomingPlan, trial_plan_code: incomingPlanCode }
                : {}),
            })
            .eq('id', targetShop.id);
          await supabaseAdmin
            .from('shops')
            .update({ trial_subscription_scheduled_at: new Date().toISOString() })
            .eq('id', targetShop.id);

          await recordSubscriptionEvent(supabaseAdmin, {
            shopId: targetShop.id,
            eventType: event.event,
            status: 'trialing',
          });
          break;
        }

        if (targetShop.subscription_status === 'active') {
          if (
            targetShop.paystack_subscription_code &&
            subscription_code &&
            targetShop.paystack_subscription_code !== subscription_code
          ) {
            const disableOld = await disablePaystackSubscription(
              targetShop.paystack_subscription_code,
              secret
            );
            if (!disableOld.ok) {
              console.error(
                `Failed to disable superseded Paystack subscription ${targetShop.paystack_subscription_code} on subscription.create:`,
                disableOld.error
              );
            }
          }

          const existingMs = targetShop.current_period_end
            ? new Date(targetShop.current_period_end).getTime()
            : 0;
          const nextMs = next_payment_date ? new Date(next_payment_date).getTime() : 0;
          const updatedPeriodEnd =
            nextMs > existingMs ? next_payment_date : targetShop.current_period_end;

          await supabaseAdmin
            .from('shops')
            .update({
              paystack_subscription_code: subscription_code,
              ...(encodedIncomingPlan ? { subscription_plan: encodedIncomingPlan } : {}),
              ...(updatedPeriodEnd ? { current_period_end: updatedPeriodEnd } : {}),
              grace_expires_at: null,
            })
            .eq('id', targetShop.id);

          await recordSubscriptionEvent(supabaseAdmin, {
            shopId: targetShop.id,
            eventType: event.event,
            status: 'active',
          });
          break;
        }

        // Never re-attach a stale subscription_code onto a paused shop
        if (targetShop.subscription_status === 'paused') {
          break;
        }

        // For non-active / non-trialing shops, record subscription_code without granting unpaid access
        await supabaseAdmin
          .from('shops')
          .update({
            paystack_subscription_code: subscription_code,
            ...(encodedIncomingPlan ? { subscription_plan: encodedIncomingPlan } : {}),
          })
          .eq('id', targetShop.id);

        await recordSubscriptionEvent(supabaseAdmin, {
          shopId: targetShop.id,
          eventType: event.event,
          status: targetShop.subscription_status || 'free',
        });
        break;
      }

      case 'subscription.disable':
      case 'subscription.not_renew': {
        const { customer, subscription_code } = event.data;
        const targetShop = await findShopForCustomer(customer?.customer_code);
        if (!targetShop) break;

        // Late-event guard: ignore disable/not_renew for an old subscription code
        if (
          targetShop.paystack_subscription_code &&
          subscription_code &&
          targetShop.paystack_subscription_code !== subscription_code
        ) {
          break;
        }

        if (targetShop.subscription_status === 'paused') {
          await recordSubscriptionEvent(supabaseAdmin, {
            shopId: targetShop.id,
            eventType: event.event,
            status: 'paused',
          });
          break;
        }

        // Preserve paid Pro access through current_period_end!
        // Only clear paystack_subscription_code; subscription-grace cron reverts to 'free'
        // once current_period_end passes.
        const hasRemainingPaidPeriod = Boolean(
          targetShop.subscription_status === 'active' &&
          targetShop.current_period_end &&
          new Date(targetShop.current_period_end).getTime() > Date.now()
        );

        if (hasRemainingPaidPeriod) {
          await supabaseAdmin
            .from('shops')
            .update({ paystack_subscription_code: null })
            .eq('id', targetShop.id);

          await recordSubscriptionEvent(supabaseAdmin, {
            shopId: targetShop.id,
            eventType: event.event,
            status: 'active',
          });
          break;
        }

        if (targetShop.subscription_status === 'trialing') {
          await supabaseAdmin
            .from('shops')
            .update({
              paystack_subscription_code: null,
              trial_subscription_scheduled_at: null,
              trial_canceled_at: new Date().toISOString(),
            })
            .eq('id', targetShop.id);

          await recordSubscriptionEvent(supabaseAdmin, {
            shopId: targetShop.id,
            eventType: event.event,
            status: 'trialing',
          });
          break;
        }

        await supabaseAdmin
          .from('shops')
          .update({
            subscription_status: 'canceled',
            paystack_subscription_code: null,
            grace_expires_at: null,
          })
          .eq('id', targetShop.id);

        await recordSubscriptionEvent(supabaseAdmin, {
          shopId: targetShop.id,
          eventType: event.event,
          status: 'canceled',
        });
        break;
      }

      case 'invoice.payment_failed': {
        const { customer, subscription, subscription_code } = event.data;
        const targetShop = await findShopForCustomer(customer?.customer_code);
        if (!targetShop) break;

        const incomingSubCode = subscription?.subscription_code || subscription_code || null;
        // Ignore late payment_failed events for old subscriptions or paused/free/canceled shops
        if (
          targetShop.paystack_subscription_code &&
          incomingSubCode &&
          targetShop.paystack_subscription_code !== incomingSubCode
        ) {
          break;
        }
        if (
          targetShop.subscription_status === 'paused' ||
          targetShop.subscription_status === 'free' ||
          targetShop.subscription_status === 'canceled'
        ) {
          break;
        }

        const alreadyPastDueWithGrace =
          targetShop.subscription_status === 'past_due' && Boolean(targetShop.grace_expires_at);

        // Preserve the original 3-day grace deadline across Paystack retry attempts
        // so repeated insufficient-balance retries cannot reset the countdown indefinitely.
        if (!alreadyPastDueWithGrace) {
          await supabaseAdmin
            .from('shops')
            .update({
              subscription_status: 'past_due',
              grace_expires_at: new Date(Date.now() + GRACE_PERIOD_MS).toISOString(),
            })
            .eq('id', targetShop.id);

          await createAtelierNotification({
            shopId: targetShop.id,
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
        }

        await recordSubscriptionEvent(supabaseAdmin, {
          shopId: targetShop.id,
          eventType: event.event,
          status: 'past_due',
        });
        break;
      }

      case 'charge.dispute.create': {
        const customerCode =
          event.data.customer?.customer_code ||
          event.data.transaction?.customer?.customer_code;
        const targetShop = await findShopForCustomer(customerCode);
        if (targetShop) {
          if (targetShop.paystack_subscription_code) {
            await disablePaystackSubscription(targetShop.paystack_subscription_code, secret).catch(() => undefined);
          }
          const { error: disputeErr } = await supabaseAdmin
            .from('shops')
            .update({
              subscription_status: 'free',
              paystack_subscription_code: null,
              grace_expires_at: null,
              current_period_end: new Date().toISOString(),
            })
            .eq('id', targetShop.id);
          if (disputeErr) {
            throw new Error(`charge.dispute.create revocation failed: ${disputeErr.message}`);
          }
        }
        await recordSubscriptionEvent(supabaseAdmin, {
          shopId: targetShop?.id,
          customerCode,
          eventType: event.event,
          status: 'disputed',
        });
        break;
      }

      case 'refund.failed':
      case 'refund.processing':
      case 'refund.processed': {
        const customerCode =
          event.data.customer?.customer_code ||
          event.data.transaction?.customer?.customer_code;
        const transactionRef =
          event.data.transaction_reference ||
          event.data.transaction?.reference ||
          null;
        const refundedAmountKobo = Number(event.data.amount || 0);
        let targetShop:
          | {
              id: string;
              org_id?: string | null;
              subscription_status?: string | null;
              paystack_subscription_code?: string | null;
              trial_verification_reference?: string | null;
            }
          | null = await findShopForCustomer(customerCode);
        if (!targetShop && transactionRef) {
          const { data: refShop } = await supabaseAdmin
            .from('shops')
            .select('id, org_id, subscription_status, paystack_subscription_code, trial_verification_reference')
            .eq('trial_verification_reference', transactionRef)
            .maybeSingle();
          if (refShop) targetShop = refShop;
        }
        const eventStatus =
          event.event === 'refund.failed'
            ? 'refund_failed'
            : event.event === 'refund.processed'
              ? 'refund_processed'
              : 'refund_pending';
        const refundColStatus =
          event.event === 'refund.failed'
            ? 'failed'
            : event.event === 'refund.processed'
              ? 'processed'
              : 'processing';

        if (targetShop) {
          const shopTrialRef = (targetShop as { trial_verification_reference?: string | null })
            .trial_verification_reference;
          const isKnownTrialVerificationRefund = Boolean(
            (shopTrialRef && transactionRef && shopTrialRef === transactionRef) ||
              (!shopTrialRef && refundedAmountKobo > 0 && refundedAmountKobo <= 5000)
          );
          const isPaidSubscriptionRefund =
            event.event === 'refund.processed' && !isKnownTrialVerificationRefund;

          if (isPaidSubscriptionRefund) {
            if (targetShop.paystack_subscription_code) {
              await disablePaystackSubscription(targetShop.paystack_subscription_code, secret).catch(() => undefined);
            }
            const { error: revokeErr } = await supabaseAdmin
              .from('shops')
              .update({
                subscription_status: 'free',
                paystack_subscription_code: null,
                grace_expires_at: null,
                current_period_end: new Date().toISOString(),
              })
              .eq('id', targetShop.id);
            if (revokeErr) {
              throw new Error(`refund.processed revocation failed: ${revokeErr.message}`);
            }
          } else {
            await supabaseAdmin
              .from('shops')
              .update({ trial_refund_status: refundColStatus })
              .eq('id', targetShop.id);
          }
        }

        await recordSubscriptionEvent(supabaseAdmin, {
          shopId: targetShop?.id,
          customerCode,
          eventType: event.event,
          status: eventStatus,
          amountKobo: refundedAmountKobo || undefined,
        });
        break;
      }
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    // Release raw-body and reference dedupe keys so a failed half-processed webhook can be retried cleanly
    await supabaseAdmin.from('payment_webhook_events').delete().eq('body_hash', bodyHash);
    if (claimedRefKey) {
      await supabaseAdmin.from('payment_webhook_events').delete().eq('body_hash', claimedRefKey);
    }
    console.error('Paystack webhook processing error:', err);
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 500 });
  }
}
