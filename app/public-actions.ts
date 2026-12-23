'use server';

import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { getRequestIp, checkRateLimit } from '@/lib/rateLimit';
import { createAtelierNotification } from '@/lib/notifications';
import type { Order, Customer, Shop, OrderComment } from '@/lib/types';
import { canSendReminder } from '@/lib/types';
import { isOrgPremiumByOrgId } from '@/lib/subscription';
import { extractCanonicalId, toOrderSlug } from '@/lib/slugs';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import { isXpSystemEnabled } from '@/lib/xp';

// A real customer refreshing their own tracking page a few times is
// normal; a scraper hitting many different order/shop IDs from one IP in
// a burst is what this guards against.
const READ_LIMIT = { limit: 20, windowSeconds: 60 };
const WRITE_LIMIT = { limit: 5, windowSeconds: 3600 };

/**
 * Fetches a single order (+ its customer and shop) for the public,
 * unauthenticated tracking and receipt pages. These pages are intentionally
 * link-only (no login) — a visitor has no Supabase session, so Row Level
 * Security's "must belong to this shop" policies would block a normal
 * client entirely. The admin client bypasses RLS on purpose here, but it's
 * only ever used for an exact single-order lookup by ID — never a list or
 * search — which keeps the exposure limited to "if you have the link."
 */
