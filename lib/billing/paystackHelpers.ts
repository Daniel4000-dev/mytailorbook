import 'server-only';
import { getBespokeTierPricing, getTierPricing, type PaidTierLevel, type PlanTierType } from '@/lib/subscription';

export interface PaystackSubscriptionRecord {
  subscription_code: string;
  status: string;
  email_token?: string;
  next_payment_date?: string | null;
  plan?: { plan_code?: string; amount?: number; interval?: string };
  customer?: { customer_code?: string };
  authorization?: { authorization_code?: string };
}

export function isValidPaystackPlanCode(code?: string | null): code is string {
  if (!code || typeof code !== 'string') return false;
  const trimmed = code.trim();
  if (!trimmed || trimmed.includes('...') || trimmed === 'PLN_6rnv3') return false;
  return /^PLN_[A-Za-z0-9]+$/.test(trimmed);
}

/** Advances a date by one calendar month or one calendar year, clamping day-of-month
 *  safely (e.g. Jan 31 + 1 month -> Feb 28/29). */
export function computeNextPeriodEnd(
  fromDate: Date,
  interval: 'monthly' | 'yearly'
): string {
  const next = new Date(fromDate.getTime());
  if (interval === 'yearly') {
    next.setUTCFullYear(next.getUTCFullYear() + 1);
  } else {
    const targetMonth = next.getUTCMonth() + 1;
    const origDay = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCMonth(targetMonth);
    const maxDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
    next.setUTCDate(Math.min(origDay, maxDay));
  }
  return next.toISOString();
}

/** Lists active Paystack plans and matches by interval + exact kobo amount, or creates
 *  the missing tier plan. Never returns a fake placeholder string. */
export async function resolveOrCreatePaystackPlan(
  interval: 'monthly' | 'yearly',
  businessMode: PlanTierType,
  secretKey: string,
  tierLevel: PaidTierLevel = 'pro'
): Promise<string | null> {
  const pricing =
    businessMode === 'bespoke' && tierLevel === 'business'
      ? getBespokeTierPricing('business', interval)
      : getTierPricing(businessMode, interval);
  const paystackInterval = pricing.paystackInterval;
  const amountKobo = pricing.amountKobo;

  try {
    const listRes = await fetch('https://api.paystack.co/plan?status=active&perPage=100', {
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    const listData = await listRes.json();
    if (listRes.ok && listData?.status && Array.isArray(listData.data)) {
      const existing = listData.data.find(
        (p: { interval?: string; amount?: number; plan_code?: string; is_deleted?: boolean }) =>
          !p.is_deleted &&
          p.interval === paystackInterval &&
          Number(p.amount) === amountKobo &&
          isValidPaystackPlanCode(p.plan_code)
      );
      if (existing?.plan_code) {
        return existing.plan_code;
      }
    }

    const tierLabel =
      businessMode === 'rtw'
        ? 'RTW Showroom'
        : businessMode === 'hybrid'
          ? 'Hybrid Fashion House'
          : tierLevel === 'business'
            ? 'Bespoke Business'
            : 'Bespoke Workshop Pro';
    const intervalLabel = interval === 'yearly' ? 'Yearly' : 'Monthly';

    const createRes = await fetch('https://api.paystack.co/plan', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: `MyStitchBook ${tierLabel} (${intervalLabel})`,
        interval: paystackInterval,
        amount: amountKobo,
        currency: 'NGN',
      }),
    });
    const createData = await createRes.json();
    if (createRes.ok && createData?.status && isValidPaystackPlanCode(createData.data?.plan_code)) {
      return createData.data.plan_code as string;
    }
  } catch (err) {
    console.warn('Could not auto-resolve Paystack plan:', err);
  }
  return null;
}

/** Checks Paystack for an existing active/attention subscription for this customer+plan.
 *  Used before POST /subscription to recover safely from halfway network/DB failures
 *  without ever creating duplicate subscriptions. */
