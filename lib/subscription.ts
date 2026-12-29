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

/** Shared Smart Captures (AI Notebook Scan + AI Voice Capture) quotas per tier.
 *  Free gets 8/month (max 4/day); Pro gets 20/day; Business gets 40/day org-wide. */
export const FREE_SMART_CAPTURE_MONTHLY_LIMIT = 8;
export const FREE_SMART_CAPTURE_DAILY_LIMIT = 4;
export const PRO_SMART_CAPTURE_DAILY_LIMIT = 20;
export const BUSINESS_SMART_CAPTURE_DAILY_LIMIT = 40;

export interface SmartCaptureTierLimits {
  tier: 'free' | 'pro' | 'business';
  dailyLimit: number;
  monthlyLimit: number | null; // null = no monthly cap (daily fair-use only)
}

export function getSmartCaptureTierLimits(tier: 'free' | 'pro' | 'business'): SmartCaptureTierLimits {
  if (tier === 'business') {
    return { tier: 'business', dailyLimit: BUSINESS_SMART_CAPTURE_DAILY_LIMIT, monthlyLimit: null };
  }
  if (tier === 'pro') {
    return { tier: 'pro', dailyLimit: PRO_SMART_CAPTURE_DAILY_LIMIT, monthlyLimit: null };
  }
  return {
    tier: 'free',
    dailyLimit: FREE_SMART_CAPTURE_DAILY_LIMIT,
    monthlyLimit: FREE_SMART_CAPTURE_MONTHLY_LIMIT,
  };
}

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
  isWhitelisted?: boolean | null;
  is_whitelisted?: boolean | null;
}

/** Authoritative Pro access check enforcing trial expiry, grace window, and
 *  remaining paid-through access on canceled or paused subscriptions. */
