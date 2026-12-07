import type { createClient } from '@/lib/supabase/server';
import type { createAdminClient } from '@/lib/supabase/admin';

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;
type SupabaseAdminClient = ReturnType<typeof createAdminClient>;
type AnySupabaseClient = SupabaseServerClient | SupabaseAdminClient;

/** Free tier gets this many orders per calendar month (org-wide, across all
 *  branches) before creation is blocked. 'active' AND 'past_due' are both
 *  unlimited — a shop mid-retry on a failed renewal keeps full Premium
 *  access for the entire 3-day grace window (see
 *  app/api/webhooks/paystack and app/api/cron/subscription-grace), not
 *  just until the first failed charge. Only once the grace period fully
 *  expires (status flips to 'free') or the shop explicitly cancels
 *  (status 'canceled') do free-tier limits actually apply. */
export const FREE_MONTHLY_ORDER_LIMIT = 15;
export const FREE_RTW_MONTHLY_LIMIT = 30;

/** Statuses that count as premium access — kept as one source of truth so
 *  server-side gates, the DB-level triggers (migration 0033/0042), and every
 *  client-side "is this shop premium" UI check all agree. Safe to import
 *  client-side: the only server-only imports in this file are type-only
 *  (`import type`), fully erased at build time. */
export const PREMIUM_STATUSES = ['active', 'past_due', 'trialing'];
export const PAUSED_STATUSES = ['paused'];

export const SUBSCRIPTION_PAUSE_MIN_MONTHS = 1;
export const SUBSCRIPTION_PAUSE_MAX_MONTHS = 3;

/** Days of safety grace after pause expires before catalogue photos can be pruned from server storage */
export const CATALOGUE_PHOTO_PURGE_GRACE_DAYS = 14;

export interface SubscriptionAccessInput {
  subscriptionStatus?: string | null;
  subscription_status?: string | null;
  trialEndsAt?: string | null;
  trial_ends_at?: string | null;
  currentPeriodEnd?: string | null;
  current_period_end?: string | null;
  graceExpiresAt?: string | null;
  grace_expires_at?: string | null;
  paystackSubscriptionCode?: string | null;
  paystack_subscription_code?: string | null;
}

/** Authoritative Pro access check enforcing trial expiry, grace window, and
 *  remaining paid-through access on canceled or paused subscriptions. */
export function hasActiveProAccess(
  shop: SubscriptionAccessInput | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!shop) return false;
  const status = shop.subscriptionStatus ?? shop.subscription_status ?? 'free';
  const trialEndsAt = shop.trialEndsAt ?? shop.trial_ends_at ?? null;
  const currentPeriodEnd = shop.currentPeriodEnd ?? shop.current_period_end ?? null;
  const graceExpiresAt = shop.graceExpiresAt ?? shop.grace_expires_at ?? null;
  const subCode = shop.paystackSubscriptionCode ?? shop.paystack_subscription_code ?? null;

  if (status === 'active') {
    if (!subCode && currentPeriodEnd) {
      return new Date(currentPeriodEnd).getTime() > nowMs;
    }
    return true;
  }
  if (status === 'trialing') {
    if (!trialEndsAt) return false;
    return new Date(trialEndsAt).getTime() > nowMs;
  }
  if (status === 'past_due') {
    if (!graceExpiresAt) return true;
    return new Date(graceExpiresAt).getTime() > nowMs;
  }
  if (status === 'paused') {
    return Boolean(currentPeriodEnd && new Date(currentPeriodEnd).getTime() > nowMs);
  }
  if (status === 'converting') {
    return true;
  }
  return false;
}

export function isPremiumSubscription(
  status?: string,
  timing?: Omit<SubscriptionAccessInput, 'subscriptionStatus' | 'subscription_status'>
): boolean {
  if (timing) {
    return hasActiveProAccess({ subscriptionStatus: status, ...timing });
  }
  return PREMIUM_STATUSES.includes(status ?? '');
}

export function isPausedSubscription(status?: string): boolean {
  return PAUSED_STATUSES.includes(status ?? '');
}

export const PREMIUM_MONTHLY_PRICE_NGN = 2699;
export const PREMIUM_YEARLY_PRICE_NGN = 26990;

export const RTW_SHOWROOM_MONTHLY_PRICE_NGN = 7999;
export const RTW_SHOWROOM_YEARLY_PRICE_NGN = 79990;

export const HYBRID_ATELIER_MONTHLY_PRICE_NGN = 14999;
export const HYBRID_ATELIER_YEARLY_PRICE_NGN = 149990;

export type PlanTierType = 'bespoke' | 'rtw' | 'hybrid';

export function normalizePlanTier(businessMode?: string | null): PlanTierType {
  if (businessMode === 'rtw' || businessMode === 'hybrid') return businessMode;
  return 'bespoke';
}