export async function findExistingPaystackSubscription(
  customerCode: string,
  planCode: string | null,
  secretKey: string
): Promise<PaystackSubscriptionRecord | null> {
  try {
    const res = await fetch(
      `https://api.paystack.co/subscription?customer=${encodeURIComponent(customerCode)}&perPage=50`,
      { headers: { Authorization: `Bearer ${secretKey}` } }
    );
    const data = await res.json();
    if (!res.ok || !data?.status || !Array.isArray(data.data)) {
      return null;
    }

    const match = (data.data as PaystackSubscriptionRecord[]).find((sub) => {
      // Paystack's GET /subscription?customer= expects numeric customer ID and may ignore
      // a string CUS_xxx code — ALWAYS verify exact customer_code match to prevent
      // cross-customer subscription hijacking or accidental cancellation.
      if (!sub.customer?.customer_code || sub.customer.customer_code !== customerCode) {
        return false;
      }
      const statusOk = sub.status === 'active' || sub.status === 'attention';
      if (!statusOk || !sub.subscription_code) return false;
      if (planCode && sub.plan?.plan_code && sub.plan.plan_code !== planCode) return false;
      return true;
    });

    return match || null;
  } catch (err) {
    console.warn('findExistingPaystackSubscription lookup failed:', err);
    return null;
  }
}

/** Schedules a Paystack recurring subscription with an explicit start_date.
 *  Idempotently checks Paystack first so retries after timeouts never create duplicates. */
export async function schedulePaystackSubscription(params: {
  customerCode: string;
  planCode: string;
  authorizationCode: string;
  startDateIso: string;
  secretKey: string;
}): Promise<{
  ok: boolean;
  subscriptionCode: string | null;
  nextPaymentDate: string | null;
  reusedExisting: boolean;
  error?: string;
}> {
  const { customerCode, planCode, authorizationCode, startDateIso, secretKey } = params;

  if (!isValidPaystackPlanCode(planCode)) {
    return {
      ok: false,
      subscriptionCode: null,
      nextPaymentDate: null,
      reusedExisting: false,
      error: `Invalid Paystack plan code: ${planCode}`,
    };
  }

  // Halfway-failure recovery: check if Paystack already has an active subscription for this customer+plan
  const existing = await findExistingPaystackSubscription(customerCode, planCode, secretKey);
  if (existing?.subscription_code) {
    return {
      ok: true,
      subscriptionCode: existing.subscription_code,
      nextPaymentDate: existing.next_payment_date || startDateIso,
      reusedExisting: true,
    };
  }

  try {
    const res = await fetch('https://api.paystack.co/subscription', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        customer: customerCode,
        plan: planCode,
        authorization: authorizationCode,
        start_date: startDateIso,
      }),
    });
    const data = await res.json();

    if (res.ok && data?.status && data.data?.subscription_code) {
      return {
        ok: true,
        subscriptionCode: data.data.subscription_code as string,
        nextPaymentDate: (data.data.next_payment_date as string) || startDateIso,
        reusedExisting: false,
      };
    }

    // Paystack returns 400 "This subscription is already in place" when a duplicate is attempted
    const msg = String(data?.message || '').toLowerCase();
    if (msg.includes('already in place') || msg.includes('duplicate')) {
      const recovered = await findExistingPaystackSubscription(customerCode, planCode, secretKey);
      if (recovered?.subscription_code) {
        return {
          ok: true,
          subscriptionCode: recovered.subscription_code,
          nextPaymentDate: recovered.next_payment_date || startDateIso,
          reusedExisting: true,
        };
      }
    }

    return {
      ok: false,
      subscriptionCode: null,
      nextPaymentDate: null,
      reusedExisting: false,
      error: data?.message || 'Failed to schedule Paystack subscription',
    };
  } catch (err) {
    // Ambiguous network timeout: check if Paystack actually created it before failing
    const recovered = await findExistingPaystackSubscription(customerCode, planCode, secretKey);
    if (recovered?.subscription_code) {
      return {
        ok: true,
        subscriptionCode: recovered.subscription_code,
        nextPaymentDate: recovered.next_payment_date || startDateIso,
        reusedExisting: true,
      };
    }

    return {
      ok: false,
      subscriptionCode: null,
      nextPaymentDate: null,
      reusedExisting: false,
      error: err instanceof Error ? err.message : 'Network error scheduling subscription',
    };
  }
}

