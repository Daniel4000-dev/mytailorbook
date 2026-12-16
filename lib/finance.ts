export interface LedgerPaymentLike {
  amount: number;
  timestamp?: string;
  date?: string;
  created_at?: string;
}

export interface LedgerOrderLike {
  id?: string;
  totalBill?: number;
  total_bill?: number;
  depositPaid?: number;
  deposit_paid?: number;
  status?: string;
  createdAt?: string;
  created_at?: string;
  payments?: LedgerPaymentLike[];
}

export function getPaymentTimestampMs(p: LedgerPaymentLike): number | null {
  const raw = p.timestamp || p.created_at || p.date;
  if (!raw) return null;
  // Handle date-only strings (YYYY-MM-DD) safely as local mid-day to avoid UTC timezone shift across month boundaries
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0).getTime();
  }
  const ms = new Date(raw).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function getExpenseTimestampMs(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0).getTime();
  }
  const ms = new Date(dateStr).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function isMsInRange(ms: number | null, fromMs?: number, toMs?: number): boolean {
  if (ms === null) return false;
  if (fromMs !== undefined && ms < fromMs) return false;
  if (toMs !== undefined && ms >= toMs) return false;
  return true;
}

/**
 * Computes true cash-basis revenue collected for a single order within [fromMs, toMs).
 *
 * Rules:
 * 1. Every timestamped payment in `orderPayments` is credited to the exact month/range it was paid.
 * 2. Legacy/hybrid compatibility: If `depositPaid` exceeds the sum of recorded rows in `payments`
 *    (e.g. an older order created before initial deposits were written to `payments`), the unlogged
 *    remainder is attributed to `order.createdAt`. This prevents both double-counting and losing
 *    historical deposits while keeping follow-up payments 100% cash-basis.
 */
export function computeOrderCashCollectedInRange(
  order: LedgerOrderLike,
  orderPayments: LedgerPaymentLike[] = [],
  fromMs?: number,
  toMs?: number
): number {
  const depositPaid = Number(order.depositPaid ?? order.deposit_paid ?? 0) || 0;
  const payments = orderPayments.length > 0 ? orderPayments : order.payments || [];

  let collectedInRange = 0;
  let totalLoggedPayments = 0;

  for (const p of payments) {
    const amt = Number(p.amount) || 0;
    totalLoggedPayments += amt;
    const ts = getPaymentTimestampMs(p);
    if (isMsInRange(ts, fromMs, toMs)) {
      collectedInRange += amt;
    }
  }

  // Attribute any unlogged initial deposit remainder to the order's creation date
  const unloggedDeposit = Math.max(0, depositPaid - totalLoggedPayments);
  if (unloggedDeposit > 0) {
    const createdRaw = order.createdAt || order.created_at;
    const createdMs = createdRaw ? new Date(createdRaw).getTime() : null;
    if (isMsInRange(Number.isNaN(createdMs ?? NaN) ? null : createdMs, fromMs, toMs)) {
      collectedInRange += unloggedDeposit;
    }
  }

  return collectedInRange;
}

export interface OrderCashSplit {
  total: number;
  fromPeriodOrders: number;
  fromEarlierOrders: number;
}

/**
 * Splits cash collected for a single order within [fromMs, toMs) into:
 * - `fromPeriodOrders`: cash from orders created inside [fromMs, toMs)
 * - `fromEarlierOrders`: balances collected inside [fromMs, toMs) on orders booked before `fromMs`
 */
export function computeOrderCashSplitInRange(
  order: LedgerOrderLike,
  orderPayments: LedgerPaymentLike[] = [],
  fromMs?: number,
  toMs?: number
): OrderCashSplit {
  const total = computeOrderCashCollectedInRange(order, orderPayments, fromMs, toMs);
  if (total <= 0) {
    return { total: 0, fromPeriodOrders: 0, fromEarlierOrders: 0 };
  }
  if (fromMs === undefined) {
    return { total, fromPeriodOrders: total, fromEarlierOrders: 0 };
  }
  const createdRaw = order.createdAt || order.created_at;
  const createdMs = createdRaw ? new Date(createdRaw).getTime() : null;
  if (createdMs !== null && !Number.isNaN(createdMs) && createdMs < fromMs) {
    return { total, fromPeriodOrders: 0, fromEarlierOrders: total };
  }
  return { total, fromPeriodOrders: total, fromEarlierOrders: 0 };
}

export interface ReceivablesSummary {
  totalOutstanding: number;
  deliveredDebt: number;
  inProgressBalances: number;
  debtorsCount: number;
}

/**
 * Computes always-on receivables across ALL orders regardless of creation month.
 * Delivered orders with unpaid balances are NEVER dropped—they are surfaced as
 * `deliveredDebt` alongside `inProgressBalances`.
 */
export function computeReceivablesSummary(orders: LedgerOrderLike[]): ReceivablesSummary {
  let totalOutstanding = 0;
  let deliveredDebt = 0;
  let inProgressBalances = 0;
  let debtorsCount = 0;

  for (const order of orders) {
    const bill = Number(order.totalBill ?? order.total_bill ?? 0) || 0;
    const paid = Number(order.depositPaid ?? order.deposit_paid ?? 0) || 0;
    const balance = Math.max(0, bill - paid);
    if (balance <= 0) continue;

    totalOutstanding += balance;
    debtorsCount += 1;
    if (order.status === 'Delivered') {
      deliveredDebt += balance;
    } else {
      inProgressBalances += balance;
    }
  }

  return {
    totalOutstanding,
    deliveredDebt,
    inProgressBalances,
    debtorsCount,
  };
}

export function getCalendarMonthBounds(year: number, monthIndex: number) {
  const start = new Date(year, monthIndex, 1, 0, 0, 0, 0);
  const end = new Date(year, monthIndex + 1, 1, 0, 0, 0, 0);
  const label = start.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  return {
    fromMs: start.getTime(),
    toMs: end.getTime(),
    fromIso: start.toISOString(),
    toIso: end.toISOString(),
    label,
  };
}

