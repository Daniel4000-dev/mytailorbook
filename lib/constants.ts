/* ============================================================
   MyStitchBook Constants
   ============================================================
   Enums, mappings, and configuration constants.
   ============================================================ */

import type { OrderStatus, Role, NavItem, Priority } from './types';

export const ORDER_STATUSES: readonly OrderStatus[] = [
  'Documented',
  'Cutting',
  'Sewing',
  'Ready',
  'Delivered',
] as const;

/** Production pipeline statuses (excludes Documented intake stage) */
export const PRODUCTION_STATUSES: readonly OrderStatus[] = [
  'Cutting',
  'Sewing',
  'Ready',
  'Delivered',
] as const;

export const USER_ROLES: readonly Role[] = ['OrgAdmin', 'BranchManager', 'Staff', 'Accountant'] as const;

export const PHONE_PREFIX = '234';

export interface CurrencyConfig {
  code: string;
  label: string;
}

export const SUPPORTED_CURRENCIES: CurrencyConfig[] = [
  { code: 'NGN', label: 'NGN (₦) - Nigeria' },
  { code: 'USD', label: 'USD ($) - United States' },
  { code: 'GBP', label: 'GBP (£) - United Kingdom' },
  { code: 'EUR', label: 'EUR (€) - Eurozone' },
  { code: 'GHS', label: 'GHS (₵) - Ghana' },
  { code: 'KES', label: 'KES (KSh) - Kenya' },
  { code: 'ZAR', label: 'ZAR (R) - South Africa' },
  { code: 'TZS', label: 'TZS (TSh) - Tanzania' },
  { code: 'UGX', label: 'UGX (USh) - Uganda' },
  { code: 'RWF', label: 'RWF (FRw) - Rwanda' },
  { code: 'CAD', label: 'CAD ($) - Canada' },
  { code: 'AUD', label: 'AUD ($) - Australia' },
  { code: 'INR', label: 'INR (₹) - India' },
  { code: 'XAF', label: 'XAF (FCFA) - Central Africa' },
  { code: 'XOF', label: 'XOF (CFA) - West Africa' },
  { code: 'EGP', label: 'EGP (E£) - Egypt' },
  { code: 'MAD', label: 'MAD (DH) - Morocco' },
  { code: 'ZMW', label: 'ZMW (ZK) - Zambia' },
  { code: 'ZWL', label: 'ZWL (Z$) - Zimbabwe' },
];
/** Maps each order status to its visual properties */
export const STATUS_CONFIG: Record<
  OrderStatus,
  { color: string; bgColor: string; icon: string; label: string }
> = {
  Documented: {
    color: 'var(--sf-stage-documented)',
    bgColor: 'var(--sf-stage-documented-bg)',
    icon: 'assignment',
    label: 'Documented',
  },
  Cutting: {
    color: 'var(--sf-stage-cutting)',
    bgColor: 'var(--sf-stage-cutting-bg)',
    icon: 'content_cut',
    label: 'Cutting',
  },
  Sewing: {
    color: 'var(--sf-stage-sewing)',
    bgColor: 'var(--sf-stage-sewing-bg)',
    icon: 'settings',
    label: 'Sewing',
  },
  Ready: {
    color: 'var(--sf-stage-ready)',
    bgColor: 'var(--sf-stage-ready-bg)',
    icon: 'check',
    label: 'Ready',
  },
  Delivered: {
    color: 'var(--sf-stage-completed)',
    bgColor: 'var(--sf-stage-completed-bg)',
    icon: 'check_circle',
    label: 'Delivered',
  },
};

/** Priority configuration */
export const PRIORITY_CONFIG: Record<
  Priority,
  { color: string; bgColor: string; label: string; icon: string }
> = {
  normal: {
    color: 'var(--sf-text-secondary)',
    bgColor: 'transparent',
    label: 'Normal',
    icon: 'remove',
  },
  urgent: {
    color: 'var(--sf-warning)',
    bgColor: 'var(--sf-warning-bg)',
    label: 'Urgent',
    icon: 'error',
  },
  rush: {
    color: 'var(--sf-error)',
    bgColor: 'var(--sf-error-bg)',
    label: 'Rush',
    icon: 'local_fire_department',
  },
};