/**
 * Resolves any public order URL identifier (`orderIdOrSlug`) to its canonical database row:
 * 1. Canonical 36-char UUID or 32-char compact UUID suffix (`adebayo-senator-550e8400e29b41d4a716446655440000`)
 *    -> matches `id = uuid` OR `batch_id = uuid`.
 * 2. Stored `slug` column match (`orders.slug = orderIdOrSlug`).
 * 3. Direct non-UUID `id` match (`orders.id = orderId`).
 * 4. Short 6-to-12-char hex tail fallback (`adebayo-senator-550e84`)
 *    -> if an in-app short slug was ever shared as a public tracking link, matches the UUID prefix.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resolvePublicOrderRow(admin: ReturnType<typeof createAdminClient>, orderIdOrSlug: string): Promise<any | null> {
  const orderId = extractCanonicalId(orderIdOrSlug);
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId);

  if (isUuid) {
    const { data: rows } = await admin
      .from('orders')
      .select('*')
      .or(`id.eq.${orderId},batch_id.eq.${orderId}`)
      .order('created_at', { ascending: true })
      .limit(1);
    if (rows?.[0]) return rows[0];
  }

  // Try stored `slug` column first (from migration 0067)
  const { data: slugRows } = await admin
    .from('orders')
    .select('*')
    .eq('slug', orderIdOrSlug)
    .limit(1);
  if (slugRows?.[0]) return slugRows[0];

  // Fallback to exact non-UUID id match
  if (!isUuid) {
    const { data: idRows } = await admin
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .limit(1);
    if (idRows?.[0]) return idRows[0];
  }

  // Fallback for 6-to-12-char short hex tail slugs (e.g. `chief-adebayo-senator-550e84`)
  // or bare 6-to-8-char hex refs printed on receipt cards (e.g. `550E8400`)
  const shortHexMatch = decodeURIComponent(orderIdOrSlug).trim().match(/(?:^|-)([0-9a-f]{6,12})$/i);
  if (shortHexMatch) {
    const shortHex = shortHexMatch[1].toLowerCase();
    // If at least 8 hex chars, we can construct a UUID prefix range query directly
    if (shortHex.length === 8) {
      const lowerUuid = `${shortHex}-0000-0000-0000-000000000000`;
      const upperUuid = `${shortHex}-ffff-ffff-ffff-ffffffffffff`;
      const { data: rangeRows } = await admin
        .from('orders')
        .select('*')
        .gte('id', lowerUuid)
        .lte('id', upperUuid)
        .limit(1);
      if (rangeRows?.[0]) return rangeRows[0];
    } else if (shortHex.length === 6) {
      const lowerUuid = `${shortHex}00-0000-0000-0000-000000000000`;
      const upperUuid = `${shortHex}ff-ffff-ffff-ffff-ffffffffffff`;
      const { data: rangeRows } = await admin
        .from('orders')
        .select('*')
        .gte('id', lowerUuid)
        .lte('id', upperUuid)
        .limit(1);
      if (rangeRows?.[0]) return rangeRows[0];
    }
  }

  return null;
}

export async function getPublicOrderView(
  orderIdOrSlug: string,
  options?: { recordView?: boolean }
): Promise<{
  order: Order;
  customer: Customer | null;
  shop: Shop | null;
} | null> {
  const ip = await getRequestIp();
  const { allowed } = await checkRateLimit(`track:${ip}`, READ_LIMIT);
  if (!allowed) return null;

  const admin = createAdminClient();
  const row = await resolvePublicOrderRow(admin, orderIdOrSlug);

  if (!row) return null;

  const order: Order = {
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
    images: row.images || [],
    inspirationImages: row.inspiration_images || [],
    statusHistory: row.status_history || [],
    payments: row.payments || [],
    measurements: row.measurements || undefined,
    styleName: row.style_name || undefined,
    lastReminderAt: row.last_reminder_at || undefined,
    metadata: row.metadata || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

  // Automated Customer Receipt & Verification Ping:
  // Only runs when explicitly requested by the actual page body (`options?.recordView === true`,
  // never during generateMetadata or link unfurling), and ONLY when the physical device does NOT
  // belong to the tailor or any staff member of that shop (even if logged out).
  const orderMetadata = (row.metadata as Record<string, unknown>) || {};
  const isDeactivatedAfterReview =
    row.status === 'Delivered' &&
    Boolean(orderMetadata.ratingSubmitted) &&
    !Boolean(orderMetadata.trackingReactivated);

  // If the order is Delivered and the customer's review has already been collected
  // (and the link has not been manually reactivated by the tailor), short-circuit immediately
  // without querying `customers`, `shops`, or `organizations` — zero extra DB load.
  if (isDeactivatedAfterReview) {
    return { order, customer: null, shop: null };
  }

  const recordClientViewIfEligible = async () => {
    if (!options?.recordView || !row.shop_id) return;
    try {
      // Skip automated link-preview crawlers (WhatsApp, Facebook, Telegram, Twitter, Slack)
      // so chat link unfurling never triggers false notifications or consumes cooldown.
      let userAgent = '';
      try {
        const hdrs = await headers();
        userAgent = (hdrs.get('user-agent') || '').toLowerCase();
      } catch {
        // Headers unavailable in unit test context
      }
      if (
        /whatsapp|facebookexternalhit|facebot|twitterbot|telegrambot|slackbot|discordbot|linkedinbot|bot|crawler|spider|preview/i.test(
          userAgent
        )
      ) {
        return;
      }

      // 1. Check persistent device cookies (`mtb_shop_devices`, `mtb_staff_device`, `mtb_tailor_uid`)
      //    and any active Supabase session. These device cookies have a 10-year max-age and are NEVER
      //    cleared on logout, so the tailor's or staff member's own phone/laptop never triggers a ping.
      //    NOTE: Intentionally NOT blocking by IP address because customers inside a shop often share
      //    the same Wi-Fi hotspot or Nigerian mobile carrier CGNAT IP as the tailor.
      let isShopOrTailorDevice = false;
      let viewerUid: string | null = null;
      try {
        const cookieStore = await cookies();
        const shopDevicesRaw = cookieStore.get('mtb_shop_devices')?.value || '';
        const shopDevices = decodeURIComponent(shopDevicesRaw).split(',').filter(Boolean);
        if (shopDevices.includes(row.shop_id)) {
          isShopOrTailorDevice = true;
        }
        if (cookieStore.get('mtb_staff_device')?.value === '1') {
          isShopOrTailorDevice = true;
        }
        viewerUid = cookieStore.get('mtb_tailor_uid')?.value || null;
        if (!viewerUid) {
          const serverSupabase = await createClient();
          const { data: authData } = await serverSupabase.auth.getUser();
          viewerUid = authData?.user?.id || null;
        }
      } catch {
        // No session/cookies available
      }

      if (isShopOrTailorDevice) {
        return;
      }

      if (viewerUid) {
        const { data: viewerProfile } = await admin
          .from('profiles')
          .select('id, shop_id')
          .eq('id', viewerUid)
          .maybeSingle();
        if (viewerProfile) {
          return;
        }
        const { data: ownedShop } = await admin
          .from('shops')
          .select('id')
          .eq('id', row.shop_id)
          .eq('owner_id', viewerUid)
          .maybeSingle();
        if (ownedShop) {
          return;
        }
      }

      // Cooldown (15 minutes) so accidental double-loads don't spam, while repeat customer visits still notify
      const lastNotifiedAt =
        typeof orderMetadata.clientLastNotifiedAt === 'string'
          ? orderMetadata.clientLastNotifiedAt
          : typeof orderMetadata.clientViewedAt === 'string'
          ? orderMetadata.clientViewedAt
          : null;
      const VIEW_NOTIFY_COOLDOWN_MS = 15 * 60 * 1000;
      const isWithinCooldown =
        lastNotifiedAt &&
        Date.now() - new Date(lastNotifiedAt).getTime() < VIEW_NOTIFY_COOLDOWN_MS;

      const isFirstView = !orderMetadata.clientViewedAt;
      const nowIso = new Date().toISOString();
      const prevCount =
        typeof orderMetadata.clientViewsCount === 'number' ? orderMetadata.clientViewsCount : 0;

      const updatedMeta = {
        ...orderMetadata,
        clientViewedAt: isFirstView ? nowIso : orderMetadata.clientViewedAt,
        clientLastViewedAt: nowIso,
        clientViewsCount: prevCount + 1,
        ...(!isWithinCooldown ? { clientLastNotifiedAt: nowIso } : {}),
      };
      await admin.from('orders').update({ metadata: updatedMeta }).eq('id', row.id);

      if (isFirstView && isXpSystemEnabled()) {
        const { data: currentShop } = await admin.from('shops').select('xp').eq('id', row.shop_id).single();
        if (currentShop) {
          await admin.from('shops').update({ xp: (currentShop.xp || 0) + 15 }).eq('id', row.shop_id);
          await admin.from('xp_ledger').insert({
            shop_id: row.shop_id,
            action_type: 'verified_tracking_opened',
            xp_awarded: 15,
            order_id: row.id,
          });
        }
      }

      if (!isWithinCooldown) {
        await createAtelierNotification({
          shopId: row.shop_id,
          category: 'clients',
          tone: 'info',
          title: 'Client Opened Live Tracker',
          subtitle: `${row.customer_name || 'Your customer'} opened their live tracking link!`,
          orderId: row.id,
          actionLabel: 'View Order',
          actionHref: `/production/${row.id}`,
        });
      }
    } catch (err) {
      console.error('[track] Failed to record client view ping:', err);
    }
  };

  // Run view-notification check in parallel with customer/shop lookups so Vercel serverless
  // never freezes/kills the notification before it writes to Postgres.
  const [{ data: customerRow }, { data: shopRow }] = await Promise.all([
    admin.from('customers').select('*').eq('id', order.customerId).single(),
    admin.from('shops').select('*').eq('id', order.shopId).single(),
    recordClientViewIfEligible(),
  ]);

  const isPremium = shopRow ? await isOrgPremiumByOrgId(admin, shopRow.org_id) : false;

  const customer: Customer | null = customerRow
    ? {
        id: customerRow.id,
        shopId: customerRow.shop_id,
        fullName: customerRow.full_name,
        whatsappNumber: customerRow.whatsapp_number,
        gender: customerRow.gender,
        measurements: customerRow.measurements || undefined,
        fabrics: customerRow.fabrics || undefined,
        createdAt: customerRow.created_at,
      }
    : null;

  const shop: Shop | null = shopRow
    ? {
        id: shopRow.id,
        slug: shopRow.slug,
        name: shopRow.name,
        currency: shopRow.currency || undefined,
        phone: shopRow.phone || undefined,
        address: shopRow.address || undefined,
        ownerUid: shopRow.owner_id,
        createdAt: shopRow.created_at,
        orgId: shopRow.org_id,
        isPrimary: shopRow.is_primary,
        logoUrl: shopRow.logo_url || undefined,
        portfolioTemplate: shopRow.portfolio_template || 'modern',
        portfolioAccent: shopRow.portfolio_accent || 'indigo',
        portfolioSettings: shopRow.portfolio_settings || {},
        bankDetails: shopRow.bank_details || shopRow.portfolio_settings?.bankDetails || undefined,
        // Resolved at the org level (not this branch shop's own column —
        // see lib/subscription.ts) purely to drive the "Powered by" badge
        // on this public page; no other billing detail is exposed here.
        subscriptionStatus: isPremium ? 'active' : 'free',
        defaultTrackingLinkEnabled: shopRow.default_tracking_link_enabled ?? true,
        xp: shopRow.xp ?? 0,
        streakCurrent: shopRow.streak_current ?? 0,
        streakBest: shopRow.streak_best ?? 0,
      }
    : null;

  return { order, customer, shop };
}

/** Comments a customer has left on their order, for display on the public
 *  tracking page (read-back of what they've written so far). */
