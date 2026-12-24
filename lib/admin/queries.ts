import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';

type AdminClient = ReturnType<typeof createAdminClient>;

const PREMIUM_STATUSES = ['active', 'past_due'] as const;
/** Kept in one place since both the overview MRR estimate and the
 *  organizations list format against it — mirrors the ₦2,500/mo plan
 *  price (business_model_pricing memory), not read from anywhere in the
 *  DB since Paystack's webhook doesn't store the charged amount today. */
const MONTHLY_PRICE_NGN = 2500;

export interface OverviewStats {
  totalOrganizations: number;
  totalShops: number;
  premiumCount: number;
  freeCount: number;
  mrrEstimateNgn: number;
  totalCustomers: number;
  totalOrders: number;
  ordersLast30d: number;
  signups7d: number;
  signups30d: number;
  revenueLast30dNgn: number;
  cancellations30d: number;
  bespokeShopsCount: number;
  rtwShopsCount: number;
  hybridShopsCount: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function count(admin: AdminClient, table: string, filter?: (q: any) => any, select = 'id') {
  try {
    let query = admin.from(table).select(select, { count: 'exact', head: true });
    if (filter) query = filter(query);
    const { count: c, error } = await query;
    if (error) {
      return 0;
    }
    return c ?? 0;
  } catch {
    return 0;
  }
}

export async function getOverviewStats(): Promise<OverviewStats> {
  const admin = createAdminClient();
  const now = new Date();
  const d7 = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const d30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [
    totalOrganizations,
    totalShops,
    premiumCount,
    totalCustomers,
    totalOrders,
    ordersLast30d,
    signups7d,
    signups30d,
    { data: revenueEvents },
    cancellations30d,
    bespokeShopsCount,
    rtwShopsCount,
    hybridShopsCount,
  ] = await Promise.all([
    count(admin, 'organizations', (q) => q.not('owner_id', 'is', null)),
    count(admin, 'shops', (q) => q.not('owner_id', 'is', null)),
    count(admin, 'shops', (q) => q.not('owner_id', 'is', null).in('subscription_status', PREMIUM_STATUSES as unknown as string[])),
    count(admin, 'customers', (q) => q.not('organizations.owner_id', 'is', null), 'id, organizations!inner(id, owner_id)'),
    count(admin, 'orders', (q) => q.not('shops.owner_id', 'is', null), 'id, shops!inner(id, owner_id)'),
    count(admin, 'orders', (q) => q.not('shops.owner_id', 'is', null).gte('created_at', d30), 'id, shops!inner(id, owner_id)'),
    count(admin, 'organizations', (q) => q.not('owner_id', 'is', null).gte('created_at', d7)),
    count(admin, 'organizations', (q) => q.not('owner_id', 'is', null).gte('created_at', d30)),
    Promise.resolve(admin.from('subscription_events').select('amount_kobo').eq('event_type', 'charge.success').gte('created_at', d30)).catch(() => ({ data: [] })),
    count(admin, 'subscription_events', (q) =>
      q.in('event_type', ['subscription.disable', 'subscription.not_renew']).gte('created_at', d30)
    ),
    count(admin, 'shops', (q) => q.not('owner_id', 'is', null).or('business_mode.eq.bespoke,business_mode.is.null')),
    count(admin, 'shops', (q) => q.not('owner_id', 'is', null).eq('business_mode', 'rtw')),
    count(admin, 'shops', (q) => q.not('owner_id', 'is', null).eq('business_mode', 'hybrid')),
  ]);

  const revenueLast30dNgn = ((revenueEvents as { amount_kobo: number | null }[] | null) ?? []).reduce((sum, e) => sum + (e.amount_kobo ?? 0), 0) / 100;
  const bespokeActual =
    bespokeShopsCount === 0 && rtwShopsCount === 0 && hybridShopsCount === 0 && totalShops > 0
      ? totalShops
      : bespokeShopsCount;

  return {
    totalOrganizations,
    totalShops,
    premiumCount,
    freeCount: Math.max(totalShops - premiumCount, 0),
    mrrEstimateNgn: premiumCount * MONTHLY_PRICE_NGN,
    totalCustomers,
    totalOrders,
    ordersLast30d,
    signups7d,
    signups30d,
    revenueLast30dNgn,
    cancellations30d,
    bespokeShopsCount: bespokeActual,
    rtwShopsCount,
    hybridShopsCount,
  };
}

export interface SignupDay {
  date: string; // YYYY-MM-DD
  count: number;
}

/** Buckets organizations.created_at into daily counts for the last `days`
 *  days. Done in JS rather than a SQL group-by RPC — at this scale
 *  (dozens to low hundreds of signups) pulling raw timestamps and
 *  bucketing client-side is simpler than maintaining a Postgres function
 *  for it, and avoids a second migration just for a chart. */
export async function getSignupSeries(days = 30): Promise<SignupDay[]> {
  const admin = createAdminClient();
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  since.setUTCHours(0, 0, 0, 0);

  const { data } = await admin
    .from('organizations')
    .select('created_at')
    .not('owner_id', 'is', null)
    .gte('created_at', since.toISOString());

  const buckets = new Map<string, number>();
  for (let i = 0; i < days; i++) {
    const d = new Date(since.getTime() + i * 24 * 60 * 60 * 1000);
    buckets.set(d.toISOString().slice(0, 10), 0);
  }
  for (const row of data ?? []) {
    const key = (row.created_at as string).slice(0, 10);
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }

  return Array.from(buckets.entries()).map(([date, c]) => ({ date, count: c }));
}

export interface AffiliatePerformance {
  id: string;
  name: string;
  code: string;
  active: boolean;
  signups: number;
  premiumConversions: number;
  monthlyRevenueGeneratedNgn: number;
}

export interface ReferredShopItem {
  id: string;
  name: string;
  createdAt: string;
  ownerEmail: string | null;
  businessMode: string;
  subscriptionStatus: string | null;
  subscriptionPlan: string | null;
  customerCount: number;
  orderCount: number;
}

export async function getAffiliatePerformance(): Promise<AffiliatePerformance[]> {
  try {
    const admin = createAdminClient();

    const [{ data: affiliates, error: affErr }, { data: orgs, error: orgsErr }] = await Promise.all([
      admin.from('affiliates').select('id, name, code, active').order('created_at', { ascending: false }),
      admin.from('organizations').select('id, referred_by_affiliate_id').not('referred_by_affiliate_id', 'is', null).not('owner_id', 'is', null),
    ]);

    if (affErr || orgsErr) return [];

    const orgIdsByAffiliate = new Map<string, string[]>();
    for (const org of orgs ?? []) {
      const affId = org.referred_by_affiliate_id as string;
      const list = orgIdsByAffiliate.get(affId) ?? [];
      list.push(org.id as string);
      orgIdsByAffiliate.set(affId, list);
    }

    const allReferredOrgIds = (orgs ?? []).map((o) => o.id as string);
    let premiumOrgIds = new Set<string>();
    if (allReferredOrgIds.length > 0) {
      const { data: premiumShops } = await admin
        .from('shops')
        .select('org_id')
        .in('org_id', allReferredOrgIds)
        .in('subscription_status', PREMIUM_STATUSES as unknown as string[]);
      premiumOrgIds = new Set((premiumShops ?? []).map((s) => s.org_id as string));
    }

    return (affiliates ?? []).map((a) => {
      const orgIds = orgIdsByAffiliate.get(a.id) ?? [];
      const premiumConversions = orgIds.filter((id) => premiumOrgIds.has(id)).length;
      return {
        id: a.id,
        name: a.name,
        code: a.code,
        active: a.active,
        signups: orgIds.length,
        premiumConversions,
        monthlyRevenueGeneratedNgn: premiumConversions * MONTHLY_PRICE_NGN,
      };
    });
  } catch {
    return [];
  }
}

export async function getAffiliateReferredShops(affiliateId: string): Promise<ReferredShopItem[]> {
  const { rows } = await getOrganizations({ affiliateId, pageSize: 100 });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    createdAt: r.createdAt,
    ownerEmail: r.ownerEmail,
    businessMode: r.businessMode,
    subscriptionStatus: r.subscriptionStatus,
    subscriptionPlan: r.subscriptionPlan,
    customerCount: r.customerCount,
    orderCount: r.orderCount,
  }));
}

