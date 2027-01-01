'use server';

import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit } from '@/lib/rateLimit';
import { logAudit } from '@/lib/audit';
import {
  PRO_ALLOWED_CRAFT_ROLES,
  checkOrderQuota,
  getOrgSubscriptionRecord,
  getStaffSeatLimit,
  hasBusinessAccess,
  isOrgPremium,
  isOrgPremiumByOrgId,
} from '@/lib/subscription';
import { createAtelierNotification } from '@/lib/notifications';
import { toOrderSlug } from '@/lib/slugs';
import { isXpSystemEnabled, recordServerXpLedger } from '@/lib/xp';
import { formatUserFriendlyError } from '@/lib/supabaseErrors';
import { APP_CONFIG } from '@/lib/config';
import { ROUTES } from '@/lib/routes';

const STAGE_BADGE_ICON: Record<OrderStatus, string> = {
  Documented: 'assignment',
  Cutting: 'content_cut',
  Sewing: 'settings',
  Ready: 'check_circle',
  Delivered: 'inventory_2',
};
import { formatCurrency } from '@/lib/formatters';
import { validatePhoneNumber } from '@/lib/phoneValidation';
import { resolveCanonicalStyleName } from '@/lib/constants';
import type { AtelierCraftRole, Order, Customer, OrderStatus, Measurements, User, Shop, Role, OrderComment, StylePhotoSubmission, OutreachLogEntry, PortfolioPhotoOverride, AuditLogEntry, ShopException, InventoryItem, CalendarEvent, CalendarEventType } from '@/lib/types';
import { canViewCustomerContact, isOwnerLikeRole, redactCustomerContact } from '@/lib/types';
import {
  computeOrderCashCollectedInRange,
  computeOrderCashSplitInRange,
  computeReceivablesSummary,
  getExpenseTimestampMs,
  getCalendarMonthBounds,
  isMsInRange,
} from '@/lib/finance';

// ----------------------------------------------------------------------
// Row <-> App-type mappers
// ----------------------------------------------------------------------
// The database uses snake_case columns; the app's TypeScript types use
// camelCase. These functions are the single place that translates between
// the two, so the rest of the app never has to think about column names.

// --- SHOP EXCEPTIONS ---

export async function logShopExceptionAction(
  shopId: string,
  type: string,
  reason?: string,
  orderId?: string,
  endDate?: string
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Unauthorized' };

  // Just blindly insert it using RLS for security
  const { error } = await supabase
    .from('shop_exceptions')
    .insert({
      shop_id: shopId,
      type,
      reason,
      order_id: orderId,
      end_date: endDate,
      created_by: user.id
    });

  if (error) {
    console.error('Failed to log exception:', error);
    return { error: 'Failed to log exception' };
  }

  return { success: true };
}

export async function getShopExceptionsAction(shopId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Unauthorized' };

  const { data, error } = await supabase
    .from('shop_exceptions')
    .select('*')
    .eq('shop_id', shopId);

  if (error) {
    console.error('Failed to get exceptions:', error);
    return { error: 'Failed to get exceptions' };
  }

  return { exceptions: data };
}

