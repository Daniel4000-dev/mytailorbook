import type { OrderStatus } from './types';

export interface FittingDateWindow {
  minDate: string;
  maxDate: string;
  isCustom: boolean;
  allowedSlots: FittingTimeSlotId[];
}

export const FITTING_TIME_SLOTS = [
  { id: 'morning', label: 'Morning (9am - 12pm)', startTime: '10:00' },
  { id: 'afternoon', label: 'Afternoon (12pm - 4pm)', startTime: '14:00' },
  { id: 'evening', label: 'Evening (4pm - 7pm)', startTime: '17:00' },
] as const;

export type FittingTimeSlotId = (typeof FITTING_TIME_SLOTS)[number]['id'];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function toIsoDate(date: Date): string {
  return date.toISOString().split('T')[0];
}

function addDays(base: Date, days: number): Date {
  const next = new Date(base.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

/**
 * Computes the allowed date window for a customer's public fitting request.
 * Uses the tailor's custom `metadata.fittingWindowStart` / `fittingWindowEnd`
 * when configured, otherwise defaults to tomorrow (or today if Ready) through
 * `order.dueDate` (or +14 days if dueDate is missing or already passed).
 */
export function resolveFittingDateWindow(
  order: {
    status: OrderStatus;
    dueDate?: string;
    metadata?: Record<string, unknown>;
  },
  now: Date = new Date()
): FittingDateWindow {
  const todayStr = toIsoDate(now);
  const tomorrowStr = toIsoDate(addDays(now, 1));
  const defaultMin = order.status === 'Ready' ? todayStr : tomorrowStr;

  const rawStart =
    typeof order.metadata?.fittingWindowStart === 'string' &&
    ISO_DATE_RE.test(order.metadata.fittingWindowStart)
      ? order.metadata.fittingWindowStart
      : null;

  const rawEnd =
    typeof order.metadata?.fittingWindowEnd === 'string' &&
    ISO_DATE_RE.test(order.metadata.fittingWindowEnd)
      ? order.metadata.fittingWindowEnd
      : null;

  const minDate = rawStart && rawStart >= todayStr ? rawStart : defaultMin;

  let maxDate: string;
  if (rawEnd && rawEnd >= minDate) {
    maxDate = rawEnd;
  } else if (order.dueDate && ISO_DATE_RE.test(order.dueDate.slice(0, 10)) && order.dueDate.slice(0, 10) >= minDate) {
    maxDate = order.dueDate.slice(0, 10);
  } else {
    const minObj = new Date(`${minDate}T00:00:00.000Z`);
    maxDate = toIsoDate(addDays(minObj, 14));
  }

  const validSlotIds = new Set<string>(FITTING_TIME_SLOTS.map((s) => s.id));
  const rawSlots = Array.isArray(order.metadata?.fittingAllowedSlots)
    ? (order.metadata.fittingAllowedSlots as unknown[]).filter(
        (s): s is FittingTimeSlotId => typeof s === 'string' && validSlotIds.has(s)
      )
    : [];
  const allowedSlots: FittingTimeSlotId[] =
    rawSlots.length > 0 ? rawSlots : ['morning', 'afternoon', 'evening'];

  return {
    minDate,
    maxDate,
    isCustom: Boolean(rawStart || rawEnd || rawSlots.length > 0),
    allowedSlots,
  };
}

export function isDateInFittingWindow(dateStr: string, window: FittingDateWindow): boolean {
  if (!ISO_DATE_RE.test(dateStr)) return false;
  return dateStr >= window.minDate && dateStr <= window.maxDate;
}

export function formatShortFittingDate(dateStr: string): string {
  if (!ISO_DATE_RE.test(dateStr)) return dateStr;
  const parsed = new Date(`${dateStr}T12:00:00.000Z`);
  return parsed.toLocaleDateString('en-NG', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