export interface RateLimitHotspot {
  key: string;
  hits: number;
}

/** Top offenders in the last 24h, from the sliding-window counter table
 *  backing lib/rateLimit.ts (see 0017_rate_limit_hits.sql) — the only
 *  visibility this dashboard has into scraping/abuse against the public,
 *  unauthenticated routes (/track, /studio, /receipt). Bucketed in JS for
 *  the same reason getSignupSeries is: not enough volume yet to justify a
 *  SQL group-by RPC. */
export async function getRateLimitHotspots(limit = 10): Promise<RateLimitHotspot[]> {
  try {
    const admin = createAdminClient();
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { data, error } = await admin.from('rate_limit_hits').select('key').gte('created_at', since);
    if (error) return [];

    const counts = new Map<string, number>();
    for (const row of data ?? []) {
      const key = row.key as string;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    return Array.from(counts.entries())
      .map(([key, hits]) => ({ key, hits }))
      .sort((a, b) => b.hits - a.hits)
      .slice(0, limit);
  } catch {
    return [];
  }
}

export async function listAffiliates(): Promise<{ id: string; name: string; code: string }[]> {
  const admin = createAdminClient();
  const { data } = await admin.from('affiliates').select('id, name, code').order('name');
  return data ?? [];
}

export interface OrganizationListRow {
  id: string;
  name: string;
  createdAt: string;
  ownerEmail: string | null;
  shopCount: number;
  businessMode: string;
  subscriptionStatus: string | null;
  subscriptionPlan: string | null;
  customerCount: number;
  orderCount: number;
  affiliateCode: string | null;
}

export interface OrganizationListResult {
  rows: OrganizationListRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface OrganizationFilters {
  search?: string;
  status?: string;
  mode?: string;
  affiliateId?: string;
  dateFrom?: string;
  dateTo?: string;
}

/** Resolves search/status filters into a concrete set of organization ids
 *  to intersect against, since both live outside `organizations` itself
 *  (search matches owner email via `profiles`; status lives on `shops`).
 *  Returns `undefined` for "no constraint from this filter", or a Set —
 *  possibly empty, which the caller short-circuits on. affiliateId and
 *  the date range are plain columns on `organizations` and get applied
 *  directly to the main query instead. */
async function resolveOrgIdConstraints(admin: AdminClient, filters: OrganizationFilters): Promise<Set<string> | undefined> {
  const constraints: Set<string>[] = [];

  if (filters.search) {
    const [{ data: nameMatches }, { data: emailMatches }] = await Promise.all([
      admin.from('organizations').select('id').ilike('name', `%${filters.search}%`),
      admin.from('profiles').select('org_id').ilike('email', `%${filters.search}%`),
    ]);
    const ids = new Set<string>();
    for (const row of nameMatches ?? []) ids.add(row.id as string);
    for (const row of emailMatches ?? []) if (row.org_id) ids.add(row.org_id as string);
    constraints.push(ids);
  }

  if (filters.status) {
    const { data: shops } = await admin.from('shops').select('org_id').eq('subscription_status', filters.status);
    constraints.push(new Set((shops ?? []).map((s) => s.org_id as string)));
  }

  if (filters.mode) {
    let modeQuery = admin.from('shops').select('org_id');
    if (filters.mode === 'bespoke') {
      modeQuery = modeQuery.or('business_mode.eq.bespoke,business_mode.is.null');
    } else {
      modeQuery = modeQuery.eq('business_mode', filters.mode);
    }
    const { data: shops } = await modeQuery;
    constraints.push(new Set((shops ?? []).map((s) => s.org_id as string)));
  }

  if (constraints.length === 0) return undefined;

  return constraints.reduce((acc, set) => new Set([...acc].filter((id) => set.has(id))));
}

export async function getOrganizations(
  opts: OrganizationFilters & { page?: number; pageSize?: number }
): Promise<OrganizationListResult> {
  const admin = createAdminClient();
  const page = Math.max(opts.page ?? 1, 1);
  const pageSize = opts.pageSize ?? 20;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const idConstraint = await resolveOrgIdConstraints(admin, opts);
  if (idConstraint && idConstraint.size === 0) return { rows: [], total: 0, page, pageSize };

  let query = admin
    .from('organizations')
    .select('id, name, created_at, owner_id, referral_code_raw', { count: 'exact' })
    .not('owner_id', 'is', null)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (idConstraint) query = query.in('id', Array.from(idConstraint));
  if (opts.affiliateId) query = query.eq('referred_by_affiliate_id', opts.affiliateId);
  if (opts.dateFrom) query = query.gte('created_at', opts.dateFrom);
  if (opts.dateTo) query = query.lte('created_at', opts.dateTo);

  const { data: orgs, count: total } = await query;
  const rows = orgs ?? [];
  if (rows.length === 0) return { rows: [], total: total ?? 0, page, pageSize };

  const orgIds = rows.map((o) => o.id as string);
  const ownerIds = rows.map((o) => o.owner_id as string).filter(Boolean);

  const [{ data: shops }, { data: owners }, customerCounts, orderCounts] = await Promise.all([
    admin.from('shops').select('org_id, name, business_mode, subscription_status, subscription_plan').in('org_id', orgIds),
    ownerIds.length > 0
      ? admin.from('profiles').select('id, email').in('id', ownerIds)
      : Promise.resolve({ data: [] as { id: string; email: string | null }[] }),
    Promise.all(orgIds.map((id) => count(admin, 'customers', (q) => q.eq('org_id', id)))),
    Promise.all(orgIds.map((id) => count(admin, 'orders', (q) => q.eq('org_id', id)))),
  ]);

  const shopsByOrg = new Map<string, { name: string; business_mode: string | null; subscription_status: string | null; subscription_plan: string | null }[]>();
  for (const shop of shops ?? []) {
    const list = shopsByOrg.get(shop.org_id as string) ?? [];
    list.push(shop as { name: string; business_mode: string | null; subscription_status: string | null; subscription_plan: string | null });
    shopsByOrg.set(shop.org_id as string, list);
  }
  const ownerEmailById = new Map((owners ?? []).map((o) => [o.id, o.email]));

  const result: OrganizationListRow[] = rows.map((org, i) => {
    const orgShops = shopsByOrg.get(org.id as string) ?? [];
    const primary = orgShops[0];
    return {
      id: org.id as string,
      name: org.name as string,
      createdAt: org.created_at as string,
      ownerEmail: ownerEmailById.get(org.owner_id as string) ?? null,
      shopCount: orgShops.length,
      businessMode: primary?.business_mode || 'bespoke',
      subscriptionStatus: primary?.subscription_status ?? null,
      subscriptionPlan: primary?.subscription_plan ?? null,
      customerCount: customerCounts[i],
      orderCount: orderCounts[i],
      affiliateCode: (org.referral_code_raw as string | null) ?? null,
    };
  });

  return { rows: result, total: total ?? 0, page, pageSize };
}

/** Same filters as getOrganizations, no pagination — for CSV export.
 *  Capped at 2000 rows: comfortably past this app's current scale, and a
 *  sane ceiling so an unbounded filter can't turn into an unbounded
 *  export. */
export async function getOrganizationsForExport(filters: OrganizationFilters): Promise<OrganizationListRow[]> {
  const { rows } = await getOrganizations({ ...filters, page: 1, pageSize: 2000 });
  return rows;
}

export interface ShopStaffActivityItem {
  id: string;
  shopId: string;
  shopName: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  category: 'order' | 'payment' | 'measurement' | 'ai' | 'expense' | 'team' | 'system';
  actionRaw: string;
  actionLabel: string;
  details: string | null;
  createdAt: string;
}

export interface OrganizationTeamMember {
  id: string;
  name: string | null;
  email: string | null;
  role: string | null;
  shopId: string | null;
  avatarUrl: string | null;
  lastActiveAt: string | null;
  isOnlineNow: boolean;
  createdAt: string;
  active: boolean;
  assignedOrdersCount: number;
  completedOrdersCount: number;
  actions7d: number;
  actions30d: number;
  aiCaptures30d: number;
}

export interface ClientTrackingOpenedOrder {
  orderId: string;
  shopId: string;
  orgId: string;
  shopName: string;
  customerName: string;
  status: string;
  viewsCount: number;
  firstViewedAt: string | null;
  lastViewedAt: string | null;
}

export interface ClientTrackingTopShop {
  shopId: string;
  orgId: string;
  shopName: string;
  ordersOpened: number;
  totalOpens: number;
  lastOpenedAt: string | null;
}

export interface ClientTrackingLinkUsageStats {
  ordersOpenedCount: number;
  totalClientOpens: number;
  repeatCheckedOrdersCount: number;
  opensLast7d: number;
  avgOpensPerOrder: number;
  topShops: ClientTrackingTopShop[];
  recentOpenedOrders: ClientTrackingOpenedOrder[];
}

export interface OrganizationDetail {
  id: string;
  name: string;
  createdAt: string;
  ownerId: string | null;
  ownerEmail: string | null;
  ownerName: string | null;
  affiliateCode: string | null;
  shops: {
    id: string;
    name: string;
    slug: string | null;
    isPrimary: boolean;
    businessMode: 'bespoke' | 'rtw' | 'hybrid' | null;
    subscriptionStatus: string | null;
    subscriptionPlan: string | null;
    currentPeriodEnd: string | null;
    graceExpiresAt: string | null;
    streakCurrent: number;
    streakBest: number;
    streakFreezes: number;
    xp: number;
    phone: string | null;
    address: string | null;
    currency: string | null;
    dailyCapacity: number | null;
    vacationMode: boolean;
    aiCapturesToday: number;
    aiCapturesMonth: number;
    createdAt: string | null;
  }[];
  customerCount: number;
  orderCount: number;
  ordersByStatus: Record<string, number>;
  trackingLinkUsage: {
    ordersOpenedCount: number;
    totalClientOpens: number;
    repeatCheckedOrdersCount: number;
    orders: ClientTrackingOpenedOrder[];
  };
  staffCount: number;
  team: OrganizationTeamMember[];
  shopActivity: ShopStaffActivityItem[];
  billingEvents: { eventType: string; status: string; amountKobo: number | null; createdAt: string }[];
  auditLogs: {
    id: string;
    adminName: string | null;
    action: string;
    targetType: string;
    targetId: string | null;
    diff: Record<string, unknown> | null;
    createdAt: string;
  }[];
}

function classifyShopAuditAction(raw: string): {
  category: ShopStaffActivityItem['category'];
  label: string;
} {
  const norm = (raw || '').toLowerCase();
  if (norm.includes('ai.voice') || norm.includes('voice_capture')) {
    return { category: 'ai', label: 'Used AI Voice Measurement Capture' };
  }
  if (norm.includes('ai.notebook') || norm.includes('notebook_scan')) {
    return { category: 'ai', label: 'Scanned Measurement Notebook' };
  }
  if (norm.includes('payment') || norm.includes('deposit') || norm.includes('void')) {
    return { category: 'payment', label: norm.includes('void') ? 'Voided Payment Record' : 'Logged Client Payment' };
  }
  if (norm.includes('expense')) {
    return { category: 'expense', label: 'Logged Workshop Expense' };
  }
  if (norm.includes('measure') || norm.includes('body_profile')) {
    return { category: 'measurement', label: 'Updated Client Measurements' };
  }
  if (norm.includes('staff') || norm.includes('role') || norm.includes('invite') || norm.includes('payroll')) {
    return { category: 'team', label: raw.replace(/[._]/g, ' ') };
  }
  if (norm.includes('order') || norm.includes('stage') || norm.includes('cutting') || norm.includes('sewing') || norm.includes('fitting') || norm.includes('deliver')) {
    return { category: 'order', label: raw.replace(/[._]/g, ' ') };
  }
  return { category: 'system', label: raw.replace(/[._]/g, ' ') || 'Workshop Activity' };
}

export async function getOrganizationDetail(orgId: string): Promise<OrganizationDetail | null> {
  const admin = createAdminClient();

  const { data: org } = await admin
    .from('organizations')
    .select('id, name, created_at, owner_id, referral_code_raw')
    .eq('id', orgId)
    .maybeSingle();
  if (!org) return null;

  const now = Date.now();
  const onlineThreshold = new Date(now - 15 * 60 * 1000).toISOString();
  const d7 = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  const d30 = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const todayIso = todayStart.toISOString();
  const monthStart = new Date(Date.UTC(todayStart.getUTCFullYear(), todayStart.getUTCMonth(), 1)).toISOString();

  const [{ data: shops }, { data: owner }, { data: orders }, { data: teamProfiles }, { data: billingEvents }] = await Promise.all([
    admin
      .from('shops')
      .select('id, name, slug, is_primary, business_mode, subscription_status, subscription_plan, current_period_end, grace_expires_at, streak_current, streak_best, streak_freezes, xp, phone, address, currency, daily_capacity, vacation_mode, created_at')
      .eq('org_id', orgId)
      .order('is_primary', { ascending: false }),
    org.owner_id
      ? admin.from('profiles').select('name, email').eq('id', org.owner_id).maybeSingle()
      : Promise.resolve({ data: null as { name: string; email: string | null } | null }),
    admin
      .from('orders')
      .select('id, shop_id, status, assigned_to, customer_name, total_bill, created_at, metadata')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false }),
    admin
      .from('profiles')
      .select('id, shop_id, name, email, role, avatar_url, last_active_at, created_at, active')
      .eq('org_id', orgId)
      .order('created_at', { ascending: true }),
    admin
      .from('subscription_events')
      .select('event_type, status, amount_kobo, created_at')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false }),
  ]);

  const customerCount = await count(admin, 'customers', (q) => q.eq('org_id', orgId));

  const shopList = shops ?? [];
  const shopIds = shopList.map((s) => s.id);
  const safeShopIds = shopIds.length > 0 ? shopIds : ['00000000-0000-0000-0000-000000000000'];
  const shopNameById = new Map(shopList.map((s) => [s.id, s.name]));
  const targetIds = [orgId, ...shopIds];

  // Fetch shop-scoped activity across audit_log, xp_ledger, ai_notebook_scans, payments, expenses, and admin_audit_log
  const [
    { data: auditLogs },
    { data: shopAuditRows },
    { data: shopXpRows },
    aiScanRowsRes,
    { data: recentPayments },
    { data: recentExpenses },
  ] = await Promise.all([
    admin
      .from('admin_audit_log')
      .select('id, admin_name, action, target_type, target_id, diff, created_at')
      .in('target_id', targetIds)
      .order('created_at', { ascending: false })
      .limit(35),
    admin
      .from('audit_log')
      .select('id, shop_id, actor_id, actor_name, action, entity_type, diff, created_at')
      .in('shop_id', safeShopIds)
      .gte('created_at', d30)
      .order('created_at', { ascending: false })
      .limit(150),
    admin
      .from('xp_ledger')
      .select('id, shop_id, user_id, action_type, description, created_at')
      .in('shop_id', safeShopIds)
      .neq('action_type', 'daily_login')
      .gte('created_at', d30)
      .order('created_at', { ascending: false })
      .limit(120),
    (async () => {
      try {
        const res = await admin
          .from('ai_notebook_scans')
          .select('id, shop_id, user_id, notebook_label, clients_detected_count, status, created_at')
          .in('shop_id', safeShopIds)
          .gte('created_at', monthStart)
          .order('created_at', { ascending: false })
          .limit(200);
        return res.data ?? [];
      } catch {
        return [];
      }
    })(),
    admin
      .from('payments')
      .select('id, shop_id, amount, method, created_at')
      .in('shop_id', safeShopIds)
      .gte('created_at', d30)
      .order('created_at', { ascending: false })
      .limit(80),
    admin
      .from('expenses')
      .select('id, shop_id, amount, category, description, created_at')
      .in('shop_id', safeShopIds)
      .gte('created_at', d30)
      .order('created_at', { ascending: false })
      .limit(60),
  ]);

  const aiScanRows = Array.isArray(aiScanRowsRes) ? aiScanRowsRes : [];

  // Map team members by ID for attribution
  const profileById = new Map((teamProfiles ?? []).map((p) => [p.id as string, p]));
  const ownerProfile = org.owner_id ? profileById.get(org.owner_id) : undefined;
  const fallbackOwnerName = owner?.name || ownerProfile?.name || 'Shop Owner';

  // Per-shop AI quota counts
  const aiTodayByShop = new Map<string, number>();
  const aiMonthByShop = new Map<string, number>();
  const ai30dByUser = new Map<string, number>();

  for (const scan of aiScanRows) {
    if (!scan.shop_id) continue;
    aiMonthByShop.set(scan.shop_id, (aiMonthByShop.get(scan.shop_id) || 0) + 1);
    if (scan.created_at >= todayIso) {
      aiTodayByShop.set(scan.shop_id, (aiTodayByShop.get(scan.shop_id) || 0) + 1);
    }
    if (scan.user_id && scan.created_at >= d30) {
      ai30dByUser.set(scan.user_id, (ai30dByUser.get(scan.user_id) || 0) + 1);
    }
  }

  // Per-member order & activity counts
  const ordersByStatus: Record<string, number> = {};
  const assignedOrdersByUser = new Map<string, number>();
  const completedOrdersByUser = new Map<string, number>();

  for (const o of orders ?? []) {
    ordersByStatus[o.status as string] = (ordersByStatus[o.status as string] ?? 0) + 1;
    if (o.assigned_to) {
      assignedOrdersByUser.set(o.assigned_to, (assignedOrdersByUser.get(o.assigned_to) || 0) + 1);
      if (o.status === 'Delivered' || o.status === 'Completed' || o.status === 'Ready') {
        completedOrdersByUser.set(o.assigned_to, (completedOrdersByUser.get(o.assigned_to) || 0) + 1);
      }
    }
  }

  const actions7dByUser = new Map<string, number>();
  const actions30dByUser = new Map<string, number>();
  const shopActivity: ShopStaffActivityItem[] = [];

  const bumpUserAction = (userId: string | null, createdAt: string) => {
    if (!userId) return;
    actions30dByUser.set(userId, (actions30dByUser.get(userId) || 0) + 1);
    if (createdAt >= d7) {
      actions7dByUser.set(userId, (actions7dByUser.get(userId) || 0) + 1);
    }
  };

  // 1. Audit log entries (exact actor_id + actor_name)
  for (const row of shopAuditRows ?? []) {
    const profile = row.actor_id ? profileById.get(row.actor_id) : undefined;
    const classified = classifyShopAuditAction(row.action);
    bumpUserAction(row.actor_id, row.created_at);
    shopActivity.push({
      id: `audit-${row.id}`,
      shopId: row.shop_id,
      shopName: shopNameById.get(row.shop_id) || org.name,
      actorId: row.actor_id ?? null,
      actorName: profile?.name || row.actor_name || fallbackOwnerName,
      actorRole: profile?.role || 'Member',
      category: classified.category,
      actionRaw: row.action,
      actionLabel: classified.label,
      details: row.entity_type || null,
      createdAt: row.created_at,
    });
  }

  // 2. XP ledger actions (exact user_id)
  for (const row of shopXpRows ?? []) {
    const profile = row.user_id ? profileById.get(row.user_id) : undefined;
    const classified = classifyShopAuditAction(row.action_type || 'craft');
    bumpUserAction(row.user_id, row.created_at);
    shopActivity.push({
      id: `xp-${row.id}`,
      shopId: row.shop_id,
      shopName: shopNameById.get(row.shop_id) || org.name,
      actorId: row.user_id ?? null,
      actorName: profile?.name || fallbackOwnerName,
      actorRole: profile?.role || 'Owner',
      category: classified.category,
      actionRaw: row.action_type || 'craft',
      actionLabel: row.description || classified.label,
      details: row.action_type ? row.action_type.replace(/_/g, ' ') : null,
      createdAt: row.created_at,
    });
  }

  // 3. AI Smart Captures (exact user_id)
  for (const scan of aiScanRows) {
    const profile = scan.user_id ? profileById.get(scan.user_id) : undefined;
    const isVoice = typeof scan.notebook_label === 'string' && scan.notebook_label.toLowerCase().includes('voice');
    bumpUserAction(scan.user_id, scan.created_at);
    shopActivity.push({
      id: `ai-${scan.id}`,
      shopId: scan.shop_id,
      shopName: shopNameById.get(scan.shop_id) || org.name,
      actorId: scan.user_id ?? null,
      actorName: profile?.name || fallbackOwnerName,
      actorRole: profile?.role || 'Owner',
      category: 'ai',
      actionRaw: isVoice ? 'ai.voice_capture' : 'ai.notebook_scan',
      actionLabel: isVoice ? 'Used AI Voice Measurement Capture' : 'Scanned Measurement Notebook',
      details: isVoice
        ? 'AI Voice Tape'
        : `${scan.clients_detected_count || 0} client${scan.clients_detected_count === 1 ? '' : 's'} detected`,
      createdAt: scan.created_at,
    });
  }

  // 4. Recent orders (30d)
  for (const o of (orders ?? []).slice(0, 60)) {
    if (!o.created_at || o.created_at < d30) continue;
    const assignedProfile = o.assigned_to ? profileById.get(o.assigned_to) : undefined;
    shopActivity.push({
      id: `ord-${o.id}`,
      shopId: o.shop_id,
      shopName: shopNameById.get(o.shop_id) || org.name,
      actorId: assignedProfile?.id ?? org.owner_id ?? null,
      actorName: assignedProfile?.name || fallbackOwnerName,
      actorRole: assignedProfile?.role || 'Owner',
      category: 'order',
      actionRaw: 'order.created',
      actionLabel: `Order booked (${o.status})`,
      details: o.customer_name ? `Client: ${o.customer_name}` : 'Garment order',
      createdAt: o.created_at,
    });
  }

  // 5. Recent payments (30d)
  for (const pay of recentPayments ?? []) {
    shopActivity.push({
      id: `pay-${pay.id}`,
      shopId: pay.shop_id,
      shopName: shopNameById.get(pay.shop_id) || org.name,
      actorId: org.owner_id ?? null,
      actorName: fallbackOwnerName,
      actorRole: 'Owner',
      category: 'payment',
      actionRaw: 'payment.logged',
      actionLabel: `Payment recorded (₦${Number(pay.amount || 0).toLocaleString('en-NG')})`,
      details: pay.method ? `Method: ${String(pay.method).toUpperCase()}` : 'Payment',
      createdAt: pay.created_at,
    });
  }

  // 6. Recent expenses (30d)
  for (const exp of recentExpenses ?? []) {
    shopActivity.push({
      id: `exp-${exp.id}`,
      shopId: exp.shop_id,
      shopName: shopNameById.get(exp.shop_id) || org.name,
      actorId: org.owner_id ?? null,
      actorName: fallbackOwnerName,
      actorRole: 'Owner',
      category: 'expense',
      actionRaw: 'expense.logged',
      actionLabel: `Expense logged (₦${Number(exp.amount || 0).toLocaleString('en-NG')})`,
      details: exp.category || exp.description || 'Workshop expense',
      createdAt: exp.created_at,
    });
  }

  shopActivity.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  // Client Tracking Link Usage for this organization (confirmed real customer opens only)
  const openedOrgOrders: ClientTrackingOpenedOrder[] = [];
  let orgTotalClientOpens = 0;
  let orgRepeatCheckedCount = 0;
  for (const o of orders ?? []) {
    const view = extractTrackingLinkView((o as { metadata?: unknown }).metadata);
    if (view.viewsCount <= 0) continue;
    orgTotalClientOpens += view.viewsCount;
    if (view.viewsCount >= 2) orgRepeatCheckedCount += 1;
    openedOrgOrders.push({
      orderId: o.id,
      shopId: o.shop_id,
      orgId: org.id,
      shopName: shopNameById.get(o.shop_id) || org.name,
      customerName: o.customer_name || 'Client',
      status: o.status || 'Documented',
      viewsCount: view.viewsCount,
      firstViewedAt: view.firstViewedAt,
      lastViewedAt: view.lastViewedAt,
    });
  }
  openedOrgOrders.sort((a, b) => ((a.lastViewedAt || '') < (b.lastViewedAt || '') ? 1 : -1));

  return {
    id: org.id,
    name: org.name,
    createdAt: org.created_at,
    ownerId: org.owner_id ?? null,
    ownerEmail: owner?.email ?? null,
    ownerName: owner?.name ?? null,
    affiliateCode: org.referral_code_raw,
    shops: shopList.map((s) => ({
      id: s.id,
      name: s.name,
      slug: s.slug ?? null,
      isPrimary: s.is_primary,
      businessMode: (s.business_mode as 'bespoke' | 'rtw' | 'hybrid' | null) ?? 'bespoke',
      subscriptionStatus: s.subscription_status,
      subscriptionPlan: s.subscription_plan,
      currentPeriodEnd: s.current_period_end,
      graceExpiresAt: s.grace_expires_at,
      streakCurrent: Number(s.streak_current) || 0,
      streakBest: Number(s.streak_best) || 0,
      streakFreezes: Number(s.streak_freezes) || 0,
      xp: Number(s.xp) || 0,
      phone: (s as { phone?: string | null }).phone ?? null,
      address: (s as { address?: string | null }).address ?? null,
      currency: (s as { currency?: string | null }).currency ?? 'NGN',
      dailyCapacity: (s as { daily_capacity?: number | null }).daily_capacity ?? null,
      vacationMode: Boolean((s as { vacation_mode?: boolean | null }).vacation_mode),
      aiCapturesToday: aiTodayByShop.get(s.id) || 0,
      aiCapturesMonth: aiMonthByShop.get(s.id) || 0,
      createdAt: s.created_at ?? null,
    })),
    customerCount,
    orderCount: (orders ?? []).length,
    ordersByStatus,
    trackingLinkUsage: {
      ordersOpenedCount: openedOrgOrders.length,
      totalClientOpens: orgTotalClientOpens,
      repeatCheckedOrdersCount: orgRepeatCheckedCount,
      orders: openedOrgOrders,
    },
    staffCount: (teamProfiles ?? []).length,
    team: (teamProfiles ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      email: p.email,
      role: p.role,
      shopId: p.shop_id ?? null,
      avatarUrl: p.avatar_url,
      lastActiveAt: p.last_active_at,
      isOnlineNow: Boolean(p.last_active_at && p.last_active_at >= onlineThreshold),
      createdAt: p.created_at,
      active: p.active,
      assignedOrdersCount: assignedOrdersByUser.get(p.id) || 0,
      completedOrdersCount: completedOrdersByUser.get(p.id) || 0,
      actions7d: actions7dByUser.get(p.id) || 0,
      actions30d: actions30dByUser.get(p.id) || 0,
      aiCaptures30d: ai30dByUser.get(p.id) || 0,
    })),
    shopActivity: shopActivity.slice(0, 120),
    billingEvents: (billingEvents ?? []).map((e) => ({
      eventType: e.event_type,
      status: e.status,
      amountKobo: e.amount_kobo,
      createdAt: e.created_at,
    })),
    auditLogs: (auditLogs ?? []).map((l) => ({
      id: l.id,
      adminName: l.admin_name,
      action: l.action,
      targetType: l.target_type,
      targetId: l.target_id,
      diff: l.diff as Record<string, unknown> | null,
      createdAt: l.created_at,
    })),
  };
}