/** Disables a Paystack subscription by code. Treats already-disabled / 404 as success. */
export async function disablePaystackSubscription(
  subscriptionCode: string,
  secretKey: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const subRes = await fetch(
      `https://api.paystack.co/subscription/${encodeURIComponent(subscriptionCode)}`,
      { headers: { Authorization: `Bearer ${secretKey}` } }
    );
    if (subRes.status === 404) {
      return { ok: true };
    }
    const subData = await subRes.json();
    if (
      subRes.ok &&
      subData?.status &&
      subData?.data?.status &&
      subData.data.status !== 'active' &&
      subData.data.status !== 'attention'
    ) {
      return { ok: true };
    }

    const emailToken = subData?.data?.email_token;
    if (!subRes.ok || !subData?.status || !emailToken) {
      return { ok: false, error: subData?.message || 'Could not look up subscription token' };
    }

    const disableRes = await fetch('https://api.paystack.co/subscription/disable', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code: subscriptionCode, token: emailToken }),
    });
    const disableData = await disableRes.json();
    if (disableRes.ok && disableData?.status) {
      return { ok: true };
    }

    const msg = String(disableData?.message || '').toLowerCase();
    if (msg.includes('already') || msg.includes('inactive') || msg.includes('disabled')) {
      return { ok: true };
    }

    return { ok: false, error: disableData?.message || 'Failed to disable subscription' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error disabling subscription',
    };
  }
}

/** Charges a saved reusable card authorization for an exact NGN kobo amount.
 *  Uses a deterministic reference for idempotency and verifies the transaction if the
 *  response is ambiguous or indicates duplicate reference. */
export async function chargeSavedAuthorization(params: {
  email: string;
  amountKobo: number;
  authorizationCode: string;
  reference: string;
  metadata?: Record<string, unknown>;
  expectedShopId?: string;
  secretKey: string;
}): Promise<{
  ok: boolean;
  reference: string;
  amountKobo: number;
  currency: string;
  error?: string;
}> {
  const { email, amountKobo, authorizationCode, reference, metadata, expectedShopId, secretKey } = params;
  const targetShopId = expectedShopId || (typeof metadata?.shop_id === 'string' ? metadata.shop_id : undefined);

  const verifyByReference = async () => {
    const verifyRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${secretKey}` } }
    );
    const verifyData = await verifyRes.json();
    const verifiedShopId = verifyData?.data?.metadata?.shop_id;
    const shopMatches = !targetShopId || verifiedShopId === targetShopId;
    if (
      verifyRes.ok &&
      verifyData?.status &&
      verifyData.data?.status === 'success' &&
      Number(verifyData.data.amount) === amountKobo &&
      String(verifyData.data.currency || '').toUpperCase() === 'NGN' &&
      shopMatches
    ) {
      return {
        ok: true,
        reference,
        amountKobo: Number(verifyData.data.amount),
        currency: 'NGN',
      };
    }
    return null;
  };

  try {
    const res = await fetch('https://api.paystack.co/transaction/charge_authorization', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        amount: amountKobo,
        currency: 'NGN',
        authorization_code: authorizationCode,
        reference,
        metadata,
      }),
    });
    const data = await res.json();

    if (
      res.ok &&
      data?.status &&
      data.data?.status === 'success' &&
      Number(data.data.amount) === amountKobo &&
      String(data.data.currency || '').toUpperCase() === 'NGN'
    ) {
      return {
        ok: true,
        reference: (data.data.reference as string) || reference,
        amountKobo: Number(data.data.amount),
        currency: 'NGN',
      };
    }

    // If duplicate reference or ambiguous state, verify the transaction directly
    const msg = String(data?.message || '').toLowerCase();
    if (msg.includes('duplicate') || data?.data?.status === 'pending') {
      const verified = await verifyByReference();
      if (verified) return verified;
    }

    return {
      ok: false,
      reference,
      amountKobo: 0,
      currency: 'NGN',
      error: data?.data?.gateway_response || data?.message || 'Card charge failed',
    };
  } catch (err) {
    // Network timeout recovery: check if Paystack actually completed this reference
    try {
      const verified = await verifyByReference();
      if (verified) return verified;
    } catch {
      // ignore secondary lookup error
    }
    return {
      ok: false,
      reference,
      amountKobo: 0,
      currency: 'NGN',
      error: err instanceof Error ? err.message : 'Network error charging card',
    };
  }
}
