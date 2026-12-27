'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  extractNotebookClientsFromImage,
  extractVoiceMeasurementsFromAudio,
  resolveNotebookProviderConfig,
  type ExtractedNotebookClient,
} from '@/lib/ai/notebookExtractor';
import {
  getEffectivePlanLevel,
  getSmartCaptureTierLimits,
  type SubscriptionTierLevel,
} from '@/lib/subscription';

const BUCKET_NAME = 'notebook-scans';
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8MB safety ceiling
const MAX_AUDIO_BYTES = 6 * 1024 * 1024; // 6MB ceiling (~3-5 min compressed audio)

export interface SmartCaptureQuotaStatus {
  tier: SubscriptionTierLevel;
  dailyUsed: number;
  dailyLimit: number;
  dailyRemaining: number;
  monthlyUsed: number;
  monthlyLimit: number | null;
  monthlyRemaining: number | null;
  remaining: number;
  canCapture: boolean;
  blockedReason: 'monthly_limit' | 'daily_limit' | null;
}

export interface NotebookScanRecord {
  id: string;
  shopId: string;
  notebookLabel: string | null;
  pageNumber: string | null;
  imageStoragePath: string;
  imageUrl: string | null;
  provider: string;
  model: string;
  status: 'extracted' | 'imported' | 'failed';
  extractedNames: string[];
  clientsDetectedCount: number;
  clientsImportedCount: number;
  importedCustomerIds: string[];
  createdAt: string;
}

export interface ScanNotebookPageResponse {
  success: boolean;
  error?: string;
  quotaExceeded?: boolean;
  quota?: SmartCaptureQuotaStatus;
  scanId?: string;
  imageUrl?: string | null;
  notebookLabel?: string | null;
  pageNumber?: string | null;
  clients?: ExtractedNotebookClient[];
  provider?: string;
  model?: string;
}

export interface ExtractVoiceMeasurementsResponse {
  success: boolean;
  error?: string;
  quotaExceeded?: boolean;
  quota?: SmartCaptureQuotaStatus;
  measurements?: Record<string, number>;
  notes?: string;
  lowConfidenceFields?: string[];
  transcript?: string;
  provider?: string;
  model?: string;
}

interface ShopBillingAccess {
  userId: string;
  orgId: string | null;
  tier: SubscriptionTierLevel;
}

async function assertShopAccess(shopId: string): Promise<ShopBillingAccess> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Please sign in to use Smart Captures.');
  }

  const { data: shop, error: shopError } = await supabase
    .from('shops')
    .select(
      'id, org_id, is_primary, subscription_status, subscription_plan, trial_ends_at, current_period_end, grace_expires_at, paystack_subscription_code'
    )
    .eq('id', shopId)
    .maybeSingle();

  if (shopError || !shop) {
    throw new Error('You do not have permission to access Smart Captures for this workshop.');
  }

  let billingRow = shop;
  if (shop.org_id && !shop.is_primary) {
    const admin = createAdminClient();
    const { data: primaryShop } = await admin
      .from('shops')
      .select(
        'id, org_id, is_primary, subscription_status, subscription_plan, trial_ends_at, current_period_end, grace_expires_at, paystack_subscription_code'
      )
      .eq('org_id', shop.org_id)
      .eq('is_primary', true)
      .maybeSingle();
    if (primaryShop) billingRow = primaryShop;
  }

  const tier = getEffectivePlanLevel(billingRow);
  return { userId: user.id, orgId: shop.org_id || null, tier };
}