export async function resolveShopExceptionAction(exceptionId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Unauthorized' };

  const { error } = await supabase
    .from('shop_exceptions')
    .update({ end_date: new Date().toISOString() })
    .eq('id', exceptionId);

  if (error) {
    console.error('Failed to resolve exception:', error);
    return { error: 'Failed to resolve exception' };
  }

  return { success: true };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function orderFromRow(row: any): Order {
  return {
    id: row.id,
    shopId: row.shop_id,
    customerId: row.customer_id,
    customerName: row.customer_name,
    orderDetails: row.order_details,
    totalBill: row.total_bill,
    depositPaid: row.deposit_paid,
    status: row.status,
    assignedTo: row.assigned_to || undefined,
    assignedToName: row.assigned_to_name || undefined,
    dueDate: row.due_date || undefined,
    priority: row.priority,
    measurements: row.measurements || undefined,
    images: row.images || [],
    inspirationImages: row.inspiration_images || [],
    batchId: row.batch_id || undefined,
    lastCommentAt: row.last_comment_at || undefined,
    commentsSeenAt: row.comments_seen_at || undefined,
    statusHistory: row.status_history || [],
    payments: row.payments || [],
    styleName: row.style_name || undefined,
    materialSuppliedBy: row.material_supplied_by || 'shop',
    materialCost: row.material_cost || 0,
    otherCosts: row.other_costs || 0,
    lastReminderAt: row.last_reminder_at || undefined,
    includeTrackingLink: row.include_tracking_link,
    isInternalBatch: row.is_internal_batch || false,
    batchSizes: row.batch_sizes || undefined,
    fabricPreShrunk: row.metadata?.fabricPreShrunk ?? undefined,
    remnantsReturned: row.metadata?.remnantsReturned ?? undefined,
    artisanAssignments: row.metadata?.artisanAssignments ?? undefined,
    isRescueJob: row.metadata?.isRescueJob ?? undefined,
    requiresToile: row.metadata?.requiresToile ?? undefined,
    customPockets: row.metadata?.customPockets ?? undefined,
    courierDetails: row.metadata?.courierDetails ?? undefined,
    shippingDetails: row.metadata?.shippingDetails ?? undefined,
    metadata: row.metadata || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function orderToRow(shopId: string, o: Partial<Order>) {
  const row: Record<string, unknown> = {};
  if (o.id && UUID_RE.test(o.id)) row.id = o.id;
  if (shopId) row.shop_id = shopId;
  if (o.customerId !== undefined) row.customer_id = o.customerId;
  if (o.customerName !== undefined) row.customer_name = o.customerName;
  if (o.orderDetails !== undefined) row.order_details = o.orderDetails;
  if (o.totalBill !== undefined) row.total_bill = o.totalBill;
  if (o.depositPaid !== undefined) row.deposit_paid = o.depositPaid;
  if (o.status !== undefined) row.status = o.status;
  if (o.assignedTo !== undefined) row.assigned_to = o.assignedTo || null;
  if (o.assignedToName !== undefined) row.assigned_to_name = o.assignedToName || null;
  if (o.dueDate !== undefined) row.due_date = o.dueDate || null;
  if (o.priority !== undefined) row.priority = o.priority;
  if (o.measurements !== undefined) row.measurements = o.measurements;
  if (o.images !== undefined) row.images = o.images;
  if (o.inspirationImages !== undefined) row.inspiration_images = o.inspirationImages;
  if (o.batchId !== undefined) row.batch_id = o.batchId || null;
  if (o.commentsSeenAt !== undefined) row.comments_seen_at = o.commentsSeenAt || null;
  if (o.statusHistory !== undefined) row.status_history = o.statusHistory;
  if (o.payments !== undefined) row.payments = o.payments;
  if (o.styleName !== undefined) row.style_name = o.styleName || null;
  if (o.materialSuppliedBy !== undefined) row.material_supplied_by = o.materialSuppliedBy;
  if (o.materialCost !== undefined) row.material_cost = o.materialCost;
  if (o.otherCosts !== undefined) row.other_costs = o.otherCosts;
  if (o.includeTrackingLink !== undefined) row.include_tracking_link = o.includeTrackingLink;
  if (o.isInternalBatch !== undefined) row.is_internal_batch = o.isInternalBatch;
  if (o.batchSizes !== undefined) row.batch_sizes = o.batchSizes;

  const metadata: Record<string, unknown> = {};
  if (o.fabricPreShrunk !== undefined) metadata.fabricPreShrunk = o.fabricPreShrunk;
  if (o.remnantsReturned !== undefined) metadata.remnantsReturned = o.remnantsReturned;
  if (o.artisanAssignments !== undefined) metadata.artisanAssignments = o.artisanAssignments;
  if (o.isRescueJob !== undefined) metadata.isRescueJob = o.isRescueJob;
  if (o.requiresToile !== undefined) metadata.requiresToile = o.requiresToile;
  if (o.customPockets !== undefined) metadata.customPockets = o.customPockets;
  if (o.courierDetails !== undefined) metadata.courierDetails = o.courierDetails;
  if (o.shippingDetails !== undefined) metadata.shippingDetails = o.shippingDetails;
  if (Object.keys(metadata).length > 0) row.metadata = metadata;

  return row;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function orderCommentFromRow(row: any): OrderComment {
  return {
    id: row.id,
    orderId: row.order_id,
    message: row.message,
    stage: row.stage,
    createdAt: row.created_at,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function customerFromRow(row: any): Customer {
  return {
    id: row.id,
    shopId: row.shop_id,
    fullName: row.full_name,
    whatsappNumber: row.whatsapp_number,
    gender: row.gender,
    preferredStyles: row.preferred_styles || undefined,
    measurements: row.measurements || undefined,
    measurementsUpdatedAt: row.measurements_updated_at || undefined,
    measurementsHistory: row.measurements_history || undefined,
    measurementNotes: row.measurement_notes || undefined,
    styleMeasurements: row.style_measurements && Object.keys(row.style_measurements).length > 0 ? row.style_measurements : undefined,
    fabrics: row.fabrics || undefined,
    address: row.address || undefined,
    secondaryPhone: row.metadata?.secondaryPhone || undefined,
    payerName: row.metadata?.payerName || undefined,
    birthdate: row.birthdate || undefined,
    wallet_balance: row.wallet_balance !== undefined && row.wallet_balance !== null ? Number(row.wallet_balance) : 0,
    createdAt: row.created_at,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function userFromRow(row: any): User {
  return {
    uid: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    shopId: row.shop_id,
    orgId: row.org_id,
    active: row.active,
    avatarUrl: row.avatar_url || undefined,
    payrollType: row.payroll_type || undefined,
    payrollAmount: row.payroll_amount || undefined,
    craftRole: row.craft_role || undefined,
    createdAt: row.created_at,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function exceptionFromRow(row: any): ShopException {
  return {
    id: row.id,
    shopId: row.shop_id,
    orderId: row.order_id,
    type: row.type,
    reason: row.reason,
    startDate: row.start_date,
    endDate: row.end_date,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function shopFromRow(row: any): Shop {
  const fallbackSlug = row.name
    ? row.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    : 'studio';

  return {
    id: row.id,
    slug: row.slug || fallbackSlug,
    name: row.name,
    currency: row.currency,
    phone: row.phone || undefined,
    address: row.address || undefined,
    ownerUid: row.owner_id,
    createdAt: row.created_at,
    orgId: row.org_id,
    isPrimary: row.is_primary,
    weeklyCapacity: row.weekly_capacity,
    dailyCapacity: row.daily_capacity,
    customStyles: row.custom_styles || [],
    logoUrl: row.logo_url || undefined,
    outreachTemplate: row.outreach_template || undefined,
    stageMessageTemplates: row.stage_message_templates || {},
    portfolioTemplate: row.portfolio_template || 'modern',
    portfolioAccent: row.portfolio_accent || 'indigo',
    portfolioSettings: row.portfolio_settings || {},
    country: row.country || row.portfolio_settings?.country || undefined,
    countryCode: row.country_code || row.portfolio_settings?.countryCode || undefined,
    eventPhotoTemplate: row.event_photo_template || row.portfolio_settings?.eventPhotoTemplate || undefined,
    socialLinks: row.social_links || row.portfolio_settings?.socialLinks || undefined,
    bankDetails: row.bank_details || row.portfolio_settings?.bankDetails || undefined,
    paystackCustomerCode: row.paystack_customer_code || undefined,
    paystackSubscriptionCode: row.paystack_subscription_code || undefined,
    subscriptionPlan: row.subscription_plan || undefined,
    subscriptionStatus: row.subscription_status || 'free',
    currentPeriodEnd: row.current_period_end || undefined,
    graceExpiresAt: row.grace_expires_at || undefined,
    trialEndsAt: row.trial_ends_at || undefined,
    trialUsedAt: row.trial_used_at || undefined,
    defaultTrackingLinkEnabled: row.default_tracking_link_enabled ?? true,
    streakCurrent: row.streak_current || 0,
    streakBest: row.streak_best || 0,
    streakFreezes: row.streak_freezes || 0,
    workDays: row.work_days || [1, 2, 3, 4, 5, 6],
    vacationMode: row.vacation_mode || false,
    xp: row.xp || 0,
    gems: row.gems || 0,
    dailyQuests: row.daily_quests || {},
    streakLastCountedAt: row.streak_last_counted_at || undefined,
    onboardingGoal: row.onboarding_goal || undefined,
    monthlyRevenueTarget: row.monthly_revenue_target !== null ? Number(row.monthly_revenue_target) : undefined,
    businessMode: row.business_mode || 'bespoke',
    referralCode: row.referral_code || undefined,
    referredByShopId: row.referred_by_shop_id || undefined,
    referralRewardClaimed: row.referral_reward_claimed || false,
    buddyShopId: row.buddy_shop_id || undefined,
    buddyStreakCount: row.buddy_streak_count || 0,
    buddyLastActiveAt: row.buddy_last_active_at || undefined,
    restDaysUsedThisWeek: row.rest_days_used_this_week || 0,
    lastRestDayDate: row.last_rest_day_date || undefined,
  };
}

// ----------------------------------------------------------------------
// Reads
// ----------------------------------------------------------------------

/** `shopId` is the ACTIVE BRANCH (orders/staff stay branch-scoped);
 *  `orgId` scopes customers, which are shared across every branch in the
 *  organization. For every org today (exactly one branch), these two ids
 *  point at the same underlying shop row, so behavior is unchanged. */
// Stopgap, not real pagination: at current scale (few shops) this limit
// never actually triggers, but without SOME ceiling here a single shop's
// order/customer history grows forever and this query — already refetched
// in full on every single order/customer/profile mutation via the
// realtime subscription below — would eventually balloon unbounded. Real
// pagination (loading history in pages instead of all-at-once) is the
// proper fix once a shop's numbers genuinely approach this; this just
// stops the worst case from being literally unbounded until then.
const SHOP_BUNDLE_ROW_LIMIT = 2000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function calendarEventFromRow(row: any): CalendarEvent {
  return {
    id: row.id,
    shopId: row.shop_id,
    title: row.title,
    description: row.description || undefined,
    type: row.type as CalendarEventType,
    date: row.date,
    startTime: row.start_time || undefined,
    endTime: row.end_time || undefined,
    relatedOrderId: row.related_order_id || undefined,
    relatedCustomerId: row.related_customer_id || undefined,
    assignedTo: row.assigned_to || undefined,
    status: row.status || 'pending',
    createdAt: row.created_at,
  };
}

function hydrateOrdersWithPayments(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  orderRows: any[] | null | undefined,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  paymentRows: any[] | null | undefined
): Order[] {
  const paymentsByOrderId = new Map<
    string,
    { id: string; amount: number; method: 'cash' | 'transfer' | 'pos'; timestamp: string; recordedBy: string; recordedByName: string; note?: string }[]
  >();
  for (const p of paymentRows || []) {
    if (!p.order_id) continue;
    const list = paymentsByOrderId.get(p.order_id) || [];
    list.push({
      id: p.id,
      amount: Number(p.amount) || 0,
      method: p.method === 'transfer' || p.method === 'pos' ? p.method : 'cash',
      timestamp: p.created_at || p.date,
      recordedBy: '',
      recordedByName: 'Workshop',
      note: p.reference_note || undefined,
    });
    paymentsByOrderId.set(p.order_id, list);
  }

  return (orderRows || []).map((row) => {
    const mapped = orderFromRow(row);
    const ledgerPayments = paymentsByOrderId.get(mapped.id);
    if (ledgerPayments && ledgerPayments.length > 0) {
      mapped.payments = ledgerPayments;
    }
    return mapped;
  });
}

async function resolveCallerContactPermission(
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<{ canSeeContact: boolean; shopId: string | null }> {
  try {
    const { data: authData } = await supabase.auth.getUser();
    const uid = authData?.user?.id;
    if (!uid) return { canSeeContact: false, shopId: null };
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, craft_role, shop_id')
      .eq('id', uid)
      .maybeSingle();
    if (!profile) return { canSeeContact: false, shopId: null };
    return {
      canSeeContact: canViewCustomerContact(
        profile.role as Role | undefined,
        profile.craft_role as AtelierCraftRole | null | undefined
      ),
      shopId: (profile.shop_id as string | null) ?? null,
    };
  } catch {
    return { canSeeContact: false, shopId: null };
  }
}

export async function getShopBundle(shopId: string, orgId: string) {
  const supabase = await createClient();
  const [authRes, shopRes, customersRes, ordersRes, profilesRes, exceptionsRes, inventoryRes, calendarRes, paymentsRes] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from('shops').select('*').eq('id', shopId).single(),
    supabase.from('customers').select('*').eq('org_id', orgId).order('created_at', { ascending: false }).limit(SHOP_BUNDLE_ROW_LIMIT),
    supabase.from('orders').select('*').eq('shop_id', shopId).order('created_at', { ascending: false }).limit(SHOP_BUNDLE_ROW_LIMIT),
    supabase.from('profiles').select('*').eq('shop_id', shopId),
    supabase.from('shop_exceptions').select('*').eq('shop_id', shopId),
    supabase.from('inventory').select('*').eq('shop_id', shopId),
    supabase.from('calendar_events').select('*').eq('shop_id', shopId).order('date', { ascending: true }).limit(500),
    supabase.from('payments').select('id, order_id, amount, method, date, created_at, reference_note').eq('shop_id', shopId).order('created_at', { ascending: false }).limit(SHOP_BUNDLE_ROW_LIMIT),
  ]);

  if (shopRes.error) console.error('shopRes error:', shopRes.error);
  if (customersRes.error) console.error('customersRes error:', customersRes.error);
  if (ordersRes.error) console.error('ordersRes error:', ordersRes.error);
  if (profilesRes.error) console.error('profilesRes error:', profilesRes.error);
  if (inventoryRes.error) console.error('inventoryRes error:', inventoryRes.error);
  if (calendarRes.error) console.error('calendarRes error:', calendarRes.error);

  // If active branch is not the primary shop, inherit the org's primary subscription status
  if (shopRes.data && !shopRes.data.is_primary) {
    const { data: primaryShop } = await supabase
      .from('shops')
      .select(
        'subscription_status, subscription_plan, current_period_end, grace_expires_at, trial_ends_at, trial_used_at, paystack_customer_code, paystack_subscription_code, subscription_paused_at, subscription_pause_ends_at, subscription_pause_months'
      )
      .eq('org_id', orgId)
      .eq('is_primary', true)
      .maybeSingle();

    if (primaryShop) {
      shopRes.data.subscription_status = primaryShop.subscription_status;
      shopRes.data.subscription_plan = primaryShop.subscription_plan;
      shopRes.data.current_period_end = primaryShop.current_period_end;
      shopRes.data.grace_expires_at = primaryShop.grace_expires_at;
      shopRes.data.trial_ends_at = primaryShop.trial_ends_at;
      shopRes.data.trial_used_at = primaryShop.trial_used_at;
      shopRes.data.paystack_customer_code = primaryShop.paystack_customer_code;
      shopRes.data.paystack_subscription_code = primaryShop.paystack_subscription_code;
      shopRes.data.subscription_paused_at = primaryShop.subscription_paused_at;
      shopRes.data.subscription_pause_ends_at = primaryShop.subscription_pause_ends_at;
      shopRes.data.subscription_pause_months = primaryShop.subscription_pause_months;
    }
  }

  const hydratedOrders = hydrateOrdersWithPayments(ordersRes.data, paymentsRes.data);
  const mappedStaff = (profilesRes.data || []).map(userFromRow);

  // Protect customer contact details from workshop floor staff:
  // Only Owners, Branch Managers, and Front Desk staff receive client phone numbers
  // and the full org directory. Workshop floor staff only receive customers linked to
  // orders in this workshop, with whatsappNumber stripped on the server.
  const callerUid = authRes?.data?.user?.id;
  let callerProfile = callerUid ? mappedStaff.find((m) => m.uid === callerUid) : undefined;
  if (!callerProfile && callerUid) {
    const { data: pRow } = await supabase
      .from('profiles')
      .select('role, craft_role')
      .eq('id', callerUid)
      .maybeSingle();
    if (pRow) {
      callerProfile = {
        role: pRow.role as Role,
        craftRole: pRow.craft_role as AtelierCraftRole | undefined,
      } as User;
    }
  }
  const canSeeContact = callerProfile
    ? canViewCustomerContact(callerProfile.role, callerProfile.craftRole)
    : false;

  const rawCustomers = (customersRes.data || []).map(customerFromRow);
  const scopedCustomers = canSeeContact
    ? rawCustomers
    : (() => {
        const activeOrderCustomerIds = new Set(hydratedOrders.map((o) => o.customerId).filter(Boolean));
        return rawCustomers
          .filter((c) => activeOrderCustomerIds.has(c.id))
          .map(redactCustomerContact);
      })();

  return {
    shop: shopRes.data ? shopFromRow(shopRes.data) : null,
    customers: scopedCustomers,
    orders: hydratedOrders,
    staffMembers: mappedStaff,
    exceptions: (exceptionsRes.data || []).map(exceptionFromRow),
    inventory: (inventoryRes.data || []).map(inventoryItemFromRow),
    calendarEvents: (calendarRes.data || []).map(calendarEventFromRow),
  };
}

/** Dashboard's Collected/Projected/Overdue/Due Today figures via a single
 *  SQL aggregate (get_branch_stats, migration 0021) instead of requiring
 *  the full order list client-side — mirrors the exact overdue/due-today
 *  logic already fixed this session (Documented-status orders are NOT
 *  excluded, only Completed ones are). */
export async function getBranchStats(shopId: string): Promise<{
  collected: number;
  projected: number;
  overdueCount: number;
  dueTodayCount: number;
} | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('get_branch_stats', { p_shop_id: shopId }).single();
  if (error || !data) return null;
  const row = data as { collected: number; projected: number; overdue_count: number; due_today_count: number };
  return {
    collected: Number(row.collected) || 0,
    projected: Number(row.projected) || 0,
    overdueCount: Number(row.overdue_count) || 0,
    dueTodayCount: Number(row.due_today_count) || 0,
  };
}

/** Server-paginated Cold Archive for historical Delivered orders.
 *  Ready for high-volume shops once delivered history exceeds the hot bundle window. */
export async function getDeliveredOrdersArchiveAction({
  shopId,
  search,
  page = 0,
  pageSize = 25,
}: {
  shopId: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ orders: Order[]; total: number; hasMore: boolean; error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { orders: [], total: 0, hasMore: false, error: 'Unauthorized' };

  const safePage = Math.max(0, Math.floor(page));
  const safeSize = Math.min(50, Math.max(1, Math.floor(pageSize)));
  const from = safePage * safeSize;
  const to = from + safeSize - 1;

  let query = supabase
    .from('orders')
    .select('*', { count: 'exact' })
    .eq('shop_id', shopId)
    .eq('status', 'Delivered')
    .order('updated_at', { ascending: false })
    .range(from, to);

  const trimmed = search?.trim();
  if (trimmed) {
    const escaped = trimmed.replace(/[%_,]/g, '');
    if (escaped) {
      query = query.or(`customer_name.ilike.%${escaped}%,order_details.ilike.%${escaped}%,style_name.ilike.%${escaped}%`);
    }
  }

  const { data, count, error } = await query;
  if (error) {
    console.error('Failed to fetch delivered orders archive:', error);
    return { orders: [], total: 0, hasMore: false, error: 'Failed to load delivered archive' };
  }

  const mapped = (data || []).map(orderFromRow);
  const total = count ?? mapped.length;
  return {
    orders: mapped,
    total,
    hasMore: from + mapped.length < total,
  };
}

/** Server-side paginated + searched customer list — keyset pagination on
 *  (created_at, id), search hits the database (ilike on name/phone)
 *  instead of filtering an in-memory array. New infrastructure, not yet
 *  wired into app/(app)/customers/page.tsx: that page's outreach feature
 *  ("reach out to N customers about this style") builds its send queue
 *  from the FULL filtered customer list, not one page at a time — wiring
 *  this in would silently make outreach only see the current page. Use
 *  this for a future customer-list redesign that also reworks outreach,
 *  or anywhere else that doesn't need the complete filtered set at once. */
export async function getCustomersPage({
  orgId,
  search,
  cursor,
  limit = 40,
}: {
  orgId: string;
  search?: string;
  cursor?: { createdAt: string; id: string };
  limit?: number;
}): Promise<{ customers: Customer[]; nextCursor: { createdAt: string; id: string } | null } | { error: string }> {
  const supabase = await createClient();
  const { canSeeContact } = await resolveCallerContactPermission(supabase);
  if (!canSeeContact) {
    return { customers: [], nextCursor: null };
  }

  let query = supabase
    .from('customers')
    .select('*')
    .eq('org_id', orgId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1);

  if (search) {
    const q = search.replace(/[%_]/g, '');
    query = query.or(`full_name.ilike.%${q}%,whatsapp_number.ilike.%${q}%`);
  }
  if (cursor) {
    query = query.or(
      `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`
    );
  }

  const { data, error } = await query;
  if (error) return { error: formatUserFriendlyError(error) };

  const rows = data || [];
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];

  return {
    customers: page.map(customerFromRow),
    nextCursor: hasMore && last ? { createdAt: last.created_at, id: last.id } : null,
  };
}

/** Every branch (shops row) under an organization — powers the branch
 *  switcher and the "Your Organization" settings list. */
export async function getOrgBranches(orgId: string): Promise<Shop[] | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('shops')
    .select('*')
    .eq('org_id', orgId)
    .order('is_primary', { ascending: false })
    .order('created_at', { ascending: true });
  if (error) return { error: formatUserFriendlyError(error) };
  return (data || []).map(shopFromRow);
}

/** Owner-only: adds a new physical location under their existing
 *  organization — not the signup flow, no new auth user/profile. org_id
 *  is derived server-side from the caller's own session, never trusted
 *  from the client. */
export async function addBranchAction(
  name: string,
  phone?: string,
  address?: string
): Promise<{ shop?: Shop; error?: string } | { error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated' };

  const { data: profile } = await supabase
    .from('profiles')
    .select('org_id, role')
    .eq('id', user.id)
    .single();
  if (!profile || !isOwnerLikeRole(profile.role)) return { error: 'Only the Owner can add a branch' };

  // No RLS INSERT policy exists on `shops` (it's normally only ever
  // inserted via the security-definer signup trigger) — the admin client
  // is used here after the Owner/org check above, the same pattern as
  // other Owner-gated mutations in this file (e.g. deleteOwnShopAction).
  const admin = createAdminClient();
  const { data: primaryShop } = await admin
    .from('shops')
    .select('subscription_status, subscription_plan, trial_ends_at, current_period_end, grace_expires_at, paystack_subscription_code')
    .eq('org_id', profile.org_id)
    .eq('is_primary', true)
    .maybeSingle();

  if (!hasBusinessAccess(primaryShop)) {
    return { error: 'Adding extra workshop branches requires the Business plan. Upgrade from Billing Settings.' };
  }

  const { data, error } = await admin
    .from('shops')
    .insert({ name, phone, address, owner_id: user.id, org_id: profile.org_id, is_primary: false })
    .select()
    .single();
  if (error) return { error: formatUserFriendlyError(error) };
  return { shop: shopFromRow(data) };
}

async function getOrders(shopId: string): Promise<Order[] | { error: string }> {
  const supabase = await createClient();
  const [ordersRes, paymentsRes] = await Promise.all([
    supabase
      .from('orders')
      .select('*')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(SHOP_BUNDLE_ROW_LIMIT),
    supabase
      .from('payments')
      .select('id, order_id, amount, method, date, created_at, reference_note')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(SHOP_BUNDLE_ROW_LIMIT),
  ]);
  if (ordersRes.error) return { error: formatUserFriendlyError(ordersRes.error) };
  return hydrateOrdersWithPayments(ordersRes.data, paymentsRes.data);
}

// Customers are org-shared (see migration 0020) — scoped by org_id, not
// any single branch's shop_id.
async function getCustomers(orgId: string): Promise<Customer[] | { error: string }> {
  const supabase = await createClient();
  const { canSeeContact, shopId } = await resolveCallerContactPermission(supabase);
  const { data, error } = await supabase
    .from('customers')
    .select('*')
    .eq('org_id', orgId)
    .order('created_at', { ascending: false });
  if (error) return { error: formatUserFriendlyError(error) };
  const mapped = (data || []).map(customerFromRow);
  if (canSeeContact) return mapped;

  if (!shopId) return [];
  const { data: shopOrders } = await supabase.from('orders').select('customer_id').eq('shop_id', shopId);
  const activeIds = new Set((shopOrders || []).map((o) => o.customer_id as string).filter(Boolean));
  return mapped.filter((c) => activeIds.has(c.id)).map(redactCustomerContact);
}

export async function getStaff(shopId: string): Promise<User[] | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.from('profiles').select('*').eq('shop_id', shopId);
  if (error) return { error: formatUserFriendlyError(error) };
  return (data || []).map(userFromRow);
}

// ----------------------------------------------------------------------
// Orders
// ----------------------------------------------------------------------

export async function addOrderAction(
  shopId: string,
  order: Omit<Order, 'id' | 'shopId' | 'createdAt' | 'updatedAt'> & { id?: string }
) {
  const supabase = await createClient();

  const quota = await checkOrderQuota(supabase, shopId);
  if (!quota.allowed) {
    return { error: `Free plan limit reached: ${quota.limit} orders this month. Upgrade to keep creating orders.` };
  }

  const row = orderToRow(shopId, order);
  const hasClientId = typeof row.id === 'string' && UUID_RE.test(row.id);

  const { data: insertedOrder, error } = hasClientId
    ? await supabase
        .from('orders')
        .upsert(row, { onConflict: 'id', ignoreDuplicates: true })
        .select('id')
        .maybeSingle()
    : await supabase
        .from('orders')
        .insert(row)
        .select('id')
        .single();
  if (error) return { error: formatUserFriendlyError(error) };

  if (insertedOrder?.id && (order.depositPaid || 0) > 0) {
    await supabase
      .from('payments')
      .insert({
        shop_id: shopId,
        order_id: insertedOrder.id,
        amount: order.depositPaid,
        method: 'cash',
        reference_note: 'Initial deposit',
      })
      .then(({ error: payErr }) => {
        if (payErr) console.warn('Could not log initial deposit into payments ledger:', payErr.message);
      });
  }

  if (insertedOrder?.id) {
    const { data: authData } = await supabase.auth.getUser();
    const actorId = authData?.user?.id ?? null;
    await logAudit({
      shopId,
      actorId,
      actorName: order.assignedToName || 'Tailor',
      action: 'order.created',
      entityType: 'order',
      entityId: insertedOrder.id,
      diff: { customerName: order.customerName, orderDetails: order.orderDetails },
    });
  }

  return getOrders(shopId);
}

/**
 * Creates several orders in one intake session — e.g. a customer dropping
 * off multiple garments at once. Each garment becomes its own independent
 * order/kanban card (they move through production at different paces),
 * but all rows share a generated batchId so the UI can show "N items from
 * this visit" without merging their statuses together.
 */
export async function addOrderBatchAction(
  shopId: string,
  garments: (Omit<Order, 'id' | 'shopId' | 'createdAt' | 'updatedAt' | 'batchId'> & { id?: string; batchId?: string })[]
) {
  const supabase = await createClient();

  const quota = await checkOrderQuota(supabase, shopId, garments.length);
  if (!quota.allowed) {
    return { error: `Free plan limit reached: ${quota.limit} orders this month. Upgrade to keep creating orders.` };
  }

  const providedBatchId = garments.find((g) => g.batchId && UUID_RE.test(g.batchId))?.batchId;
  const batchId = garments.length > 1 ? (providedBatchId || crypto.randomUUID()) : undefined;
  const rows = garments.map((garment) => orderToRow(shopId, { ...garment, batchId }));
  const allHaveClientIds = rows.length > 0 && rows.every((r) => typeof r.id === 'string' && UUID_RE.test(r.id));

  // When client-generated UUIDs are supplied, use idempotent upsert (ON CONFLICT (id) DO NOTHING)
  // so slow-network retries or offline outbox replays can never create duplicate orders,
  // duplicate initial deposit rows, or duplicate calendar events.
  const insertQuery = allHaveClientIds
    ? supabase
        .from('orders')
        .upsert(rows, { onConflict: 'id', ignoreDuplicates: true })
        .select('id, customer_id, assigned_to, order_details, due_date, deposit_paid')
    : supabase
        .from('orders')
        .insert(rows)
        .select('id, customer_id, assigned_to, order_details, due_date, deposit_paid');

  const { data: insertedOrders, error } = await insertQuery;

  if (error) return { error: formatUserFriendlyError(error) };

  const newlyInserted = insertedOrders || [];

  const depositPaymentRows = newlyInserted
    .filter((ord) => (Number(ord.deposit_paid) || 0) > 0)
    .map((ord) => ({
      shop_id: shopId,
      order_id: ord.id,
      amount: Number(ord.deposit_paid),
      method: 'cash',
      reference_note: 'Initial deposit',
    }));
  if (depositPaymentRows.length > 0) {
    await supabase
      .from('payments')
      .insert(depositPaymentRows)
      .then(({ error: payErr }) => {
        if (payErr) console.warn('Could not log batch initial deposits into payments ledger:', payErr.message);
      });
  }

  if (newlyInserted.length > 0) {
    const { data: authData } = await supabase.auth.getUser();
    const actorId = authData?.user?.id ?? null;
    await logAudit({
      shopId,
      actorId,
      actorName: 'Tailor',
      action: 'order.created',
      entityType: 'order',
      entityId: newlyInserted[0]?.id ?? null,
      diff: { batchSize: garments.length, customerName: garments[0]?.customerName },
    });
  }

  // Phase 2: Reverse-Scheduling Automations (only for newly inserted orders)
  if (newlyInserted.length > 0) {
    const calendarEvents = [];
    for (const order of newlyInserted) {
      if (order.due_date) {
        const dueDateObj = new Date(order.due_date);

        // 3 days before -> Cutting
        const cutDate = new Date(dueDateObj);
        cutDate.setDate(cutDate.getDate() - 3);

        // 2 days before -> Sewing
        const sewDate = new Date(dueDateObj);
        sewDate.setDate(sewDate.getDate() - 2);

        calendarEvents.push({
          shop_id: shopId,
          title: `Cut: ${order.order_details}`,
          type: 'Cutting',
          date: cutDate.toISOString().split('T')[0],
          related_order_id: order.id,
          related_customer_id: order.customer_id,
          assigned_to: order.assigned_to,
        });

        calendarEvents.push({
          shop_id: shopId,
          title: `Sew: ${order.order_details}`,
          type: 'Sewing',
          date: sewDate.toISOString().split('T')[0],
          related_order_id: order.id,
          related_customer_id: order.customer_id,
          assigned_to: order.assigned_to,
        });
      }
    }

    if (calendarEvents.length > 0) {
      // Fire and forget or await, but safe to ignore failures for auto-events
      const { error } = await supabase.from('calendar_events').insert(calendarEvents);
      if (error) {
        console.error('Failed to reverse-schedule events:', error);
      }
    }
  }

  const orders = await getOrders(shopId);
  if ('error' in orders) return { error: orders.error };
  const resolvedIds = allHaveClientIds
    ? rows.map((r) => r.id as string)
    : newlyInserted.map((o) => o.id as string);
  return { orders, insertedIds: resolvedIds };
}

export async function updateOrderStatusAction(
  orderId: string,
  newStatus: OrderStatus,
  changedBy: string,
  changedByName: string,
  shopId: string
) {
  if (!orderId || !UUID_RE.test(orderId)) {
    return { error: 'This order is still syncing to the server. Please refresh or wait for sync to finish.' };
  }
  const supabase = await createClient();

  const { data: current, error: fetchError } = await supabase
    .from('orders')
    .select('status, status_history, customer_name, is_internal_batch, batch_sizes, style_name')
    .eq('id', orderId)
    .single();
  if (fetchError) return { error: fetchError.message };

  const newHistory = [
    ...(current.status_history || []),
    { from: current.status, to: newStatus, changedBy, changedByName, timestamp: new Date().toISOString() },
  ];

  const { error } = await supabase
    .from('orders')
    .update({ status: newStatus, status_history: newHistory, updated_at: new Date().toISOString() })
    .eq('id', orderId);
  if (error) return { error: formatUserFriendlyError(error) };

  if (newStatus === 'Delivered' && current.is_internal_batch && current.batch_sizes) {
    const styleName = current.style_name || 'Unknown Garment';
    // batch_sizes is { size: string, quantity: number }[]
    const sizes = Array.isArray(current.batch_sizes) ? current.batch_sizes : [];

    for (const bs of sizes) {
      if (!bs.size || !bs.quantity) continue;
      // Find existing
      const { data: existing } = await supabase
        .from('finished_goods')
        .select('id, quantity')
        .eq('shop_id', shopId)
        .eq('name', styleName)
        .eq('size', bs.size)
        .single();

      if (existing) {
        await supabase.from('finished_goods').update({ quantity: existing.quantity + bs.quantity }).eq('id', existing.id);
      } else {
        await supabase.from('finished_goods').insert({ shop_id: shopId, name: styleName, size: bs.size, quantity: bs.quantity, price: 0 });
      }
    }
  }

  await logAudit({
    shopId,
    actorId: changedBy,
    actorName: changedByName,
    action: 'order.status_changed',
    entityType: 'order',
    entityId: orderId,
    diff: { fromStatus: current.status, toStatus: newStatus },
  });

  createAtelierNotification({
    shopId,
    excludeActorId: changedBy,
    category: 'production',
    tone: 'info',
    actorName: changedByName,
    badgeIcon: STAGE_BADGE_ICON[newStatus],
    badgeBg: '#D1FAE5',
    badgeColor: '#059669',
    title: `${current.customer_name}'s order moved to ${newStatus}`,
    subtitle: `By ${changedByName}`,
    actionLabel: 'View Order',
    actionHref: `/production/${toOrderSlug({ id: orderId, customerName: current.customer_name })}`,
    orderId,
  }).catch(() => { });

  return getOrders(shopId);
}

export async function updateOrderAction(orderId: string, updates: Partial<Order>, shopId: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from('orders')
    .update({ ...orderToRow('', updates), updated_at: new Date().toISOString() })
    .eq('id', orderId);
  if (error) return { error: formatUserFriendlyError(error) };

  const { data: authData } = await supabase.auth.getUser();
  const actorId = authData?.user?.id ?? null;
  let actorName = 'Unknown';
  if (actorId) {
    const { data: actorProfile } = await supabase.from('profiles').select('name').eq('id', actorId).single();
    actorName = actorProfile?.name || actorName;
  }

  if (updates.payments) {
    const lastPayment = updates.payments[updates.payments.length - 1];
    await logAudit({
      shopId,
      actorId,
      actorName,
      action: 'payment.recorded',
      entityType: 'order',
      entityId: orderId,
      diff: lastPayment ? { amount: lastPayment.amount } : undefined,
    });
    if (lastPayment) {
      const { data: orderRow } = await supabase.from('orders').select('customer_name').eq('id', orderId).single();
      const { data: shopRow } = await supabase.from('shops').select('currency').eq('id', shopId).single();
      createAtelierNotification({
        shopId,
        excludeActorId: actorId,
        category: 'payments',
        tone: 'info',
        actorName,
        badgeIcon: 'payments',
        badgeBg: '#ECFDF5',
        badgeColor: '#047857',
        title: `Payment recorded for ${orderRow?.customer_name ?? 'an order'}`,
        subtitle: `${formatCurrency(lastPayment.amount, shopRow?.currency || 'NGN')} — by ${actorName}`,
        actionLabel: 'View Receipt',
        actionHref: `/production/${toOrderSlug({ id: orderId, customerName: orderRow?.customer_name })}`,
        orderId,
      }).catch(() => { });
    }
  } else {
    await logAudit({
      shopId,
      actorId,
      actorName,
      action: 'order.updated',
      entityType: 'order',
      entityId: orderId,
      diff: { fields: Object.keys(updates) },
    });
  }

  return getOrders(shopId);
}

/** Sibling orders created in the same multi-garment intake session. */
export async function getBatchOrdersAction(batchId: string, excludeOrderId: string): Promise<Order[] | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .eq('batch_id', batchId)
    .neq('id', excludeOrderId);
  if (error) return { error: formatUserFriendlyError(error) };
  return (data || []).map(orderFromRow);
}

export async function getOrderCommentsAction(orderId: string): Promise<OrderComment[] | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('order_comments')
    .select('*')
    .eq('order_id', orderId)
    .order('created_at', { ascending: false });
  if (error) return { error: formatUserFriendlyError(error) };
  return (data || []).map(orderCommentFromRow);
}

// ----------------------------------------------------------------------
// Customers
// ----------------------------------------------------------------------

// shopId tags which branch this customer was created at (required by the
// "insert org customers" RLS policy); orgId is used to return the full
// org-wide customer list afterward, since customers are org-shared.
export async function addCustomerAction(
  shopId: string,
  orgId: string,
  customer: Omit<Customer, 'id' | 'shopId' | 'createdAt'>
) {
  if (customer.whatsappNumber) {
    const phoneCheck = validatePhoneNumber(customer.whatsappNumber);
    if (!phoneCheck.isValid) {
      return { error: phoneCheck.error || 'Incomplete phone number' };
    }
  }

  const supabase = await createClient();
  const customerMeta: Record<string, unknown> = {};
  if (customer.secondaryPhone) customerMeta.secondaryPhone = customer.secondaryPhone;
  if (customer.payerName) customerMeta.payerName = customer.payerName;

  const { data, error } = await supabase
    .from('customers')
    .insert({
      shop_id: shopId,
      full_name: customer.fullName,
      whatsapp_number: customer.whatsappNumber,
      gender: customer.gender,
      preferred_styles: customer.preferredStyles || [],
      measurements: customer.measurements || null,
      measurement_notes: customer.measurementNotes || null,
      address: customer.address || null,
      birthdate: customer.birthdate || null,
      metadata: Object.keys(customerMeta).length > 0 ? customerMeta : {},
    })
    .select()
    .single();
  if (error) return { error: formatUserFriendlyError(error) };

  const { data: authData } = await supabase.auth.getUser();
  const actorId = authData?.user?.id ?? null;
  await logAudit({
    shopId,
    actorId,
    actorName: 'Tailor',
    action: 'customer.created',
    entityType: 'customer',
    entityId: data?.id ?? null,
    diff: { fullName: customer.fullName },
  });

  const customers = await getCustomers(orgId);
  return { newCustomer: customerFromRow(data), customers };
}

export async function updateCustomerMeasurementsAction(customerId: string, measurements: Measurements, orgId: string) {
  const supabase = await createClient();

  // 1. Fetch current measurements and history
  const { data: current, error: fetchError } = await supabase
    .from('customers')
    .select('shop_id, full_name, measurements, measurements_updated_at, measurements_history')
    .eq('id', customerId)
    .single();

  if (fetchError) return { error: fetchError.message };

  // 2. Add current to history if it exists, has actual data, and is a different session (> 10 mins)
  const history = Array.isArray(current.measurements_history) ? [...current.measurements_history] : [];
  const now = new Date();
  const lastUpdated = current.measurements_updated_at ? new Date(current.measurements_updated_at) : null;
  const isDifferentSession = !lastUpdated || (now.getTime() - lastUpdated.getTime() > 10 * 60 * 1000);
  if (isDifferentSession && current.measurements && Object.keys(current.measurements).length > 0) {
    history.unshift({
      date: current.measurements_updated_at || now.toISOString(),
      measurements: current.measurements
    });
  }

  // 3. Update with new measurements and history
  const { error } = await supabase.from('customers').update({
    measurements,
    measurements_updated_at: now.toISOString(),
    measurements_history: history
  }).eq('id', customerId);

  if (error) return { error: formatUserFriendlyError(error) };

  if (current.shop_id) {
    const { data: authData } = await supabase.auth.getUser();
    const actorId = authData?.user?.id ?? null;
    let actorName = 'Unknown';
    if (actorId) {
      const { data: actorProfile } = await supabase.from('profiles').select('name').eq('id', actorId).single();
      actorName = actorProfile?.name || actorName;
    }
    await logAudit({
      shopId: current.shop_id,
      actorId,
      actorName,
      action: 'customer.measurements_updated',
      entityType: 'customer',
      entityId: customerId,
      diff: { customerName: current.full_name, pointsCount: Object.keys(measurements || {}).length },
    });
  }

  return getCustomers(orgId);
}

export async function updateCustomerStyleProfileAction(
  customerId: string,
  styleName: string,
  measurements: Measurements,
  orgId: string,
  notes?: string
) {
  const supabase = await createClient();
  const { data: current, error: fetchError } = await supabase
    .from('customers')
    .select('style_measurements, preferred_styles, gender')
    .eq('id', customerId)
    .single();
  if (fetchError) return { error: fetchError.message };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const existing = (current?.style_measurements as Record<string, any>) || {};
  const currentStyleData = existing[styleName] || {};

  const history = Array.isArray(currentStyleData.history) ? [...currentStyleData.history] : [];
  const now = new Date();
  const lastUpdated = currentStyleData.updatedAt ? new Date(currentStyleData.updatedAt) : null;
  const isDifferentSession = !lastUpdated || (now.getTime() - lastUpdated.getTime() > 10 * 60 * 1000);
  if (isDifferentSession && currentStyleData.measurements && Object.keys(currentStyleData.measurements).length > 0) {
    history.unshift({
      date: currentStyleData.updatedAt || now.toISOString(),
      measurements: currentStyleData.measurements
    });
  }

  const updated = {
    ...existing,
    [styleName]: {
      ...currentStyleData,
      measurements,
      history,
      updatedAt: now.toISOString(),
      ...(notes !== undefined && { notes })
    },
  };

  const currentPreferred = Array.isArray(current?.preferred_styles) ? (current.preferred_styles as string[]) : [];
  const canonicalStyle = resolveCanonicalStyleName(styleName, current?.gender as 'male' | 'female' | undefined);
  const nextPreferred =
    canonicalStyle && !currentPreferred.includes(canonicalStyle)
      ? [...currentPreferred, canonicalStyle]
      : currentPreferred;

  const { error } = await supabase
    .from('customers')
    .update({ style_measurements: updated, preferred_styles: nextPreferred })
    .eq('id', customerId);
  if (error) return { error: formatUserFriendlyError(error) };
  return getCustomers(orgId);
}

export async function deleteCustomerStyleProfileAction(customerId: string, styleName: string, orgId: string) {
  const supabase = await createClient();
  const { data: current, error: fetchError } = await supabase
    .from('customers')
    .select('style_measurements')
    .eq('id', customerId)
    .single();
  if (fetchError) return { error: fetchError.message };

  const existing = { ...((current?.style_measurements as Record<string, unknown>) || {}) };
  delete existing[styleName];
  const { error } = await supabase.from('customers').update({ style_measurements: existing }).eq('id', customerId);
  if (error) return { error: formatUserFriendlyError(error) };
  return getCustomers(orgId);
}

export async function updateCustomerProfileAction(
  customerId: string,
  updates: Partial<Pick<Customer, 'fullName' | 'whatsappNumber' | 'gender' | 'preferredStyles' | 'address' | 'measurementNotes' | 'fabrics' | 'birthdate' | 'secondaryPhone' | 'payerName'>>,
  orgId: string
) {
  if (updates.whatsappNumber !== undefined && updates.whatsappNumber.trim()) {
    const phoneCheck = validatePhoneNumber(updates.whatsappNumber);
    if (!phoneCheck.isValid) {
      return { error: phoneCheck.error || 'Incomplete phone number' };
    }
  }

  const supabase = await createClient();
  const row: Record<string, unknown> = {};
  if (updates.fullName !== undefined) row.full_name = updates.fullName;
  if (updates.whatsappNumber !== undefined) row.whatsapp_number = updates.whatsappNumber;
  if (updates.gender !== undefined) row.gender = updates.gender;
  if (updates.preferredStyles !== undefined) row.preferred_styles = updates.preferredStyles;
  if (updates.address !== undefined) row.address = updates.address;
  if (updates.measurementNotes !== undefined) row.measurement_notes = updates.measurementNotes;
  if (updates.fabrics !== undefined) row.fabrics = updates.fabrics;
  if (updates.birthdate !== undefined) row.birthdate = updates.birthdate;

  if (updates.secondaryPhone !== undefined || updates.payerName !== undefined) {
    const { data: existingCust } = await supabase.from('customers').select('metadata').eq('id', customerId).single();
    const meta = { ...((existingCust?.metadata as Record<string, unknown>) || {}) };
    if (updates.secondaryPhone !== undefined) meta.secondaryPhone = updates.secondaryPhone;
    if (updates.payerName !== undefined) meta.payerName = updates.payerName;
    row.metadata = meta;
  }

  if (Object.keys(row).length === 0) return null;
  const { error } = await supabase.from('customers').update(row).eq('id', customerId);
  if (error) return { error: formatUserFriendlyError(error) };
  return getCustomers(orgId);
}

// ----------------------------------------------------------------------
// Staff / Shop
// ----------------------------------------------------------------------

export async function updateStaffAction(uid: string, updates: Partial<User>, shopId: string) {
  const supabase = await createClient();
  const row: Record<string, unknown> = {};
  if (updates.name !== undefined) row.name = updates.name;

  const needsTierCheck =
    updates.active === true ||
    updates.payrollType !== undefined ||
    updates.payrollAmount !== undefined ||
    updates.craftRole !== undefined ||
    updates.role !== undefined;

  if (needsTierCheck) {
    const admin = createAdminClient();
    const subRecord = await getOrgSubscriptionRecord(admin, shopId);
    const isBusiness = hasBusinessAccess(subRecord);
    const seatLimit = getStaffSeatLimit(subRecord);

    if (
      !isBusiness &&
      (updates.payrollType !== undefined || updates.payrollAmount !== undefined)
    ) {
      return { error: 'Staff payroll structures require the Business plan. Upgrade in Billing Settings.' };
    }

    if (
      !isBusiness &&
      (updates.role === 'BranchManager' || updates.role === 'Accountant')
    ) {
      return { error: 'Branch Manager and Accountant roles require the Business plan. Upgrade in Billing Settings.' };
    }

    if (
      !isBusiness &&
      updates.craftRole !== undefined &&
      !(PRO_ALLOWED_CRAFT_ROLES as readonly string[]).includes(updates.craftRole)
    ) {
      return {
        error: 'Specialized craft department roles require the Business plan. Choose Workshop Assistant, Front Desk, or Apprentice on Pro.',
      };
    }

    if (updates.active === true) {
      if (seatLimit === 0) {
        return { error: 'Reactivating staff requires a Pro or Business subscription.' };
      }
      if (seatLimit !== null && subRecord.org_id) {
        const { data: targetRow } = await admin
          .from('profiles')
          .select('active, role')
          .eq('id', uid)
          .maybeSingle();
        if (targetRow && targetRow.role !== 'OrgAdmin' && targetRow.active === false) {
          const { count: activeStaffCount } = await admin
            .from('profiles')
            .select('id', { count: 'exact', head: true })
            .eq('org_id', subRecord.org_id)
            .neq('role', 'OrgAdmin')
            .eq('active', true);
          if ((activeStaffCount ?? 0) >= seatLimit) {
            return {
              error: `Your Pro plan includes up to ${seatLimit} staff (+ Owner). Upgrade to Business for unlimited staff.`,
            };
          }
        }
      }
    }
  }

  if (updates.active !== undefined) row.active = updates.active;
  if (updates.avatarUrl !== undefined) row.avatar_url = updates.avatarUrl || null;
  if (updates.payrollType !== undefined) row.payroll_type = updates.payrollType;
  if (updates.payrollAmount !== undefined) row.payroll_amount = updates.payrollAmount;
  if (updates.craftRole !== undefined) row.craft_role = updates.craftRole;

  if (updates.role !== undefined) {
    const allowedStaffRoles: Array<User['role']> = ['Staff', 'BranchManager', 'Accountant'];
    if (!allowedStaffRoles.includes(updates.role)) {
      return { error: 'Invalid access role selected.' };
    }
    const { data: { user: caller } } = await supabase.auth.getUser();
    if (!caller) return { error: 'Not authenticated' };
    const admin = createAdminClient();
    const { data: callerProfile } = await admin.from('profiles').select('shop_id, role').eq('id', caller.id).single();
    const { data: targetProfile } = await admin.from('profiles').select('shop_id, role').eq('id', uid).single();
    if (
      !callerProfile ||
      !targetProfile ||
      !isOwnerLikeRole(callerProfile.role) ||
      callerProfile.shop_id !== targetProfile.shop_id
    ) {
      return { error: 'Not authorized to change this team member\'s access level.' };
    }
    if (targetProfile.role === 'OrgAdmin') {
      return { error: 'The workshop owner\'s access level cannot be changed.' };
    }
    row.role = updates.role;
  }

  const { error } = await supabase.from('profiles').update(row).eq('id', uid);
  if (error) return { error: formatUserFriendlyError(error) };
  return getStaff(shopId);
}

export async function updateShopAction(shopId: string, updates: Partial<Shop>) {
  const supabase = await createClient();
  const row: Record<string, unknown> = {};
  if (updates.name !== undefined) row.name = updates.name;
  if (updates.slug !== undefined) {
    row.slug = updates.slug.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  if ((updates as any).directoryDiscoverable !== undefined) {
    row.directory_discoverable = (updates as any).directoryDiscoverable;
  }
  if (updates.currency !== undefined) row.currency = updates.currency;
  if (updates.phone !== undefined) row.phone = updates.phone;
  if (updates.address !== undefined) row.address = updates.address;
  if (updates.customStyles !== undefined) row.custom_styles = updates.customStyles;
  if (updates.logoUrl !== undefined) row.logo_url = updates.logoUrl;
  if (updates.outreachTemplate !== undefined) row.outreach_template = updates.outreachTemplate;
  if (updates.stageMessageTemplates !== undefined) row.stage_message_templates = updates.stageMessageTemplates;
  if (updates.portfolioTemplate !== undefined) row.portfolio_template = updates.portfolioTemplate;
  if (updates.portfolioAccent !== undefined) row.portfolio_accent = updates.portfolioAccent;
  if (updates.portfolioSettings !== undefined) row.portfolio_settings = updates.portfolioSettings;
  if (updates.defaultTrackingLinkEnabled !== undefined) row.default_tracking_link_enabled = updates.defaultTrackingLinkEnabled;
  if (updates.streakCurrent !== undefined) row.streak_current = updates.streakCurrent;
  if (updates.vacationMode !== undefined) row.vacation_mode = updates.vacationMode;
  if (updates.workDays !== undefined) row.work_days = updates.workDays;
  if (updates.gems !== undefined) row.gems = updates.gems;
  if (updates.dailyQuests !== undefined) row.daily_quests = updates.dailyQuests;
  if (updates.xp !== undefined) row.xp = updates.xp;
  if (updates.streakBest !== undefined) row.streak_best = updates.streakBest;
  if (updates.streakFreezes !== undefined) row.streak_freezes = updates.streakFreezes;
  if (updates.streakLastCountedAt !== undefined) row.streak_last_counted_at = updates.streakLastCountedAt;
  if (updates.weeklyCapacity !== undefined) row.weekly_capacity = updates.weeklyCapacity;
  if (updates.dailyCapacity !== undefined) row.daily_capacity = updates.dailyCapacity;
  if (updates.monthlyRevenueTarget !== undefined) row.monthly_revenue_target = updates.monthlyRevenueTarget;
  if (updates.businessMode !== undefined) row.business_mode = updates.businessMode;

  const hasExtendedSettings =
    updates.bankDetails !== undefined ||
    updates.socialLinks !== undefined ||
    updates.country !== undefined ||
    updates.countryCode !== undefined ||
    updates.eventPhotoTemplate !== undefined;

  if (hasExtendedSettings) {
    let baseSettings: Record<string, unknown> =
      (row.portfolio_settings as Record<string, unknown>) || {};
    if (!row.portfolio_settings) {
      const { data: currentRow } = await supabase
        .from('shops')
        .select('portfolio_settings')
        .eq('id', shopId)
        .maybeSingle();
      baseSettings =
        ((currentRow?.portfolio_settings as Record<string, unknown>) &&
          typeof currentRow?.portfolio_settings === 'object'
          ? { ...(currentRow.portfolio_settings as Record<string, unknown>) }
          : {});
    } else {
      baseSettings = { ...baseSettings };
    }

    if (updates.bankDetails !== undefined) baseSettings.bankDetails = updates.bankDetails;
    if (updates.socialLinks !== undefined) baseSettings.socialLinks = updates.socialLinks;
    if (updates.country !== undefined) baseSettings.country = updates.country;
    if (updates.countryCode !== undefined) baseSettings.countryCode = updates.countryCode;
    if (updates.eventPhotoTemplate !== undefined) {
      baseSettings.eventPhotoTemplate = updates.eventPhotoTemplate;
    }

    row.portfolio_settings = baseSettings;
  }

  if (Object.keys(row).length === 0) {
    const { data: existing, error: fetchErr } = await supabase
      .from('shops')
      .select()
      .eq('id', shopId)
      .single();
    if (fetchErr) return { error: fetchErr.message };
    return shopFromRow(existing);
  }

  let { data, error } = await supabase.from('shops').update(row).eq('id', shopId).select().single();
  if (error && error.message.includes('monthly_revenue_target')) {
    delete row.monthly_revenue_target;
    const retry = await supabase.from('shops').update(row).eq('id', shopId).select().single();
    data = retry.data;
    error = retry.error;
  }
  if (error) return { error: formatUserFriendlyError(error) };
  return shopFromRow(data);
}

/** Adds or updates one custom garment style by name (case-insensitive).
 *  Reads `custom_styles` fresh from the database immediately before
 *  writing — rather than trusting the caller's possibly-stale client-side
 *  `currentShop.customStyles` snapshot — so two near-simultaneous calls
 *  (e.g. creating a custom style, then immediately attaching a photo to
 *  it) can never each compute their own array and silently create a
 *  duplicate entry with the same name. */
export async function upsertCustomStyleAction(
  shopId: string,
  name: string,
  photoUrl?: string,
  measurementFields?: { id: string; label: string }[],
  gender?: 'male' | 'female',
  basePrice?: number
): Promise<Shop | { error: string }> {
  const supabase = await createClient();
  const { data: shopRow, error: fetchError } = await supabase
    .from('shops')
    .select('custom_styles')
    .eq('id', shopId)
    .single();
  if (fetchError) return { error: fetchError.message };

  const existing: { name: string; photoUrl?: string; gender?: 'male' | 'female'; basePrice?: number; measurementFields?: { id: string; label: string }[] }[] =
    shopRow?.custom_styles || [];
  const idx = existing.findIndex((s) => s.name.toLowerCase() === name.toLowerCase());
  const next =
    idx === -1
      ? [...existing, { name, photoUrl, measurementFields, gender, basePrice }]
      : existing.map((s, i) =>
        i === idx
          ? {
            ...s,
            photoUrl: photoUrl ?? s.photoUrl,
            measurementFields: measurementFields ?? s.measurementFields,
            gender: gender !== undefined ? gender : s.gender,
            basePrice: basePrice !== undefined ? basePrice : s.basePrice,
          }
          : s
      );

  const { data, error } = await supabase.from('shops').update({ custom_styles: next }).eq('id', shopId).select().single();
  if (error) return { error: formatUserFriendlyError(error) };
  return shopFromRow(data);
}

/** Renames a custom style everywhere it's referenced: the shop's own style
 *  list, AND every customer's `preferredStyles` that names it — otherwise a
 *  rename would silently orphan existing customer records (they'd keep the
 *  old name, which no longer matches anything in the picker or the Style
 *  Gallery/Customers filter). */
export async function renameCustomStyleEverywhereAction(
  shopId: string,
  oldName: string,
  newName: string
): Promise<Shop | { error: string }> {
  const supabase = await createClient();

  const { data: shopRow, error: shopFetchError } = await supabase
    .from('shops')
    .select('custom_styles')
    .eq('id', shopId)
    .single();
  if (shopFetchError) return { error: shopFetchError.message };

  const existing: { name: string; photoUrl?: string }[] = shopRow?.custom_styles || [];
  const nextStyles = existing.map((s) =>
    s.name.toLowerCase() === oldName.toLowerCase() ? { ...s, name: newName } : s
  );

  const { data: updatedShop, error: shopUpdateError } = await supabase
    .from('shops')
    .update({ custom_styles: nextStyles })
    .eq('id', shopId)
    .select()
    .single();
  if (shopUpdateError) return { error: shopUpdateError.message };

  const { data: affectedCustomers, error: customersError } = await supabase
    .from('customers')
    .select('id, preferred_styles')
    .eq('shop_id', shopId)
    .contains('preferred_styles', [oldName]);
  if (customersError) return { error: customersError.message };

  if (affectedCustomers && affectedCustomers.length > 0) {
    const updates = affectedCustomers.map((c) => ({
      id: c.id,
      preferred_styles: (c.preferred_styles as string[]).map((s) => (s === oldName ? newName : s)),
    }));
    const { error: cascadeError } = await supabase.from('customers').upsert(updates);
    if (cascadeError) return { error: cascadeError.message };
  }

  return shopFromRow(updatedShop);
}

/** Sends a secure password reset email to a staff member so they can choose
 *  their own new password without anyone handling temporary passwords. */
export async function resetStaffPasswordAction(
  staffUid: string
): Promise<{ sent?: boolean; email?: string; error?: string }> {
  // The caller's identity has to come from the session itself, never from an argument.
  const supabase = await createClient();
  const { data: { user: caller } } = await supabase.auth.getUser();
  if (!caller) return { error: 'Not authenticated' };

  const admin = createAdminClient();

  const { data: staffProfile } = await admin.from('profiles').select('shop_id, name, email').eq('id', staffUid).single();
  const { data: ownerProfile } = await admin.from('profiles').select('shop_id, role, name').eq('id', caller.id).single();
  if (
    !staffProfile ||
    !ownerProfile ||
    !isOwnerLikeRole(ownerProfile.role) ||
    ownerProfile.shop_id !== staffProfile.shop_id
  ) {
    return { error: 'Not authorized to reset this password' };
  }

  if (!staffProfile.email) {
    return { error: 'This team member does not have an email address on file.' };
  }

  let origin: string = APP_CONFIG.baseUrl;
  try {
    const h = await headers();
    const hdrOrigin = h.get('origin');
    if (hdrOrigin && /^https?:\/\//i.test(hdrOrigin)) {
      origin = hdrOrigin.replace(/\/$/, '');
    } else {
      const host = h.get('x-forwarded-host') || h.get('host');
      const proto = h.get('x-forwarded-proto') || (host?.startsWith('localhost') ? 'http' : 'https');
      if (host) origin = `${proto}://${host}`;
    }
  } catch {
    // Fallback to APP_CONFIG.baseUrl outside request context
  }

  const redirectTo = `${origin}${ROUTES.authConfirm(ROUTES.resetPassword)}`;
  const { error } = await admin.auth.resetPasswordForEmail(staffProfile.email, { redirectTo });
  if (error) return { error: formatUserFriendlyError(error, 'Could not send password reset email. Please try again.') };

  await logAudit({
    shopId: ownerProfile.shop_id,
    actorId: caller.id,
    actorName: ownerProfile.name,
    action: 'staff.password_reset',
    entityType: 'profile',
    entityId: staffUid,
    diff: { staffName: staffProfile.name, method: 'email_link' },
  });

  return { sent: true, email: staffProfile.email };
}

// ----------------------------------------------------------------------
// Portfolio photo curation
// ----------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function portfolioPhotoOverrideFromRow(row: any): PortfolioPhotoOverride {
  return {
    id: row.id,
    shopId: row.shop_id,
    photoUrl: row.photo_url,
    hidden: row.hidden,
    featured: row.featured,
    consentConfirmed: row.consent_confirmed,
    consentConfirmedAt: row.consent_confirmed_at || undefined,
    caption: row.caption || undefined,
    createdAt: row.created_at,
  };
}

export async function getPortfolioPhotoOverridesAction(shopId: string): Promise<PortfolioPhotoOverride[] | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('portfolio_photo_overrides')
    .select('*')
    .eq('shop_id', shopId);
  if (error) return { error: formatUserFriendlyError(error) };
  return (data || []).map(portfolioPhotoOverrideFromRow);
}

export async function setPortfolioPhotoOverrideAction(
  shopId: string,
  photoUrl: string,
  updates: { hidden?: boolean; featured?: boolean; consentConfirmed?: boolean; caption?: string }
): Promise<void | { error: string }> {
  const supabase = await createClient();
  const row: Record<string, unknown> = { shop_id: shopId, photo_url: photoUrl };
  if (updates.hidden !== undefined) row.hidden = updates.hidden;
  if (updates.featured !== undefined) row.featured = updates.featured;
  if (updates.caption !== undefined) row.caption = updates.caption || null;
  if (updates.consentConfirmed !== undefined) {
    row.consent_confirmed = updates.consentConfirmed;
    row.consent_confirmed_at = updates.consentConfirmed ? new Date().toISOString() : null;
  }

  const { error } = await supabase
    .from('portfolio_photo_overrides')
    .upsert(row, { onConflict: 'shop_id,photo_url' });
  if (error) return { error: formatUserFriendlyError(error) };

  if (updates.consentConfirmed) {
    const { data: authData } = await supabase.auth.getUser();
    const actorId = authData?.user?.id ?? null;
    let actorName = 'Unknown';
    if (actorId) {
      const { data: actorProfile } = await supabase.from('profiles').select('name').eq('id', actorId).single();
      actorName = actorProfile?.name || actorName;
    }
    await logAudit({
      shopId,
      actorId,
      actorName,
      action: 'portfolio_photo.consent_confirmed',
      entityType: 'portfolio_photo_override',
      entityId: null,
      diff: { photoUrl },
    });
  }
}

// ----------------------------------------------------------------------
// Style photo gallery — staff-sourced outreach photos, owner-curated
// ----------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function stylePhotoSubmissionFromRow(row: any): StylePhotoSubmission {
  return {
    id: row.id,
    shopId: row.shop_id,
    styleName: row.style_name,
    photoUrl: row.photo_url,
    storagePath: row.storage_path,
    status: row.status,
    uploadedBy: row.uploaded_by,
    uploadedByName: row.uploaded_by_name,
    savedBy: row.saved_by || undefined,
    createdAt: row.created_at,
    savedAt: row.saved_at || undefined,
  };
}

export async function createStylePhotoSubmissionAction(
  shopId: string,
  styleName: string,
  storagePath: string,
  photoUrl: string,
  uploadedBy: string,
  uploadedByName: string
): Promise<StylePhotoSubmission | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('style_photo_submissions')
    .insert({
      shop_id: shopId,
      style_name: styleName,
      storage_path: storagePath,
      photo_url: photoUrl,
      uploaded_by: uploadedBy,
      uploaded_by_name: uploadedByName,
    })
    .select()
    .single();
  if (error) return { error: formatUserFriendlyError(error) };

  createAtelierNotification({
    shopId,
    excludeActorId: uploadedBy,
    category: 'clients',
    tone: 'warning',
    actorName: uploadedByName,
    badgeIcon: 'photo_camera',
    badgeBg: '#FEF3C7',
    badgeColor: '#D97706',
    title: `Style photo for "${styleName}" needs approval`,
    subtitle: `Uploaded by ${uploadedByName}`,
    thumbnailUrl: photoUrl,
    actionLabel: 'Review',
    actionHref: `/styles/${encodeURIComponent(styleName)}`,
  }).catch(() => { });

  return stylePhotoSubmissionFromRow(data);
}

/** Pending photos are visible shop-wide by RLS; saved photos only come
 *  back for the Owner (RLS hides them from Staff entirely) — so `saved`
 *  is naturally empty for a Staff caller without any app-level role check. */
export async function getStylePhotoSubmissionsAction(
  shopId: string,
  styleName: string
): Promise<{ pending: StylePhotoSubmission[]; saved: StylePhotoSubmission[] } | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('style_photo_submissions')
    .select('*')
    .eq('shop_id', shopId)
    .eq('style_name', styleName)
    .order('created_at', { ascending: false });
  if (error) return { error: formatUserFriendlyError(error) };
  const all = (data || []).map(stylePhotoSubmissionFromRow);
  return {
    pending: all.filter((s) => s.status === 'pending'),
    saved: all.filter((s) => s.status === 'saved'),
  };
}

/** Org-wide (not one style at a time) — every pending submission awaiting
 *  the Owner's approval, across every style and branch. Powers the
 *  "needs your approval" notification; org_id is derived server-side from
 *  the caller's own session, never trusted from the client. */
export async function getPendingStylePhotoSubmissions(): Promise<StylePhotoSubmission[] | { error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data: profile } = await supabase.from('profiles').select('org_id').eq('id', user.id).single();
  if (!profile?.org_id) return [];

  const { data, error } = await supabase
    .from('style_photo_submissions')
    .select('*')
    .eq('org_id', profile.org_id)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });
  if (error) return { error: formatUserFriendlyError(error) };
  return (data || []).map(stylePhotoSubmissionFromRow);
}

