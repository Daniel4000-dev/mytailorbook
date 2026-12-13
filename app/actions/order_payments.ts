'use server';

import { createClient } from '@/lib/supabase/server';
import type { Payment, PaymentMethod } from '@/lib/types';
import { isOwnerLikeRole } from '@/lib/types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function addPayment(
  orderId: string,
  amount: number,
  method: PaymentMethod,
  referenceNote?: string,
  clientPaymentId?: string
) {
  const supabase = await createClient();

  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData?.user) return { error: 'Not authenticated' };

  const { data: profile } = await supabase.from('profiles').select('org_id, shop_id').eq('id', userData.user.id).single();
  if (!profile?.shop_id) return { error: 'No active shop context' };

  // Resolve the order's actual shop_id so multi-branch payments always land in the
  // right branch's cash register (/reconciliation), not just the user's home branch.
  const { data: orderRow, error: orderFetchErr } = await supabase
    .from('orders')
    .select('id, shop_id, deposit_paid')
    .eq('id', orderId)
    .maybeSingle();

  if (orderFetchErr || !orderRow) {
    return { error: 'Order not found or not accessible.' };
  }

  const targetShopId = orderRow.shop_id || profile.shop_id;
  const safePaymentId =
    typeof clientPaymentId === 'string' && UUID_RE.test(clientPaymentId) ? clientPaymentId : undefined;

  const row = {
    ...(safePaymentId ? { id: safePaymentId } : {}),
    shop_id: targetShopId,
    order_id: orderId,
    amount,
    method,
    reference_note: referenceNote || null,
  };

  let data: any = null;
  let wasNewlyInserted = true;

  if (safePaymentId) {
    const { data: inserted, error } = await supabase
      .from('payments')
      .upsert(row, { onConflict: 'id', ignoreDuplicates: true })
      .select()
      .maybeSingle();

    if (error) {
      console.error('Error adding payment:', error);
      return { error: 'Failed to record payment' };
    }

    if (inserted) {
      data = inserted;
    } else {
      wasNewlyInserted = false;
      const { data: existing, error: existingErr } = await supabase
        .from('payments')
        .select('*')
        .eq('id', safePaymentId)
        .single();
      if (existingErr || !existing) {
        console.error('Error fetching existing payment:', existingErr);
        return { error: 'Failed to record payment' };
      }
      data = existing;
    }
  } else {
    const { data: inserted, error } = await supabase
      .from('payments')
      .insert(row)
      .select()
      .single();

    if (error) {
      console.error('Error adding payment:', error);
      return { error: 'Failed to record payment' };
    }
    data = inserted;
  }

  // Only increment orders.deposit_paid when a brand-new payment row was actually inserted
  // so retried / replayed submissions can never double-count paid balances.
  let updatedDepositPaid = orderRow.deposit_paid || 0;
  if (wasNewlyInserted) {
    const { data: freshOrder } = await supabase.from('orders').select('deposit_paid').eq('id', orderId).single();
    const currentPaid = freshOrder?.deposit_paid ?? updatedDepositPaid;
    updatedDepositPaid = currentPaid + amount;

    await supabase
      .from('orders')
      .update({ deposit_paid: updatedDepositPaid })
      .eq('id', orderId);
  }

  return { data, updatedDepositPaid };
}

/**
 * Voids / removes a mistyped payment entry (owner-like & Accountant roles only)
 * and atomically recalculates `orders.deposit_paid` on the server.
 */
export async function deletePaymentAction(
  paymentId: string
): Promise<{
  success: boolean;
  error?: string;
  updatedDepositPaid?: number;
  refundedMethod?: PaymentMethod;
  refundedAmount?: number;
}> {
  try {
    if (!paymentId || !UUID_RE.test(paymentId)) {
      return { success: false, error: 'Invalid payment ID.' };
    }

    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return { success: false, error: 'Not authenticated' };

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (!profile || (!isOwnerLikeRole(profile.role) && profile.role !== 'Accountant')) {
      return { success: false, error: 'Only workshop owners or accountants can void payments.' };
    }

    const { data: paymentRow, error: fetchErr } = await supabase
      .from('payments')
      .select('id, order_id, amount, method')
      .eq('id', paymentId)
      .maybeSingle();

    if (fetchErr || !paymentRow) {
      return { success: false, error: 'Payment entry not found.' };
    }

    const { error: deleteErr } = await supabase
      .from('payments')
      .delete()
      .eq('id', paymentId);

    if (deleteErr) {
      console.error('Error deleting payment:', deleteErr);
      return { success: false, error: 'Could not remove payment entry.' };
    }

    const { data: freshOrder } = await supabase
      .from('orders')
      .select('deposit_paid')
      .eq('id', paymentRow.order_id)
      .single();

    const currentPaid = freshOrder?.deposit_paid || 0;
    const updatedDepositPaid = Math.max(0, currentPaid - (paymentRow.amount || 0));

    await supabase
      .from('orders')
      .update({ deposit_paid: updatedDepositPaid })
      .eq('id', paymentRow.order_id);

    return {
      success: true,
      updatedDepositPaid,
      refundedMethod: paymentRow.method as PaymentMethod,
      refundedAmount: paymentRow.amount || 0,
    };
  } catch (err) {
    console.error('deletePaymentAction failed:', err);
    return { success: false, error: 'Failed to void payment.' };
  }
}

export async function getOrderPayments(orderId: string): Promise<{ data: Payment[] | null; error?: string }> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('payments')
    .select('*')
    .eq('order_id', orderId)
    .order('date', { ascending: false });

  if (error) {
    console.error('Error fetching payments:', error);
    return { data: null, error: 'Failed to fetch payments' };
  }

  return { data };
}

export async function getPaymentsByDate(shopId: string, date: string): Promise<{ data: Payment[] | null; error?: string }> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    if (!profile || (!isOwnerLikeRole(profile.role) && profile.role !== 'Accountant')) {
      throw new Error('Not authorized to view shop financials');
    }

    const { data, error } = await supabase
      .from('payments')
      .select('*')
      .eq('shop_id', shopId)
      .eq('date', date)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Supabase getPaymentsByDate error:', error);
      return { data: null, error: error.message };
    }

    return { data: data as Payment[] };
  } catch (err: any) {
    console.error('getPaymentsByDate error:', err);
    return { data: null, error: err.message };
  }
}