async function computeSmartCaptureQuota(
  admin: ReturnType<typeof createAdminClient>,
  shopId: string,
  orgId: string | null,
  tier: SubscriptionTierLevel
): Promise<SmartCaptureQuotaStatus> {
  const limits = getSmartCaptureTierLimits(tier);
  const now = new Date();
  const since24hIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const monthStartIso = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

  const dailyQuery = admin
    .from('ai_notebook_scans')
    .select('id', { count: 'exact', head: true })
    .neq('status', 'failed')
    .gte('created_at', since24hIso);

  const scopedDailyQuery = orgId ? dailyQuery.eq('org_id', orgId) : dailyQuery.eq('shop_id', shopId);

  let dailyUsed = 0;
  let monthlyUsed = 0;

  if (limits.monthlyLimit !== null) {
    const monthlyQuery = admin
      .from('ai_notebook_scans')
      .select('id', { count: 'exact', head: true })
      .neq('status', 'failed')
      .gte('created_at', monthStartIso);
    const scopedMonthlyQuery = orgId ? monthlyQuery.eq('org_id', orgId) : monthlyQuery.eq('shop_id', shopId);

    const [dailyRes, monthlyRes] = await Promise.all([scopedDailyQuery, scopedMonthlyQuery]);
    dailyUsed = dailyRes.count ?? 0;
    monthlyUsed = monthlyRes.count ?? 0;
  } else {
    const { count: dailyCount } = await scopedDailyQuery;
    dailyUsed = dailyCount ?? 0;
    monthlyUsed = dailyUsed;
  }

  const dailyRemaining = Math.max(0, limits.dailyLimit - dailyUsed);
  const monthlyRemaining =
    limits.monthlyLimit !== null ? Math.max(0, limits.monthlyLimit - monthlyUsed) : null;

  const remaining =
    monthlyRemaining !== null ? Math.min(monthlyRemaining, dailyRemaining) : dailyRemaining;

  let blockedReason: 'monthly_limit' | 'daily_limit' | null = null;
  if (monthlyRemaining !== null && monthlyRemaining <= 0) {
    blockedReason = 'monthly_limit';
  } else if (dailyRemaining <= 0) {
    blockedReason = 'daily_limit';
  }

  return {
    tier,
    dailyUsed,
    dailyLimit: limits.dailyLimit,
    dailyRemaining,
    monthlyUsed,
    monthlyLimit: limits.monthlyLimit,
    monthlyRemaining,
    remaining,
    canCapture: blockedReason === null,
    blockedReason,
  };
}

/**
 * Computes post-capture quota in memory (0ms) instead of issuing 2 extra
 * Supabase count round-trips after every AI voice or notebook capture.
 */
function incrementQuotaStatus(before: SmartCaptureQuotaStatus): SmartCaptureQuotaStatus {
  const dailyUsed = before.dailyUsed + 1;
  const monthlyUsed = before.monthlyUsed + 1;
  const dailyRemaining = Math.max(0, before.dailyLimit - dailyUsed);
  const monthlyRemaining =
    before.monthlyLimit !== null ? Math.max(0, before.monthlyLimit - monthlyUsed) : null;
  const remaining =
    monthlyRemaining !== null ? Math.min(monthlyRemaining, dailyRemaining) : dailyRemaining;

  let blockedReason: 'monthly_limit' | 'daily_limit' | null = null;
  if (monthlyRemaining !== null && monthlyRemaining <= 0) {
    blockedReason = 'monthly_limit';
  } else if (dailyRemaining <= 0) {
    blockedReason = 'daily_limit';
  }

  return {
    ...before,
    dailyUsed,
    dailyRemaining,
    monthlyUsed,
    monthlyRemaining,
    remaining,
    canCapture: blockedReason === null,
    blockedReason,
  };
}

function buildQuotaExceededMessage(quota: SmartCaptureQuotaStatus): string {
  if (quota.blockedReason === 'monthly_limit' && quota.monthlyLimit !== null) {
    return `0 of ${quota.monthlyLimit} Smart Captures left this month. Upgrade to Pro for 20 Smart Captures/day, or continue with manual entry and Standard Mic.`;
  }
  if (quota.tier === 'free') {
    return `Daily Smart Capture limit (${quota.dailyLimit}/day) reached. Resets in 24 hours, or upgrade to Pro for 20/day.`;
  }
  return `Daily Smart Capture limit (${quota.dailyLimit}/day) reached for this workshop. Resets automatically after 24 hours; manual entry and Standard Mic remain open.`;
}

/** Returns the workshop's live shared Smart Captures quota (Notebook Scan + AI Voice). */
export async function getSmartCaptureQuotaAction(
  shopId: string
): Promise<{ success: boolean; quota?: SmartCaptureQuotaStatus; error?: string }> {
  try {
    if (!shopId) return { success: false, error: 'Missing workshop ID.' };
    const { orgId, tier } = await assertShopAccess(shopId);
    const admin = createAdminClient();
    const quota = await computeSmartCaptureQuota(admin, shopId, orgId, tier);
    return { success: true, quota };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Could not load Smart Captures quota.',
    };
  }
}