/** Fire-and-forget: a missing audit row should never fail the admin
 *  action it's logging. Called from every mutating action in
 *  app/(admin)/admin/affiliates/actions.ts. */
export async function logAdminAction(params: {
  adminUserId: string;
  adminName: string | null;
  action: string;
  targetType: string;
  targetId?: string;
  diff?: Record<string, unknown>;
}) {
  try {
    const admin = createAdminClient();
    await admin.from('admin_audit_log').insert({
      admin_user_id: params.adminUserId,
      admin_name: params.adminName,
      action: params.action,
      target_type: params.targetType,
      target_id: params.targetId ?? null,
      diff: params.diff ?? null,
    });
  } catch (err) {
    console.error('logAdminAction failed:', err);
  }
}

export interface AdminAuditLogEntry {
  id: string;
  adminName: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  diff: Record<string, unknown> | null;
  createdAt: string;
}

export async function getAdminAuditLog(limit = 100): Promise<AdminAuditLogEntry[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from('admin_audit_log')
    .select('id, admin_name, action, target_type, target_id, diff, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  return (data ?? []).map((e) => ({
    id: e.id,
    adminName: e.admin_name,
    action: e.action,
    targetType: e.target_type,
    targetId: e.target_id,
    diff: e.diff,
    createdAt: e.created_at,
  }));
}