/** One query for the whole Style Gallery index — how many pending photos
 *  are waiting per style, so the grid can badge them without a per-tile request. */
export async function getPendingStyleCountsAction(shopId: string): Promise<Record<string, number> | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('style_photo_submissions')
    .select('style_name')
    .eq('shop_id', shopId)
    .eq('status', 'pending');
  if (error) return { error: formatUserFriendlyError(error) };
  const counts: Record<string, number> = {};
  (data || []).forEach((row) => {
    counts[row.style_name] = (counts[row.style_name] || 0) + 1;
  });
  return counts;
}

/** Distinct style names that have at least one owner-approved ("saved")
 *  gallery photo for this shop — powers the Customers page's style filter,
 *  which is meant to only ever offer styles the tailor can actually show
 *  proof of (a real approved photo), not every style a customer happens
 *  to have listed as a preference with nothing to show for it yet. */
export async function getApprovedStyleNamesAction(shopId: string): Promise<string[] | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('style_photo_submissions')
    .select('style_name')
    .eq('shop_id', shopId)
    .eq('status', 'saved');
  if (error) return { error: formatUserFriendlyError(error) };
  return Array.from(new Set((data || []).map((row) => row.style_name)));
}

export async function approveStylePhotoSubmissionAction(id: string, savedBy: string): Promise<void | { error: string }> {
  const supabase = await createClient();
  const { error } = await supabase
    .from('style_photo_submissions')
    .update({ status: 'saved', saved_by: savedBy, saved_at: new Date().toISOString() })
    .eq('id', id);
  if (error) return { error: formatUserFriendlyError(error) };
}