export async function getPublicOrderComments(orderIdOrSlug: string): Promise<OrderComment[]> {
  const admin = createAdminClient();
  const resolved = await resolvePublicOrderRow(admin, orderIdOrSlug);
  const orderId = resolved?.id || extractCanonicalId(orderIdOrSlug);
  const { data, error } = await admin
    .from('order_comments')
    .select('*')
    .eq('order_id', orderId)
    .order('created_at', { ascending: false });
  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id,
    orderId: row.order_id,
    message: row.message,
    stage: row.stage,
    createdAt: row.created_at,
  }));
}

/**
 * Records a customer's comment from the public tracking page, tagged with
 * whatever stage the order is in right now — no auth, so deliberately
 * narrow: requires a non-empty, length-capped message and a real order.
 * One-directional (the tailor reads it in the Order Detail Sheet; any
 * reply happens over WhatsApp, same as everywhere else in this app).
 */
export async function submitOrderComment(orderIdOrSlug: string, message: string): Promise<{ success: boolean; error?: string }> {
  const trimmed = message.trim();
  if (!trimmed) return { success: false, error: 'Comment cannot be empty.' };
  if (trimmed.length > 1000) return { success: false, error: 'Comment is too long.' };

  const ip = await getRequestIp();
  const { allowed } = await checkRateLimit(`comment:${ip}`, WRITE_LIMIT);
  if (!allowed) return { success: false, error: 'Too many requests — please try again in a few minutes.' };

  const admin = createAdminClient();
  const order = await resolvePublicOrderRow(admin, orderIdOrSlug);
  if (!order) return { success: false, error: 'Order not found.' };
  const orderId = order.id;

  const { error: insertError } = await admin.from('order_comments').insert({
    order_id: orderId,
    shop_id: order.shop_id,
    message: trimmed,
    stage: order.status,
  });

  if (insertError) return { success: false, error: insertError.message };

  // Bump the unread marker so the shop's board/dashboard can surface
  // "new comment" without querying the comments table per order.
  await admin.from('orders').update({ last_comment_at: new Date().toISOString() }).eq('id', orderId);

  createAtelierNotification({
    shopId: order.shop_id,
    category: 'clients',
    tone: 'warning',
    actorName: order.customer_name,
    badgeIcon: 'chat',
    badgeBg: '#E0E7FF',
    badgeColor: '#4F46E5',
    title: `${order.customer_name} left a comment`,
    subtitle: trimmed.length > 80 ? trimmed.slice(0, 80) + '...' : trimmed,
    actionLabel: 'Reply',
    actionHref: `/production/${toOrderSlug({ id: order.id, customerName: order.customer_name })}`,
    orderId,
  }).catch(() => {});

  return { success: true };
}