export interface ActiveUserStats {
  onlineNow: number;
  dailyActive: number;
  weeklyActive: number;
  monthlyActive: number;
  actionPerformers: {
    shopId: string;
    orgName: string;
    actionCount: number;
    actionBreakdown: { action: string; count: number }[];
  }[];
  globalActionDistribution: { action: string; count: number }[];
  recentActivityFeed: { actorName: string; orgName: string; action: string; entityType: string; createdAt: string }[];
  engagementByRole: { role: string; count: number }[];
}

export async function getActiveUsersStats(): Promise<ActiveUserStats> {
  const admin = createAdminClient();
  const now = new Date();

  // Thresholds
  const onlineThreshold = new Date(now.getTime() - 15 * 60 * 1000).toISOString(); // 15 mins
  const dailyThreshold = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const weeklyThreshold = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const monthlyThreshold = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

  try {
    // 1. Fetch active counts from profiles
    // We filter out discarded accounts by joining orgs, but for speed on dashboard, 
    // we can just check if last_active_at > threshold.
    // However, it's safer to ensure they belong to valid orgs. Since we don't have a 
    // direct relation from profiles to organizations (it goes profiles -> shops -> orgs),
    // we'll just query profiles directly.
    const { data: profiles } = await admin
      .from('profiles')
      .select('id, last_active_at, role')
      .not('last_active_at', 'is', null)
      .gte('last_active_at', monthlyThreshold);

    const activeProfiles = profiles || [];
    
    let onlineNow = 0;
    let dailyActive = 0;
    let weeklyActive = 0;
    const monthlyActive = activeProfiles.length;

    const roleCounts: Record<string, number> = {};
    for (const p of activeProfiles) {
      if (!p.last_active_at) continue;
      if (p.last_active_at >= onlineThreshold) onlineNow++;
      if (p.last_active_at >= dailyThreshold) {
        dailyActive++;
        // Track engagement by role for DAU
        const r = p.role || 'Unknown';
        roleCounts[r] = (roleCounts[r] || 0) + 1;
      }
      if (p.last_active_at >= weeklyThreshold) weeklyActive++;
    }
    
    const engagementByRole = Object.entries(roleCounts)
      .map(([role, count]) => ({ role, count }))
      .sort((a, b) => b.count - a.count);

    // 2. Fetch action performers (Power Users) from BOTH audit_log AND xp_ledger
    // (because xp_ledger records order creations, customer additions, measurement updates,
    // and stage transitions that weren't previously written to audit_log)
    const [{ data: actions }, { data: xpActions }] = await Promise.all([
      admin
        .from('audit_log')
        .select('shop_id, created_at, action, actor_name, entity_type')
        .gte('created_at', weeklyThreshold)
        .order('created_at', { ascending: false }),
      admin
        .from('xp_ledger')
        .select('shop_id, created_at, action_type, user_id')
        .neq('action_type', 'daily_login')
        .gte('created_at', weeklyThreshold)
        .order('created_at', { ascending: false }),
    ]);

    // Group actions by shopId and globally
    const actionCounts: Record<string, { total: number; breakdown: Record<string, number> }> = {};
    const globalDist: Record<string, number> = {};
    const combinedFeed: {
      shop_id: string;
      created_at: string;
      action: string;
      actor_name: string;
      entity_type: string;
    }[] = [];

    for (const actionRow of actions || []) {
      if (!actionRow.shop_id) continue;
      if (!actionCounts[actionRow.shop_id]) {
        actionCounts[actionRow.shop_id] = { total: 0, breakdown: {} };
      }
      actionCounts[actionRow.shop_id].total++;
      const act = actionRow.action || 'Unknown';
      actionCounts[actionRow.shop_id].breakdown[act] = (actionCounts[actionRow.shop_id].breakdown[act] || 0) + 1;
      globalDist[act] = (globalDist[act] || 0) + 1;
      combinedFeed.push({
        shop_id: actionRow.shop_id,
        created_at: actionRow.created_at,
        action: act,
        actor_name: actionRow.actor_name || 'Tailor',
        entity_type: actionRow.entity_type || 'shop',
      });
    }

    for (const xpRow of xpActions || []) {
      if (!xpRow.shop_id) continue;
      // Avoid double counting actions that are already in audit_log (like order_stage_move / payment_logged)
      // unless audit_log had no entries for this shop
      const act = `craft.${xpRow.action_type || 'activity'}`;
      if (!actionCounts[xpRow.shop_id]) {
        actionCounts[xpRow.shop_id] = { total: 0, breakdown: {} };
      }
      actionCounts[xpRow.shop_id].total++;
      actionCounts[xpRow.shop_id].breakdown[act] = (actionCounts[xpRow.shop_id].breakdown[act] || 0) + 1;
      globalDist[act] = (globalDist[act] || 0) + 1;
      combinedFeed.push({
        shop_id: xpRow.shop_id,
        created_at: xpRow.created_at,
        action: act,
        actor_name: 'Shop Member',
        entity_type: 'workshop',
      });
    }

    combinedFeed.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    const feedRows = combinedFeed.slice(0, 50); // top 50 recent

    const globalActionDistribution = Object.entries(globalDist)
      .map(([action, count]) => ({ action, count }))
      .sort((a, b) => b.count - a.count);

    // Resolve shop_ids to org names
    const shopIds = Object.keys(actionCounts);
    let actionPerformers: ActiveUserStats['actionPerformers'] = [];
    let recentActivityFeed: ActiveUserStats['recentActivityFeed'] = [];

    if (shopIds.length > 0) {
      const { data: shops } = await admin
        .from('shops')
        .select('id, name, org_id')
        .in('id', shopIds);
        
      if (shops && shops.length > 0) {
        // Fetch orgs to ensure owner_id is not null (active accounts)
        const orgIds = [...new Set(shops.map(s => s.org_id))];
        const { data: orgs } = await admin
          .from('organizations')
          .select('id, name, owner_id')
          .in('id', orgIds)
          .not('owner_id', 'is', null);

        const validOrgs = new Map((orgs || []).map(o => [o.id, o.name]));

        actionPerformers = shops
          .filter(s => validOrgs.has(s.org_id))
          .map(s => {
            const counts = actionCounts[s.id] || { total: 0, breakdown: {} };
            const breakdown = Object.entries(counts.breakdown)
              .map(([action, count]) => ({ action, count }))
              .sort((a, b) => b.count - a.count);
            return {
              shopId: s.id,
              orgName: validOrgs.get(s.org_id) || s.name,
              actionCount: counts.total,
              actionBreakdown: breakdown,
            };
          })
          .sort((a, b) => b.actionCount - a.actionCount);
          
        const shopIdToOrgName = new Map(
          shops.map(s => [s.id, validOrgs.get(s.org_id) || s.name])
        );
        
        recentActivityFeed = feedRows.map(r => ({
          actorName: r.actor_name || 'Unknown',
          orgName: shopIdToOrgName.get(r.shop_id) || 'Unknown Shop',
          action: r.action || 'Unknown',
          entityType: r.entity_type || 'Unknown',
          createdAt: r.created_at
        }));
      }
    }

    return {
      onlineNow,
      dailyActive,
      weeklyActive,
      monthlyActive,
      actionPerformers,
      globalActionDistribution,
      recentActivityFeed,
      engagementByRole
    };
  } catch (error) {
    console.error("Error fetching active user stats:", error);
    // Return empty stats if the column doesn't exist yet
    return {
      onlineNow: 0,
      dailyActive: 0,
      weeklyActive: 0,
      monthlyActive: 0,
      actionPerformers: [],
      globalActionDistribution: [],
      recentActivityFeed: [],
      engagementByRole: []
    };
  }
}

