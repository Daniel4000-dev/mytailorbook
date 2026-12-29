/* ============================================================
   MyStitchBook Type Definitions
   ============================================================
   All shared TypeScript types and interfaces.
   ============================================================ */

export type Role = 'OrgAdmin' | 'BranchManager' | 'Staff' | 'Accountant';

/** OrgAdmin and BranchManager get every owner-level privilege the app's UI
 *  already gates behind `isOwner` — this is the one place that equivalence
 *  is defined, so every existing `isOwner` call site keeps its current
 *  meaning without being touched individually. */
export function isOwnerLikeRole(role: Role | undefined): boolean {
  return role === 'OrgAdmin' || role === 'BranchManager';
}

/**
 * Controls whether a workshop user may view customer phone numbers or launch
 * direct Call / WhatsApp links. Owners, Branch Managers, and Front Desk staff
 * need client contact details for intake, fittings, and pickups; workshop floor
 * artisans (Cutter, Tailor, Embroiderer, Finisher, Apprentice, General Assistant)
 * and Accountants never receive client phone numbers so customer lists cannot leak.
 */
export function canViewCustomerContact(
  role: Role | undefined,
  craftRole?: AtelierCraftRole | null
): boolean {
  if (isOwnerLikeRole(role)) return true;
  return role === 'Staff' && craftRole === 'front_desk';
}

/** Strips client contact info before sending customer records to workshop floor staff. */
export function redactCustomerContact(customer: Customer): Customer {
  return {
    ...customer,
    whatsappNumber: '',
  };
}

export interface Organization {
  id: string;
  name: string;
  ownerId?: string;
  createdAt: string;
}