/**
 * Records a customer clicking "Send a reminder" on the public tracking
 * page — no auth, so the once-per-calendar-day rate limit is enforced
 * here server-side (client-side disabling is just for immediate UX
 * feedback, not the real guard) rather than trusting the caller.
 */
export async function submitOrderReminder(orderIdOrSlug: string): Promise<{ success: boolean; error?: string; lastReminderAt?: string }> {
  const ip = await getRequestIp();
  const { allowed } = await checkRateLimit(`reminder:${ip}`, WRITE_LIMIT);
  if (!allowed) return { success: false, error: 'Too many requests — please try again in a few minutes.' };

  const admin = createAdminClient();
  const order = await resolvePublicOrderRow(admin, orderIdOrSlug);
  if (!order) return { success: false, error: 'Order not found.' };
  const orderId = order.id;

  if (!canSendReminder({ lastReminderAt: order.last_reminder_at || undefined })) {
    return { success: false, error: 'You can send another reminder tomorrow.' };
  }

  const now = new Date().toISOString();
  const { error: updateError } = await admin.from('orders').update({ last_reminder_at: now }).eq('id', orderId);
  if (updateError) return { success: false, error: updateError.message };

  createAtelierNotification({
    shopId: order.shop_id,
    category: 'clients',
    tone: 'warning',
    actorName: order.customer_name,
    badgeIcon: 'notifications',
    badgeBg: '#FEF3C7',
    badgeColor: '#D97706',
    title: `${order.customer_name} sent a reminder about their order`,
    subtitle: `Status: ${order.status}`,
    actionLabel: 'Send WhatsApp',
    actionHref: `/production/${toOrderSlug({ id: order.id, customerName: order.customer_name })}`,
    orderId,
  }).catch(() => {});

  return { success: true, lastReminderAt: now };
}

/** Whether this order already has a rating — the tracking page uses this to
 *  decide between showing the "leave a review" prompt or a thank-you state,
 *  since the table's unique constraint means only one is ever possible. */
export async function hasOrderRatingAction(orderIdOrSlug: string): Promise<boolean> {
  const orderId = extractCanonicalId(orderIdOrSlug);
  const admin = createAdminClient();
  const { count } = await admin
    .from('order_ratings')
    .select('id', { count: 'exact', head: true })
    .eq('order_id', orderId);
  return (count || 0) > 0;
}

/**
 * Records a customer's star rating (+ optional comment) from the public
 * tracking page, once their order is Completed — no auth, so deliberately
 * narrow: one rating per order (enforced by the table's unique constraint,
 * not just this check), and it lands unapproved until the Owner reviews it
 * in Settings → Manage Portfolio. Never shown publicly until approved.
 */