/**
 * Extracts confirmed client tracking-link view metrics from `orders.metadata`.
 * Only counts real customer opens recorded by `getPublicOrderView` (bots and
 * tailor/staff devices are already excluded at write time).
 */
export function extractTrackingLinkView(metadata: unknown): {
  viewsCount: number;
  firstViewedAt: string | null;
  lastViewedAt: string | null;
} {
  if (!metadata || typeof metadata !== 'object') {
    return { viewsCount: 0, firstViewedAt: null, lastViewedAt: null };
  }
  const m = metadata as Record<string, unknown>;
  const firstViewedAt = typeof m.clientViewedAt === 'string' && m.clientViewedAt ? m.clientViewedAt : null;
  const lastViewedAt =
    typeof m.clientLastViewedAt === 'string' && m.clientLastViewedAt
      ? m.clientLastViewedAt
      : firstViewedAt;
  const rawCount = typeof m.clientViewsCount === 'number' && Number.isFinite(m.clientViewsCount)
    ? Math.max(0, Math.floor(m.clientViewsCount))
    : 0;
  const viewsCount = rawCount > 0 ? rawCount : firstViewedAt ? 1 : 0;
  return { viewsCount, firstViewedAt, lastViewedAt };
}

/**
 * Platform-wide confirmed client tracking-link usage across all active workshops.
 */
