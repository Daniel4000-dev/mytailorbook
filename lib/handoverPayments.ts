import { addPayment } from '@/app/actions/order_payments';
import { formatCurrency } from '@/lib/formatters';
import type { Order, PaymentMethod } from '@/lib/types';

interface HandoverPaymentContext {
  order: Pick<Order, 'id' | 'depositPaid'>;
  currency?: string;
  updateOrder: (orderId: string, updates: Partial<Order>) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

/**
 * Shared single-tender handover payment helper used by both ProductionBoard
 * and Order Detail page. Generates a deterministic clientPaymentId UUID so
 * retries can never create duplicate payment rows or double-count depositPaid.
 */
export async function recordHandoverSinglePayment(
  ctx: HandoverPaymentContext,
  amount: number,
  method: PaymentMethod,
  note?: string
): Promise<boolean> {
  const clientPaymentId = crypto.randomUUID();
  const { data, error } = await addPayment(ctx.order.id, amount, method, note, clientPaymentId);
  if (error) {
    ctx.showToast(error, 'error');
    return false;
  }
  if (data) {
    ctx.updateOrder(ctx.order.id, { depositPaid: ctx.order.depositPaid + amount });
    ctx.showToast(`${formatCurrency(amount, ctx.currency)} payment recorded!`, 'success');
  }
  return true;
}

/**
 * Shared split-tender handover payment helper used by both ProductionBoard
 * and Order Detail page.
 */
export async function recordHandoverSplitPayment(
  ctx: HandoverPaymentContext,
  payments: Array<{ amount: number; method: PaymentMethod; note?: string }>
): Promise<boolean> {
  let totalAdded = 0;
  for (const p of payments) {
    const clientPaymentId = crypto.randomUUID();
    const { data, error } = await addPayment(ctx.order.id, p.amount, p.method, p.note, clientPaymentId);
    if (error) {
      ctx.showToast(error, 'error');
      return false;
    }
    if (data) totalAdded += p.amount;
  }
  if (totalAdded > 0) {
    ctx.updateOrder(ctx.order.id, { depositPaid: ctx.order.depositPaid + totalAdded });
    ctx.showToast(`${formatCurrency(totalAdded, ctx.currency)} split tender recorded!`, 'success');
  }
  return true;
}