export async function discardStylePhotoSubmissionAction(id: string, storagePath: string): Promise<void | { error: string }> {
  const supabase = await createClient();
  const { error } = await supabase.from('style_photo_submissions').delete().eq('id', id);
  if (error) return { error: formatUserFriendlyError(error) };
  await supabase.storage.from('style-photos').remove([storagePath]);
}

// ----------------------------------------------------------------------
// Outreach log
// ----------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function outreachLogEntryFromRow(row: any): OutreachLogEntry {
  return {
    id: row.id,
    shopId: row.shop_id,
    customerId: row.customer_id,
    styleName: row.style_name,
    contactedBy: row.contacted_by,
    contactedAt: row.contacted_at,
  };
}

/** Latest contact per customer for this style — one query per filter
 *  selection, joined client-side against the already-loaded customer list. */
export async function getOutreachLogAction(shopId: string, styleName: string): Promise<OutreachLogEntry[] | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customer_outreach_log')
    .select('*')
    .eq('shop_id', shopId)
    .eq('style_name', styleName)
    .order('contacted_at', { ascending: false });
  if (error) return { error: formatUserFriendlyError(error) };
  return (data || []).map(outreachLogEntryFromRow);
}

export async function logOutreachContactAction(
  shopId: string,
  customerId: string,
  styleName: string,
  contactedBy: string
): Promise<void | { error: string }> {
  const supabase = await createClient();
  const { error } = await supabase.from('customer_outreach_log').insert({
    shop_id: shopId,
    customer_id: customerId,
    style_name: styleName,
    contacted_by: contactedBy,
  });
  if (error) return { error: formatUserFriendlyError(error) };
}

