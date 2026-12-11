'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  extractNotebookClientsFromImage,
  resolveNotebookProviderConfig,
  type ExtractedNotebookClient,
} from '@/lib/ai/notebookExtractor';

const BUCKET_NAME = 'notebook-scans';
const DEFAULT_DAILY_LIMIT = 30;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8MB safety ceiling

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
  scanId?: string;
  imageUrl?: string | null;
  notebookLabel?: string | null;
  pageNumber?: string | null;
  clients?: ExtractedNotebookClient[];
  provider?: string;
  model?: string;
}

async function assertShopAccess(shopId: string): Promise<{ userId: string; orgId: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Please sign in to scan notebook pages.');
  }

  const { data: shop, error: shopError } = await supabase
    .from('shops')
    .select('id, org_id')
    .eq('id', shopId)
    .maybeSingle();

  if (shopError || !shop) {
    throw new Error('You do not have permission to scan notebooks for this workshop.');
  }

  return { userId: user.id, orgId: shop.org_id || null };
}

function getDailyScanLimit(): number {
  const raw = Number(process.env.AI_NOTEBOOK_DAILY_LIMIT);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_DAILY_LIMIT;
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

    const { userId, orgId } = await assertShopAccess(shopId);
    const admin = createAdminClient();

    // Enforce per-shop 24h scan cap to prevent accidental runaway AI costs
    const dailyLimit = getDailyScanLimit();
    const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count: recentCount } = await admin
      .from('ai_notebook_scans')
      .select('id', { count: 'exact', head: true })
      .eq('shop_id', shopId)
      .gte('created_at', sinceIso);

    if ((recentCount ?? 0) >= dailyLimit) {
      return {
        success: false,
        error: `Daily notebook scan limit (${dailyLimit}/day) reached for this workshop. Try again tomorrow or contact support to raise your cap.`,
      };
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const mimeType = file.type && file.type.startsWith('image/') ? file.type : 'image/jpeg';
    const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
    const scanId = crypto.randomUUID();
    const storagePath = `${shopId}/${scanId}.${ext}`;

    // Store original handwritten notebook image on our server (private bucket)
    const { error: uploadError } = await admin.storage
      .from(BUCKET_NAME)
      .upload(storagePath, buffer, {
        contentType: mimeType,
        cacheControl: '3600',
        upsert: false,
      });

    if (uploadError) {
      return {
        success: false,
        error: `Could not store notebook image on server: ${uploadError.message}`,
      };
    }

    const signedRes = await admin.storage.from(BUCKET_NAME).createSignedUrl(storagePath, 3600);
    const signedUrl = signedRes.data?.signedUrl ?? null;

    const providerMeta = resolveNotebookProviderConfig();

    try {
      const extracted = await extractNotebookClientsFromImage(buffer.toString('base64'), mimeType);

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

      return {
        success: true,
        scanId,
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