export interface Shop {
  id: string;
  /** Human-readable, unique, URL-safe identifier for the public portfolio
   *  link (/studio/[slug]) — assigned once from the shop name at creation,
   *  never regenerated on rename so shared links keep working. */
  slug: string;
  name: string;
  directoryDiscoverable?: boolean;
  currency?: string;
  phone?: string;
  address?: string;
  country?: string;
  countryCode?: string;
  ownerUid: string;
  createdAt: string;
  orgId: string;
  isPrimary: boolean;
  weeklyCapacity?: number;
  dailyCapacity?: number;
  /** Shop-defined one-off garment styles beyond the built-in catalog —
   *  remembered across future orders once created, same as built-in styles.
   *  `measurementFields` is the shop's own named+ordered field list for
   *  this style (set via the field builder); absent/empty means the style
   *  still falls back to the generic DEFAULT_MEASURE_SPEC. */
  customStyles?: { name: string; photoUrl?: string; gender?: 'male' | 'female'; basePrice?: number; measurementFields?: { id: string; label: string }[] }[];
  /** Shown on receipts and the public portfolio, replacing the plain text
   *  name there once set. */
  logoUrl?: string;
  /** Prefills the "Reach Out" composer on the Customers page. Supports a
   *  {name} placeholder. Falls back to a generic default when unset. */
  outreachTemplate?: string;
  /** Per-stage WhatsApp update wording, keyed by OrderStatus. A missing key
   *  means "use the app's built-in default" (see getOrderProgressMessage). */
  stageMessageTemplates?: Partial<Record<OrderStatus, string>>;
  /** Which of the 3 visual templates the public portfolio (/studio/[slug])
   *  renders. 'modern' is the original bento-grid design, kept as the default
   *  so existing shops see no change until they pick something else. */
  portfolioTemplate: 'modern' | 'editorial' | 'heritage';
  /** A curated palette id (e.g. 'indigo', 'coral', 'terracotta') — not a raw
   *  hex — so a non-technical owner can't land on an unreadable combination. */
  portfolioAccent: string;
  /** Free-form portfolio copy: tagline, bio/story, founding year. Absent keys
   *  just mean those sections collapse in the public view. */
  portfolioSettings?: {
    tagline?: string;
    bio?: string;
    foundedYear?: number;
    notification_preferences?: import('./notificationPreferences').NotificationPreferences;
    guild_profile?: import('@/app/actions/circle').GuildProfile;
    [key: string]: unknown;
  };
  /** Custom template for asking clients to send pictures of them wearing the garment at their event/occasion. */
  eventPhotoTemplate?: string;
  /** Studio social media handles & web presence for lookbooks and client communication */
  socialLinks?: {
    instagram?: string;
    tiktok?: string;
    website?: string;
    facebook?: string;
  };
  /** Direct bank transfer details auto-injected into quotes, receipts and WhatsApp deposit reminders */
  bankDetails?: {
    bankName?: string;
    accountNumber?: string;
    accountName?: string;
  };
  monthlyRevenueTarget?: number;
  paystackCustomerCode?: string;
  paystackSubscriptionCode?: string;
  subscriptionPlan?: string;
  subscriptionStatus: 'free' | 'trialing' | 'active' | 'past_due' | 'canceled' | 'paused';
  currentPeriodEnd?: string;
  /** Set when subscription is paused by user (1 to 3 months) */
  subscriptionPausedAt?: string;
  subscriptionPauseEndsAt?: string;
  subscriptionPauseMonths?: number;
  subscriptionPauseReason?: string;
  cataloguePhotosPurgeWarningSentAt?: string;
  cataloguePhotosPurgedAt?: string;
  /** Only set while subscriptionStatus is 'past_due' — the 3-day grace
   *  deadline from migration 0026, after which the daily cron
   *  (app/api/cron/subscription-grace) demotes the shop to 'free'. */
  graceExpiresAt?: string;
  /** Only set while subscriptionStatus is 'trialing' (migration 0042) — the
   *  daily cron (app/api/cron/subscription-grace) converts the trial to a
   *  real subscription once this passes. */
  trialEndsAt?: string;
  /** Permanent once set — never cleared, even on cancel. Marks that this
   *  org has already used its one free trial (see startFreeTrial in
   *  app/actions/payments.ts). */
  trialUsedAt?: string;
  /** Whether a new order's WhatsApp update messages include the public
   *  tracking link by default. Each order can still override this
   *  individually (see Order.includeTrackingLink) — this only sets what a
   *  fresh order starts as. */
  defaultTrackingLinkEnabled: boolean;
  /** Current number of consecutive days the shop has cleared all open loops. */
  streakCurrent?: number;
  /** The highest streak ever achieved by this shop. */
  streakBest?: number;
  streakFreezes?: number;
  workDays?: number[];
  vacationMode?: boolean;
  xp?: number;
  gems?: number;
  dailyQuests?: any;
  /** The UTC timestamp of the last day the streak was successfully incremented. */
  streakLastCountedAt?: string;
  /** The future identity goal chosen by the tailor during onboarding */
  onboardingGoal?: string;
  /** Determines if the shop operates as a bespoke tailor, a ready-to-wear brand, or both */
  businessMode?: 'bespoke' | 'rtw' | 'hybrid';
  /** Master Tailor Challenge & Equipment Grant */
  referralCode?: string;
  referredByShopId?: string;
  referralRewardClaimed?: boolean;
  buddyShopId?: string;
  buddyShopName?: string;
  buddyStreakCount?: number;
  buddyLastActiveAt?: string;
  restDaysUsedThisWeek?: number;
  lastRestDayDate?: string;
}

export interface ChallengeLeaderboardEntry {
  shopId: string;
  shopName: string;
  avatarUrl?: string;
  xp: number;
  tierName: string;
  tierColor: string;
  tierIcon: string;
  rank: number;
  streakCurrent: number;
  isCurrentUser?: boolean;
}

export interface ShopException {
  id: string;
  shopId: string;
  orderId?: string;
  type: string;
  reason?: string;
  startDate: string;
  endDate?: string;
  createdBy?: string;
  createdAt: string;
}