// ----------------------------------------------------------------------
// Portfolio content curation (owner-facing — unlike the public
// getPublicShopPortfolio in public-actions.ts, this returns every photo,
// including ones currently hidden, so the Owner can unhide them again.)
// ----------------------------------------------------------------------

export interface PortfolioCurationPhoto {
  url: string;
  garment: string;
  takenAt: string;
  hidden: boolean;
  featured: boolean;
  consentConfirmed: boolean;
  caption?: string;
}

export async function getPortfolioCurationPhotosAction(shopId: string): Promise<PortfolioCurationPhoto[] | { error: string }> {
  const supabase = await createClient();
  const { data: orderRows, error } = await supabase
    .from('orders')
    .select('order_details, images')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) return { error: formatUserFriendlyError(error) };

  const { data: overrideRows } = await supabase
    .from('portfolio_photo_overrides')
    .select('photo_url, hidden, featured, consent_confirmed, caption')
    .eq('shop_id', shopId);
  const overrides = new Map((overrideRows || []).map((r) => [r.photo_url, r]));

  const photos: PortfolioCurationPhoto[] = [];
  for (const o of orderRows || []) {
    for (const p of (o.images || []) as { url: string; stage: string; uploadedAt: string }[]) {
      const override = overrides.get(p.url);
      photos.push({
        url: p.url,
        garment: o.order_details,
        takenAt: p.uploadedAt,
        hidden: override?.hidden || false,
        featured: override?.featured || false,
        consentConfirmed: override?.consent_confirmed || false,
        caption: override?.caption || undefined,
      });
    }
  }
  return photos;
}

// ----------------------------------------------------------------------
// Customer reviews (order_ratings) — owner-facing moderation. Submission
// itself happens unauthenticated from the public tracking page (see
// app/public-actions.ts submitOrderRatingAction) and lands unapproved;
// nothing here is visible on the public portfolio until approved.
// ----------------------------------------------------------------------

export interface OrderRating {
  id: string;
  orderId: string;
  shopId: string;
  customerName: string;
  rating: number;
  comment?: string;
  submittedAt: string;
  approved: boolean;
  featured: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function orderRatingFromRow(row: any): OrderRating {
  return {
    id: row.id,
    orderId: row.order_id,
    shopId: row.shop_id,
    customerName: row.customer_name,
    rating: row.rating,
    comment: row.comment || undefined,
    submittedAt: row.submitted_at,
    approved: row.approved,
    featured: row.featured,
  };
}

export async function getOrderRatingsAction(shopId: string): Promise<OrderRating[] | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('order_ratings')
    .select('*')
    .eq('shop_id', shopId)
    .order('submitted_at', { ascending: false });
  if (error) return { error: formatUserFriendlyError(error) };
  return (data || []).map(orderRatingFromRow);
}

export async function setOrderRatingModerationAction(
  ratingId: string,
  updates: { approved?: boolean; featured?: boolean }
): Promise<void | { error: string }> {
  const supabase = await createClient();
  const row: Record<string, unknown> = {};
  if (updates.approved !== undefined) row.approved = updates.approved;
  if (updates.featured !== undefined) row.featured = updates.featured;
  const { error } = await supabase.from('order_ratings').update(row).eq('id', ratingId);
  if (error) return { error: formatUserFriendlyError(error) };
}

// ----------------------------------------------------------------------
// Account / data deletion (NDPR right-to-erasure)
// ----------------------------------------------------------------------
// Every deletion below re-derives "who is asking" from the actual session
// cookie (via createClient().auth.getUser()), never from a client-supplied
// id — a deletion action is exactly the wrong place to trust a caller's
// self-reported identity.

/** Recursively lists and removes every file under `prefix` in `bucket`.
 *  Storage's `list()` only returns one folder level at a time and doesn't
 *  distinguish files from sub-folders in its response shape, so folders
 *  are detected by the absence of `id` (files always have one) and walked
 *  one level deeper. Best-effort: swallows list/remove errors so a missing
 *  or already-empty bucket never blocks the rest of a deletion. */
async function deleteStorageFolder(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  bucket: string,
  prefix: string
): Promise<void | { error: string }> {
  try {
    const { data: entries } = await admin.storage.from(bucket).list(prefix);
    if (!entries || entries.length === 0) return;

    const filePaths: string[] = [];
    for (const entry of entries) {
      const fullPath = `${prefix}/${entry.name}`;
      if (entry.id) {
        filePaths.push(fullPath);
      } else {
        await deleteStorageFolder(admin, bucket, fullPath);
      }
    }
    if (filePaths.length > 0) {
      await admin.storage.from(bucket).remove(filePaths);
    }
  } catch {
    // Best-effort cleanup — never let a storage hiccup block account/order
    // deletion, which must still succeed on the database side.
  }
}

