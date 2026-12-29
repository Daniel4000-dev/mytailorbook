import 'server-only';
import crypto from 'crypto';
import type { createAdminClient } from '@/lib/supabase/admin';

type AdminClient = ReturnType<typeof createAdminClient>;

export function canonicalizeTrialEmail(email?: string | null): string | null {
  if (!email || typeof email !== 'string') return null;
  const trimmed = email.trim().toLowerCase();
  if (!trimmed) return null;
  const atIdx = trimmed.lastIndexOf('@');
  if (atIdx <= 0) return trimmed;
  let local = trimmed.slice(0, atIdx);
  let domain = trimmed.slice(atIdx + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  // Strip +subaddress tags across all email providers (e.g. user+trial1@gmail.com)
  const plusIdx = local.indexOf('+');
  if (plusIdx > 0) {
    local = local.slice(0, plusIdx);
  }
  // Gmail ignores dots in the local part (u.s.e.r@gmail.com === user@gmail.com)
  if (domain === 'gmail.com') {
    local = local.replace(/\./g, '');
  }
  if (!local) return trimmed;
  return `${local}@${domain}`;
}

export function hashTrialIdentifier(value?: string | null): string | null {
  if (!value || typeof value !== 'string') return null;
  const normalized = value.includes('@')
    ? canonicalizeTrialEmail(value)
    : value.trim().toLowerCase();
  if (!normalized) return null;
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/** Checks persistent `trial_history` (which survives shop/account deletion)
 *  to block delete-and-resignup or multi-account trial farming using the same
 *  email address or Paystack card fingerprint (`authorization.signature`). */
export async function hasUsedTrialInHistory(
  admin: AdminClient,
  params: { email?: string | null; cardSignature?: string | null; excludeShopId?: string | null }
): Promise<boolean> {
  const emailHash = hashTrialIdentifier(params.email);
  const cardSigHash = hashTrialIdentifier(params.cardSignature);
  if (!emailHash && !cardSigHash) return false;

  try {
    const filters: string[] = [];
    if (emailHash) filters.push(`email_hash.eq.${emailHash}`);
    if (cardSigHash) filters.push(`card_signature_hash.eq.${cardSigHash}`);

    const { data, error } = await admin
      .from('trial_history')
      .select('id, shop_id')
      .or(filters.join(','))
      .limit(5);

    if (error || !Array.isArray(data) || data.length === 0) {
      return false;
    }

    // Allow idempotent re-confirmation for the exact same shop if already recorded
    if (params.excludeShopId) {
      return data.some((row) => row.shop_id !== params.excludeShopId);
    }
    return true;
  } catch {
    // Graceful fallback if migration 0079 has not been applied yet
    return false;
  }
}

/** Records SHA-256 hashes of email and Paystack card signature in `trial_history`. */
export async function recordTrialHistory(
  admin: AdminClient,
  params: {
    email?: string | null;
    cardSignature?: string | null;
    shopId: string;
    orgId?: string | null;
  }
): Promise<void> {
  const emailHash = hashTrialIdentifier(params.email);
  const cardSigHash = hashTrialIdentifier(params.cardSignature);
  if (!emailHash && !cardSigHash) return;

  try {
    const { error } = await admin.from('trial_history').insert({
      email_hash: emailHash,
      card_signature_hash: cardSigHash,
      shop_id: params.shopId,
      org_id: params.orgId || null,
    });
    if (error && error.code !== '23505' && error.code !== '42P01') {
      console.error('recordTrialHistory insert error:', error);
    }
  } catch (err) {
    console.error('recordTrialHistory unexpected error:', err);
  }
}