/**
 * 1. Uploads the handwritten notebook image to private Supabase Storage,
 * 2. Extracts client records via the active swappable AI provider (Gemini/OpenAI/Anthropic),
 * 3. Bookmarks the scan in `ai_notebook_scans` for per-shop audit & searchability.
 */
export async function scanNotebookPageAction(
  formData: FormData
): Promise<ScanNotebookPageResponse> {
  try {
    const shopId = String(formData.get('shopId') || '').trim();
    const notebookLabel = String(formData.get('notebookLabel') || '').trim().slice(0, 80) || null;
    const manualPageNumber = String(formData.get('pageNumber') || '').trim().slice(0, 32) || null;
    const file = formData.get('file');

    if (!shopId) {
      return { success: false, error: 'Missing workshop ID.' };
    }
    if (!(file instanceof File) || file.size === 0) {
      return { success: false, error: 'Please select or capture a clear photo of your notebook page.' };
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return { success: false, error: 'Image is too large (max 8 MB). Please retake a smaller photo.' };
    }

    const { userId, orgId, tier } = await assertShopAccess(shopId);
    const admin = createAdminClient();

    // Enforce shared Smart Captures tiered quota (Free: 8/mo max 4/day, Pro: 20/day, Business: 40/day)
    const quotaBefore = await computeSmartCaptureQuota(admin, shopId, orgId, tier);
    if (!quotaBefore.canCapture) {
      return {
        success: false,
        quotaExceeded: true,
        quota: quotaBefore,
        error: buildQuotaExceededMessage(quotaBefore),
      };
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const mimeType = file.type && file.type.startsWith('image/') ? file.type : 'image/jpeg';
    const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
    const scanId = crypto.randomUUID();
    const storagePath = `${shopId}/${scanId}.${ext}`;

    const providerMeta = resolveNotebookProviderConfig();

    // Run private Supabase Storage upload + signed URL in parallel with Gemini extraction
    // so tailors don't wait sequentially and Vercel serverless duration stays low.
    const uploadAndSignPromise = (async () => {
      const { error: uploadError } = await admin.storage
        .from(BUCKET_NAME)
        .upload(storagePath, buffer, {
          contentType: mimeType,
          cacheControl: '3600',
          upsert: false,
        });
      if (uploadError) {
        throw new Error(`Could not store notebook image on server: ${uploadError.message}`);
      }
      const signedRes = await admin.storage.from(BUCKET_NAME).createSignedUrl(storagePath, 3600);
      return signedRes.data?.signedUrl ?? null;
    })();

    const extractPromise = extractNotebookClientsFromImage(buffer.toString('base64'), mimeType);
    const [uploadResult, extractResult] = await Promise.allSettled([
      uploadAndSignPromise,
      extractPromise,
    ]);

    if (uploadResult.status === 'rejected') {
      return {
        success: false,
        error:
          uploadResult.reason instanceof Error
            ? uploadResult.reason.message
            : 'Could not store notebook image on server.',
      };
    }

    const signedUrl = uploadResult.value;

    try {
      if (extractResult.status === 'rejected') {
        throw extractResult.reason;
      }
      const extracted = extractResult.value;

      // Auto-assign notebook label & sequential page number when not provided
      const { count: existingShopScans } = await admin
        .from('ai_notebook_scans')
        .select('id', { count: 'exact', head: true })
        .eq('shop_id', shopId)
        .neq('status', 'failed');

      const autoLabel =
        notebookLabel ||
        `Notebook · ${new Date().toLocaleDateString('en-NG', {
          month: 'short',
          year: 'numeric',
        })}`;
      const finalPageNumber =
        manualPageNumber || extracted.pageNumber || String((existingShopScans ?? 0) + 1);

      const extractedNames = Array.from(
        new Set(
          extracted.clients
            .map((c) => c.fullName.trim())
            .filter((name) => name.length > 0 && name !== 'Unnamed Client')
        )
      );

      // Bookmark the successful AI extraction in Postgres
      await admin.from('ai_notebook_scans').insert({
        id: scanId,
        shop_id: shopId,
        org_id: orgId,
        user_id: userId,
        notebook_label: autoLabel,
        page_number: finalPageNumber,
        image_storage_path: storagePath,
        provider: extracted.provider,
        model: extracted.model,
        status: 'extracted',
        extracted_names: extractedNames,
        raw_extracted_json: {
          pageNumber: extracted.pageNumber,
          clients: extracted.clients,
        },
        clients_detected_count: extracted.clients.length,
        token_usage: extracted.tokenUsage ?? null,
        latency_ms: extracted.latencyMs,
      });

      const quotaAfter = incrementQuotaStatus(quotaBefore);

      return {
        success: true,
        scanId,
        quota: quotaAfter,
        imageUrl: signedUrl,
        notebookLabel: autoLabel,
        pageNumber: finalPageNumber,
        clients: extracted.clients,
        provider: extracted.provider,
        model: extracted.model,
      };
    } catch (aiErr) {
      const errMessage =
        aiErr instanceof Error ? aiErr.message : 'Could not read handwriting on this page.';

      // Bookmark failed attempt too so admins can inspect errors & image quality
      await admin.from('ai_notebook_scans').insert({
        id: scanId,
        shop_id: shopId,
        org_id: orgId,
        user_id: userId,
        notebook_label: notebookLabel,
        page_number: manualPageNumber,
        image_storage_path: storagePath,
        provider: providerMeta.provider,
        model: providerMeta.model,
        status: 'failed',
        extracted_names: [],
        raw_extracted_json: {},
        clients_detected_count: 0,
        error_message: errMessage.slice(0, 500),
      });

      return {
        success: false,
        scanId,
        quota: quotaBefore,
        imageUrl: signedUrl,
        error: errMessage,
      };
    }
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unexpected error while scanning notebook page.',
    };
  }
}