/** Owner deletes their entire shop: every order/customer/staff profile and
 *  all associated storage, then the Owner's own auth account. The shop row
 *  cascades (via `on delete cascade` FKs) to profiles/customers/orders and
 *  everything keyed off them — but deleting a `shops` row does NOT touch
 *  `auth.users` (shops.owner_id is `on delete set null`, not cascade), so
 *  every profile's auth user under this shop is deleted explicitly, last. */
export async function deleteOwnShopAction(): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  const uid = authData?.user?.id;
  if (!uid) return { error: 'Not signed in' };

  const admin = createAdminClient();
  const { data: requester } = await admin.from('profiles').select('shop_id, role, name').eq('id', uid).single();
  if (!requester || !isOwnerLikeRole(requester.role)) {
    return { error: 'Only the shop owner can delete the shop account' };
  }
  const shopId = requester.shop_id;

  const { data: shopRow } = await admin
    .from('shops')
    .select('name, org_id, subscription_status, subscription_plan, paystack_subscription_code, paystack_customer_code, streak_current, streak_best, xp, created_at')
    .eq('id', shopId)
    .single();

  // Cancel any active Paystack recurring subscription BEFORE deleting the shop row.
  // Otherwise Paystack keeps charging the card every month after the shop is gone,
  // and recreating an account with the same email starts on Free while the old orphaned
  // subscription continues billing indefinitely.
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (paystackSecret && (shopRow?.paystack_subscription_code || shopRow?.paystack_customer_code)) {
    const subCodesToDisable = new Set<string>();
    if (shopRow.paystack_subscription_code) {
      subCodesToDisable.add(shopRow.paystack_subscription_code);
    } else if (
      shopRow.paystack_customer_code &&
      ['active', 'trialing', 'past_due'].includes(shopRow.subscription_status || '')
    ) {
      // Fallback: look up any active/attention Paystack subscription by exact customer_code match
      try {
        const listRes = await fetch(
          `https://api.paystack.co/subscription?customer=${encodeURIComponent(shopRow.paystack_customer_code)}`,
          { headers: { Authorization: `Bearer ${paystackSecret}` } }
        );
        const listData = await listRes.json();
        if (listRes.ok && listData?.status && Array.isArray(listData.data)) {
          for (const sub of listData.data) {
            if (
              sub?.customer?.customer_code === shopRow.paystack_customer_code &&
              sub?.subscription_code &&
              (sub.status === 'active' || sub.status === 'attention')
            ) {
              subCodesToDisable.add(sub.subscription_code);
            }
          }
        }
      } catch (err) {
        console.warn('Could not list Paystack subscriptions during shop deletion:', err);
      }
    }

    for (const subCode of subCodesToDisable) {
      try {
        const subRes = await fetch(`https://api.paystack.co/subscription/${encodeURIComponent(subCode)}`, {
          headers: { Authorization: `Bearer ${paystackSecret}` },
        });
        const subData = await subRes.json();

        // Already disabled or completed on Paystack — safe to continue deleting
        if (subRes.ok && subData?.status && subData?.data?.status && subData.data.status !== 'active' && subData.data.status !== 'attention') {
          continue;
        }
        if (subRes.status === 404) {
          continue;
        }

        const emailToken = subData?.data?.email_token;
        if (!subRes.ok || !subData?.status || !emailToken) {
          console.error('Failed to fetch Paystack subscription before shop deletion:', subData);
          return {
            error:
              'We could not cancel your active Paystack subscription before deleting your account. Please cancel your subscription in Settings > Billing first so you are not charged again.',
          };
        }

        const disableRes = await fetch('https://api.paystack.co/subscription/disable', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${paystackSecret}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ code: subCode, token: emailToken }),
        });
        const disableData = await disableRes.json();
        if (!disableRes.ok || !disableData?.status) {
          // If Paystack reports it is already inactive, allow deletion to proceed
          const msg = String(disableData?.message || '').toLowerCase();
          if (!msg.includes('already') && !msg.includes('inactive') && !msg.includes('disabled')) {
            console.error('Failed to disable Paystack subscription before shop deletion:', disableData);
            return {
              error:
                'We could not cancel your active Paystack subscription before deleting your account. Please cancel your subscription in Settings > Billing first so you are not charged again.',
            };
          }
        }
      } catch (err) {
        console.error('Paystack subscription cleanup error during shop deletion:', err);
        return {
          error:
            'We could not reach Paystack to cancel your active subscription. Please cancel your subscription in Settings > Billing first so you are not charged again.',
        };
      }
    }
  }

  const { data: allProfiles } = await admin.from('profiles').select('id').eq('shop_id', shopId);
  const profileIds = (allProfiles || []).map((p) => p.id as string);

  // Capture counts before cascade deletion so Admin retains a permanent deletion record
  let ordersCount = 0;
  let customersCount = 0;
  try {
    const [ordersRes, customersRes] = await Promise.all([
      admin.from('orders').select('id', { count: 'exact', head: true }).eq('shop_id', shopId),
      admin.from('customers').select('id', { count: 'exact', head: true }).eq('shop_id', shopId),
    ]);
    ordersCount = ordersRes.count ?? 0;
    customersCount = customersRes.count ?? 0;
  } catch {
    // Non-fatal: continue deletion even if count query fails
  }

  await deleteStorageFolder(admin, 'order-photos', shopId);
  await deleteStorageFolder(admin, 'portfolio-photos', shopId);
  await deleteStorageFolder(admin, 'style-photos', shopId);
  for (const pid of profileIds) {
    await deleteStorageFolder(admin, 'avatars', pid);
  }

  await logAudit({
    shopId,
    actorId: uid,
    actorName: requester.name,
    action: 'shop.deleted',
    entityType: 'shop',
    entityId: shopId,
    diff: { shopName: shopRow?.name, staffCount: profileIds.length },
  });

  // Persist a permanent, non-cascading deletion summary for Admin visibility
  try {
    const sRow = shopRow as {
      name?: string | null;
      org_id?: string | null;
      subscription_status?: string | null;
      subscription_plan?: string | null;
      streak_current?: number | null;
      streak_best?: number | null;
      xp?: number | null;
      created_at?: string | null;
    } | null;
    await admin.from('deleted_accounts_log').insert({
      account_type: 'shop',
      shop_id: shopId,
      org_id: sRow?.org_id ?? null,
      shop_name: sRow?.name ?? null,
      owner_name: requester.name ?? null,
      subscription_status: sRow?.subscription_status ?? 'free',
      subscription_plan: sRow?.subscription_plan ?? null,
      orders_count: ordersCount,
      customers_count: customersCount,
      staff_count: profileIds.length,
      streak_current: Number(sRow?.streak_current) || 0,
      streak_best: Number(sRow?.streak_best) || 0,
      xp: Number(sRow?.xp) || 0,
      shop_created_at: sRow?.created_at ?? null,
    });
  } catch {
    // Non-fatal if migration 0077 has not been applied yet
  }

  const { error: shopDeleteError } = await admin.from('shops').delete().eq('id', shopId);
  if (shopDeleteError) return { error: shopDeleteError.message };

  for (const pid of profileIds) {
    await admin.auth.admin.deleteUser(pid);
  }

  return {};
}

/** A Staff member deletes their own account only — never the shop or its
 *  data. Deleting their own auth.users row cascades to their own profiles
 *  row automatically (`profiles.id references auth.users(id) on delete
 *  cascade`), and any orders assigned to them are auto-unassigned by the
 *  existing `assigned_to ... on delete set null` FK — no manual cleanup
 *  needed for either. */
export async function deleteOwnStaffAccountAction(): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  const uid = authData?.user?.id;
  if (!uid) return { error: 'Not signed in' };

  const admin = createAdminClient();
  const { data: requester } = await admin.from('profiles').select('role, name, shop_id').eq('id', uid).single();
  if (!requester || requester.role === 'OrgAdmin') {
    return { error: 'Only a non-owner team member can delete their own staff account' };
  }

  await deleteStorageFolder(admin, 'avatars', uid);

  await logAudit({
    shopId: requester.shop_id,
    actorId: uid,
    actorName: requester.name,
    action: 'staff.deleted',
    entityType: 'profile',
    entityId: uid,
    diff: { staffName: requester.name },
  });

  try {
    const { data: staffShop } = await admin
      .from('shops')
      .select('name, org_id')
      .eq('id', requester.shop_id)
      .maybeSingle();
    await admin.from('deleted_accounts_log').insert({
      account_type: 'staff',
      shop_id: requester.shop_id,
      org_id: staffShop?.org_id ?? null,
      shop_name: staffShop?.name ?? null,
      owner_name: requester.name ?? null,
    });
  } catch {
    // Non-fatal if migration 0077 has not been applied yet
  }

  const { error } = await admin.auth.admin.deleteUser(uid);
  if (error) return { error: formatUserFriendlyError(error) };
  return {};
}

/** Owner deletes a single order (and its photos). Verifies the order
 *  actually belongs to the requester's own shop before touching anything. */
export async function deleteOrderAction(orderId: string): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  const uid = authData?.user?.id;
  if (!uid) return { error: 'Not signed in' };

  const admin = createAdminClient();
  const { data: requester } = await admin.from('profiles').select('shop_id, role, name').eq('id', uid).single();
  if (!requester || !isOwnerLikeRole(requester.role)) {
    return { error: 'Only the shop owner can delete orders' };
  }

  const { data: order } = await admin.from('orders').select('id, shop_id, customer_name, order_details').eq('id', orderId).single();
  if (!order || order.shop_id !== requester.shop_id) {
    return { error: 'Order not found' };
  }

  await deleteStorageFolder(admin, 'order-photos', `${requester.shop_id}/${orderId}`);

  await logAudit({
    shopId: requester.shop_id,
    actorId: uid,
    actorName: requester.name,
    action: 'order.deleted',
    entityType: 'order',
    entityId: orderId,
    diff: { customerName: order.customer_name, orderDetails: order.order_details },
  });

  const { error } = await admin.from('orders').delete().eq('id', orderId);
  if (error) return { error: formatUserFriendlyError(error) };
  return {};
}

/** Owner deletes a customer and every order they have (orders.customer_id
 *  is `on delete restrict`, so the customer row itself would otherwise be
 *  rejected by Postgres while any order still references it — their orders
 *  are deleted first, deliberately, not left to a cascade that doesn't
 *  exist for this relationship). */
export async function deleteCustomerAction(customerId: string): Promise<{ error?: string; deletedOrderCount?: number } | { error: string }> {
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  const uid = authData?.user?.id;
  if (!uid) return { error: 'Not signed in' };

  const admin = createAdminClient();
  const { data: requester } = await admin.from('profiles').select('shop_id, role, name').eq('id', uid).single();
  if (!requester || !isOwnerLikeRole(requester.role)) {
    return { error: 'Only the shop owner can delete customers' };
  }

  const { data: customer } = await admin.from('customers').select('id, shop_id, full_name').eq('id', customerId).single();
  if (!customer || customer.shop_id !== requester.shop_id) {
    return { error: 'Customer not found' };
  }

  const { data: customerOrders } = await admin.from('orders').select('id').eq('customer_id', customerId);
  const orderIds = (customerOrders || []).map((o) => o.id as string);

  for (const oid of orderIds) {
    await deleteStorageFolder(admin, 'order-photos', `${requester.shop_id}/${oid}`);
  }

  await logAudit({
    shopId: requester.shop_id,
    actorId: uid,
    actorName: requester.name,
    action: 'customer.deleted',
    entityType: 'customer',
    entityId: customerId,
    diff: { customerName: customer.full_name, deletedOrderCount: orderIds.length },
  });

  if (orderIds.length > 0) {
    const { error: ordersDeleteError } = await admin.from('orders').delete().in('id', orderIds);
    if (ordersDeleteError) return { error: ordersDeleteError.message };
  }

  const { error } = await admin.from('customers').delete().eq('id', customerId);
  if (error) return { error: formatUserFriendlyError(error) };
  return { deletedOrderCount: orderIds.length };
}

/** Owner-only self-serve export of everything this app stores for their
 *  shop — fulfills the data-access/portability right the privacy policy
 *  already promises, without needing a manual support request. Everything
 *  is scoped to the requester's own shop_id, derived server-side from
 *  their session, never a client-supplied id. */
export async function exportShopDataAction(): Promise<{ data?: string; error?: string } | { error: string }> {
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  const uid = authData?.user?.id;
  if (!uid) return { error: 'Not signed in' };

  const admin = createAdminClient();
  const { data: requester } = await admin.from('profiles').select('shop_id, role').eq('id', uid).single();
  if (!requester || !isOwnerLikeRole(requester.role)) {
    return { error: 'Only the shop owner can export shop data' };
  }
  const shopId = requester.shop_id;

  const { allowed } = await checkRateLimit(`export:${uid}`, { limit: 3, windowSeconds: 3600 });
  if (!allowed) return { error: 'Too many export requests — please try again in an hour.' };

  const [shop, customers, orders, staff, stylePhotos, portfolioOverrides] = await Promise.all([
    admin.from('shops').select('*').eq('id', shopId).single(),
    admin.from('customers').select('*').eq('shop_id', shopId),
    admin.from('orders').select('*').eq('shop_id', shopId),
    admin.from('profiles').select('id, name, email, role').eq('shop_id', shopId),
    admin.from('style_photo_submissions').select('*').eq('shop_id', shopId),
    admin.from('portfolio_photo_overrides').select('*').eq('shop_id', shopId),
  ]);

  const orderIds = (orders.data || []).map((o) => o.id as string);
  const { data: orderComments } = orderIds.length
    ? await admin.from('order_comments').select('*').in('order_id', orderIds)
    : { data: [] };

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    shop: shop.data,
    staff: staff.data,
    customers: customers.data,
    orders: orders.data,
    orderComments,
    stylePhotoSubmissions: stylePhotos.data,
    portfolioPhotoOverrides: portfolioOverrides.data,
  };

  return { data: JSON.stringify(exportPayload, null, 2) };
}

/** Owner-only recent activity, for accountability — RLS (see migration
 *  0018) already restricts this to the caller's own shop and Owner role,
 *  so a Staff member calling this simply gets zero rows back, not an error. */
export async function getAuditLogAction(shopId: string): Promise<AuditLogEntry[] | { error: string }> {
  const supabase = await createClient();
  const admin = createAdminClient();
  const subRecord = await getOrgSubscriptionRecord(admin, shopId);
  if (!hasBusinessAccess(subRecord)) {
    return { error: 'Anti-Theft Activity Log requires the Business plan.' };
  }

  const { data, error } = await supabase
    .from('audit_log')
    .select('*')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) return { error: formatUserFriendlyError(error) };
  return (data || []).map((row) => ({
    id: String(row.id),
    actorName: row.actor_name,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    diff: row.diff,
    createdAt: row.created_at,
  }));
}