export function getTierPricing(
  businessMode: string | null | undefined,
  interval: 'monthly' | 'yearly'
): {
  tier: PlanTierType;
  interval: 'monthly' | 'yearly';
  paystackInterval: 'monthly' | 'annually';
  priceNgn: number;
  amountKobo: number;
} {
  const tier = normalizePlanTier(businessMode);
  const cfg = PLAN_TIERS[tier];
  const priceNgn = interval === 'yearly' ? cfg.yearlyPriceNgn : cfg.monthlyPriceNgn;
  return {
    tier,
    interval,
    paystackInterval: interval === 'yearly' ? 'annually' : 'monthly',
    priceNgn,
    amountKobo: priceNgn * 100,
  };
}

/** Validates whether a Paystack kobo amount matches the expected monthly or yearly
 *  price for the shop's business mode (and optional explicit interval). */
export function inferIntervalFromAmountKobo(
  businessMode: string | null | undefined,
  amountKobo: number,
  expectedInterval?: 'monthly' | 'yearly'
): 'monthly' | 'yearly' | null {
  const monthly = getTierPricing(businessMode, 'monthly').amountKobo;
  const yearly = getTierPricing(businessMode, 'yearly').amountKobo;
  if (expectedInterval === 'monthly') return amountKobo === monthly ? 'monthly' : null;
  if (expectedInterval === 'yearly') return amountKobo === yearly ? 'yearly' : null;
  if (amountKobo === monthly) return 'monthly';
  if (amountKobo === yearly) return 'yearly';
  return null;
}

export interface PlanTierConfig {
  id: PlanTierType;
  name: string;
  tagline: string;
  monthlyPriceNgn: number;
  yearlyPriceNgn: number;
  freeLimitDescription: string;
  features: string[];
}

export const PLAN_TIERS: Record<PlanTierType, PlanTierConfig> = {
  bespoke: {
    id: 'bespoke',
    name: 'Bespoke Workshop',
    tagline: 'Custom made-to-measure tailoring, cutting queues & fittings',
    monthlyPriceNgn: PREMIUM_MONTHLY_PRICE_NGN,
    yearlyPriceNgn: PREMIUM_YEARLY_PRICE_NGN,
    freeLimitDescription: '15 bespoke commissions / month free',
    features: [
      'Unlimited customer profiles & size anatomy',
      'Cutting table & Kanban sewing stages',
      'Client fitting appointments & alteration verdicts',
      'WhatsApp tracking link with live photo journey',
      'Daily workshop streak tracking',
    ],
  },
  rtw: {
    id: 'rtw',
    name: 'RTW Showroom',
    tagline: 'Multi-size sizing curves, rack POS register & digital showroom',
    monthlyPriceNgn: RTW_SHOWROOM_MONTHLY_PRICE_NGN,
    yearlyPriceNgn: RTW_SHOWROOM_YEARLY_PRICE_NGN,
    freeLimitDescription: '30 rack pieces sold / month free',
    features: [
      'Multi-size garment curve intake (XS to 3XL)',
      'Instant Counter POS register & 1-tap checkout',
      'Daily physical cash register audit & tender split',
      'Digital showroom floor with ensemble pairings',
      'Thermal 58mm/80mm POS receipt printing',
      'Stockout & restock alerts',
    ],
  },
  hybrid: {
    id: 'hybrid',
    name: 'Hybrid Fashion House',
    tagline: 'Both custom bespoke cutting tables AND ready-to-wear showroom POS',
    monthlyPriceNgn: HYBRID_ATELIER_MONTHLY_PRICE_NGN,
    yearlyPriceNgn: HYBRID_ATELIER_YEARLY_PRICE_NGN,
    freeLimitDescription: '15 bespoke + 30 rack pieces / month free',
    features: [
      'Everything in Bespoke Workshop & RTW Showroom',
      'Walk-in alteration bridge (rack pieces to workshop)',
      'Multi-staff craft accounts with piece-rate payroll',
      'Segregated bespoke vs showroom revenue reports',
      'Online card checkout on digital showroom floor',
      'VIP Priority support & white-glove onboarding',
    ],
  },
};

/** Length of the free trial started in app/actions/payments.ts
 *  (startFreeTrial/confirmFreeTrial) and converted to a real subscription
 *  by app/api/cron/subscription-grace once trial_ends_at passes. */
export const TRIAL_LENGTH_DAYS = 30;

/** The nominal, immediately-refunded charge used to obtain a reusable
 *  Paystack authorization during trial signup (see migration 0042) — kept
 *  well above Paystack's minimum chargeable amount for NGN cards so
 *  initialization never fails on "amount too low", but far below any real
 *  plan price so a refund failure is a trivial amount, not a real bill. */
export const TRIAL_VERIFICATION_AMOUNT_NGN = 50;