/** Measurement field labels for display in plain, everyday English */
export const MEASUREMENT_LABELS: Record<string, string> = {
  neck: 'Neck',
  shoulder: 'Shoulder',
  chest: 'Chest',
  bust: 'Bust',
  underBust: 'Under Bust',
  waist: 'Waist',
  stomach: 'Stomach',
  hips: 'Hips',
  armhole: 'Armhole',
  bicep: 'Bicep',
  armLength: 'Arm Length',
  sleeveLength: 'Long Sleeve Length',
  shortSleeve: 'Short Sleeve Length',
  threeQuarterSleeve: '3/4 Sleeve Length',
  roundSleeve: 'Round Sleeve (Muscle)',
  roundElbow: 'Round Elbow',
  wrist: 'Wrist',
  crossFront: 'Across Front',
  crossBack: 'Across Back',
  napeToWaist: 'Nape to Waist',
  shoulderToBustPoint: 'Shoulder to Bust Point',
  nippleToNipple: 'Bust Span',
  shoulderToWaist: 'Shoulder to Waist',
  shoulderToHips: 'Shoulder to Hips',
  halfLength: 'Half Length',
  frontLength: 'Front Length',
  backLength: 'Back Length',
  shirtLength: 'Shirt / Top Length',
  kaftanLength: 'Kaftan Length',
  dressLength: 'Dress Length',
  gownLength: 'Gown / Agbada Length',
  trouserLength: 'Trouser Length (Full)',
  shortTrouserLength: 'Shorts Length',
  skirtLength: 'Skirt Length (Full)',
  shortSkirtLength: 'Short Skirt Length',
  inseam: 'Inseam',
  outseam: 'Outseam',
  thigh: 'Thigh (Lap)',
  thighCircumference: 'Round Thigh (Lap)',
  thighLength: 'Waist to Thigh',
  knee: 'Round Knee',
  kneeLength: 'Waist to Knee',
  kneeCircumference: 'Round Knee',
  calf: 'Calf',
  ankle: 'Ankle',
  trouserBottom: 'Trouser Bottom (Opening)',
  crotch: 'Crotch Depth',
  headCircumference: 'Cap / Hat Size',
  capHeight: 'Cap Height',
  heelHeight: 'Heel Height',
};

/**
 * Backward-compatible read aliases for retired duplicate measurement keys
 * and newly separated garment lengths (e.g., kaftanLength falling back to
 * shirtLength for returning prod customers). Ensures zero data loss on prod.
 */
export const MEASUREMENT_ALIAS_FALLBACKS: Record<string, string[]> = {
  thigh: ['thighCircumference'],
  knee: ['kneeCircumference'],
  halfLength: ['shoulderToWaist'],
  backLength: ['napeToWaist'],
  sleeveLength: ['armLength'],
  trouserLength: ['outseam'],
  roundSleeve: ['bicep'],
  trouserBottom: ['ankle'],
};

/**
 * Resolves a canonical measurement value from a measurements record, falling
 * back to any retired legacy alias keys if the canonical key is empty.
 */