export async function getClientTrackingLinkUsage(): Promise<ClientTrackingLinkUsageStats> {
  const admin = createAdminClient();
  const d7 = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  try {
    const { data, error } = await admin
      .from('orders')
      .select('id, shop_id, customer_name, status, metadata, shops!inner(id, name, org_id, owner_id)')
      .not('shops.owner_id', 'is', null)
      .not('metadata->>clientViewedAt', 'is', null)
      .limit(1000);

    if (error || !data) {
      return {
        ordersOpenedCount: 0,
        totalClientOpens: 0,
        repeatCheckedOrdersCount: 0,
        opensLast7d: 0,
        avgOpensPerOrder: 0,
        topShops: [],
        recentOpenedOrders: [],
      };
    }

    const openedOrders: ClientTrackingOpenedOrder[] = [];
    const shopAgg = new Map<string, ClientTrackingTopShop>();
    let totalClientOpens = 0;
    let repeatCheckedOrdersCount = 0;
    let opensLast7d = 0;

    for (const row of data as unknown as Array<{
      id: string;
      shop_id: string;
      customer_name: string | null;
      status: string | null;
      metadata: unknown;
      shops: { id: string; name: string | null; org_id: string | null } | Array<{ id: string; name: string | null; org_id: string | null }>;
    }>) {
      const view = extractTrackingLinkView(row.metadata);
      if (view.viewsCount <= 0) continue;

      const shopInfo = Array.isArray(row.shops) ? row.shops[0] : row.shops;
      const shopId = shopInfo?.id || row.shop_id;
      const orgId = shopInfo?.org_id || '';
      const shopName = shopInfo?.name || 'Workshop';

      totalClientOpens += view.viewsCount;
      if (view.viewsCount >= 2) repeatCheckedOrdersCount += 1;
      if (view.lastViewedAt && view.lastViewedAt >= d7) opensLast7d += 1;

      openedOrders.push({
        orderId: row.id,
        shopId,
        orgId,
        shopName,
        customerName: row.customer_name || 'Client',
        status: row.status || 'Documented',
        viewsCount: view.viewsCount,
        firstViewedAt: view.firstViewedAt,
        lastViewedAt: view.lastViewedAt,
      });

      const existing = shopAgg.get(shopId);
      if (!existing) {
        shopAgg.set(shopId, {
          shopId,
          orgId,
          shopName,
          ordersOpened: 1,
          totalOpens: view.viewsCount,
          lastOpenedAt: view.lastViewedAt,
        });
      } else {
        existing.ordersOpened += 1;
        existing.totalOpens += view.viewsCount;
        if (view.lastViewedAt && (!existing.lastOpenedAt || view.lastViewedAt > existing.lastOpenedAt)) {
          existing.lastOpenedAt = view.lastViewedAt;
        }
      }
    }

    openedOrders.sort((a, b) => ((a.lastViewedAt || '') < (b.lastViewedAt || '') ? 1 : -1));
    const topShops = Array.from(shopAgg.values())
      .sort((a, b) => b.totalOpens - a.totalOpens || b.ordersOpened - a.ordersOpened)
      .slice(0, 8);

    return {
      ordersOpenedCount: openedOrders.length,
      totalClientOpens,
      repeatCheckedOrdersCount,
      opensLast7d,
      avgOpensPerOrder: openedOrders.length > 0 ? Number((totalClientOpens / openedOrders.length).toFixed(1)) : 0,
      topShops,
      recentOpenedOrders: openedOrders.slice(0, 12),
    };
  } catch (error) {
    console.error('Error fetching client tracking link usage:', error);
    return {
      ordersOpenedCount: 0,
      totalClientOpens: 0,
      repeatCheckedOrdersCount: 0,
      opensLast7d: 0,
      avgOpensPerOrder: 0,
      topShops: [],
      recentOpenedOrders: [],
    };
  }
}