export async function submitOrderRatingAction(
  orderIdOrSlug: string,
  rating: number,
  comment?: string
): Promise<{ success: boolean; error?: string }> {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { success: false, error: 'Rating must be between 1 and 5 stars.' };
  }
  const trimmedComment = comment?.trim();
  if (trimmedComment && trimmedComment.length > 500) {
    return { success: false, error: 'Comment is too long.' };
  }

  const ip = await getRequestIp();
  const { allowed } = await checkRateLimit(`rating:${ip}`, WRITE_LIMIT);
  if (!allowed) return { success: false, error: 'Too many requests — please try again in a few minutes.' };

  const admin = createAdminClient();
  const order = await resolvePublicOrderRow(admin, orderIdOrSlug);
  if (!order) return { success: false, error: 'Order not found.' };
  const orderId = order.id;
  if (order.status !== 'Delivered') {
    return { success: false, error: 'You can leave a review once your order is complete.' };
  }

  const { error: insertError } = await admin.from('order_ratings').insert({
    order_id: orderId,
    shop_id: order.shop_id,
    customer_name: order.customer_name,
    rating,
    comment: trimmedComment || null,
  });
  if (insertError) {
    if (insertError.code === '23505') return { success: false, error: 'You already left a review for this order.' };
    return { success: false, error: insertError.message };
  }

  // Stamp `ratingSubmitted: true` and `trackingDeactivatedAt` directly into `orders.metadata`
  // so future visits to `/track/...` short-circuit immediately without extra database queries.
  const existingMeta = (order.metadata as Record<string, unknown>) || {};
  await admin
    .from('orders')
    .update({
      metadata: {
        ...existingMeta,
        ratingSubmitted: true,
        trackingDeactivatedAt: new Date().toISOString(),
      },
    })
    .eq('id', orderId);

  createAtelierNotification({
    shopId: order.shop_id,
    category: 'clients',
    tone: 'info',
    actorName: order.customer_name,
    badgeIcon: 'star',
    badgeBg: '#FEF9C3',
    badgeColor: '#CA8A04',
    title: `${order.customer_name} left a ${rating}-star review`,
    subtitle: trimmedComment
      ? (trimmedComment.length > 80 ? trimmedComment.slice(0, 80) + '...' : trimmedComment)
      : 'Awaiting your approval to go public.',
    actionLabel: 'Review',
    actionHref: '/settings/portfolio',
    orderId,
  }).catch(() => {});

  return { success: true };
}

/** The other garments dropped off in the same visit, so a customer holding
 *  any one tracking link can reach all of their items — without this, batch
 *  grouping exists only on the tailor's side and a 3-garment drop-off means
 *  juggling 3 unrelated links. Minimal fields only: no financials exposed. */
export async function getPublicBatchSiblings(orderIdOrSlug: string): Promise<
  { id: string; orderDetails: string; status: Order['status'] }[]
> {
  const orderId = extractCanonicalId(orderIdOrSlug);
  const admin = createAdminClient();

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId);
  const query = isUuid
    ? admin.from('orders').select('id, batch_id').eq('id', orderId)
    : admin.from('orders').select('id, batch_id').eq('slug', orderIdOrSlug);
  const { data: orderRows } = await query.limit(1);
  const order = orderRows?.[0];
  if (!order?.batch_id) return [];

  const { data: siblings } = await admin
    .from('orders')
    .select('id, order_details, status')
    .eq('batch_id', order.batch_id)
    .neq('id', order.id)
    .order('created_at', { ascending: true });

  return (siblings || []).map((row) => ({
    id: row.id,
    orderDetails: row.order_details,
    status: row.status,
  }));
}

/* ── Public shop portfolio ─────────────────────────────────────
   The tailor's shareable "website": shop identity + finished-work
   gallery + computed proof stats. Customer-identifying fields and
   financials are deliberately never exposed here. */

/** Minimal shape kept only for OG/JsonLd image fallbacks — the actual
 *  gallery is outfit-based now (see PortfolioOutfit below), not a flat
 *  photo list. */
export interface PortfolioPhoto {
  url: string;
}

export interface PortfolioOutfitPhoto {
  url: string;
  angle: 'front' | 'back' | 'side' | 'detail' | null;
}

export interface PortfolioOutfit {
  id: string;
  title: string | null;
  displayPhotos: PortfolioOutfitPhoto[];
  storyModeEnabled: boolean;
  storyCaption: string | null;
  /** Chronological — cutting, sewing, fitting, in whatever order the
   *  tailor uploaded them. No angle tagging; a story is a sequence, not
   *  a product shot. */
  storyPhotos: string[];
  materials?: string | null;
  category?: string | null;
  startingPrice?: number | null;
  isVerifiedCommission?: boolean;
}

export interface PortfolioTestimonial {
  customerName: string;
  rating: number;
  comment?: string;
  submittedAt: string;
}