/** Owner-set visibility override for one photo (matched by URL) on the
 *  public portfolio — photos otherwise show automatically from order
 *  history with no curation. */
export interface PortfolioPhotoOverride {
  id: string;
  shopId: string;
  photoUrl: string;
  hidden: boolean;
  featured: boolean;
  consentConfirmed: boolean;
  consentConfirmedAt?: string;
  /** Owner-entered story/caption shown under the photo on the public
   *  portfolio — the fix for the gallery having no storytelling. */
  caption?: string;
  createdAt: string;
}

export type OrderStatus = 'Documented' | 'Cutting' | 'Sewing' | 'Ready' | 'Delivered';

/** A garment photo tagged with the production stage it was taken at —
 *  lets the tracking page show an actual visual story, not one flat gallery. */
export interface OrderPhoto {
  url: string;
  stage: OrderStatus;
  uploadedAt: string;
}

/** A customer comment left on the public tracking page, tagged with
 *  whatever stage the order was in at the moment it was written. */
export interface OrderComment {
  id: string;
  orderId: string;
  message: string;
  stage: OrderStatus;
  createdAt: string;
}

export type Priority = 'normal' | 'urgent' | 'rush';

export type AtelierCraftRole =
  | 'cutter'
  | 'tailor'
  | 'apprentice'
  | 'finisher'
  | 'embroiderer'
  | 'front_desk'
  | 'storekeeper'
  | 'general';

export const CRAFT_ROLE_LABELS: Record<AtelierCraftRole, string> = {
  cutter: 'Master Cutter',
  tailor: 'Tailor / Machinist',
  apprentice: 'Apprentice / Trainee',
  finisher: 'Finisher / Presser',
  embroiderer: 'Embroiderer',
  front_desk: 'Front Desk / Client Coordinator',
  storekeeper: 'Storekeeper / Inventory',
  general: 'Workshop Staff',
};

/**
 * Returns a human-friendly role title honoring administrative roles
 * (Owner, Branch Manager, Accountant) over generic staff defaults.
 */
export function getStaffDisplayRole(staff: { role?: Role; craftRole?: AtelierCraftRole }): string {
  if (staff.role === 'OrgAdmin') return 'Owner';
  if (staff.role === 'BranchManager') return 'Branch Manager';
  if (staff.role === 'Accountant') return 'Accountant';
  if (staff.craftRole && CRAFT_ROLE_LABELS[staff.craftRole]) {
    return CRAFT_ROLE_LABELS[staff.craftRole];
  }
  return 'Workshop Staff';
}

export interface User {
  uid: string;
  id?: string;
  name: string;
  email: string;
  role: Role;
  craftRole?: AtelierCraftRole;
  shopId: string;
  orgId: string;
  active?: boolean; // undefined/true = active, false = deactivated
  avatarUrl?: string;
  payrollType?: 'piece_rate' | 'percentage' | 'salary' | 'none';
  payrollAmount?: number;
  marketingOptIn?: boolean;
  marketingOptInAt?: string;
  createdAt: string;
}

export interface Measurements {
  neck?: number;
  shoulder?: number;
  chest?: number;
  bust?: number;
  underBust?: number;
  waist?: number;
  stomach?: number;
  hips?: number;
  armhole?: number;
  bicep?: number;
  armLength?: number;
  sleeveLength?: number;
  shortSleeve?: number;
  threeQuarterSleeve?: number;
  roundSleeve?: number;
  roundElbow?: number;
  wrist?: number;
  crossFront?: number;
  crossBack?: number;
  napeToWaist?: number;
  shoulderToBustPoint?: number;
  nippleToNipple?: number;
  shoulderToWaist?: number;
  shoulderToHips?: number;
  halfLength?: number;
  frontLength?: number;
  backLength?: number;
  shirtLength?: number;
  kaftanLength?: number;
  dressLength?: number;
  gownLength?: number;
  trouserLength?: number;
  shortTrouserLength?: number;
  skirtLength?: number;
  shortSkirtLength?: number;
  inseam?: number;
  outseam?: number;
  thigh?: number;
  thighCircumference?: number;
  thighLength?: number;
  knee?: number;
  kneeLength?: number;
  kneeCircumference?: number;
  calf?: number;
  ankle?: number;
  trouserBottom?: number;
  crotch?: number;
  headCircumference?: number;
  capHeight?: number;
  /** Shoe heel height offset in inches for evening gowns or wide trousers */
  heelHeight?: number;
  notes?: string;
  /** Custom garment styles collect their own shop-defined field keys
   *  (see lib/constants.ts buildCustomStyleSpec) — these don't have a
   *  fixed name on this interface, so an arbitrary key must be allowed
   *  alongside the fixed body-measurement fields above. */
  [key: string]: number | string | undefined;
}