export function resolveMeasurementValue<T extends string | number>(
  record: Record<string, T | undefined | null> | undefined | null,
  key: string
): T | undefined {
  if (!record) return undefined;
  const direct = record[key];
  if (direct !== undefined && direct !== null && String(direct).trim() !== '') {
    return direct;
  }
  const aliases = MEASUREMENT_ALIAS_FALLBACKS[key];
  if (!aliases) return undefined;
  for (const alias of aliases) {
    const val = record[alias];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return undefined;
}

/** Gets the next status in the pipeline, or null if completed */
export function getNextStatus(current: OrderStatus): OrderStatus | null {
  const index = ORDER_STATUSES.indexOf(current);
  if (index === -1 || index === ORDER_STATUSES.length - 1) return null;
  return ORDER_STATUSES[index + 1];
}

/** Gets the previous status in the pipeline, or null if at the beginning */
export function getPreviousStatus(current: OrderStatus): OrderStatus | null {
  const index = ORDER_STATUSES.indexOf(current);
  if (index <= 0) return null;
  return ORDER_STATUSES[index - 1];
}

/** Garment style catalog: order-wizard cards and new-client preference
 *  chips. `keywords` match against past orders' details so each card can
 *  wear the shop's own best photo of that style. `gender` gates the catalog
 *  everywhere it's shown — a male customer only ever sees male styles and
 *  vice versa, no mixed picker. `photoUrl` is a permanent placeholder shot
 *  (studio mannequin, on-brand) used until the shop has taken its own photo
 *  of that style — `getStylePhotos` prefers the shop's real photo first. */
export interface GarmentStyle {
  name: string;
  subtitle: string;
  keywords: string[];
  gender: 'male' | 'female';
  photoUrl: string;
  hidden?: boolean;
}

export const GARMENT_STYLES: GarmentStyle[] = [
  // ── Male (Active Catalogue) ──────────────────────────────
  { name: 'Senator', subtitle: 'Modern native', keywords: ['senator'], gender: 'male', photoUrl: '/images/garments/senator-male.jpg' },
  { name: 'Kaftan', subtitle: '2-piece native set', keywords: ['kaftan'], gender: 'male', photoUrl: '/images/garments/kaftan-male.jpg' },
  { name: 'Agbada', subtitle: 'Traditional 3-piece set', keywords: ['agbada'], gender: 'male', photoUrl: '/images/garments/agbada-male.jpg' },
  { name: 'Two-Piece', subtitle: 'Matching top and trousers', keywords: ['two piece', 'two-piece'], gender: 'male', photoUrl: '/images/garments/two-piece-male.jpg' },
  { name: 'Shirt', subtitle: 'Tailored button-up shirt', keywords: ['shirt', 'ankara shirt'], gender: 'male', photoUrl: '/images/garments/shirt-male.jpg' },
  { name: 'Trouser', subtitle: 'Bespoke tailored trousers', keywords: ['trouser', 'trousers', 'pant', 'pants'], gender: 'male', photoUrl: '/images/garments/trouser-male.jpg' },
  { name: 'Suit', subtitle: 'Bespoke suiting', keywords: ['suit', 'blazer', 'two-piece suit'], gender: 'male', photoUrl: '/images/garments/suit-male.jpg' },

  // ── Male (Soft-Hidden, Preserved for History & Backwards-Compat) ─
  { name: 'Ankara Shirt', subtitle: 'Casual print shirt', keywords: ['ankara shirt'], gender: 'male', photoUrl: '/images/garments/shirt-male.jpg', hidden: true },
  { name: 'Two-Piece (Men)', subtitle: 'Matching top and trousers', keywords: ['two piece', 'two-piece'], gender: 'male', photoUrl: '/images/garments/two-piece-male.jpg', hidden: true },
  { name: 'Two-Piece Suit', subtitle: 'Bespoke suiting', keywords: ['suit', 'blazer'], gender: 'male', photoUrl: '/images/garments/suit-male.jpg', hidden: true },
  { name: 'Danshiki', subtitle: 'Casual native top', keywords: ['danshiki', 'dashiki'], gender: 'male', photoUrl: '/images/garments/danshiki-male.jpg', hidden: true },
  { name: 'Babariga', subtitle: 'Grand embroidered robe', keywords: ['babariga'], gender: 'male', photoUrl: '/images/garments/babariga-male.jpg', hidden: true },
  { name: 'Isi Agu', subtitle: 'Chieftaincy/cultural wear', keywords: ['isi agu', 'isiagu'], gender: 'male', photoUrl: '/images/garments/isi-agu-male.jpg', hidden: true },
  { name: 'Aso Ebi (Men)', subtitle: 'Matching event wear', keywords: ['aso ebi', 'asoebi'], gender: 'male', photoUrl: '/images/garments/aso-ebi-male.jpg', hidden: true },

  // ── Female (Active Catalogue) ────────────────────────────
  { name: 'Suit (Women)', subtitle: 'Tailored women suiting', keywords: ['suit', 'blazer'], gender: 'female', photoUrl: '/images/garments/suit-female.jpg' },
  { name: 'Boubou', subtitle: 'Flowing formal gown', keywords: ['boubou', 'gown', 'boubou / gown', 'bubu'], gender: 'female', photoUrl: '/images/garments/boubou-female.jpg' },
  { name: 'Two-Piece (Women)', subtitle: 'Matching top and bottoms', keywords: ['two piece', 'two-piece', 'two piece (women)'], gender: 'female', photoUrl: '/images/garments/two-piece-female.jpg' },
  { name: 'Boubou / Gown', subtitle: 'Flowing formal gown', keywords: ['boubou', 'gown', 'boubou / gown', 'bubu'], gender: 'female', photoUrl: '/images/garments/boubou-female.jpg', hidden: true },
  { name: 'Aso Ebi Gown', subtitle: 'Event/ceremony dress', keywords: ['aso ebi gown', 'asoebi gown', 'aso ebi'], gender: 'female', photoUrl: '/images/garments/aso-ebi-gown-female.jpg' },
  { name: 'Skirt', subtitle: 'Bespoke tailored skirt', keywords: ['skirt'], gender: 'female', photoUrl: '/images/garments/skirt-female.jpg' },
  { name: 'Blouse', subtitle: 'Tailored top or blouse', keywords: ['blouse', 'top'], gender: 'female', photoUrl: '/images/garments/blouse-female.jpg' },
  { name: 'Trouser', subtitle: 'Bespoke tailored trousers', keywords: ['trouser', 'trousers', 'pant', 'pants'], gender: 'female', photoUrl: '/images/garments/trouser-female.jpg' },
  { name: 'Skirt & Blouse', subtitle: 'Office/native combo', keywords: ['skirt', 'blouse'], gender: 'female', photoUrl: '/images/garments/skirt-blouse-female.jpg' },

  // ── Female (Soft-Hidden, Preserved for History & Backwards-Compat) ─
  { name: 'Ankara Gown', subtitle: "Women's tailored gown", keywords: ['ankara', 'gown'], gender: 'female', photoUrl: '/images/garments/ankara-gown-female.jpg', hidden: true },
  { name: 'Senator (Women)', subtitle: 'Fitted native 2-piece', keywords: ['senator'], gender: 'female', photoUrl: '/images/garments/senator-female.jpg', hidden: true },
  { name: 'Buba & Iro', subtitle: "Traditional women's wear", keywords: ['buba', 'iro'], gender: 'female', photoUrl: '/images/garments/buba-iro-female.jpg', hidden: true },
  { name: 'Kaftan (Women)', subtitle: 'Relaxed flowing gown', keywords: ['kaftan'], gender: 'female', photoUrl: '/images/garments/kaftan-female.jpg', hidden: true },
  { name: 'Peplum & Wrapper', subtitle: 'Fitted top, wrapper skirt', keywords: ['peplum', 'wrapper'], gender: 'female', photoUrl: '/images/garments/peplum-wrapper-female.jpg', hidden: true },
  { name: 'Jumpsuit', subtitle: 'Modern tailored piece', keywords: ['jumpsuit', 'jump suit'], gender: 'female', photoUrl: '/images/garments/jumpsuit-female.jpg', hidden: true },
  { name: 'Gathers Dress', subtitle: 'Flared gathered dress', keywords: ['gathers', 'gather dress', 'gathered'], gender: 'female', photoUrl: '/images/garments/gathers-dress-female.jpg', hidden: true },
];

/**
 * Normalizes any garment title or custom style string (e.g. "Royal 3-Piece Agbada",
 * "Senator Suit", "Ankara Mermaid Gown") to its canonical GARMENT_STYLES name if matched,
 * or returns the trimmed title.
 */
export function resolveCanonicalStyleName(rawStyle: string, gender?: 'male' | 'female'): string {
  const trimmed = rawStyle.trim();
  if (!trimmed || trimmed.toLowerCase() === 'custom outfit' || trimmed.toLowerCase() === 'custom garment') {
    return '';
  }
  const lower = trimmed.toLowerCase();

  const pool = gender ? GARMENT_STYLES.filter((g) => g.gender === gender) : GARMENT_STYLES;
  const exact = pool.find((g) => g.name.toLowerCase() === lower);
  if (exact) return exact.name;

  const keywordMatch = pool.find((g) =>
    g.keywords.some((kw) => lower.includes(kw.toLowerCase()))
  );
  if (keywordMatch) return keywordMatch.name;

  const exactAny = GARMENT_STYLES.find((g) => g.name.toLowerCase() === lower);
  if (exactAny) return exactAny.name;

  return trimmed;
}

/**
 * Resolves the photo URL for a garment style, respecting customer gender when known.
 */
export function getGarmentStylePhoto(styleName: string, gender?: 'male' | 'female'): string {
  if (!styleName) return '';
  const canonical = resolveCanonicalStyleName(styleName, gender);
  if (gender) {
    const match = GARMENT_STYLES.find((g) => g.gender === gender && (g.name === canonical || g.name === styleName));
    if (match?.photoUrl) return match.photoUrl;
  }
  const matchAny = GARMENT_STYLES.find((g) => g.name === canonical || g.name === styleName);
  return matchAny?.photoUrl || '';
}

/* ── Style-specific measurement intake ─────────────────────────
   Each garment style measures different points, in the order a tailor
   actually works. `hint` is plain language so a non-tailor can follow;
   gx/gy place the numbered marker on that style's guide silhouette
   (200×300 canvas in MeasureGuide). */

export type GuideVariant = 'robe' | 'tunic' | 'gown' | 'wrapper' | 'suit';

export interface StyleMeasurePoint {
  key: string;       // key into Measurements
  label: string;
  hint: string;
  gx: number;
  gy: number;
}

export interface StyleMeasureSpec {
  variant: GuideVariant;
  points: StyleMeasurePoint[];
  /** false skips rendering the body-diagram guide — used for custom
   *  garment styles, whose shop-defined fields don't correspond to a
   *  real body-diagram pin placement. */
  hasDiagram?: boolean;
}

export const STYLE_MEASUREMENTS: Record<string, StyleMeasureSpec> = {
  Agbada: {
    variant: 'robe',
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 100, gy: 36 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 141, gy: 50 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part, arms down', gx: 100, gy: 92 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 163, gy: 92 },

      { key: 'shirtLength', label: 'Inner Top Length', hint: 'Shoulder to inner-top hem', gx: 66, gy: 160 },
      { key: 'gownLength', label: 'Agbada Length', hint: 'Shoulder to full hem', gx: 100, gy: 244 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 138, gy: 244 },
    ],
  },
  Kaftan: {
    variant: 'tunic',
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 100, gy: 36 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 48 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part, arms down', gx: 100, gy: 84 },

      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 92 },

      { key: 'kaftanLength', label: 'Kaftan Length', hint: 'Shoulder to hem', gx: 100, gy: 182 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 100, gy: 262 },
    ],
  },
  Senator: {
    variant: 'tunic',
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 100, gy: 36 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 48 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part, arms down', gx: 100, gy: 84 },

      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 92 },
      { key: 'shirtLength', label: 'Top Length', hint: 'Shoulder to hem', gx: 100, gy: 182 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 100, gy: 262 },
    ],
  },
  'Ankara Gown': {
    variant: 'gown',
    points: [
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 100, gy: 80 },

      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 133, gy: 48 },

      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 128 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 158 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 88 },
      { key: 'gownLength', label: 'Gown Length', hint: 'Shoulder to hem', gx: 100, gy: 256 },
    ],
  },
  'Buba & Iro': {
    variant: 'wrapper',
    points: [
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 100, gy: 82 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 50 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 156, gy: 90 },
      { key: 'shirtLength', label: 'Buba Length', hint: 'Shoulder to blouse hem', gx: 100, gy: 148 },
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 168 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 196 },
      { key: 'dressLength', label: 'Iro Length', hint: 'Waist to wrapper hem', gx: 100, gy: 258 },
    ],
  },
  'Two-Piece Suit': {
    variant: 'suit',
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 100, gy: 36 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 48 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part, arms down', gx: 100, gy: 84 },
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 124 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 148 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 92 },
      { key: 'shirtLength', label: 'Jacket Length', hint: 'Shoulder to jacket hem', gx: 100, gy: 166 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 100, gy: 262 },
    ],
  },

  // ── New styles reuse their closest analog's exact guide coordinates —
  //    same silhouette region, same variant, only labels/hints change. ──
  'Ankara Shirt': {
    variant: 'tunic',
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 100, gy: 36 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 48 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part, arms down', gx: 100, gy: 84 },

      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 92 },

      { key: 'shirtLength', label: 'Shirt Length', hint: 'Shoulder to shirt hem', gx: 100, gy: 182 },
    ],
  },
  Danshiki: {
    variant: 'tunic',
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 100, gy: 36 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 48 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part, arms down', gx: 100, gy: 84 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 92 },
      { key: 'shirtLength', label: 'Top Length', hint: 'Shoulder to hem', gx: 100, gy: 182 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 100, gy: 262 },
    ],
  },
  Babariga: {
    variant: 'robe',
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 100, gy: 36 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 141, gy: 50 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part, arms down', gx: 100, gy: 92 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 163, gy: 92 },

      { key: 'shirtLength', label: 'Inner Top Length', hint: 'Shoulder to inner-top hem', gx: 66, gy: 160 },
      { key: 'gownLength', label: 'Babariga Length', hint: 'Shoulder to full hem', gx: 100, gy: 244 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 138, gy: 244 },
    ],
  },
  'Isi Agu': {
    variant: 'tunic',
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 100, gy: 36 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 48 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part, arms down', gx: 100, gy: 84 },

      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 92 },
      { key: 'shirtLength', label: 'Top Length', hint: 'Shoulder to hem', gx: 100, gy: 182 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 100, gy: 262 },
    ],
  },
  'Aso Ebi (Men)': {
    variant: 'robe',
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 100, gy: 36 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 141, gy: 50 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part, arms down', gx: 100, gy: 92 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 163, gy: 92 },

      { key: 'shirtLength', label: 'Inner Top Length', hint: 'Shoulder to inner-top hem', gx: 66, gy: 160 },
      { key: 'gownLength', label: 'Agbada Length', hint: 'Shoulder to full hem', gx: 100, gy: 244 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 138, gy: 244 },
    ],
  },
  Boubou: {
    variant: 'gown',
    points: [
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 100, gy: 80 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 133, gy: 48 },
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 128 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 158 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 88 },
      { key: 'gownLength', label: 'Boubou Length', hint: 'Shoulder to hem', gx: 100, gy: 256 },
    ],
  },
  'Boubou / Gown': {
    variant: 'gown',
    points: [
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 100, gy: 80 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 133, gy: 48 },
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 128 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 158 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 88 },
      { key: 'gownLength', label: 'Boubou Length', hint: 'Shoulder to hem', gx: 100, gy: 256 },
    ],
  },
  'Skirt & Blouse': {
    variant: 'wrapper',
    points: [
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 100, gy: 82 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 50 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 156, gy: 90 },
      { key: 'shirtLength', label: 'Blouse Length', hint: 'Shoulder to blouse hem', gx: 100, gy: 148 },
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 168 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 196 },
      { key: 'dressLength', label: 'Skirt Length', hint: 'Waist to skirt hem', gx: 100, gy: 258 },
    ],
  },
  'Aso Ebi Gown': {
    variant: 'gown',
    points: [
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 100, gy: 80 },

      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 133, gy: 48 },

      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 128 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 158 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 88 },
      { key: 'gownLength', label: 'Gown Length', hint: 'Shoulder to hem', gx: 100, gy: 256 },
    ],
  },
  Jumpsuit: {
    variant: 'suit',
    points: [
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 48 },
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 100, gy: 84 },
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 124 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 148 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 92 },
      { key: 'trouserLength', label: 'Leg Length', hint: 'Waist to ankle', gx: 100, gy: 262 },

    ],
  },
  'Kaftan (Women)': {
    variant: 'gown',
    points: [
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 100, gy: 80 },

      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 133, gy: 48 },
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 128 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 158 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 88 },
      { key: 'gownLength', label: 'Kaftan Length', hint: 'Shoulder to hem', gx: 100, gy: 256 },
    ],
  },
  'Senator (Women)': {
    variant: 'wrapper',
    points: [
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 100, gy: 82 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 50 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 156, gy: 90 },
      { key: 'shirtLength', label: 'Top Length', hint: 'Shoulder to top hem', gx: 100, gy: 148 },
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 168 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 196 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 100, gy: 258 },
    ],
  },
  'Peplum & Wrapper': {
    variant: 'wrapper',
    points: [
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 100, gy: 82 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 50 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 156, gy: 90 },
      { key: 'shirtLength', label: 'Peplum Top Length', hint: 'Shoulder to peplum hem', gx: 100, gy: 148 },
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 168 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 196 },
      { key: 'dressLength', label: 'Wrapper Length', hint: 'Waist to wrapper hem', gx: 100, gy: 258 },
    ],
  },
  'Two-Piece (Men)': {
    variant: 'tunic',
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 100, gy: 36 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 48 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part, arms down', gx: 100, gy: 84 },

      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 92 },
      { key: 'shirtLength', label: 'Top Length', hint: 'Shoulder to hem', gx: 100, gy: 182 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 100, gy: 262 },
    ],
  },
  'Two-Piece (Women)': {
    variant: 'tunic',
    points: [
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 100, gy: 82 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 50 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 156, gy: 90 },
      { key: 'shirtLength', label: 'Top Length', hint: 'Shoulder to top hem', gx: 100, gy: 148 },
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 168 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 196 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 100, gy: 258 },
    ],
  },
  'Gathers Dress': {
    variant: 'gown',
    points: [
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 100, gy: 80 },

      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 133, gy: 48 },

      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 128 },

      { key: 'gownLength', label: 'Dress Length', hint: 'Shoulder to hem', gx: 100, gy: 256 },
    ],
  },
  Shirt: {
    variant: 'tunic',
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 100, gy: 36 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 48 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part, arms down', gx: 100, gy: 84 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 92 },
      { key: 'shirtLength', label: 'Shirt Length', hint: 'Shoulder to shirt hem', gx: 100, gy: 182 },
    ],
  },
  Trouser: {
    variant: 'suit',
    points: [
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 124 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 148 },
      { key: 'thigh', label: 'Thigh', hint: 'Fullest part of upper leg', gx: 100, gy: 188 },
      { key: 'knee', label: 'Knee', hint: 'Around the knee', gx: 100, gy: 220 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle hem', gx: 100, gy: 262 },
      { key: 'ankle', label: 'Ankle / Bottom', hint: 'Trouser hem opening width', gx: 100, gy: 285 },
    ],
  },
  Suit: {
    variant: 'suit',
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 100, gy: 36 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 48 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part, arms down', gx: 100, gy: 84 },
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 124 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 148 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 92 },
      { key: 'shirtLength', label: 'Jacket Length', hint: 'Shoulder to jacket hem', gx: 100, gy: 166 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 100, gy: 262 },
    ],
  },
  'Two-Piece': {
    variant: 'tunic',
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 100, gy: 36 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 48 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part, arms down', gx: 100, gy: 84 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 92 },
      { key: 'shirtLength', label: 'Top Length', hint: 'Shoulder to top hem', gx: 100, gy: 182 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 100, gy: 262 },
    ],
  },
  'Suit (Women)': {
    variant: 'suit',
    points: [
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 48 },
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 100, gy: 84 },
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 124 },
      { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 148 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 92 },
      { key: 'shirtLength', label: 'Jacket Length', hint: 'Shoulder to jacket hem', gx: 100, gy: 166 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 100, gy: 262 },
    ],
  },
  Skirt: {
    variant: 'wrapper',
    points: [
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 124 },
      { key: 'hips', label: 'Hips', hint: 'Widest point of the hips', gx: 100, gy: 154 },
      { key: 'dressLength', label: 'Skirt Length', hint: 'Waistline to desired skirt hem', gx: 100, gy: 258 },
    ],
  },
  Blouse: {
    variant: 'tunic',
    points: [
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 100, gy: 82 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 50 },
      { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 128 },
      { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to cuff', gx: 156, gy: 90 },
      { key: 'shirtLength', label: 'Blouse Length', hint: 'Shoulder to bottom hem', gx: 100, gy: 168 },
    ],
  },
};