export interface PublicPortfolio {
  shop: {
    id: string;
    slug: string;
    name: string;
    currency?: string;
    phone?: string;
    address?: string;
    logoUrl?: string;
    portfolioAccent: string;
    tagline?: string;
    bio?: string;
    foundedYear?: number;
    xp?: number;
    streakCurrent?: number;
  };
  outfits: PortfolioOutfit[];
  /** Every outfit's cover photo, cover-first — only used for the OG/
   *  Twitter card image and the ClothingStore JsonLd's fallback `image`,
   *  never rendered directly (the template renders from `outfits`). */
  photos: PortfolioPhoto[];
  stats: {
    completed: number;
    onTimePercent: number | null; // null until enough data
    stylesCount: number;
  };
  testimonials: PortfolioTestimonial[];
  /** Average + count across ALL approved ratings (not just the capped
   *  `testimonials` list above) — needed for an honest AggregateRating in
   *  the page's structured data. Null when there are no approved ratings
   *  yet, so the schema can omit the field rather than claim a 0-review
   *  average. */
  ratingSummary: { average: number; count: number } | null;
  /** Premium shops get the "Powered by" badge removed from this page. */
  isPremium: boolean;
}

// Wrapped in React's cache() because app/studio/[slug]/page.tsx calls this
// twice per request (once in generateMetadata, once in the page body) —
// without memoization that's 2x the Supabase reads AND 2x the rate-limit
// consumption for a single real pageview. cache() dedupes both calls to
// one execution per unique slug within the same request/render pass.
export const getPublicShopPortfolio = cache(async (slug: string): Promise<PublicPortfolio | null> => {
  const ip = await getRequestIp();
  const { allowed } = await checkRateLimit(`portfolio:${ip}`, READ_LIMIT);
  if (!allowed) return null;

  const admin = createAdminClient();
  const isShopUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug);

  const { data: shopRow, error: shopErr } = await admin
    .from('shops')
    .select('id, slug, name, phone, address, logo_url, portfolio_accent, portfolio_settings, org_id, currency, xp, streak_current')
    .eq(isShopUuid ? 'id' : 'slug', slug)
    .maybeSingle();
  if (shopErr || !shopRow) return null;

  // Every subsequent query is scoped by the real shop id, not the slug.
  const shopId = shopRow.id;
  const isPremium = await isOrgPremiumByOrgId(admin, shopRow.org_id);

  const { data: orderRows } = await admin
    .from('orders')
    .select('order_details, status, due_date, status_history, created_at')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false })
    .limit(300);

  const orders = orderRows || [];

  // Gallery: real, explicitly-published outfits only (see
  // 0040_portfolio_outfits.sql) — nothing here is computed from raw order
  // photos anymore. sort_order on both the outfit and its photos governs
  // display order; angle is null for story-mode shots.
  const { data: outfitRows } = await admin
    .from('portfolio_outfits')
    .select('id, title, story_mode_enabled, story_caption, sort_order')
    .eq('shop_id', shopId)
    .order('sort_order', { ascending: true });

  let outfits: PortfolioOutfit[] = [];
  if (outfitRows && outfitRows.length > 0) {
    const outfitIds = outfitRows.map((o) => o.id);
    const { data: photoRows } = await admin
      .from('portfolio_outfit_photos')
      .select('outfit_id, kind, angle, sort_order, portfolio_photos!inner(image_url, source)')
      .in('outfit_id', outfitIds)
      .order('sort_order', { ascending: true });

    const displayByOutfit = new Map<string, PortfolioOutfitPhoto[]>();
    const storyByOutfit = new Map<string, string[]>();
    const verifiedOutfitSet = new Set<string>();
    for (const row of photoRows || []) {
      const p = row.portfolio_photos as unknown as { image_url: string; source?: string };
      if (p.source === 'auto') {
        verifiedOutfitSet.add(row.outfit_id);
      }
      const url = p.image_url;
      if (row.kind === 'display') {
        const list = displayByOutfit.get(row.outfit_id) ?? [];
        list.push({ url, angle: row.angle });
        displayByOutfit.set(row.outfit_id, list);
      } else {
        const list = storyByOutfit.get(row.outfit_id) ?? [];
        list.push(url);
        storyByOutfit.set(row.outfit_id, list);
      }
    }

    outfits = outfitRows
      .map((o) => {
        let caption = o.story_caption;
        let category: string | null = null;
        let startingPrice: number | null = null;
        let materials: string | null = null;

        if (o.story_caption && o.story_caption.startsWith('{') && o.story_caption.endsWith('}')) {
          try {
            const parsed = JSON.parse(o.story_caption);
            caption = parsed.caption || null;
            category = parsed.category || null;
            startingPrice = parsed.startingPrice ? Number(parsed.startingPrice) : null;
            materials = parsed.materials || null;
          } catch {
            caption = o.story_caption;
          }
        }

        // Infer category from title if not set explicitly
        if (!category && o.title) {
          const lower = o.title.toLowerCase();
          if (lower.includes('senator')) category = 'Senator';
          else if (lower.includes('agbada')) category = 'Agbada';
          else if (lower.includes('kaftan') || lower.includes('caftan')) category = 'Kaftan';
          else if (lower.includes('suit') || lower.includes('tuxedo')) category = 'Bespoke Suit';
          else if (lower.includes('piece') || lower.includes('2-piece') || lower.includes('two piece')) category = 'Two-Piece';
          else if (lower.includes('boubou') || lower.includes('bubu')) category = 'Boubou';
          else if (lower.includes('safari')) category = 'Safari';
          else if (lower.includes('blouse') || lower.includes('skirt') || lower.includes('dress') || lower.includes('gown')) category = 'Womenswear';
        }

        return {
          id: o.id,
          title: o.title,
          displayPhotos: displayByOutfit.get(o.id) ?? [],
          storyModeEnabled: o.story_mode_enabled,
          storyCaption: caption,
          storyPhotos: storyByOutfit.get(o.id) ?? [],
          materials,
          category,
          startingPrice,
          isVerifiedCommission: verifiedOutfitSet.has(o.id),
        };
      })
      // An outfit with zero display photos (e.g. its only photo was
      // deleted from the pool after publishing) has nothing to show —
      // drop it rather than render an empty gallery tile.
      .filter((o) => o.displayPhotos.length > 0);
  }

  const photos: PortfolioPhoto[] = outfits.map((o) => ({ url: o.displayPhotos[0].url }));

  const { data: ratingRows } = await admin
    .from('order_ratings')
    .select('customer_name, rating, comment, submitted_at, featured')
    .eq('shop_id', shopId)
    .eq('approved', true)
    .order('featured', { ascending: false })
    .order('submitted_at', { ascending: false })
    .limit(20);
  const testimonials: PortfolioTestimonial[] = (ratingRows || []).map((r) => ({
    customerName: r.customer_name,
    rating: r.rating,
    comment: r.comment || undefined,
    submittedAt: r.submitted_at,
  }));

  // Separate from the capped/ordered `ratingRows` above (limit 20, sorted
  // for display) — this is the true average and count across every
  // approved rating, which is what an AggregateRating claim has to reflect
  // to stay honest (and within Google's structured-data guidelines).
  const { data: allApprovedRatings } = await admin
    .from('order_ratings')
    .select('rating')
    .eq('shop_id', shopId)
    .eq('approved', true);
  const ratingCount = allApprovedRatings?.length || 0;
  const ratingSummary =
    ratingCount > 0
      ? { average: allApprovedRatings!.reduce((sum, r) => sum + r.rating, 0) / ratingCount, count: ratingCount }
      : null;

  const completedOrders = orders.filter((o) => o.status === 'Delivered');
  const withDue = completedOrders.filter((o) => o.due_date);
  const onTime = withDue.filter((o) => {
    const history = (o.status_history || []) as { to: string; timestamp: string }[];
    const done = history.filter((h) => h.to === 'Delivered').pop();
    if (!done) return true;
    const doneDay = new Date(done.timestamp);
    const dueDay = new Date(o.due_date);
    doneDay.setHours(0, 0, 0, 0);
    dueDay.setHours(23, 59, 59, 999);
    return doneDay.getTime() <= dueDay.getTime();
  });

  const styleSet = new Set<string>();
  for (const o of orders) {
    const text = (o.order_details || '').toLowerCase();
    for (const style of ['agbada', 'kaftan', 'senator', 'ankara', 'gown', 'buba', 'suit']) {
      if (text.includes(style)) styleSet.add(style);
    }
  }

  const settings = (shopRow.portfolio_settings || {}) as { tagline?: string; bio?: string; foundedYear?: number };

  return {
    shop: {
      id: shopRow.id,
      slug: shopRow.slug,
      name: shopRow.name,
      currency: shopRow.currency || 'NGN',
      phone: shopRow.phone || undefined,
      address: shopRow.address || undefined,
      logoUrl: shopRow.logo_url || undefined,
      portfolioAccent: shopRow.portfolio_accent || 'indigo',
      tagline: settings.tagline || undefined,
      bio: settings.bio || undefined,
      foundedYear: settings.foundedYear || undefined,
      xp: shopRow.xp ?? 0,
      streakCurrent: shopRow.streak_current ?? 0,
    },
    outfits,
    photos,
    stats: {
      completed: completedOrders.length,
      onTimePercent: withDue.length >= 3 ? Math.round((onTime.length / withDue.length) * 100) : null,
      stylesCount: styleSet.size,
    },
    testimonials,
    ratingSummary,
    isPremium,
  };
});