/** A saved, named measurement snapshot for one garment style — lets a
 *  returning client's numbers for that exact style be recalled directly,
 *  instead of only via scanning their past orders. */
export interface StyleMeasurementProfile {
  measurements: Measurements;
  updatedAt: string;
  history?: { date: string; measurements: Measurements }[];
}

export interface StyleCataloguePhoto {
  id: string;
  catalogueId: string;
  imageUrl: string;
  createdAt: string;
}

export interface StyleCatalogue {
  id: string;
  shopId: string;
  title: string;
  createdAt: string;
  photos?: StyleCataloguePhoto[];
}

export interface Customer {
  id: string;
  shopId: string;
  fullName: string;
  whatsappNumber: string;
  gender: 'male' | 'female';
  wallet_balance?: number;
  /** Styles this client usually commissions (chips in the new-client
   *  wizard) — e.g. ['Agbada', 'Senator']. */
  preferredStyles?: string[];
  measurements?: Measurements;
  measurementsUpdatedAt?: string;
  measurementsHistory?: { date: string; measurements: Measurements }[];
  measurementNotes?: string;
  /** Keyed by garment style name (matches GARMENT_STYLES / STYLE_MEASUREMENTS). */
  styleMeasurements?: Record<string, StyleMeasurementProfile>;
  /** Uncut fabric photos dropped off by the customer (Stash). */
  fabrics?: OrderPhoto[];
  address?: string;
  /** Secondary phone line or spouse/assistant contact */
  secondaryPhone?: string;
  /** Name of frequent third-party payer (e.g. spouse, assistant, parent) */
  payerName?: string;
  /** Format: MM-DD for birthdays (no year to protect privacy/reduce friction) */
  birthdate?: string;
  createdAt: string;
}

/** A photo submitted for one of the built-in garment styles — either
 *  `pending` (visible shop-wide, awaiting the Owner's approve/discard) or
 *  `saved` (approved into the Owner's private outreach gallery). */
export interface StylePhotoSubmission {
  id: string;
  shopId: string;
  styleName: string;
  photoUrl: string;
  storagePath: string;
  status: 'pending' | 'saved';
  uploadedBy: string;
  uploadedByName: string;
  savedBy?: string;
  createdAt: string;
  savedAt?: string;
}

/** One outreach message sent (via the native share sheet) to a customer
 *  about a given style — powers the "Reached out X ago" badge. */
export interface OutreachLogEntry {
  id: string;
  shopId: string;
  customerId: string;
  styleName: string;
  contactedBy: string;
  contactedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string | null;
  diff: Record<string, unknown> | null;
  createdAt: string;
}

export interface StatusChange {
  from: OrderStatus | null;
  to: OrderStatus;
  changedBy: string;      // User uid
  changedByName: string;  // User display name
  timestamp: string;
}

export interface PaymentRecord {
  id: string;
  amount: number;
  method?: PaymentMethod | string;
  note?: string;
  recordedBy: string;      // User uid
  recordedByName: string;  // User display name
  timestamp: string;
}

export type PaymentMethod = 'cash' | 'transfer' | 'pos' | 'store_credit';