/**
 * 1-call Gemini AI Voice Capture server action: accepts a short compressed audio clip
 * (max 3 min), enforces the shared Smart Captures quota, extracts structured garment
 * measurements in one Flash-tier call, and logs usage in `ai_notebook_scans`.
 */
export async function extractVoiceMeasurementsAction(
  formData: FormData
): Promise<ExtractVoiceMeasurementsResponse> {
  try {
    const shopId = String(formData.get('shopId') || '').trim();
    const file = formData.get('file');
    const rawAllowedKeys = String(formData.get('allowedKeys') || '').trim();
    const rawKeyLabels = String(formData.get('keyLabels') || '').trim();

    if (!shopId) {
      return { success: false, error: 'Missing workshop ID.' };
    }
    if (!(file instanceof File) || file.size === 0) {
      return { success: false, error: 'No audio was recorded. Tap the mic and speak your measurements.' };
    }
    if (file.size > MAX_AUDIO_BYTES) {
      return { success: false, error: 'Audio clip is too large. Keep recordings under 3 minutes.' };
    }

    let allowedKeys: string[] | undefined;
    let keyLabels: Record<string, string> | undefined;
    try {
      if (rawAllowedKeys) {
        const parsed = JSON.parse(rawAllowedKeys);
        if (Array.isArray(parsed)) allowedKeys = parsed.map(String);
      }
      if (rawKeyLabels) {
        const parsed = JSON.parse(rawKeyLabels);
        if (parsed && typeof parsed === 'object') keyLabels = parsed as Record<string, string>;
      }
    } catch {
      // ignore malformed hints
    }

    const { userId, orgId, tier } = await assertShopAccess(shopId);
    const admin = createAdminClient();

    const quotaBefore = await computeSmartCaptureQuota(admin, shopId, orgId, tier);
    if (!quotaBefore.canCapture) {
      return {
        success: false,
        quotaExceeded: true,
        quota: quotaBefore,
        error: buildQuotaExceededMessage(quotaBefore),
      };
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    // Strip codec parameters like "audio/webm;codecs=opus" -> "audio/webm" for Gemini inlineData
    const baseMime = (file.type || 'audio/webm').split(';')[0].trim();
    const mimeType = baseMime.startsWith('audio/') ? baseMime : 'audio/webm';
    const captureId = crypto.randomUUID();
    const providerMeta = resolveNotebookProviderConfig();

    try {
      const extracted = await extractVoiceMeasurementsFromAudio(buffer.toString('base64'), mimeType, {
        allowedKeys,
        keyLabels,
      });

      const countDetected = Object.keys(extracted.measurements).length;

      // Record in ai_notebook_scans with `voice:` path prefix so it counts toward the
      // shared Smart Captures quota while staying excluded from the photo archive.
      await admin.from('ai_notebook_scans').insert({
        id: captureId,
        shop_id: shopId,
        org_id: orgId,
        user_id: userId,
        notebook_label: '__voice_capture__',
        page_number: null,
        image_storage_path: `voice:${captureId}`,
        provider: extracted.provider,
        model: extracted.model,
        status: 'extracted',
        extracted_names: [],
        raw_extracted_json: {
          type: 'voice_capture',
          transcript: extracted.transcript,
          measurements: extracted.measurements,
          notes: extracted.notes,
          lowConfidenceFields: extracted.lowConfidenceFields,
        },
        clients_detected_count: countDetected > 0 ? 1 : 0,
        token_usage: extracted.tokenUsage ?? null,
        latency_ms: extracted.latencyMs,
      });

      const quotaAfter = incrementQuotaStatus(quotaBefore);

      return {
        success: true,
        quota: quotaAfter,
        measurements: extracted.measurements,
        notes: extracted.notes,
        lowConfidenceFields: extracted.lowConfidenceFields,
        transcript: extracted.transcript,
        provider: extracted.provider,
        model: extracted.model,
      };
    } catch (aiErr) {
      const errMessage =
        aiErr instanceof Error ? aiErr.message : 'Could not extract measurements from this recording.';

      await admin.from('ai_notebook_scans').insert({
        id: captureId,
        shop_id: shopId,
        org_id: orgId,
        user_id: userId,
        notebook_label: '__voice_capture__',
        page_number: null,
        image_storage_path: `voice:${captureId}`,
        provider: providerMeta.provider,
        model: providerMeta.model,
        status: 'failed',
        extracted_names: [],
        raw_extracted_json: { type: 'voice_capture' },
        clients_detected_count: 0,
        error_message: errMessage.slice(0, 500),
      });

      return {
        success: false,
        quota: quotaBefore,
        error: errMessage,
      };
    }
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unexpected error while processing AI voice capture.',
    };
  }
}