import type { CalendarEvent, CalendarEventType } from '@/lib/types';
import {
  FITTING_TIME_SLOTS,
  resolveFittingDateWindow,
  isDateInFittingWindow,
  formatShortFittingDate,
  type FittingTimeSlotId,
} from '@/lib/fittingWindow';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapEventRow(row: any): CalendarEvent {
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
    createdAt: row.created_at,
  };
}

export const getPublicOrderEvents = cache(async (orderIdOrSlug: string): Promise<CalendarEvent[]> => {
  const orderId = extractCanonicalId(orderIdOrSlug);
  const supabase = createAdminClient();
  
  const { data, error } = await supabase
    .from('calendar_events')
    .select('*')
    .eq('related_order_id', orderId)
    .order('date', { ascending: true });

  if (error) {
    console.error('Failed fetching public order events:', error);
    return [];
  }
  
  return (data || []).map(mapEventRow);
});

export interface PendingFittingRequest {
  date: string;
  timeSlot: FittingTimeSlotId;
  timeLabel: string;
  note?: string;
  requestedAt: string;
  eventId?: string;
}

/**
 * Allows a customer on `/track/[orderId]` to request a preferred fitting date
 * within the tailor's allowed fitting window. Creates a pending fitting event
 * on the workshop Schedule and notifies the tailor to confirm or reschedule.
 */