/** Free tier caps per order (see migration 0032's DB trigger, which is the
 *  real enforcement — these are duplicated here only so the UI can show a
 *  friendly "limit reached" state instead of a raw insert error). Premium
 *  is uncapped. */
export const FREE_ORDER_PROGRESS_PHOTO_LIMIT = 5;
export const FREE_ORDER_INSPIRATION_PHOTO_LIMIT = 3;

function monthStartISO(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

const ACCESS_SELECT =
  'org_id, subscription_status, is_primary, trial_ends_at, current_period_end, grace_expires_at, paystack_subscription_code';

export async function getOrgSubscriptionRecord(
  supabase: AnySupabaseClient,
  shopId: string
): Promise<SubscriptionAccessInput & { org_id?: string }> {
  const { data: shop, error: shopError } = await supabase
    .from('shops')
    .select(ACCESS_SELECT)
    .eq('id', shopId)
    .single();

  if (shopError) throw new Error(shopError.message);
  if (shop?.is_primary) return shop;

  const { data: primary, error: primaryError } = await supabase
    .from('shops')
    .select(ACCESS_SELECT)
    .eq('org_id', shop.org_id)
    .eq('is_primary', true)
    .maybeSingle();

  if (primaryError) throw new Error(primaryError.message);
  return primary ?? shop;
}

/** Billing lives on the org's primary shop (see migration 0020 — the
 *  Owner's shop is is_primary=true, and that's the row the Paystack
 *  webhook flips to 'active'). A non-primary branch shop's own
 *  subscription_status column is always 'free' by default, so callers must
 *  resolve through the org, never read a branch shop's column directly. */
export async function getOrgSubscriptionStatus(
  supabase: AnySupabaseClient,
  shopId: string
): Promise<string> {
  const record = await getOrgSubscriptionRecord(supabase, shopId);
  return record.subscription_status ?? 'free';
}

/** Server-side gate for order creation. Always call this before inserting
 *  into `orders` — client-side quota display is a UX nicety, not a check
 *  that can be trusted, since server actions are directly callable. */
export async function checkOrderQuota(
  supabase: AnySupabaseClient,
  shopId: string,
  incomingCount: number = 1,
  channel: 'bespoke' | 'pos_counter' = 'bespoke'
): Promise<{ allowed: boolean; used: number; limit: number | null }> {
  const { data: shop, error: shopError } = await supabase
    .from('shops')
    .select('org_id, business_mode')
    .eq('id', shopId)
    .single();
  if (shopError) throw new Error(shopError.message);

  const subRecord = await getOrgSubscriptionRecord(supabase, shopId);
  if (hasActiveProAccess(subRecord)) {
    return { allowed: true, used: 0, limit: null };
  }

  const { data: branches, error: branchesError } = await supabase
    .from('shops')
    .select('id')
    .eq('org_id', shop.org_id);
  if (branchesError) throw new Error(branchesError.message);
  const branchIds = (branches || []).map((b) => b.id);

  // If order is from RTW POS counter sale, enforce FREE_RTW_MONTHLY_LIMIT (30)
  // Otherwise enforce FREE_MONTHLY_ORDER_LIMIT (15) for custom bespoke commissions
  const isPosSale = channel === 'pos_counter';
  const effectiveLimit = isPosSale ? FREE_RTW_MONTHLY_LIMIT : FREE_MONTHLY_ORDER_LIMIT;

  let query = supabase
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .in('shop_id', branchIds)
    .gte('created_at', monthStartISO());

  if (isPosSale) {
    query = query.eq('metadata->>channel', 'pos_counter');
  } else {
    query = query.neq('metadata->>channel', 'pos_counter');
  }

  const { count, error: countError } = await query;
  if (countError) throw new Error(countError.message);

  const used = count ?? 0;
  return {
    allowed: used + incomingCount <= effectiveLimit,
    used,
    limit: effectiveLimit,
  };
}

/** Gate for staff invites and analytics/insights — both require an active
 *  (premium) subscription at the org level. */
export async function isOrgPremium(supabase: AnySupabaseClient, shopId: string): Promise<boolean> {
  const record = await getOrgSubscriptionRecord(supabase, shopId);
  return hasActiveProAccess(record);
}

/** Same as isOrgPremium, but for callers that already have org_id on hand
 *  (e.g. from the caller's own profile) and don't need a shopId round-trip. */
export async function isOrgPremiumByOrgId(supabase: AnySupabaseClient, orgId: string): Promise<boolean> {
  const { data: primary, error } = await supabase
    .from('shops')
    .select(ACCESS_SELECT)
    .eq('org_id', orgId)
    .eq('is_primary', true)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (primary) {
    return hasActiveProAccess(primary);
  }

  const { data: anyShop } = await supabase
    .from('shops')
    .select(ACCESS_SELECT)
    .eq('org_id', orgId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  return hasActiveProAccess(anyShop);
}