/**
 * Records the tailor's verified & confirmed import payload back onto the
 * `ai_notebook_scans` bookmark row so every customer links directly to their
 * exact notebook page and raw vs. confirmed accuracy is preserved.
 */
export async function recordNotebookImportAction(input: {
  scanId: string;
  shopId: string;
  notebookLabel?: string | null;
  pageNumber?: string | null;
  importedClients: Array<{
    customerId: string;
    fullName: string;
    phone: string;
    gender: 'male' | 'female';
    measurements: Record<string, number>;
    notes?: string;
    action: 'created' | 'updated';
  }>;
}): Promise<{ success: boolean; error?: string }> {
  try {
    await assertShopAccess(input.shopId);
    const admin = createAdminClient();

    const importedCustomerIds = Array.from(
      new Set(input.importedClients.map((c) => c.customerId).filter(Boolean))
    );
    const confirmedNames = Array.from(
      new Set(input.importedClients.map((c) => c.fullName.trim()).filter(Boolean))
    );

    const { error } = await admin
      .from('ai_notebook_scans')
      .update({
        status: 'imported',
        notebook_label: input.notebookLabel?.trim() || null,
        page_number: input.pageNumber?.trim() || null,
        extracted_names: confirmedNames,
        final_imported_json: { clients: input.importedClients },
        clients_imported_count: input.importedClients.length,
        imported_customer_ids: importedCustomerIds,
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.scanId)
      .eq('shop_id', input.shopId);

    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Could not update notebook scan bookmark.',
    };
  }
}

/**
 * Searches a workshop's saved notebook pages by client name, notebook label,
 * or page number so tailors can pull up the exact handwritten page in 1 tap.
 */