export interface FinancialReportBranch {
  shopId: string;
  shopName: string;
  isPrimary: boolean;
  collected: number;
  collectedFromPeriodOrders?: number;
  collectedFromEarlierOrders?: number;
  outstanding: number;
  deliveredDebt?: number;
  inProgressBalances?: number;
  jobCostsTotal?: number;
  overheadCostsTotal?: number;
  revenueWithCostData: number;
  costTotal: number;
  marginTotal: number;
  ordersWithCostCount: number;
  mostProfitableOrder?: { id: string; customerName: string; styleName: string; profit: number };
  mostProfitableStyle?: { styleName: string; profit: number; count: number };
  expenseBreakdown: { label: string; value: number }[];
  trendData: { label: string; revenue: number; expenses: number }[];
  totalExpenses: number;
  netProfit: number;
  // Showroom vs Bespoke Segregated Channels
  bespokeRevenue: number;
  bespokeCollected: number;
  bespokeOutstanding: number;
  bespokeOrdersCount: number;
  showroomRevenue: number;
  showroomCollected: number;
  showroomUnitsSold: number;
  showroomOrdersCount: number;
}

export interface FinancialReport {
  branches: FinancialReportBranch[];
  totals: Omit<FinancialReportBranch, 'shopId' | 'shopName' | 'isPrimary'>;
}

/** Owner/Accountant-only. fromDate (ISO string), if given, limits to orders
 *  created on or after that date — omit for all-time. org_id is derived
 *  server-side from the caller's own session, never trusted from the
 *  client; the admin client is used for the actual cross-branch orders
 *  read (after the role check below), the same pattern already used by
 *  addBranchAction/deleteOwnShopAction elsewhere in this file — this
 *  avoids depending on current_branch_ids() correctly covering every
 *  branch in the org, which only holds once the RBAC migration (Phase 4)
 *  is applied. */
export async function getFinancialReport(
  fromDate?: string,
  toDate?: string
): Promise<{ data?: FinancialReport; error?: string } | { error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated' };

  const { data: profile } = await supabase
    .from('profiles')
    .select('org_id, role')
    .eq('id', user.id)
    .single();
  if (!profile) return { error: 'Profile not found' };
  if (!isOwnerLikeRole(profile.role) && profile.role !== 'Accountant') {
    return { error: 'Only the Owner or Accountant can view financial reports' };
  }

  const admin = createAdminClient();

  const { data: shops, error: shopsError } = await admin
    .from('shops')
    .select('id, name, is_primary')
    .eq('org_id', profile.org_id)
    .order('is_primary', { ascending: false })
    .order('created_at', { ascending: true });
  if (shopsError) return { error: shopsError.message };
  if (!shops || shops.length === 0) return { data: { branches: [], totals: emptyTotals() } };

  const shopIds = shops.map((s) => s.id);
  const isPro = await isOrgPremiumByOrgId(admin, profile.org_id);
  const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const requestedFromMs = fromDate ? new Date(fromDate).getTime() : undefined;
  // Free tier gets 30-day earnings reports; clamp any older or all-time request to 30 days.
  const fromMs = isPro
    ? requestedFromMs
    : requestedFromMs !== undefined
      ? Math.max(requestedFromMs, thirtyDaysAgoMs)
      : thirtyDaysAgoMs;
  const toMs = toDate ? new Date(toDate).getTime() : undefined;

  // Fetch all org orders, payments, and expenses so:
  // 1. Cash Collected uses true payment timestamps (payments ledger + unlogged legacy deposit fallback)
  // 2. Outstanding / Money Outside NEVER resets on the 1st and NEVER drops delivered-on-credit debt
  // 3. 6-month trend chart accurately reflects real monthly cash in vs monthly expenses
  const [ordersRes, paymentsRes, expensesRes] = await Promise.all([
    admin
      .from('orders')
      .select('id, shop_id, customer_name, style_name, total_bill, deposit_paid, status, material_cost, other_costs, created_at, metadata')
      .in('shop_id', shopIds),
    admin
      .from('payments')
      .select('id, shop_id, order_id, amount, method, date, created_at')
      .in('shop_id', shopIds),
    admin
      .from('expenses')
      .select('id, shop_id, order_id, amount, category, date')
      .in('shop_id', shopIds),
  ]);

  if (ordersRes.error) return { error: formatUserFriendlyError(ordersRes.error) };

  const allOrders = ordersRes.data || [];
  const allPayments = paymentsRes.data || [];
  const allExpenses = expensesRes.data || [];

  const branches: FinancialReportBranch[] = shops.map((shop) => {
    const shopOrders = allOrders.filter((o) => o.shop_id === shop.id);
    const shopPayments = allPayments.filter((p) => p.shop_id === shop.id);
    const shopExpenses = allExpenses.filter((e) => e.shop_id === shop.id);
    return {
      shopId: shop.id,
      shopName: shop.name,
      isPrimary: shop.is_primary,
      ...rollup(shopOrders, shopPayments, shopExpenses, fromMs, toMs, isPro),
    };
  });

  const totals = rollup(allOrders, allPayments, allExpenses, fromMs, toMs, isPro);

  return { data: { branches, totals } };
}

function emptyTotals(): FinancialReport['totals'] {
  return {
    collected: 0,
    collectedFromPeriodOrders: 0,
    collectedFromEarlierOrders: 0,
    outstanding: 0,
    deliveredDebt: 0,
    inProgressBalances: 0,
    jobCostsTotal: 0,
    overheadCostsTotal: 0,
    revenueWithCostData: 0,
    costTotal: 0,
    marginTotal: 0,
    ordersWithCostCount: 0,
    totalExpenses: 0,
    netProfit: 0,
    expenseBreakdown: [],
    trendData: [],
    bespokeRevenue: 0,
    bespokeCollected: 0,
    bespokeOutstanding: 0,
    bespokeOrdersCount: 0,
    showroomRevenue: 0,
    showroomCollected: 0,
    showroomUnitsSold: 0,
    showroomOrdersCount: 0,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rollup(
  allOrders: any[],
  allPayments: any[],
  allExpenses: any[],
  fromMs?: number,
  toMs?: number,
  isPro = true
): Omit<FinancialReportBranch, 'shopId' | 'shopName' | 'isPrimary'> {
  let collected = 0;
  let collectedFromPeriodOrders = 0;
  let collectedFromEarlierOrders = 0;
  let revenueWithCostData = 0;
  let costTotal = 0;
  let ordersWithCostCount = 0;

  let bespokeRevenue = 0;
  let bespokeCollected = 0;
  let bespokeOrdersCount = 0;
  let showroomRevenue = 0;
  let showroomCollected = 0;
  let showroomUnitsSold = 0;
  let showroomOrdersCount = 0;

  // Group payments by order_id for fast O(1) lookup
  const paymentsByOrder = new Map<string, any[]>();
  for (const p of allPayments) {
    if (!p.order_id) continue;
    const list = paymentsByOrder.get(p.order_id) || [];
    list.push(p);
    paymentsByOrder.set(p.order_id, list);
  }

  // Filter expenses strictly to the selected [fromMs, toMs) window
  const expenses = allExpenses.filter((exp) => {
    const expMs = getExpenseTimestampMs(exp.date);
    return isMsInRange(expMs, fromMs, toMs);
  });

  const expensesByOrder: Record<string, number> = {};
  for (const exp of expenses) {
    costTotal += Number(exp.amount) || 0;
    if (exp.order_id) {
      expensesByOrder[exp.order_id] = (expensesByOrder[exp.order_id] || 0) + (Number(exp.amount) || 0);
    }
  }

  // Always-on receivables across ALL orders (never drops delivered-on-credit debt)
  const receivables = computeReceivablesSummary(allOrders);
  const outstanding = receivables.totalOutstanding;
  let bespokeOutstanding = 0;

  const profitByOrder: Record<string, { id: string; customerName: string; styleName: string; profit: number }> = {};
  const profitByStyle: Record<string, { profit: number; count: number }> = {};

  for (const row of allOrders) {
    const isPosCounter =
      row.metadata?.channel === 'pos_counter' ||
      row.metadata?.sales_channel === 'pos_counter' ||
      row.metadata?.order_type === 'rtw_counter_sale';

    // 1. True cash-basis collected in [fromMs, toMs) split by this-period vs earlier-month orders
    const cashSplit = computeOrderCashSplitInRange(
      row,
      paymentsByOrder.get(row.id) || [],
      fromMs,
      toMs
    );
    const orderCashInRange = cashSplit.total;
    collected += orderCashInRange;
    collectedFromPeriodOrders += cashSplit.fromPeriodOrders;
    collectedFromEarlierOrders += cashSplit.fromEarlierOrders;
    if (isPosCounter) {
      showroomCollected += orderCashInRange;
    } else {
      bespokeCollected += orderCashInRange;
      const balance = Math.max(0, (Number(row.total_bill) || 0) - (Number(row.deposit_paid) || 0));
      bespokeOutstanding += balance;
    }

    // 2. Bookings / order volume & order-level profitability scoped to orders created in [fromMs, toMs)
    const createdMs = row.created_at ? new Date(row.created_at).getTime() : null;
    if (!isMsInRange(createdMs, fromMs, toMs)) {
      continue;
    }

    if (isPosCounter) {
      showroomOrdersCount += 1;
      showroomRevenue += Number(row.total_bill) || 0;
      if (Array.isArray(row.metadata?.items)) {
        for (const item of row.metadata.items) {
          showroomUnitsSold += Number(item.quantity) || 1;
        }
      } else {
        showroomUnitsSold += 1;
      }
    } else {
      bespokeOrdersCount += 1;
      bespokeRevenue += Number(row.total_bill) || 0;
    }

    const oldMaterialCost = Number(row.material_cost) || 0;
    const oldOtherCosts = Number(row.other_costs) || 0;
    const oldCost = oldMaterialCost + oldOtherCosts;
    const newCost = expensesByOrder[row.id] || 0;
    const totalRowCost = oldCost + newCost;

    if (totalRowCost > 0) {
      ordersWithCostCount += 1;
      revenueWithCostData += Number(row.total_bill) || 0;

      const profit = (Number(row.total_bill) || 0) - totalRowCost;
      profitByOrder[row.id] = { id: row.id, customerName: row.customer_name, styleName: row.style_name || 'Custom', profit };

      if (row.style_name) {
        if (!profitByStyle[row.style_name]) {
          profitByStyle[row.style_name] = { profit: 0, count: 0 };
        }
        profitByStyle[row.style_name].profit += profit;
        profitByStyle[row.style_name].count += 1;
      }
    }

    costTotal += oldCost;
  }

  let mostProfitableOrder;
  for (const order of Object.values(profitByOrder)) {
    if (!mostProfitableOrder || order.profit > mostProfitableOrder.profit) {
      mostProfitableOrder = order;
    }
  }

  let mostProfitableStyle;
  for (const [styleName, stats] of Object.entries(profitByStyle)) {
    const avgProfit = stats.profit / stats.count;
    if (!mostProfitableStyle || avgProfit > (mostProfitableStyle.profit / mostProfitableStyle.count)) {
      mostProfitableStyle = { styleName, profit: avgProfit, count: stats.count };
    }
  }

  const expensesByCategory: Record<string, number> = { material: 0, labor: 0, outsourced: 0, logistics: 0, general: 0 };
  for (const exp of expenses) {
    if (exp.category) {
      expensesByCategory[exp.category] = (expensesByCategory[exp.category] || 0) + (Number(exp.amount) || 0);
    }
  }

  const jobCostsTotal =
    (expensesByCategory.material || 0) +
    (expensesByCategory.labor || 0) +
    (expensesByCategory.outsourced || 0);
  const overheadCostsTotal =
    (expensesByCategory.general || 0) +
    (expensesByCategory.logistics || 0);

  const expenseBreakdown = [
    { label: 'Materials', value: expensesByCategory.material || 0, color: '#3b82f6' },
    { label: 'Labor', value: expensesByCategory.labor || 0, color: '#10b981' },
    { label: 'Outsourced', value: expensesByCategory.outsourced || 0, color: '#f59e0b' },
    { label: 'Logistics', value: expensesByCategory.logistics || 0, color: '#8b5cf6' },
    { label: 'General', value: expensesByCategory.general || 0, color: '#ef4444' },
  ];

  // True chronological 6-month Cash Collected vs Shop Expenses trend (clamped to current month on Free)
  const anchor = toMs ? new Date(toMs - 1) : new Date();
  const trendData: { label: string; revenue: number; expenses: number }[] = [];
  const startOffset = isPro ? 5 : 0;
  for (let offset = startOffset; offset >= 0; offset--) {
    const d = new Date(anchor.getFullYear(), anchor.getMonth() - offset, 1);
    const { fromMs: mFrom, toMs: mTo } = getCalendarMonthBounds(d.getFullYear(), d.getMonth());
    const monthLabel = d.toLocaleString('en-US', { month: 'short' });

    let monthCollected = 0;
    for (const row of allOrders) {
      monthCollected += computeOrderCashCollectedInRange(
        row,
        paymentsByOrder.get(row.id) || [],
        mFrom,
        mTo
      );
    }
    let monthExpenses = 0;
    for (const exp of allExpenses) {
      const expMs = getExpenseTimestampMs(exp.date);
      if (isMsInRange(expMs, mFrom, mTo)) {
        monthExpenses += Number(exp.amount) || 0;
      }
    }
    trendData.push({ label: monthLabel, revenue: monthCollected, expenses: monthExpenses });
  }

  const totalExpenses = expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const netProfit = collected - totalExpenses;

  return {
    collected,
    collectedFromPeriodOrders,
    collectedFromEarlierOrders,
    outstanding,
    deliveredDebt: receivables.deliveredDebt,
    inProgressBalances: receivables.inProgressBalances,
    jobCostsTotal,
    overheadCostsTotal,
    revenueWithCostData,
    costTotal,
    marginTotal: revenueWithCostData - costTotal,
    ordersWithCostCount,
    mostProfitableOrder,
    mostProfitableStyle,
    expenseBreakdown,
    trendData,
    totalExpenses,
    netProfit,
    bespokeRevenue,
    bespokeCollected,
    bespokeOutstanding,
    bespokeOrdersCount,
    showroomRevenue,
    showroomCollected,
    showroomUnitsSold,
    showroomOrdersCount,
  };
}

// ----------------------------------------------------------------------
// Web Push subscriptions
// ----------------------------------------------------------------------

export async function savePushSubscriptionAction(subscription: { endpoint: string; keys: { p256dh: string; auth: string } }): Promise<{ error?: string }> {
  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData?.user) return { error: 'Not signed in' };

    // Try authenticated client first (RLS allows profiles to manage their own subscriptions)
    const { error: userClientError } = await supabase.from('push_subscriptions').upsert(
      {
        profile_id: authData.user.id,
        endpoint: subscription.endpoint,
        keys: subscription.keys,
      },
      { onConflict: 'endpoint' }
    );

    if (!userClientError) return {};

    // Fallback to admin client if service role is available
    try {
      const admin = createAdminClient();
      const { error: adminError } = await admin.from('push_subscriptions').upsert(
        {
          profile_id: authData.user.id,
          endpoint: subscription.endpoint,
          keys: subscription.keys,
        },
        { onConflict: 'endpoint' }
      );
      if (adminError) return { error: adminError.message };
      return {};
    } catch {
      return { error: userClientError.message };
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to save notification subscription' };
  }
}

export async function removePushSubscriptionAction(endpoint: string): Promise<{ error?: string }> {
  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData?.user) return { error: 'Not signed in' };

    const { error: userClientError } = await supabase
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', endpoint)
      .eq('profile_id', authData.user.id);

    if (!userClientError) return {};

    try {
      const admin = createAdminClient();
      const { error: adminError } = await admin
        .from('push_subscriptions')
        .delete()
        .eq('endpoint', endpoint)
        .eq('profile_id', authData.user.id);
      if (adminError) return { error: adminError.message };
      return {};
    } catch {
      return { error: userClientError.message };
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to remove notification subscription' };
  }
}