/** A shop-defined custom style with its own saved field list (from the
 *  measurement-field builder) builds its spec from those fields instead of
 *  falling back to DEFAULT_MEASURE_SPEC — no body-diagram since the
 *  fields have no meaningful pin placement. */
export function buildCustomStyleSpec(fields: { id: string; label: string }[]): StyleMeasureSpec {
  return {
    variant: 'tunic',
    hasDiagram: false,
    points: fields.map((f) => ({ key: f.id, label: f.label, hint: '', gx: 0, gy: 0 })),
  };
}

/** Fallback point set for custom garments — the classic full pass. */
export const DEFAULT_MEASURE_SPEC: StyleMeasureSpec = {
  variant: 'tunic',
  points: [
    { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 100, gy: 36 },
    { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 135, gy: 48 },
    { key: 'chest', label: 'Chest / Bust', hint: 'Fullest part, arms down', gx: 100, gy: 84 },
    { key: 'waist', label: 'Waist', hint: 'Natural waistline', gx: 100, gy: 120 },
    { key: 'hips', label: 'Hips', hint: 'Widest point', gx: 100, gy: 150 },
    { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder seam to wrist', gx: 152, gy: 92 },
    { key: 'shirtLength', label: 'Top Length', hint: 'Shoulder to hem', gx: 100, gy: 182 },
    { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 100, gy: 262 },
  ],
};

/** The full-body point set collected once during onboarding (or later
 *  from a customer's profile), gendered because the two genders' garments
 *  care about different landmarks (bust/underBust vs. chest/stomach).
 *  Field keys match MeasurementAnatomy.tsx's point lists exactly, so
 *  values collected here and values collected via the profile's Visual
 *  Anatomy tab land in the same Measurements keys. No body-diagram here —
 *  this step is the source those per-garment diagrams get their pins
 *  filled from, not a diagram itself. */
export const FULL_BODY_MEASUREMENTS: Record<'male' | 'female', StyleMeasureSpec> = {
  male: {
    variant: 'tunic',
    hasDiagram: false,
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 0, gy: 0 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 0, gy: 0 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part, arms down', gx: 0, gy: 0 },
      { key: 'stomach', label: 'Stomach', hint: 'Around fullest part of stomach', gx: 0, gy: 0 },
      { key: 'waist', label: 'Waist', hint: 'Natural waistline / belt line', gx: 0, gy: 0 },
      { key: 'hips', label: 'Hips', hint: 'Widest point of hips and seat', gx: 0, gy: 0 },
      { key: 'sleeveLength', label: 'Long Sleeve Length', hint: 'Shoulder seam to wrist', gx: 0, gy: 0 },
      { key: 'shortSleeve', label: 'Short Sleeve Length', hint: 'Shoulder seam to mid-bicep', gx: 0, gy: 0 },
      { key: 'threeQuarterSleeve', label: '3/4 Sleeve Length', hint: 'Shoulder to mid-forearm', gx: 0, gy: 0 },
      { key: 'roundSleeve', label: 'Round Sleeve (Bicep)', hint: 'Around the fullest part of the arm', gx: 0, gy: 0 },
      { key: 'roundElbow', label: 'Round Elbow', hint: 'Around the elbow joint', gx: 0, gy: 0 },
      { key: 'wrist', label: 'Wrist', hint: 'Around wrist bone', gx: 0, gy: 0 },
      { key: 'shirtLength', label: 'Shirt / Top Length', hint: 'Shoulder to top hem', gx: 0, gy: 0 },
      { key: 'kaftanLength', label: 'Kaftan Length', hint: 'Shoulder to kaftan hem (knee or mid-calf)', gx: 0, gy: 0 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to shoe top', gx: 0, gy: 0 },
      { key: 'shortTrouserLength', label: 'Shorts Length', hint: 'Waist to above/below knee', gx: 0, gy: 0 },
      { key: 'thigh', label: 'Thigh (Lap)', hint: 'Widest part of the thigh', gx: 0, gy: 0 },
      { key: 'kneeLength', label: 'Waist to Knee', hint: 'Waist down to center of kneecap', gx: 0, gy: 0 },
      { key: 'knee', label: 'Round Knee', hint: 'Around the knee', gx: 0, gy: 0 },
      { key: 'calf', label: 'Calf', hint: 'Around the fullest part of calf', gx: 0, gy: 0 },
      { key: 'ankle', label: 'Ankle / Leg Opening', hint: 'Bottom width or around ankle', gx: 0, gy: 0 },
      { key: 'headCircumference', label: 'Cap / Hat Size', hint: 'Around forehead and back of head', gx: 0, gy: 0 },
      { key: 'capHeight', label: 'Cap Height', hint: 'Height of cap from base to crown', gx: 0, gy: 0 },
      { key: 'crotch', label: 'Crotch Depth', hint: 'Waist through legs to back waist', gx: 0, gy: 0 },
    ],
  },
  female: {
    variant: 'gown',
    hasDiagram: false,
    points: [
      { key: 'neck', label: 'Neck', hint: 'Base of neck, relaxed', gx: 0, gy: 0 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Bone to bone across the back', gx: 0, gy: 0 },
      { key: 'bust', label: 'Bust', hint: 'Fullest part of the bust', gx: 0, gy: 0 },
      { key: 'underBust', label: 'Under Bust', hint: 'Directly beneath the bust line', gx: 0, gy: 0 },
      { key: 'shoulderToBustPoint', label: 'Shoulder to Bust Point', hint: 'Shoulder down to apex', gx: 0, gy: 0 },
      { key: 'nippleToNipple', label: 'Bust Span', hint: 'Distance between bust apex points', gx: 0, gy: 0 },
      { key: 'waist', label: 'Waist', hint: 'Natural narrowest waistline', gx: 0, gy: 0 },
      { key: 'hips', label: 'Hips', hint: 'Widest point of hips', gx: 0, gy: 0 },
      { key: 'sleeveLength', label: 'Long Sleeve Length', hint: 'Shoulder seam to wrist', gx: 0, gy: 0 },
      { key: 'shortSleeve', label: 'Short Sleeve Length', hint: 'Shoulder seam to mid-bicep', gx: 0, gy: 0 },
      { key: 'threeQuarterSleeve', label: '3/4 Sleeve Length', hint: 'Shoulder to mid-forearm', gx: 0, gy: 0 },
      { key: 'roundSleeve', label: 'Round Sleeve (Bicep)', hint: 'Around the fullest part of the arm', gx: 0, gy: 0 },
      { key: 'wrist', label: 'Wrist', hint: 'Around wrist bone', gx: 0, gy: 0 },
      { key: 'dressLength', label: 'Dress Length', hint: 'Shoulder to dress hem', gx: 0, gy: 0 },
      { key: 'gownLength', label: 'Gown / Agbada Length', hint: 'Shoulder to floor hem', gx: 0, gy: 0 },
      { key: 'skirtLength', label: 'Skirt Length (Full)', hint: 'Waist down to ankle or floor', gx: 0, gy: 0 },
      { key: 'shortSkirtLength', label: 'Short Skirt Length', hint: 'Waist down to knee or mid-thigh', gx: 0, gy: 0 },
      { key: 'trouserLength', label: 'Trouser Length', hint: 'Waist to ankle', gx: 0, gy: 0 },
      { key: 'shortTrouserLength', label: 'Shorts Length', hint: 'Waist to above/below knee', gx: 0, gy: 0 },
      { key: 'thigh', label: 'Thigh (Lap)', hint: 'Widest part of the thigh', gx: 0, gy: 0 },
      { key: 'kneeLength', label: 'Waist to Knee', hint: 'Waist down to center of kneecap', gx: 0, gy: 0 },
      { key: 'knee', label: 'Round Knee', hint: 'Around the knee', gx: 0, gy: 0 },
      { key: 'calf', label: 'Calf', hint: 'Around the fullest part of calf', gx: 0, gy: 0 },
      { key: 'ankle', label: 'Ankle / Hem Opening', hint: 'Around the ankle or leg opening', gx: 0, gy: 0 },
      { key: 'headCircumference', label: 'Head / Cap Size', hint: 'Around forehead and back of head', gx: 0, gy: 0 },
      { key: 'crotch', label: 'Crotch Depth', hint: 'Waist through legs to back waist', gx: 0, gy: 0 },
    ],
  },
};

export const NAV_ITEMS: NavItem[] = [
  { label: 'Home', href: '/dashboard', icon: 'home', tourId: 'home' },
  { label: 'Production', href: '/production', icon: 'precision_manufacturing', tourId: 'production', bespokeOnly: true },
  { label: 'Stock / POS', href: '/stock', icon: 'storefront', ownerOnly: true, rtwOnly: true, tourId: 'stock' },
  { label: 'Calendar', href: '/calendar', icon: 'calendar_month', tourId: 'calendar', hideFromBottomNavModes: ['bespoke', 'hybrid'] },
  { label: 'Fittings', href: '/calendar?filter=fitting', icon: 'calendar_today', tourId: 'fittings', bespokeOnly: true },
  { label: 'Lookbooks', href: '/catalogues', icon: 'collections_bookmark', ownerOnly: true, hideFromBottomNav: true },
  // { label: 'Tailor Circle', href: '/circle', icon: 'groups', ownerOnly: true, tourId: 'circle', hideFromBottomNav: true, bespokeOnly: true },
  { label: 'Fabrics', href: '/fabrics', icon: 'texture', tourId: 'fabrics', hideFromBottomNav: true },
  { label: 'Customers', href: '/customers', icon: 'group', ownerOnly: true, tourId: 'customers' },
  { label: 'Shop Health', href: '/health', icon: 'monitoring', ownerOnly: true, requiresHealthData: true, tourId: 'health' },
  { label: 'Collections', href: '/collections', icon: 'account_balance_wallet', ownerOnly: true, hideFromBottomNav: true },
  { label: 'Reconciliation', href: '/reconciliation', icon: 'point_of_sale', ownerOnly: true, hideFromBottomNav: true },
  { label: 'Settings', href: '/settings', icon: 'settings', ownerOnly: true, tourId: 'settings', hideFromBottomNav: true },
];

/**
 * Demo / mock data completely disabled.
 * Every account sees only authentic workshop data and clean empty states.
 */
export const MOCK_DATA_ALLOWED_EMAIL = '';

export function isMockDataAllowed(_email?: string | null): boolean {
  return false;
}