export async function searchNotebookScansAction(input: {
  shopId: string;
  query?: string;
  limit?: number;
}): Promise<{ scans: NotebookScanRecord[]; error?: string }> {
  try {
    await assertShopAccess(input.shopId);
    const admin = createAdminClient();
    const limit = Math.min(Math.max(input.limit ?? 30, 1), 60);

    const { data, error } = await admin
      .from('ai_notebook_scans')
      .select(
        'id, shop_id, notebook_label, page_number, image_storage_path, provider, model, status, extracted_names, clients_detected_count, clients_imported_count, imported_customer_ids, created_at'
      )
      .eq('shop_id', input.shopId)
      .neq('status', 'failed')
      .not('image_storage_path', 'like', 'voice:%')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      return { scans: [], error: error.message };
    }

    const q = (input.query || '').trim().toLowerCase();
    const filtered = (data || []).filter((row) => {
      if (!q) return true;
      const inNames = (row.extracted_names || []).some((n: string) =>
        n.toLowerCase().includes(q)
      );
      const inBook = (row.notebook_label || '').toLowerCase().includes(q);
      const inPage = (row.page_number || '').toLowerCase().includes(q);
      return inNames || inBook || inPage;
    });

    const scans: NotebookScanRecord[] = await Promise.all(
      filtered.map(async (row) => {
        const signed = await admin.storage
          .from(BUCKET_NAME)
          .createSignedUrl(row.image_storage_path, 3600);
        return {
          id: row.id,
          shopId: row.shop_id,
          notebookLabel: row.notebook_label,
          pageNumber: row.page_number,
          imageStoragePath: row.image_storage_path,
          imageUrl: signed.data?.signedUrl ?? null,
          provider: row.provider,
          model: row.model,
          status: row.status as 'extracted' | 'imported' | 'failed',
          extractedNames: row.extracted_names || [],
          clientsDetectedCount: row.clients_detected_count || 0,
          clientsImportedCount: row.clients_imported_count || 0,
          importedCustomerIds: row.imported_customer_ids || [],
          createdAt: row.created_at,
        };
      })
    );

    return { scans };
  } catch (err) {
    return {
      scans: [],
      error: err instanceof Error ? err.message : 'Could not search notebook archive.',
    };
  }
}

/**
 * Returns the exact handwritten notebook page(s) linked to a specific customer
 * for 1-tap verification on `/customers/[id]`.
 */
export async function getCustomerNotebookScansAction(input: {
  shopId: string;
  customerId: string;
}): Promise<{ scans: NotebookScanRecord[]; error?: string }> {
  try {
    await assertShopAccess(input.shopId);
    const admin = createAdminClient();

    const { data, error } = await admin
      .from('ai_notebook_scans')
      .select(
        'id, shop_id, notebook_label, page_number, image_storage_path, provider, model, status, extracted_names, clients_detected_count, clients_imported_count, imported_customer_ids, created_at'
      )
      .eq('shop_id', input.shopId)
      .not('image_storage_path', 'like', 'voice:%')
      .contains('imported_customer_ids', [input.customerId])
      .order('created_at', { ascending: false })
      .limit(5);

    if (error) {
      return { scans: [], error: error.message };
    }

    const scans: NotebookScanRecord[] = await Promise.all(
      (data || []).map(async (row) => {
        const signed = await admin.storage
          .from(BUCKET_NAME)
          .createSignedUrl(row.image_storage_path, 3600);
        return {
          id: row.id,
          shopId: row.shop_id,
          notebookLabel: row.notebook_label,
          pageNumber: row.page_number,
          imageStoragePath: row.image_storage_path,
          imageUrl: signed.data?.signedUrl ?? null,
          provider: row.provider,
          model: row.model,
          status: row.status as 'extracted' | 'imported' | 'failed',
          extractedNames: row.extracted_names || [],
          clientsDetectedCount: row.clients_detected_count || 0,
          clientsImportedCount: row.clients_imported_count || 0,
          importedCustomerIds: row.imported_customer_ids || [],
          createdAt: row.created_at,
        };
      })
    );

    return { scans };
  } catch (err) {
    return {
      scans: [],
      error: err instanceof Error ? err.message : 'Could not load notebook source page.',
    };
  }
}