export async function submitFittingRequestAction(
  orderIdOrSlug: string,
  payload: {
    preferredDate: string;
    timeSlot: FittingTimeSlotId;
    note?: string;
  }
): Promise<{ success: boolean; error?: string; request?: PendingFittingRequest }> {
  const ip = await getRequestIp();
  const { allowed } = await checkRateLimit(`fitting:${ip}`, WRITE_LIMIT);
  if (!allowed) {
    return { success: false, error: 'Too many requests. Please try again later.' };
  }

  const slot = FITTING_TIME_SLOTS.find((s) => s.id === payload.timeSlot);
  if (!slot) {
    return { success: false, error: 'Please select a valid time of day.' };
  }

  const admin = createAdminClient();
  const row = await resolvePublicOrderRow(admin, orderIdOrSlug);
  if (!row) {
    return { success: false, error: 'Order not found.' };
  }

  const currentMetadata = (row.metadata as Record<string, unknown>) || {};
  const window = resolveFittingDateWindow({
    status: row.status,
    dueDate: row.due_date || undefined,
    metadata: currentMetadata,
  });

  if (row.status !== 'Sewing' && row.status !== 'Ready' && !window.isCustom) {
    return {
      success: false,
      error: 'Fitting requests open once your outfit enters Sewing or Ready stage.',
    };
  }

  if (!isDateInFittingWindow(payload.preferredDate, window)) {
    return {
      success: false,
      error: `Please choose a date between ${formatShortFittingDate(window.minDate)} and ${formatShortFittingDate(window.maxDate)}.`,
    };
  }

  if (!window.allowedSlots.includes(payload.timeSlot)) {
    return {
      success: false,
      error: 'Please choose one of the time slots offered by your tailor.',
    };
  }

  const cleanNote = payload.note?.trim().slice(0, 200) || undefined;
  const description = [
    `Client requested ${slot.label}`,
    cleanNote ? `Note: ${cleanNote}` : null,
  ]
    .filter(Boolean)
    .join(' • ');

  const { data: insertedEvent, error: eventError } = await admin
    .from('calendar_events')
    .insert({
      shop_id: row.shop_id,
      title: `Fitting Request: ${row.customer_name}`,
      description,
      type: 'fitting',
      date: payload.preferredDate,
      start_time: slot.startTime,
      related_order_id: row.id,
      related_customer_id: row.customer_id,
      assigned_to: row.assigned_to || null,
      status: 'pending',
    })
    .select('id')
    .single();

  if (eventError) {
    console.error('Failed creating fitting request event:', eventError);
    return { success: false, error: 'Could not save your fitting request. Please try again.' };
  }

  const requestRecord: PendingFittingRequest = {
    date: payload.preferredDate,
    timeSlot: slot.id,
    timeLabel: slot.label,
    note: cleanNote,
    requestedAt: new Date().toISOString(),
    eventId: insertedEvent?.id,
  };

  await admin
    .from('orders')
    .update({
      metadata: {
        ...currentMetadata,
        pendingFittingRequest: requestRecord,
      },
    })
    .eq('id', row.id);

  await createAtelierNotification({
    shopId: row.shop_id,
    category: 'clients',
    tone: 'info',
    actorName: row.customer_name,
    badgeIcon: 'event_available',
    badgeBg: '#E0E7FF',
    badgeColor: '#4F46E5',
    title: `Fitting Request from ${row.customer_name}`,
    subtitle: `Requested ${formatShortFittingDate(payload.preferredDate)} (${slot.label}) for ${row.order_details}. Open Schedule to confirm.`,
    orderId: row.id,
    actionLabel: 'Open Schedule',
    actionHref: '/calendar',
  });

  return { success: true, request: requestRecord };
}