export async function sendTestPushAction(delaySeconds = 3): Promise<{ error?: string; success?: boolean; sentCount?: number }> {
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) return { error: 'Not signed in' };

  if (delaySeconds > 0) {
    await new Promise((r) => setTimeout(r, delaySeconds * 1000));
  }

  const { sendPushToProfile } = await import('@/lib/push');
  const result = await sendPushToProfile(authData.user.id, {
    title: 'Atelier Test Alert',
    body: 'Lock screen push notification and icon badge verified successfully.',
    url: '/notifications',
  });

  if (!result.success) {
    return {
      error:
        result.error ||
        'No active device subscription found in database. Tap Disable and Re-enable Notifications to register this device.',
    };
  }

  return { success: true, sentCount: result.sentCount };
}

export async function sendTestSmartAlertAction(
  segment: 'morning' | 'midday' | 'evening' | 'auto' = 'auto',
  delaySeconds = 3
): Promise<{ error?: string; success?: boolean; sentCount?: number; alertTitle?: string }> {
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) return { error: 'Not signed in' };

  const { data: profile } = await supabase
    .from('profiles')
    .select('shop_id')
    .eq('id', authData.user.id)
    .single();

  if (!profile?.shop_id) {
    return { error: 'Shop profile not found' };
  }

  if (delaySeconds > 0) {
    await new Promise((r) => setTimeout(r, delaySeconds * 1000));
  }

  const { NextRequest } = await import('next/server');
  const { GET: runSmartAlertsCron } = await import('@/app/api/cron/smart-alerts/route');

  const segmentParam = segment === 'auto' ? '' : `&segment=${segment}`;
  const reqUrl = `http://localhost/api/cron/smart-alerts?shopId=${encodeURIComponent(profile.shop_id)}&slot=1&force=1${segmentParam}`;
  const secret = process.env.CRON_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const req = new NextRequest(reqUrl, {
    headers: {
      authorization: `Bearer ${secret}`,
    },
  });

  const res = await runSmartAlertsCron(req);
  const body = (await res.json()) as {
    ok?: boolean;
    error?: string;
    pushDevicesSent?: number;
    dispatchedAlerts?: Array<{ title: string; pushSentCount: number; pushError?: string }>;
  };

  if (!res.ok || !body.ok) {
    return { error: body.error || 'Smart alert cron failed to execute' };
  }

  const dispatched = body.dispatchedAlerts?.[0];
  if (!dispatched) {
    return { error: 'No candidate smart alert queued for your shop' };
  }

  return {
    success: true,
    sentCount: dispatched.pushSentCount || body.pushDevicesSent || 1,
    alertTitle: dispatched.title,
  };
}

// --- Inventory ---

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function inventoryItemFromRow(row: any): InventoryItem {
  return {
    id: row.id,
    shopId: row.shop_id,
    itemName: row.item_name,
    quantity: row.quantity,
    unit: row.unit,
    lowStockThreshold: row.low_stock_threshold,
    imageUrl: row.image_url || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getInventoryAction(shopId: string): Promise<InventoryItem[] | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('inventory')
    .select('*')
    .eq('shop_id', shopId)
    .order('item_name', { ascending: true });

  if (error) return { error: formatUserFriendlyError(error) };
  return (data || []).map(inventoryItemFromRow);
}

export async function addInventoryItemAction(shopId: string, payload: Omit<InventoryItem, 'id' | 'shopId' | 'createdAt' | 'updatedAt'>) {
  const supabase = await createClient();
  const isPro = await isOrgPremium(supabase, shopId);
  if (!isPro) {
    return { error: 'Materials stockroom is a Pro feature. Upgrade to Pro to track workshop inventory.' };
  }
  const row: Record<string, unknown> = {
    shop_id: shopId,
    item_name: payload.itemName,
    quantity: payload.quantity,
    unit: payload.unit,
    low_stock_threshold: payload.lowStockThreshold,
  };
  if (payload.imageUrl) {
    row.image_url = payload.imageUrl;
  }
  let { data, error } = await supabase.from('inventory').insert(row).select().single();
  if (error && (error.code === '42703' || error.message.includes('image_url'))) {
    delete row.image_url;
    ({ data, error } = await supabase.from('inventory').insert(row).select().single());
  }
  if (error) {
    if (error.message.includes('relation "public.inventory" does not exist') || error.code === '42P01') {
      return {
        error:
          'Database table "inventory" does not exist yet. Please run migration 0071_create_inventory_and_order_materials.sql in Supabase SQL Editor.',
      };
    }
    return { error: formatUserFriendlyError(error) };
  }
  return inventoryItemFromRow(data);
}

export async function updateInventoryItemAction(itemId: string, updates: Partial<InventoryItem>) {
  const supabase = await createClient();
  const { data: existingItem } = await supabase
    .from('inventory')
    .select('shop_id')
    .eq('id', itemId)
    .maybeSingle();
  if (existingItem?.shop_id) {
    const isPro = await isOrgPremium(supabase, existingItem.shop_id);
    if (!isPro) {
      return { error: 'Materials stockroom is a Pro feature. Upgrade to Pro to update workshop inventory.' };
    }
  }
  const row: Record<string, unknown> = {};
  if (updates.itemName !== undefined) row.item_name = updates.itemName;
  if (updates.quantity !== undefined) row.quantity = updates.quantity;
  if (updates.unit !== undefined) row.unit = updates.unit;
  if (updates.lowStockThreshold !== undefined) row.low_stock_threshold = updates.lowStockThreshold;
  if (updates.imageUrl !== undefined) row.image_url = updates.imageUrl || null;

  let { data, error } = await supabase.from('inventory').update(row).eq('id', itemId).select().single();
  if (error && (error.code === '42703' || error.message.includes('image_url'))) {
    delete row.image_url;
    ({ data, error } = await supabase.from('inventory').update(row).eq('id', itemId).select().single());
  }
  if (error) {
    if (error.message.includes('relation "public.inventory" does not exist') || error.code === '42P01') {
      return {
        error:
          'Database table "inventory" does not exist yet. Please run migration 0071_create_inventory_and_order_materials.sql in Supabase SQL Editor.',
      };
    }
    return { error: formatUserFriendlyError(error) };
  }
  return inventoryItemFromRow(data);
}

export async function deleteInventoryItemAction(itemId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from('inventory').delete().eq('id', itemId);
  if (error) {
    if (error.message.includes('relation "public.inventory" does not exist') || error.code === '42P01') {
      return {
        error:
          'Database table "inventory" does not exist yet. Please run migration 0071_create_inventory_and_order_materials.sql in Supabase SQL Editor.',
      };
    }
    return { error: formatUserFriendlyError(error) };
  }
  return { success: true };
}

export async function assignMaterialToOrderAction(shopId: string, orderId: string, itemId: string, quantity: number) {
  const supabase = await createClient();

  // 1. Fetch current inventory
  const { data: item, error: itemError } = await supabase
    .from('inventory')
    .select('quantity')
    .eq('id', itemId)
    .single();

  if (itemError) return { error: itemError.message };

  const currentQuantity = item.quantity;
  if (currentQuantity < quantity) {
    return { error: 'Not enough inventory' };
  }

  // 2. Deduct inventory
  const { error: updateError } = await supabase
    .from('inventory')
    .update({ quantity: currentQuantity - quantity })
    .eq('id', itemId);

  if (updateError) return { error: updateError.message };

  // 3. Record assignment
  const { error: insertError } = await supabase
    .from('order_materials')
    .insert({
      shop_id: shopId,
      order_id: orderId,
      inventory_item_id: itemId,
      quantity
    });

  if (insertError) return { error: insertError.message };

  return { success: true };
}

export async function getOrderMaterialsAction(orderId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('order_materials')
    .select('*, inventory:inventory_item_id(item_name, unit)')
    .eq('order_id', orderId);

  if (error) return { error: formatUserFriendlyError(error) };
  return data;
}

// ----------------------------------------------------------------------
// Master Tailor Challenge Server Actions
// ----------------------------------------------------------------------

export async function getChallengeLeaderboardAction() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Unauthorized' };

  const admin = createAdminClient();
  const { data: profile } = await admin.from('profiles').select('shop_id').eq('id', user.id).single();
  const currentShopId = profile?.shop_id;

  // Get top 10 shops
  const { data: topShops, error } = await admin
    .from('shops')
    .select('id, name, logo_url, xp, streak_current')
    .order('xp', { ascending: false })
    .limit(10);

  if (error) return { error: formatUserFriendlyError(error) };

  // Calculate user's overall rank
  let userRank = 1;
  let userXp = 0;
  if (currentShopId) {
    const { data: userShop } = await admin.from('shops').select('xp').eq('id', currentShopId).single();
    userXp = userShop?.xp || 0;
    const { count } = await admin
      .from('shops')
      .select('*', { count: 'exact', head: true })
      .gt('xp', userXp);
    userRank = (count || 0) + 1;
  }

  // Count how many have hit 5000 XP (Machines won)
  const { count: winnersCount } = await admin
    .from('shops')
    .select('*', { count: 'exact', head: true })
    .gte('xp', 5000);

  const machinesRemaining = Math.max(0, 3 - (winnersCount || 0));

  // Lazy import getTierForXp
  const { getTierForXp } = await import('@/lib/gamification');

  const leaderboard = (topShops || []).map((s, index) => {
    const tier = getTierForXp(s.xp || 0);
    return {
      shopId: s.id,
      shopName: s.name,
      avatarUrl: s.logo_url || undefined,
      xp: s.xp || 0,
      tierName: tier.name,
      tierColor: tier.color,
      tierIcon: tier.icon,
      rank: index + 1,
      streakCurrent: s.streak_current || 0,
      isCurrentUser: s.id === currentShopId,
    };
  });

  // Also fetch buddy info if linked
  let buddyInfo: { name: string; avatarUrl?: string; lastActiveAt?: string; streakCount: number } | null = null;
  if (currentShopId) {
    const { data: shop } = await admin.from('shops').select('buddy_shop_id, buddy_streak_count').eq('id', currentShopId).single();
    if (shop?.buddy_shop_id) {
      const { data: bShop } = await admin.from('shops').select('name, logo_url, streak_last_counted_at').eq('id', shop.buddy_shop_id).single();
      if (bShop) {
        buddyInfo = {
          name: bShop.name,
          avatarUrl: bShop.logo_url || undefined,
          lastActiveAt: bShop.streak_last_counted_at || undefined,
          streakCount: shop.buddy_streak_count || 0,
        };
      }
    }
  }

  return {
    leaderboard,
    userRank,
    userXp,
    machinesRemaining,
    buddyInfo,
  };
}

export async function linkStudioBuddyAction(buddyCode: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Unauthorized' };

  const admin = createAdminClient();
  const { data: profile } = await admin.from('profiles').select('shop_id').eq('id', user.id).single();
  if (!profile?.shop_id) return { error: 'No shop found' };

  const cleanCode = buddyCode.trim().toUpperCase();
  const { data: buddyShop } = await admin
    .from('shops')
    .select('id, name')
    .eq('referral_code', cleanCode)
    .single();

  if (!buddyShop) {
    return { error: 'Colleague code not found. Check the code and try again.' };
  }

  if (buddyShop.id === profile.shop_id) {
    return { error: 'You cannot link with your own studio!' };
  }

  // Bidirectional link
  await admin.from('shops').update({ buddy_shop_id: buddyShop.id }).eq('id', profile.shop_id);
  await admin.from('shops').update({ buddy_shop_id: profile.shop_id }).eq('id', buddyShop.id);

  return { success: true, buddyName: buddyShop.name };
}

export async function logStudioRestDayAction() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Unauthorized' };

  const admin = createAdminClient();
  const { data: profile } = await admin.from('profiles').select('shop_id').eq('id', user.id).single();
  if (!profile?.shop_id) return { error: 'No shop found' };

  const { data: shop } = await admin
    .from('shops')
    .select('id, xp, rest_days_used_this_week, last_rest_day_date, streak_current, streak_best, business_mode')
    .eq('id', profile.shop_id)
    .single();

  if (!shop) return { error: 'Shop not found' };

  const todayStr = new Date().toISOString().split('T')[0];
  if (shop.last_rest_day_date === todayStr) {
    return { error: "You've already claimed a Studio Rest Day for today!" };
  }

  const used = shop.rest_days_used_this_week || 0;
  if (used >= 2) {
    return { error: 'You have used your 2 Studio Rest Days for this week.' };
  }

  const xpEnabled = isXpSystemEnabled(shop.business_mode || 'bespoke');
  const xpAwarded = xpEnabled ? 10 : 0;
  const newUsed = used + 1;
  const newStreak = (shop.streak_current || 0) + 1;
  const newBest = Math.max(newStreak, shop.streak_best || 0);

  const updateData: Record<string, unknown> = {
    rest_days_used_this_week: newUsed,
    last_rest_day_date: todayStr,
    streak_current: newStreak,
    streak_best: newBest,
    streak_last_counted_at: new Date().toISOString(),
  };

  if (xpAwarded > 0) {
    updateData.xp = (shop.xp || 0) + xpAwarded;
  }

  await admin.from('shops').update(updateData).eq('id', shop.id);

  if (xpAwarded > 0) {
    await recordServerXpLedger(admin, {
      shop_id: shop.id,
      amount: xpAwarded,
      action_type: 'rest_day',
      description: 'Studio Rest Day claimed',
    });
  }

  return {
    success: true,
    xpAwarded,
    newStreak,
    restDaysRemaining: 2 - newUsed,
  };
}

export async function toggleOrderReminderMuteAction(
  orderId: string,
  field: 'mute_balance_reminders' | 'mute_stagnant_alerts',
  muted: boolean
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Unauthorized' };

  const { data: order, error: fetchErr } = await supabase
    .from('orders')
    .select('id, shop_id, metadata')
    .eq('id', orderId)
    .single();

  if (fetchErr || !order) return { error: fetchErr?.message || 'Order not found' };

  const meta = (order.metadata as Record<string, unknown>) || {};
  meta[field] = muted;

  const { error: updateErr } = await supabase
    .from('orders')
    .update({ metadata: meta, updated_at: new Date().toISOString() })
    .eq('id', orderId);

  if (updateErr) return { error: updateErr.message };
  return { success: true, muted };
}

export async function updateNotificationPreferencesAction(
  shopId: string,
  preferences: {
    mute_balance_reminders?: boolean;
    mute_stagnant_alerts?: boolean;
    mute_circle_nudges?: boolean;
    mute_daily_kickstarts?: boolean;
    mute_staff_push?: boolean;
    quiet_hours_enabled?: boolean;
  }
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Unauthorized' };

  const { data: shop, error: fetchErr } = await supabase
    .from('shops')
    .select('id, portfolio_settings')
    .eq('id', shopId)
    .single();

  if (fetchErr || !shop) return { error: fetchErr?.message || 'Shop not found' };

  const portfolioSettings = (shop.portfolio_settings as Record<string, unknown>) || {};
  const currentPrefs = (portfolioSettings.notification_preferences as Record<string, unknown>) || {};
  const nextPrefs = { ...currentPrefs, ...preferences };
  portfolioSettings.notification_preferences = nextPrefs;

  const { error: updateErr } = await supabase
    .from('shops')
    .update({ portfolio_settings: portfolioSettings })
    .eq('id', shopId);

  if (updateErr) return { error: updateErr.message };
  return { success: true, preferences: nextPrefs };
}