export interface Payment {
  id: string;
  shop_id: string;
  order_id: string;
  amount: number;
  method: PaymentMethod;
  reference_note?: string;
  date: string;
  created_at: string;
}

export type ExpenseCategory = 'material' | 'labor' | 'outsourced' | 'logistics' | 'general';

export interface Expense {
  id: string;
  shopId: string;
  orderId?: string;
  amount: number;
  category: ExpenseCategory;
  description: string;
  date: string;
  method?: PaymentMethod;
  createdAt?: string;
}

export interface InventoryItem {
  id: string;
  shopId: string;
  itemName: string;
  quantity: number;
  unit: string;
  lowStockThreshold?: number;
  imageUrl?: string;
  /** True when inventory item is consigned by an external designer/artisan */
  isConsignment?: boolean;
  consignorName?: string;
  consignorCutPercent?: number;
  createdAt: string;
  updatedAt: string;
}

export type CraftTaskType = 'embroidery' | 'beading' | 'stoning' | 'monogram' | 'pleating' | 'other';
export type CraftTaskTiming = 'before_assembly' | 'after_assembly';
export type CraftTaskStatus = 'pending' | 'in_progress' | 'completed';

export interface CraftTask {
  required: boolean;
  type?: CraftTaskType;
  customType?: string;
  timing?: CraftTaskTiming;
  status?: CraftTaskStatus;
  description?: string;
  notes?: string;
  threadOrColorCode?: string;
  assignedType?: 'in_house' | 'external_vendor';
  assignedStaffId?: string;
  assignedStaffName?: string;
  vendorName?: string;
  vendorPhone?: string;
  sentDate?: string;
  expectedReturnDate?: string;
  completedAt?: string;
}

export interface BundleChecklist {
  clothCut?: boolean;
  fabricCut?: boolean;
  liningCut?: boolean;
  interfacingCut?: boolean;
  interfacingFused?: boolean;
  trimmingsPrepared?: boolean;
}