export function hasActiveProAccess(
  shop: SubscriptionAccessInput | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!shop) return false;
  if (shop.isWhitelisted || shop.is_whitelisted) return true;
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
    if (!graceExpiresAt) return false;
    return new Date(graceExpiresAt).getTime() > nowMs;
  }
  if (status === 'paused') {
    return Boolean(currentPeriodEnd && new Date(currentPeriodEnd).getTime() > nowMs);
  }
  if (status === 'converting' || status === 'resuming') {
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

export interface SubscriptionNoticeInput extends SubscriptionAccessInput {
  id?: string;
  businessMode?: string | null;
  business_mode?: string | null;
  trialUsedAt?: string | null;
  trial_used_at?: string | null;
  subscriptionPlan?: string | null;
  subscription_plan?: string | null;
  paystackCustomerCode?: string | null;
  paystack_customer_code?: string | null;
  subscriptionPauseEndsAt?: string | null;
  subscription_pause_ends_at?: string | null;
}

export type SubscriptionExpiryReason =
  | 'payment_failed'
  | 'canceled'
  | 'trial_ended'
  | 'paused'
  | 'expired';

export type SubscriptionNoticeState =
  | { kind: 'none' }
  | {
    kind: 'past_due';
    daysLeft: number;
    graceExpiresAt?: string;
  }
  | {
    kind: 'paused_scheduled';
    proUntil?: string;
    resumeAt?: string;
  }
  | {
    kind: 'expired';
    reason: SubscriptionExpiryReason;
    endedAt?: string;
    resumeAt?: string;
    ackKey: string;
    freeLimitDescription: string;
    planName: string;
  };

function parseValidDateMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/** Classifies whether the workshop should see a past-due renewal warning banner,
 *  a calm scheduled-pause banner (while paid-through Pro access is still active),
 *  or an explicit full-screen notice before falling back to the Free tier.
 *  Brand-new Free workshops with no prior trial or subscription return 'none'. */
export function getSubscriptionNoticeState(
  shop: SubscriptionNoticeInput | null | undefined,
  nowMs: number = Date.now()
): SubscriptionNoticeState {
  if (!shop) return { kind: 'none' };

  const status = shop.subscriptionStatus ?? shop.subscription_status ?? 'free';
  const trialEndsAt = shop.trialEndsAt ?? shop.trial_ends_at ?? null;
  const trialUsedAt = shop.trialUsedAt ?? shop.trial_used_at ?? null;
  const currentPeriodEnd = shop.currentPeriodEnd ?? shop.current_period_end ?? null;
  const graceExpiresAt = shop.graceExpiresAt ?? shop.grace_expires_at ?? null;
  const subscriptionPlan = shop.subscriptionPlan ?? shop.subscription_plan ?? null;
  const paystackCustomerCode = shop.paystackCustomerCode ?? shop.paystack_customer_code ?? null;
  const pauseEndsAt = shop.subscriptionPauseEndsAt ?? shop.subscription_pause_ends_at ?? null;
  const businessMode = shop.businessMode ?? shop.business_mode ?? null;

  const tierCfg = PLAN_TIERS[normalizePlanTier(businessMode)];
  const hasPro = hasActiveProAccess(shop, nowMs);

  // 1. Active grace window after a failed renewal: keep Pro access, warn loudly.
  if (status === 'past_due' && hasPro) {
    const graceMs = parseValidDateMs(graceExpiresAt);
    const daysLeft =
      graceMs !== null
        ? Math.max(1, Math.ceil((graceMs - nowMs) / (24 * 60 * 60 * 1000)))
        : 3;
    return {
      kind: 'past_due',
      daysLeft,
      graceExpiresAt: graceMs !== null ? (graceExpiresAt ?? undefined) : undefined,
    };
  }

  // 2. Paused while still inside the paid-through period: full Pro stays active,
  //    show a calm informational banner with the exact end & auto-resume dates.
  if (status === 'paused' && hasPro) {
    const proUntil = parseValidDateMs(currentPeriodEnd) !== null ? (currentPeriodEnd ?? undefined) : undefined;
    const resumeAt = parseValidDateMs(pauseEndsAt) !== null ? (pauseEndsAt ?? undefined) : undefined;
    return {
      kind: 'paused_scheduled',
      proUntil,
      resumeAt,
    };
  }

  // Still has active Pro/Trial/Converting access -> no warning needed.
  if (hasPro) {
    return { kind: 'none' };
  }

  // 3. Check if this workshop previously had a trial or paid plan that ended.
  const hadPriorPlan = Boolean(
    currentPeriodEnd ||
    trialEndsAt ||
    trialUsedAt ||
    subscriptionPlan ||
    paystackCustomerCode
  );

  if (status === 'free' && !hadPriorPlan) {
    return { kind: 'none' };
  }

  let reason: SubscriptionExpiryReason = 'expired';
  if (status === 'canceled') {
    reason = 'canceled';
  } else if (status === 'paused') {
    reason = 'paused';
  } else if (status === 'past_due') {
    reason = 'payment_failed';
  } else if (status === 'trialing' || (status === 'free' && trialUsedAt && !currentPeriodEnd)) {
    reason = 'trial_ended';
  }

  const rawEndedAt =
    status === 'paused'
      ? currentPeriodEnd
      : status === 'trialing'
        ? trialEndsAt
        : currentPeriodEnd ?? graceExpiresAt ?? trialEndsAt;
  const endedAt = parseValidDateMs(rawEndedAt) !== null ? (rawEndedAt ?? undefined) : undefined;
  const resumeAt =
    status === 'paused' && parseValidDateMs(pauseEndsAt) !== null
      ? (pauseEndsAt ?? undefined)
      : undefined;

  const shopKey = shop.id || 'org';
  const cycleToken = resumeAt || endedAt || status;
  const ackKey = `mtb_sub_expiry_ack_${shopKey}_${cycleToken}`;

  return {
    kind: 'expired',
    reason,
    endedAt,
    resumeAt,
    ackKey,
    freeLimitDescription: tierCfg.freeLimitDescription,
    planName: tierCfg.name,
  };
}

export const PREMIUM_MONTHLY_PRICE_NGN = 2699;
export const PREMIUM_YEARLY_PRICE_NGN = 26990;

export const BUSINESS_MONTHLY_PRICE_NGN = 5000;
export const BUSINESS_YEARLY_PRICE_NGN = 50000;

/** Max non-owner staff seats on Bespoke Pro (Owner + 3 staff = 4 people total).
 *  Free = 0 staff (Owner only), Business = null (unlimited). */
export const PRO_MAX_STAFF_SEATS = 3;

export type SubscriptionTierLevel = 'free' | 'pro' | 'business';
export type PaidTierLevel = 'pro' | 'business';

/** Flexible small-shop craft roles available on Pro (up to 3 staff + Owner).
 *  Specialized department craft roles (cutter, tailor, embroiderer, finisher,
 *  storekeeper) and management roles (BranchManager, Accountant) require Business. */
export const PRO_ALLOWED_CRAFT_ROLES = ['general', 'front_desk', 'apprentice'] as const;
export const BUSINESS_ONLY_ACCESS_ROLES = ['BranchManager', 'Accountant'] as const;

export const RTW_SHOWROOM_MONTHLY_PRICE_NGN = 7999;
export const RTW_SHOWROOM_YEARLY_PRICE_NGN = 79990;

export const HYBRID_ATELIER_MONTHLY_PRICE_NGN = 14999;
export const HYBRID_ATELIER_YEARLY_PRICE_NGN = 149990;

export type PlanTierType = 'bespoke' | 'rtw' | 'hybrid';

export interface BespokePlanConfig {
  level: SubscriptionTierLevel;
  name: string;
  tagline: string;
  monthlyPriceNgn: number;
  yearlyPriceNgn: number;
  staffLimitLabel: string;
  features: string[];
}

export const BESPOKE_PLANS: BespokePlanConfig[] = [
  {
    level: 'free',
    name: 'Free',
    tagline: 'For solo tailors getting started and building daily workshop records',
    monthlyPriceNgn: 0,
    yearlyPriceNgn: 0,
    staffLimitLabel: 'Owner only (0 staff)',
    features: [
      'Up to 15 bespoke orders per month',
      '8 AI Smart Captures / month (notebook scan & AI voice) + unlimited standard mic',
      'Customer directory, measurements & cutting table',
      '30-day earnings reports, debt list & daily reconciliation',
      'Basic quotes, digital receipts & live tracking links',
    ],
  },
  {
    level: 'pro',
    name: 'Pro',
    tagline: 'For growing bespoke shops ready for unlimited orders and a small team',
    monthlyPriceNgn: PREMIUM_MONTHLY_PRICE_NGN,
    yearlyPriceNgn: PREMIUM_YEARLY_PRICE_NGN,
    staffLimitLabel: 'Up to 3 staff (+ Owner)',
    features: [
      'Unlimited bespoke orders & progress photos',
      '20 AI Smart Captures / day (notebook migration & AI voice capture)',
      'Up to 3 staff (+ Owner) with flexible small-shop roles',
      'Style Catalogues, custom studio branding & WhatsApp templates',
      'Full-history reports, CSV export, branded quotes & materials stockroom',
    ],
  },
  {
    level: 'business',
    name: 'Business',
    tagline: 'For established bespoke houses with larger teams, payroll, and multiple branches',
    monthlyPriceNgn: BUSINESS_MONTHLY_PRICE_NGN,
    yearlyPriceNgn: BUSINESS_YEARLY_PRICE_NGN,
    staffLimitLabel: 'Unlimited staff',
    features: [
      'Everything in Pro, plus unlimited staff seats',
      '40 AI Smart Captures / day shared across all staff & branches',
      'Branch Manager & Accountant roles + specialized craft departments',
      'Automated piece-rate & salary payroll runs',
      'Anti-theft activity audit log, multi-branch & scheduled weekly reports',
    ],
  },
];

/** Extracts the raw Paystack `PLN_...` code from a stored `subscription_plan`
 *  value that may carry a `business:` tier prefix or `:to_pro` scheduled-downgrade
 *  suffix (e.g. `business:PLN_abc123` or `business:PLN_abc123:to_pro`). */
export function extractPaystackPlanCode(rawPlan?: string | null): string | null {
  if (!rawPlan || typeof rawPlan !== 'string') return null;
  let stripped = rawPlan.trim();
  if (stripped.startsWith('business:')) stripped = stripped.slice('business:'.length);
  if (stripped.endsWith(':to_pro')) stripped = stripped.slice(0, -':to_pro'.length);
  return /^PLN_[A-Za-z0-9]+$/.test(stripped) ? stripped : null;
}

/** Returns true when a Business workshop has already scheduled a downgrade to
 *  Bespoke Pro at the end of its current paid period. */
export function isDowngradeToProScheduled(rawPlan?: string | null): boolean {
  if (!rawPlan || typeof rawPlan !== 'string') return false;
  return rawPlan.trim().toLowerCase().endsWith(':to_pro');
}

/** Encodes a Paystack plan code with the tier marker so both client and server
 *  can distinguish Pro vs Business without requiring a separate DB column. */
export function encodeSubscriptionPlan(planCode: string, level: PaidTierLevel): string {
  const clean = extractPaystackPlanCode(planCode) ?? planCode.trim();
  return level === 'business' ? `business:${clean}` : clean;
}

/** Checks whether a stored `subscription_plan` string belongs to the Business tier. */
export function isBusinessPlanIdentifier(rawPlan?: string | null): boolean {
  if (!rawPlan || typeof rawPlan !== 'string') return false;
  const normalized = rawPlan.trim();
  if (!normalized) return false;
  const lower = normalized.toLowerCase();
  if (lower === 'business' || lower === 'bespoke_business' || lower.startsWith('business:')) {
    return true;
  }
  const businessPlanCodes = [
    process.env.NEXT_PUBLIC_PAYSTACK_BUSINESS_MONTHLY_PLAN_CODE,
    process.env.NEXT_PUBLIC_PAYSTACK_BUSINESS_YEARLY_PLAN_CODE,
    process.env.PAYSTACK_BUSINESS_MONTHLY_PLAN_CODE,
    process.env.PAYSTACK_BUSINESS_YEARLY_PLAN_CODE,
  ]
    .map((c) => c?.trim())
    .filter((c): c is string => Boolean(c));
  return businessPlanCodes.includes(normalized);
}

/** Resolves the workshop's effective Bespoke tier ('free' | 'pro' | 'business').
 *  Inactive/expired/paused shops always resolve to 'free'. */
export function getEffectivePlanLevel(
  shop: (SubscriptionAccessInput & { subscriptionPlan?: string | null; subscription_plan?: string | null }) | null | undefined,
  nowMs: number = Date.now()
): SubscriptionTierLevel {
  if (!shop || !hasActiveProAccess(shop, nowMs)) return 'free';
  const rawPlan = shop.subscriptionPlan ?? shop.subscription_plan ?? null;
  if (isBusinessPlanIdentifier(rawPlan)) return 'business';
  return 'pro';
}

export function hasBusinessAccess(
  shop: (SubscriptionAccessInput & { subscriptionPlan?: string | null; subscription_plan?: string | null }) | null | undefined,
  nowMs: number = Date.now()
): boolean {
  return getEffectivePlanLevel(shop, nowMs) === 'business';
}

/** Returns the maximum number of non-owner staff allowed for this workshop:
 *  0 on Free, 3 on Pro (+ Owner = 4 people total), null (unlimited) on Business. */
export function getStaffSeatLimit(
  shop: (SubscriptionAccessInput & { subscriptionPlan?: string | null; subscription_plan?: string | null }) | null | undefined,
  nowMs: number = Date.now()
): number | null {
  const level = getEffectivePlanLevel(shop, nowMs);
  if (level === 'business') return null;
  if (level === 'pro') return PRO_MAX_STAFF_SEATS;
  return 0;
}

export function getBespokeTierPricing(
  tierLevel: PaidTierLevel,
  interval: 'monthly' | 'yearly'
): {
  tierLevel: PaidTierLevel;
  interval: 'monthly' | 'yearly';
  paystackInterval: 'monthly' | 'annually';
  priceNgn: number;
  amountKobo: number;
} {
  const priceNgn =
    tierLevel === 'business'
      ? interval === 'yearly'
        ? BUSINESS_YEARLY_PRICE_NGN
        : BUSINESS_MONTHLY_PRICE_NGN
      : interval === 'yearly'
        ? PREMIUM_YEARLY_PRICE_NGN
        : PREMIUM_MONTHLY_PRICE_NGN;

  return {
    tierLevel,
    interval,
    paystackInterval: interval === 'yearly' ? 'annually' : 'monthly',
    priceNgn,
    amountKobo: priceNgn * 100,
  };
}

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
 *  price for the shop's business mode (and optional explicit interval / tierLevel). */
export function inferIntervalFromAmountKobo(
  businessMode: string | null | undefined,
  amountKobo: number,
  expectedInterval?: 'monthly' | 'yearly',
  tierLevel: PaidTierLevel = 'pro'
): 'monthly' | 'yearly' | null {
  const monthly =
    tierLevel === 'business' && normalizePlanTier(businessMode) === 'bespoke'
      ? getBespokeTierPricing('business', 'monthly').amountKobo
      : getTierPricing(businessMode, 'monthly').amountKobo;
  const yearly =
    tierLevel === 'business' && normalizePlanTier(businessMode) === 'bespoke'
      ? getBespokeTierPricing('business', 'yearly').amountKobo
      : getTierPricing(businessMode, 'yearly').amountKobo;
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
  'org_id, subscription_status, subscription_plan, is_primary, trial_ends_at, current_period_end, grace_expires_at, paystack_subscription_code';

export async function getOrgSubscriptionRecord(
  supabase: AnySupabaseClient,
  shopId: string
): Promise<SubscriptionAccessInput & { org_id?: string; subscription_plan?: string | null }> {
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
    query = query.or('metadata->>channel.is.null,metadata->>channel.neq.pos_counter');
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

/**
 * Canonical attribution sources explaining which feature gate or limit
 * nudged a workshop to start a Pro/Business trial or checkout.
 */
export type UpgradeTriggerSource =
  | 'order_limit'
  | 'ai_notebook_scan'
  | 'ai_voice_capture'
  | 'reports_history'
  | 'inventory_stockroom'
  | 'whatsapp_templates'
  | 'staff_seats'
  | 'billing_page';

export const UPGRADE_TRIGGER_LABELS: Record<UpgradeTriggerSource, string> = {
  order_limit: 'Monthly Order Limit',
  ai_notebook_scan: 'AI Notebook Scanner Quota',
  ai_voice_capture: 'AI Voice Measurements Quota',
  reports_history: 'Reports & History Gate',
  inventory_stockroom: 'Materials Stockroom Gate',
  whatsapp_templates: 'Custom WhatsApp Templates',
  staff_seats: 'Staff Seats Limit',
  billing_page: 'Direct Billing Page',
};

const VALID_UPGRADE_SOURCES = new Set<string>(Object.keys(UPGRADE_TRIGGER_LABELS));

export function normalizeUpgradeSource(raw?: string | null): UpgradeTriggerSource {
  const cleaned = (raw || '').trim().toLowerCase();
  if (VALID_UPGRADE_SOURCES.has(cleaned)) {
    return cleaned as UpgradeTriggerSource;
  }
  return 'billing_page';
}

