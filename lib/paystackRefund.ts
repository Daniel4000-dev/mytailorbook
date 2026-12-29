import type { createAdminClient } from '@/lib/supabase/admin';

type AdminClient = ReturnType<typeof createAdminClient>;

export interface TrialRefundResult {
  ok: boolean;
  status: 'processing' | 'processed' | 'failed' | 'already_requested';
  error?: string;
}

/** Checks Paystack to see if a refund already exists for this transaction reference.
 *  Used to recover cleanly when a previous refund request timed out or failed halfway. */
async function checkExistingPaystackRefund(
  reference: string,
  secretKey: string
): Promise<'processing' | 'processed' | null> {
  try {
    const res = await fetch(
      `https://api.paystack.co/refund?reference=${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${secretKey}` } }
    );
    const data = await res.json();
    if (res.ok && data?.status && Array.isArray(data.data) && data.data.length > 0) {
      // Paystack's GET /refund may ignore unknown query params and return recent merchant
      // refunds; strictly match the exact transaction reference before treating as refunded.
      const matched = data.data.find(
        (item: { transaction_reference?: string; transaction?: { reference?: string } }) =>
          item?.transaction_reference === reference || item?.transaction?.reference === reference
      );
      if (matched) {
        const st = String(matched?.status || '').toLowerCase();
        if (st === 'processed') return 'processed';
        if (st === 'pending' || st === 'processing' || st === 'needs-attention') return 'processing';
      }
    }
  } catch (err) {
    console.warn(`checkExistingPaystackRefund failed for ${reference}:`, err);
  }
  return null;
}

/** Refunds the nominal ₦50 trial-verification charge exactly once across competing
 *  callers (Paystack webhook vs. client return callback), while remaining recoverable
 *  if Paystack returns an error or network timeout:
 *
 *  - Claims `trial_refund:${reference}` in `payment_webhook_events` first.
 *  - Before calling `POST /refund`, checks if Paystack already recorded a refund for
 *    this reference (halfway-failure recovery).
 *  - If Paystack rejects or the network call throws, deletes the dedupe row so a
 *    subsequent retry or cron recovery pass can re-attempt without charging another ₦50. */
export async function refundTrialChargeOnce(
  admin: AdminClient,
  reference: string,
  shopId?: string
): Promise<TrialRefundResult> {
  const dedupeKey = `trial_refund:${reference}`;
  const { error: dedupeError } = await admin
    .from('payment_webhook_events')
    .insert({ body_hash: dedupeKey, event_type: 'trial_refund' });
  if (dedupeError) {
    if (dedupeError.code === '23505') {
      return { ok: true, status: 'already_requested' };
    }
    return { ok: false, status: 'failed', error: dedupeError.message };
  }

  const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!PAYSTACK_SECRET) {
    await admin.from('payment_webhook_events').delete().eq('body_hash', dedupeKey);
    console.error(`Trial refund skipped for ${reference}: missing PAYSTACK_SECRET_KEY`);
    return { ok: false, status: 'failed', error: 'Missing PAYSTACK_SECRET_KEY' };
  }

  const updateRefundStatus = async (status: 'processing' | 'processed' | 'failed') => {
    if (!shopId) return;
    try {
      await admin.from('shops').update({ trial_refund_status: status }).eq('id', shopId);
    } catch {
      // best-effort status tracking
    }
  };

  try {
    // Recovery check: did an earlier timed-out attempt already create the refund on Paystack?
    const existingStatus = await checkExistingPaystackRefund(reference, PAYSTACK_SECRET);
    if (existingStatus) {
      await updateRefundStatus(existingStatus);
      return { ok: true, status: existingStatus };
    }

    const refundResponse = await fetch('https://api.paystack.co/refund', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${PAYSTACK_SECRET}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ transaction: reference }),
    });
    const refundData = await refundResponse.json();

    if (refundResponse.ok && refundData?.status) {
      const st = String(refundData.data?.status || '').toLowerCase() === 'processed'
        ? 'processed'
        : 'processing';
      await updateRefundStatus(st);
      return { ok: true, status: st };
    }

    const msg = String(refundData?.message || '').toLowerCase();
    if (msg.includes('already') && msg.includes('refund')) {
      await updateRefundStatus('processed');
      return { ok: true, status: 'processed' };
    }

    // Refund failed: release the dedupe key so a retry or cron recovery can re-attempt
    await admin.from('payment_webhook_events').delete().eq('body_hash', dedupeKey);
    await updateRefundStatus('failed');
    console.error(`Trial refund request REJECTED for ${reference} — recoverable on retry:`, refundData);
    return {
      ok: false,
      status: 'failed',
      error: refundData?.message || 'Paystack rejected refund request',
    };
  } catch (err) {
    // Ambiguous network error: check if Paystack actually created the refund before releasing lock
    const recoveredStatus = await checkExistingPaystackRefund(reference, PAYSTACK_SECRET);
    if (recoveredStatus) {
      await updateRefundStatus(recoveredStatus);
      return { ok: true, status: recoveredStatus };
    }

    await admin.from('payment_webhook_events').delete().eq('body_hash', dedupeKey);
    await updateRefundStatus('failed');
    console.error(`Trial refund request FAILED for ${reference} — recoverable on retry:`, err);
    return {
      ok: false,
      status: 'failed',
      error: err instanceof Error ? err.message : 'Network error requesting refund',
    };
  }
}