export interface DeletedAccountRecord {
  id: string;
  accountType: 'shop' | 'staff';
  shopId: string | null;
  orgId: string | null;
  shopName: string | null;
  ownerName: string | null;
  subscriptionStatus: string | null;
  subscriptionPlan: string | null;
  ordersCount: number;
  customersCount: number;
  staffCount: number;
  streakCurrent: number;
  streakBest: number;
  xp: number;
  shopCreatedAt: string | null;
  deletedAt: string;
}

export async function getDeletedAccounts(limit = 50): Promise<DeletedAccountRecord[]> {
  const admin = createAdminClient();
  try {
    const { data, error } = await admin
      .from('deleted_accounts_log')
      .select(
        'id, account_type, shop_id, org_id, shop_name, owner_name, subscription_status, subscription_plan, orders_count, customers_count, staff_count, streak_current, streak_best, xp, shop_created_at, deleted_at'
      )
      .order('deleted_at', { ascending: false })
      .limit(limit);

    if (error || !data) return [];

    return data.map((row) => ({
      id: row.id,
      accountType: row.account_type === 'staff' ? 'staff' : 'shop',
      shopId: row.shop_id ?? null,
      orgId: row.org_id ?? null,
      shopName: row.shop_name ?? null,
      ownerName: row.owner_name ?? null,
      subscriptionStatus: row.subscription_status ?? null,
      subscriptionPlan: row.subscription_plan ?? null,
      ordersCount: Number(row.orders_count) || 0,
      customersCount: Number(row.customers_count) || 0,
      staffCount: Number(row.staff_count) || 0,
      streakCurrent: Number(row.streak_current) || 0,
      streakBest: Number(row.streak_best) || 0,
      xp: Number(row.xp) || 0,
      shopCreatedAt: row.shop_created_at ?? null,
      deletedAt: row.deleted_at,
    }));
  } catch {
    return [];
  }
}