export interface Order {
  id: string;
  shopId: string;
  customerId?: string; // Optional for RTW batches
  customerName?: string; // Optional for RTW batches
  isInternalBatch?: boolean;
  batchSizes?: { size: string; quantity: number }[];
  orderDetails: string;
  totalBill: number;
  depositPaid: number;
  status: OrderStatus;
  assignedTo?: string;       // Staff uid
  assignedToName?: string;   // Staff display name
  dueDate?: string;          // ISO date string
  priority: Priority;
  /** Snapshot of the measurements this garment was cut to, frozen at
   *  intake — the customer's live profile may drift afterwards. */
  measurements?: Measurements;
  images?: OrderPhoto[];     // garment photos, each tagged with its production stage
  /** Reference photo(s) the CUSTOMER brought in of what they want made —
   *  separate from `images`, which shows the tailor's actual progress. */
  inspirationImages?: string[];
  /** Shared across every order created in the same multi-garment intake
   *  session — lets the UI show "N items from this visit" without
   *  forcing all garments from one drop-off to share a single kanban card. */
  batchId?: string;
  /** When the most recent customer comment was left (set by the public
   *  comment action). Compared against commentsSeenAt for an "unread" badge. */
  lastCommentAt?: string;
  /** When someone at the shop last opened this order's detail sheet. */
  commentsSeenAt?: string;
  payments?: PaymentRecord[];
  statusHistory: StatusChange[];
  /** The garment style picked at intake (from the built-in/custom styles
   *  catalog) — persisted so cost data can eventually be aggregated per
   *  style, not just entered per order. */
  styleName?: string;
  materialSuppliedBy?: 'shop' | 'customer';
  materialCost?: number;
  otherCosts?: number;
  /** True when fabric was pre-treated (sponged/pre-shrunk) prior to cutting */
  fabricPreShrunk?: boolean;
  /** True when leftover fabric remnants/offcuts were returned to the customer upon collection */
  remnantsReturned?: boolean;
  /** Multi-artisan specialization handoff assignments for shared assembly */
  artisanAssignments?: { role: AtelierCraftRole; staffId: string; staffName: string }[];
  /** Specialty craft task tracking (embroidery, beading, stoning, monogram) */
  craftTask?: CraftTask;
  /** Cutter bundle preparation checklist */
  bundleChecklist?: BundleChecklist;
  /** Flag for emergency rescue triage from a botched outside tailor */
  isRescueJob?: boolean;
  /** Flag for orders requiring a muslin/calico toile mockup fitting prior to luxury fabric cut */
  requiresToile?: boolean;
  /** Specialized ergonomic or security pockets requested by client */
  customPockets?: string[];
  /** Dispatch rider handover details for local motorcycle couriers */
  courierDetails?: {
    riderName: string;
    riderPhone: string;
    bikeNumber?: string;
    feePaidBy: 'shop' | 'customer';
  };
  /** International diaspora air freight details */
  shippingDetails?: {
    airwayBill: string;
    destinationCountry: string;
    customsDeclaration: string;
  };
  /** When a customer last clicked "Send a reminder" on the public tracking
   *  page — rate-limited server-side to once per calendar day per order. */
  lastReminderAt?: string;
  /** Per-order override for whether WhatsApp update messages include the
   *  public tracking link. undefined/null means "inherit the shop's
   *  defaultTrackingLinkEnabled" — most orders never set this explicitly. */
  includeTrackingLink?: boolean | null;
  /** JSON metadata for extended workshop tracking (e.g. clientViewedAt, clientViewsCount, etc.) */
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

/** Computed field — not stored, derived at read time */
export function getBalanceOwed(order: Order): number {
  return order.totalBill - order.depositPaid;
}

/** True once at least one cost figure has actually been entered — guards
 *  against a blank/zero cost silently reading as "100% margin". */
export function hasCostData(order: Order): boolean {
  return (order.materialCost || 0) > 0 || (order.otherCosts || 0) > 0;
}

/** Computed field — not stored, derived at read time. Only meaningful
 *  once hasCostData(order) is true. */
export function getMargin(order: Order): number {
  return order.totalBill - (order.materialCost || 0) - (order.otherCosts || 0);
}

/** True when a customer comment arrived that no one at the shop has opened yet. */
export function hasUnreadComment(order: Order): boolean {
  if (!order.lastCommentAt) return false;
  if (!order.commentsSeenAt) return true;
  return new Date(order.lastCommentAt) > new Date(order.commentsSeenAt);
}

/** The tracking-page "Send a reminder" button is rate-limited to once per
 *  calendar day per order — compares UTC date strings rather than a rolling
 *  24h window, so "today" means the same thing here as it does elsewhere
 *  in the app (e.g. the dashboard's "due today" tile). */
export function canSendReminder(order: Pick<Order, 'lastReminderAt'>): boolean {
  if (!order.lastReminderAt) return true;
  const todayStr = new Date().toISOString().split('T')[0];
  const lastStr = new Date(order.lastReminderAt).toISOString().split('T')[0];
  return lastStr !== todayStr;
}

/** Check if an order is overdue */
export function isOverdue(order: Order): boolean {
  if (!order.dueDate || order.status === 'Delivered') return false;
  return new Date(order.dueDate) < new Date();
}

/** Check if an order is due within N days */
export function isDueSoon(order: Order, days: number = 2): boolean {
  if (!order.dueDate || order.status === 'Delivered') return false;
  const due = new Date(order.dueDate);
  const now = new Date();
  const diff = (due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
  return diff >= 0 && diff <= days;
}

export interface NavItem {
  label: string;
  href: string;
  icon: string;
  ownerOnly?: boolean;
  /** Sidebar only — omit from the mobile bottom nav to prevent crowding */
  hideFromBottomNav?: boolean;
  /** Business modes where this item should be hidden from bottom nav (e.g. ['bespoke', 'hybrid']) */
  hideFromBottomNavModes?: ('bespoke' | 'rtw' | 'hybrid')[];
  /** Only show in RTW or Hybrid mode */
  rtwOnly?: boolean;
  /** Only show in Bespoke or Hybrid mode */
  bespokeOnly?: boolean;
  /** Only show once the shop has enough orders & clients for Shop Health diagnostics */
  requiresHealthData?: boolean;
  /** Rendered as this item's `data-tour-id` on both BottomNav and
   *  SidebarMenu's matching link, so AppTour (components/system/AppTour)
   *  can find and spotlight the real on-screen element regardless of
   *  which nav the current viewport is showing. Omit for items the tour
   *  doesn't cover. */
  tourId?: string;
}

export interface StatCardData {
  label: string;
  value: string | number;
  icon: string;
  trend?: {
    value: number;
    direction: 'up' | 'down';
  };
  accentColor?: string;
}

export interface ActivityItem {
  id: string;
  orderRef: string;
  customerName: string;
  action: string;
  performedBy: string;     // Who did the action
  timestamp: string;
}

export type CalendarEventType = 'fitting' | 'market_run' | 'meeting' | 'dispatch' | 'fabric_delivery' | 'payment_followup' | 'shop_maintenance' | 'general_task' | 'off_day';

export interface CalendarEvent {
  id: string;
  shopId: string;
  title: string;
  description?: string;
  type: CalendarEventType;
  date: string; // ISO 8601 date (YYYY-MM-DD)
  startTime?: string; // HH:mm format
  endTime?: string; // HH:mm format
  relatedOrderId?: string;
  relatedCustomerId?: string;
  assignedTo?: string; // Staff UID
  status?: 'pending' | 'completed';
  createdAt: string;
}

export interface SizeChart {
  id: string;
  shopId: string;
  name: string;
  measurements: Record<string, string>; // e.g., { "S": "Chest 38, Length 28", "M": "Chest 40, Length 30" }
  createdAt: string;
  updatedAt: string;
}

export interface FinishedGoodMetadata {
  category?: string;
  color?: string;
  fabric?: string;
  costPrice?: number;
  rackLocation?: string;
  parentGarmentName?: string;
  sku?: string;
  imageUrl?: string;
  pairedAccessoryIds?: string[];
  [key: string]: any;
}

export interface FinishedGood {
  id: string;
  shopId: string;
  name: string;
  size: string;
  quantity: number;
  price: number;
  sku?: string;
  metadata?: FinishedGoodMetadata;
  createdAt: string;
  updatedAt?: string;
}

export interface AddStockGarmentInput {
  name: string;
  category?: string;
  price: number;
  costPrice?: number;
  color?: string;
  fabric?: string;
  rackLocation?: string;
  sku?: string;
  imageUrl?: string;
  pairedAccessoryIds?: string[];
  sizes: Array<{ size: string; quantity: number }>;
}

export interface PublicShowroomSize {
  id: string;
  size: string;
  quantity: number;
}

export interface PublicShowroomAccessory {
  id: string;
  name: string;
  price: number;
  imageUrl?: string;
  quantity: number;
  color?: string;
}

export interface PublicShowroomItem {
  id: string;
  name: string;
  category: string;
  price: number;
  color?: string;
  fabric?: string;
  rackLocation?: string;
  imageUrl?: string;
  totalQuantity: number;
  sizes: PublicShowroomSize[];
  isAccessory: boolean;
  pairedAccessories?: PublicShowroomAccessory[];
}

export interface PublicShowroomPayload {
  shop: {
    id: string;
    name: string;
    slug: string;
    logoUrl?: string | null;
    phone?: string | null;
    currency: string;
    address?: string | null;
  };
  items: PublicShowroomItem[];
  accessories: PublicShowroomAccessory[];
}

export interface PosSale {
  id: string;
  shopId: string;
  totalAmount: number;
  method: PaymentMethod;
  items: { goodId: string; name: string; size: string; quantity: number; price: number }[];
  createdAt: string;
}
