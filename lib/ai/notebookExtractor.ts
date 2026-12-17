import 'server-only';
import type { Measurements } from '@/lib/types';

export type AiNotebookProviderId = 'gemini' | 'openai' | 'anthropic';

export interface ExtractedNotebookClient {
  fullName: string;
  phone: string;
  gender: 'male' | 'female';
  measurements: Partial<Record<keyof Measurements, number>>;
  notes: string;
  lowConfidenceFields: string[];
}

export interface NotebookExtractionResult {
  pageNumber: string | null;
  clients: ExtractedNotebookClient[];
  provider: AiNotebookProviderId;
  model: string;
  tokenUsage?: {
    promptTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  latencyMs: number;
}

export interface NotebookProviderConfig {
  provider: AiNotebookProviderId;
  model: string;
  apiKey: string;
}

const DEFAULT_MODELS: Record<AiNotebookProviderId, string> = {
  gemini: 'gemini-2.5-flash-lite',
  openai: 'gpt-4o',
  anthropic: 'claude-sonnet-4-20250514',
};

/**
 * Resolves the active vision provider + model from environment variables so
 * platform operators can switch between Gemini, OpenAI, and Anthropic without
 * changing a single line of application code.
 *
 * Env vars:
 *   AI_NOTEBOOK_PROVIDER = "gemini" | "openai" | "anthropic"  (default: "gemini")
 *   AI_NOTEBOOK_MODEL    = optional model override
 *   GEMINI_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY
 */
function cleanEnvValue(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function resolveNotebookProviderConfig(): NotebookProviderConfig {
  const rawProvider = cleanEnvValue(process.env.AI_NOTEBOOK_PROVIDER || 'gemini').toLowerCase();
  const provider: AiNotebookProviderId =
    rawProvider === 'openai' || rawProvider === 'anthropic' ? rawProvider : 'gemini';

  const model = cleanEnvValue(process.env.AI_NOTEBOOK_MODEL) || DEFAULT_MODELS[provider];

  const apiKey =
    provider === 'gemini'
      ? cleanEnvValue(process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY)
      : provider === 'openai'
      ? cleanEnvValue(process.env.OPENAI_API_KEY)
      : cleanEnvValue(process.env.ANTHROPIC_API_KEY);

  return { provider, model, apiKey };
}

/**
 * Canonical measurement shorthand dictionary tuned for Nigerian & bespoke
 * tailoring notebooks (Kaftan, Senator, Agbada, Bridal, Gowns, Suits).
 */
const MEASUREMENT_ALIASES: Record<string, keyof Measurements> = {
  neck: 'neck',
  n: 'neck',
  collar: 'neck',
  shoulder: 'shoulder',
  sh: 'shoulder',
  shd: 'shoulder',
  back: 'shoulder',
  chest: 'chest',
  ch: 'chest',
  bust: 'bust',
  b: 'bust',
  underbust: 'underBust',
  ub: 'underBust',
  waist: 'waist',
  w: 'waist',
  wa: 'waist',
  stomach: 'stomach',
  tummy: 'stomach',
  hips: 'hips',
  hip: 'hips',
  h: 'hips',
  armhole: 'armhole',
  ah: 'armhole',
  bicep: 'bicep',
  roundsleeve: 'roundSleeve',
  rs: 'roundSleeve',
  sleeve: 'sleeveLength',
  sleevelength: 'sleeveLength',
  sl: 'sleeveLength',
  hand: 'sleeveLength',
  shortsleeve: 'shortSleeve',
  ss: 'shortSleeve',
  wrist: 'wrist',
  cuff: 'wrist',
  halflength: 'halfLength',
  hl: 'halfLength',
  toplength: 'shirtLength',
  tl: 'shirtLength',
  top: 'shirtLength',
  shirtlength: 'shirtLength',
  kaftanlength: 'kaftanLength',
  kaftan: 'kaftanLength',
  agbada: 'kaftanLength',
  agbadalength: 'kaftanLength',
  dresslength: 'dressLength',
  gownlength: 'gownLength',
  gown: 'gownLength',
  gl: 'gownLength',
  trouser: 'trouserLength',
  trouserlength: 'trouserLength',
  tr: 'trouserLength',
  trl: 'trouserLength',
  skirtlength: 'skirtLength',
  inseam: 'inseam',
  thigh: 'thigh',
  th: 'thigh',
  lap: 'thigh',
  laps: 'thigh',
  knee: 'knee',
  ankle: 'ankle',
  bottom: 'ankle',
};

const VALID_MEASUREMENT_KEYS = new Set<string>(
  Object.values(MEASUREMENT_ALIASES).map((k) => String(k))
);

/** Parse handwritten tailor fractions like "17½", "17 1/2", "17.5" -> 17.5 */
export function parseTailorNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw < 200) {
    return Math.round(raw * 100) / 100;
  }
  if (typeof raw !== 'string') return null;

  let cleaned = raw
    .trim()
    .replace(/inches|inch|in\.?|cm|["'″]/gi, '')
    .replace(/½/g, '.5')
    .replace(/¼/g, '.25')
    .replace(/¾/g, '.75')
    .trim();

  // Handle "17 1/2" or "17 3/4"
  const mixed = cleaned.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const num = Number(mixed[2]);
    const den = Number(mixed[3]);
    if (den > 0) {
      const val = whole + num / den;
      return val > 0 && val < 200 ? Math.round(val * 100) / 100 : null;
    }
  }

  cleaned = cleaned.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const val = Number(cleaned);
  return Number.isFinite(val) && val > 0 && val < 200 ? Math.round(val * 100) / 100 : null;
}

export function normalizeMeasurementKey(rawKey: string): keyof Measurements | null {
  const compact = rawKey.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!compact) return null;
  if (MEASUREMENT_ALIASES[compact]) return MEASUREMENT_ALIASES[compact];
  if (VALID_MEASUREMENT_KEYS.has(rawKey.trim())) return rawKey.trim() as keyof Measurements;
  return null;
}

const EXTRACTION_PROMPT = `You are an expert bespoke tailoring assistant reading a photograph of a handwritten tailor's measurement notebook page (commonly Nigerian/West African bespoke tailoring: Kaftan, Senator, Agbada, Bridal, Gowns, Trousers, Suits).

Extract EVERY client written on this page into a strict JSON object with this exact shape:
{
  "pageNumber": "string or null if no page number is visible on the page",
  "clients": [
    {
      "fullName": "Client's full name (or best legible name)",
      "phone": "Phone number if written, otherwise empty string",
      "gender": "male or female (infer from name, garment style, or measurements like bust/underBust vs chest/kaftan; default to male if unclear)",
      "measurements": {
        "neck": 16,
        "shoulder": 18.5,
        "chest": 42,
        "bust": 38,
        "underBust": 32,
        "waist": 36,
        "hips": 42,
        "sleeveLength": 25,
        "shortSleeve": 10.5,
        "roundSleeve": 14,
        "wrist": 9,
        "armhole": 18,
        "halfLength": 17,
        "shirtLength": 34,
        "kaftanLength": 44,
        "gownLength": 58,
        "trouserLength": 41,
        "skirtLength": 24,
        "thigh": 24,
        "knee": 17,
        "ankle": 14
      },
      "notes": "Capture ALL non-measurement details written about the customer here: style/garment preferences (e.g. Agbada, Senator, bridal gown), fabric/color/embroidery notes, posture/fit adjustments (e.g. sloping shoulder, tight cuff, loose waist), event dates, address, referral name, deposit/balance notes, or any unmapped measurements so nothing written on the page is lost.",
      "lowConfidenceFields": ["array of field names like 'chest', 'fullName', 'phone' where handwriting is messy, smudged, or ambiguous"]
    }
  ]
}

Rules:
- Only include measurement keys that are actually written on the page. Do NOT invent or guess missing measurements.
- Convert handwritten fractions (e.g. 17 1/2, 17½) into decimals (17.5).
- Map common Nigerian tailor shorthand accurately: Sh/Back -> shoulder, SL/Hand -> sleeveLength, SS -> shortSleeve, RS -> roundSleeve, Ch -> chest, B -> bust, UB -> underBust, W/Wa -> waist, H -> hips, TL/Top -> shirtLength, Kaftan/Agbada L -> kaftanLength, GL -> gownLength, Tr/TrL -> trouserLength, Lap/Th -> thigh, N -> neck.
- If a digit is unclear or smudged, provide your best reading AND include that key in lowConfidenceFields so the tailor can verify it.
- Return ONLY valid JSON with no markdown code fences or extra commentary.`;

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export function normalizeRawExtractionPayload(rawText: string): {
  pageNumber: string | null;
  clients: ExtractedNotebookClient[];
} {
  let parsed: { pageNumber?: unknown; clients?: unknown[] };
  try {
    parsed = JSON.parse(stripJsonFences(rawText)) as {
      pageNumber?: unknown;
      clients?: unknown[];
    };
  } catch {
    throw new Error(
      'We could not read the handwriting clearly on this photo. Try a flatter, well-lit photo with the page centered.'
    );
  }

  const pageNumber =
    typeof parsed.pageNumber === 'string' && parsed.pageNumber.trim()
      ? parsed.pageNumber.trim().slice(0, 32)
      : typeof parsed.pageNumber === 'number'
      ? String(parsed.pageNumber)
      : null;

  const rawClients = Array.isArray(parsed.clients) ? parsed.clients : [];
  const clients: ExtractedNotebookClient[] = [];

  for (const entry of rawClients) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const fullName = typeof obj.fullName === 'string' ? obj.fullName.trim().slice(0, 120) : '';
    const phone = typeof obj.phone === 'string' ? obj.phone.trim().slice(0, 40) : '';
    const gender: 'male' | 'female' = obj.gender === 'female' ? 'female' : 'male';
    const rawNotes = typeof obj.notes === 'string' ? obj.notes.trim() : '';

    const normalizedMeasurements: Partial<Record<keyof Measurements, number>> = {};
    const unmappedNotes: string[] = [];

    if (obj.measurements && typeof obj.measurements === 'object') {
      for (const [k, v] of Object.entries(obj.measurements as Record<string, unknown>)) {
        const canonicalKey = normalizeMeasurementKey(k);
        const numericVal = parseTailorNumber(v);
        if (canonicalKey && numericVal !== null) {
          normalizedMeasurements[canonicalKey] = numericVal;
        } else if (v !== null && v !== undefined && String(v).trim()) {
          unmappedNotes.push(`${k}: ${String(v).trim()}`);
        }
      }
    }

    const lowConfidenceFields: string[] = Array.isArray(obj.lowConfidenceFields)
      ? obj.lowConfidenceFields
          .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
          .map((f) => String(normalizeMeasurementKey(f) || f.trim()))
      : [];

    const combinedNotes = [rawNotes, unmappedNotes.length > 0 ? unmappedNotes.join(', ') : '']
      .filter(Boolean)
      .join(' | ')
      .slice(0, 500);

    if (fullName || phone || combinedNotes || Object.keys(normalizedMeasurements).length > 0) {
      clients.push({
        fullName: fullName || 'Unnamed Client',
        phone,
        gender,
        measurements: normalizedMeasurements,
        notes: combinedNotes,
        lowConfidenceFields: Array.from(new Set(lowConfidenceFields)),
      });
    }
  }

  return { pageNumber, clients };
}

function cleanGeminiModelName(rawModel: string): string {
  return rawModel.trim().replace(/^models\//i, '');
}

/** Queries the Gemini ListModels API for this API key and returns ranked
 *  multimodal `generateContent` Flash models, avoiding retired/404 model names.
 *  When `preferLite` is true (e.g. after a 503 overload on standard Flash),
 *  Flash-Lite models are prioritized first because they run on a separate,
 *  higher-throughput serving pool. */
async function discoverAvailableGeminiModels(
  apiKey: string,
  excludeModels: Set<string>,
  preferLite = false
): Promise<string[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{
        name?: string;
        supportedGenerationMethods?: string[];
      }>;
    };
    const candidates = (data.models || [])
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => cleanGeminiModelName(m.name || ''))
      .filter((name) => {
        if (!name || excludeModels.has(name)) return false;
        const lower = name.toLowerCase();
        // Strictly allow Flash-tier Gemini models only — never silently fall back
        // to higher-cost Pro models so unit economics stay predictable.
        if (!lower.startsWith('gemini-') || !lower.includes('flash') || lower.includes('pro')) {
          return false;
        }
        if (
          lower.includes('embedding') ||
          lower.includes('imagen') ||
          lower.includes('veo') ||
          lower.includes('tts') ||
          lower.includes('audio') ||
          lower.includes('robotics') ||
          lower.includes('computer-use') ||
          lower.includes('deep-research')
        ) {
          return false;
        }
        return true;
      });

    if (candidates.length === 0) return [];

    const score = (name: string): number => {
      const lower = name.toLowerCase();
      let s = 0;
      const isLite = lower.includes('lite');
      if (preferLite) {
        s += isLite ? 120 : 80;
      } else {
        s += isLite ? 80 : 100;
      }
      // Avoid -latest aliases on 503 because they often alias the exact overloaded pool
      if (lower.includes('latest')) s += preferLite ? -15 : 20;
      if (!lower.includes('exp') && !lower.includes('preview') && !lower.includes('thinking')) s += 20;
      const verMatch = lower.match(/gemini-(\d+(?:\.\d+)?)/);
      if (verMatch) s += Number(verMatch[1]) * 10;
      return s;
    };

    candidates.sort((a, b) => score(b) - score(a));
    return candidates;
  } catch (err) {
    console.warn('discoverAvailableGeminiModels failed:', err);
    return [];
  }
}

async function callGeminiMultimodalOnce(
  model: string,
  apiKey: string,
  prompt: string,
  base64Data: string,
  mimeType: string,
  disableThinking = true,
  maxOutputTokens = 1400
): Promise<Response> {
  const cleanModel = cleanGeminiModelName(model);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    cleanModel
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const generationConfig: Record<string, unknown> = {
    temperature: 0.1,
    maxOutputTokens,
    responseMimeType: 'application/json',
  };
  if (disableThinking) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  return fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inlineData: { mimeType, data: base64Data } },
          ],
        },
      ],
      generationConfig,
    }),
  });
}

async function callGeminiMultimodal(
  config: NotebookProviderConfig,
  prompt: string,
  base64Data: string,
  mimeType: string,
  mediaKind: 'image' | 'audio'
): Promise<{ text: string; tokenUsage?: NotebookExtractionResult['tokenUsage']; usedModel?: string }> {
  let activeModel = cleanGeminiModelName(config.model);
  const maxOutputTokens = mediaKind === 'audio' ? 512 : 1400;
  const triedModels = new Set<string>([activeModel]);
  let res = await callGeminiMultimodalOnce(activeModel, config.apiKey, prompt, base64Data, mimeType, true, maxOutputTokens);

  // Some older Flash models reject thinkingConfig with HTTP 400; retry once without it.
  if (!res.ok && res.status === 400) {
    const errPreview = await res.clone().text().catch(() => '');
    if (errPreview.toLowerCase().includes('thinking')) {
      res = await callGeminiMultimodalOnce(activeModel, config.apiKey, prompt, base64Data, mimeType, false, maxOutputTokens);
    }
  }

  // If the configured model is unavailable (404) or overloaded (503/500), dynamically
  // discover live Flash-tier models (prioritizing Flash-Lite on 503 overload because it
  // runs on a separate, less-congested pool) and try up to 3 distinct Flash models.
  if (!res.ok && (res.status === 404 || res.status === 503 || res.status === 500)) {
    const preferLite = res.status === 503 || res.status === 500;
    const candidates = await discoverAvailableGeminiModels(config.apiKey, triedModels, preferLite);
    for (const candidate of candidates.slice(0, 3)) {
      console.warn(
        `Gemini model ${activeModel} returned HTTP ${res.status}; retrying with Flash candidate ${candidate}`
      );
      if (res.status >= 500) {
        await new Promise((r) => setTimeout(r, 250));
      }
      activeModel = candidate;
      triedModels.add(activeModel);
      res = await callGeminiMultimodalOnce(activeModel, config.apiKey, prompt, base64Data, mimeType, true, maxOutputTokens);
      if (!res.ok && res.status === 400) {
        const errPreview = await res.clone().text().catch(() => '');
        if (errPreview.toLowerCase().includes('thinking')) {
          res = await callGeminiMultimodalOnce(activeModel, config.apiKey, prompt, base64Data, mimeType, false, maxOutputTokens);
        }
      }
      if (res.ok || (res.status !== 404 && res.status !== 503 && res.status !== 500)) {
        break;
      }
    }
  }

  if (!res.ok) {
    const rawErr = await res.text().catch(() => '');
    let apiErrorMsg = '';
    try {
      const parsed = JSON.parse(rawErr) as { error?: { message?: string; status?: string } };
      apiErrorMsg = parsed?.error?.message || '';
    } catch {
      apiErrorMsg = rawErr.slice(0, 200);
    }
    console.error(`Gemini ${mediaKind} failed (HTTP ${res.status}, model=${activeModel}):`, apiErrorMsg || rawErr.slice(0, 300));

    const lowerMsg = apiErrorMsg.toLowerCase();
    const featureLabel = mediaKind === 'audio' ? 'AI voice capture' : 'AI scanner';
    if (res.status === 429 || lowerMsg.includes('quota') || lowerMsg.includes('resource_exhausted')) {
      throw new Error(`The ${featureLabel} is briefly busy or over quota. Wait 15 seconds and try again.`);
    }
    if (
      res.status === 401 ||
      res.status === 403 ||
      lowerMsg.includes('api key') ||
      lowerMsg.includes('api_key_invalid')
    ) {
      throw new Error(`${featureLabel} API key was rejected by Gemini. Please verify GEMINI_API_KEY in your server environment.`);
    }
    if (res.status === 404) {
      throw new Error(`${featureLabel} model (${activeModel}) was not found. Please check AI_NOTEBOOK_MODEL.`);
    }
    if (res.status >= 500) {
      throw new Error(`The ${featureLabel} service is temporarily overloaded. Please wait a moment and try again.`);
    }
    throw new Error(
      apiErrorMsg
        ? `${featureLabel} could not process this ${mediaKind} (${res.status}): ${apiErrorMsg.slice(0, 160)}`
        : `Could not process this ${mediaKind} right now (HTTP ${res.status}).`
    );
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      totalTokenCount?: number;
    };
  };

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!text) throw new Error(`Gemini returned an empty response for this ${mediaKind}.`);

  return {
    text,
    usedModel: activeModel,
    tokenUsage: data.usageMetadata
      ? {
          promptTokens: data.usageMetadata.promptTokenCount,
          outputTokens: data.usageMetadata.candidatesTokenCount,
          totalTokens: data.usageMetadata.totalTokenCount,
        }
      : undefined,
  };
}

async function callGeminiVision(
  config: NotebookProviderConfig,
  base64Data: string,
  mimeType: string
): Promise<{ text: string; tokenUsage?: NotebookExtractionResult['tokenUsage']; usedModel?: string }> {
  return callGeminiMultimodal(config, EXTRACTION_PROMPT, base64Data, mimeType, 'image');
}

async function callOpenAiVision(
  config: NotebookProviderConfig,
  base64Data: string,
  mimeType: string
): Promise<{ text: string; tokenUsage?: NotebookExtractionResult['tokenUsage'] }> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: EXTRACTION_PROMPT },
            {
              type: 'image_url',
              image_url: { url: `data:${mimeType};base64,${base64Data}`, detail: 'high' },
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`OpenAI vision request failed (${res.status}): ${errBody.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };

  const text = data.choices?.[0]?.message?.content || '';
  if (!text) throw new Error('OpenAI returned an empty response for this notebook image.');

  return {
    text,
    tokenUsage: data.usage
      ? {
          promptTokens: data.usage.prompt_tokens,
          outputTokens: data.usage.completion_tokens,
          totalTokens: data.usage.total_tokens,
        }
      : undefined,
  };
}

async function callAnthropicVision(
  config: NotebookProviderConfig,
  base64Data: string,
  mimeType: string
): Promise<{ text: string; tokenUsage?: NotebookExtractionResult['tokenUsage'] }> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: 2048,
      temperature: 0.1,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: { type: 'base64', media_type: mimeType, data: base64Data },
            },
            { type: 'text', text: EXTRACTION_PROMPT },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Anthropic vision request failed (${res.status}): ${errBody.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };

  const text = data.content?.find((c) => c.type === 'text')?.text || '';
  if (!text) throw new Error('Anthropic returned an empty response for this notebook image.');

  return {
    text,
    tokenUsage: data.usage
      ? {
          promptTokens: data.usage.input_tokens,
          outputTokens: data.usage.output_tokens,
          totalTokens: (data.usage.input_tokens || 0) + (data.usage.output_tokens || 0),
        }
      : undefined,
  };
}

/**
 * Provider-agnostic entry point for extracting handwritten client records
 * from a tailor's notebook photo.
 */
export async function extractNotebookClientsFromImage(
  base64Data: string,
  mimeType: string,
  overrideConfig?: Partial<NotebookProviderConfig>
): Promise<NotebookExtractionResult> {
  const resolved = resolveNotebookProviderConfig();
  const config: NotebookProviderConfig = {
    provider: overrideConfig?.provider || resolved.provider,
    model: overrideConfig?.model || resolved.model,
    apiKey: overrideConfig?.apiKey || resolved.apiKey,
  };

  if (!config.apiKey) {
    const envVarName =
      config.provider === 'gemini'
        ? 'GEMINI_API_KEY'
        : config.provider === 'openai'
        ? 'OPENAI_API_KEY'
        : 'ANTHROPIC_API_KEY';
    throw new Error(
      `AI notebook scanner is not configured yet (${envVarName} is missing on the server).`
    );
  }

  const startedAt = Date.now();
  const response =
    config.provider === 'openai'
      ? await callOpenAiVision(config, base64Data, mimeType)
      : config.provider === 'anthropic'
      ? await callAnthropicVision(config, base64Data, mimeType)
      : await callGeminiVision(config, base64Data, mimeType);

  const normalized = normalizeRawExtractionPayload(response.text);
  const effectiveModel =
    'usedModel' in response && typeof response.usedModel === 'string' && response.usedModel
      ? response.usedModel
      : config.model;

  return {
    pageNumber: normalized.pageNumber,
    clients: normalized.clients,
    provider: config.provider,
    model: effectiveModel,
    tokenUsage: response.tokenUsage,
    latencyMs: Date.now() - startedAt,
  };
}

export interface VoiceMeasurementExtractionResult {
  measurements: Record<string, number>;
  notes: string;
  lowConfidenceFields: string[];
  transcript: string;
  provider: AiNotebookProviderId;
  model: string;
  tokenUsage?: NotebookExtractionResult['tokenUsage'];
  latencyMs: number;
}

function buildVoiceExtractionPrompt(
  allowedKeys?: string[],
  keyLabels?: Record<string, string>
): string {
  const fieldList =
    allowedKeys && allowedKeys.length > 0
      ? allowedKeys
          .map((k) => `- "${k}" (${keyLabels?.[k] || k})`)
          .join('\n')
      : Object.entries(MEASUREMENT_ALIASES)
          .slice(0, 24)
          .map(([alias, key]) => `- "${key}" (alias: ${alias})`)
          .join('\n');

  return `You are an expert Nigerian bespoke tailoring assistant listening to a tailor speaking body measurements out loud while measuring a client (Nigerian English, Pidgin, Yoruba/Hausa/Igbo-accented English, e.g. "chest 42", "buba length 34 and half", "lap 24", "sorry make waist 37").

Return ONLY a strict JSON object with this exact shape:
{
  "transcript": "Short clean summary of what measurements were spoken",
  "measurements": {
    "chest": 42,
    "waist": 37
  },
  "notes": "Any spoken fit notes, posture adjustments, fabric/style preferences, or unmapped measurements (empty string if none)",
  "lowConfidenceFields": ["array of field keys where the number was mumbled, ambiguous like fifteen vs fifty, or cut off"]
}

Target measurement fields for this garment (prefer these exact keys):
${fieldList}

Rules:
- Ignore shop chatter, greetings, phone calls, and non-measurement speech.
- If the tailor corrects themselves (e.g. "waist 36... no, make it 37"), keep ONLY the final corrected number (37).
- Convert spoken fractions ("half", "quarter", "three quarters", "point five") to decimals (e.g. "17 and half" -> 17.5).
- Map common Nigerian tailoring terms: "lap"/"laps" -> thigh, "hand"/"sleeve" -> sleeveLength, "round sleeve" -> roundSleeve, "back"/"shoulder" -> shoulder, "top length" -> shirtLength, "half length" -> halfLength, "bottom"/"ankle" -> ankle.
- Only include measurements that were actually spoken. Do NOT guess or invent values.
- Flag any ambiguous or out-of-range number in lowConfidenceFields so the tailor can verify it.
- Return ONLY valid JSON with no markdown code fences.`;
}

export function normalizeVoiceExtractionPayload(
  rawText: string,
  allowedKeys?: string[]
): {
  transcript: string;
  measurements: Record<string, number>;
  notes: string;
  lowConfidenceFields: string[];
} {
  let parsed: {
    transcript?: unknown;
    measurements?: unknown;
    notes?: unknown;
    lowConfidenceFields?: unknown;
  };
  try {
    parsed = JSON.parse(stripJsonFences(rawText)) as typeof parsed;
  } catch {
    throw new Error('Could not understand the voice recording clearly. Please speak slightly closer to the mic and try again.');
  }

  const allowedSet = allowedKeys && allowedKeys.length > 0 ? new Set(allowedKeys) : null;
  const measurements: Record<string, number> = {};
  const unmappedNotes: string[] = [];

  if (parsed.measurements && typeof parsed.measurements === 'object') {
    for (const [rawKey, rawVal] of Object.entries(parsed.measurements as Record<string, unknown>)) {
      const numericVal = parseTailorNumber(rawVal);
      if (numericVal === null) continue;

      // Exact allowed key match first (supports custom garment-specific keys),
      // then canonical alias lookup.
      const trimmedKey = rawKey.trim();
      const canonical = normalizeMeasurementKey(trimmedKey);
      const resolvedKey =
        allowedSet && allowedSet.has(trimmedKey)
          ? trimmedKey
          : canonical && (!allowedSet || allowedSet.has(String(canonical)))
          ? String(canonical)
          : !allowedSet && canonical
          ? String(canonical)
          : null;

      if (resolvedKey) {
        measurements[resolvedKey] = numericVal;
      } else {
        unmappedNotes.push(`${trimmedKey}: ${numericVal}`);
      }
    }
  }

  const rawNotes = typeof parsed.notes === 'string' ? parsed.notes.trim() : '';
  const notes = [rawNotes, unmappedNotes.length > 0 ? unmappedNotes.join(', ') : '']
    .filter(Boolean)
    .join(' | ')
    .slice(0, 400);

  const lowConfidenceFields = Array.isArray(parsed.lowConfidenceFields)
    ? Array.from(
        new Set(
          parsed.lowConfidenceFields
            .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
            .map((f) => {
              const trimmed = f.trim();
              if (allowedSet && allowedSet.has(trimmed)) return trimmed;
              return String(normalizeMeasurementKey(trimmed) || trimmed);
            })
        )
      )
    : [];

  const transcript = typeof parsed.transcript === 'string' ? parsed.transcript.trim().slice(0, 300) : '';

  return { transcript, measurements, notes, lowConfidenceFields };
}

/**
 * 1-call Gemini AI Voice Capture entry point: transcribes + maps spoken
 * measurements (including Nigerian English/Pidgin and self-corrections) into
 * structured garment fields in a single Flash-tier API call.
 */
export async function extractVoiceMeasurementsFromAudio(
  base64Audio: string,
  mimeType: string,
  options?: {
    allowedKeys?: string[];
    keyLabels?: Record<string, string>;
    overrideConfig?: Partial<NotebookProviderConfig>;
  }
): Promise<VoiceMeasurementExtractionResult> {
  const resolved = resolveNotebookProviderConfig();
  const geminiKey =
    options?.overrideConfig?.apiKey ||
    cleanEnvValue(process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY) ||
    resolved.apiKey;

  const model =
    options?.overrideConfig?.model ||
    (resolved.provider === 'gemini' ? resolved.model : DEFAULT_MODELS.gemini);

  if (!geminiKey) {
    throw new Error('AI voice capture is not configured yet (GEMINI_API_KEY is missing on the server).');
  }

  const startedAt = Date.now();
  const prompt = buildVoiceExtractionPrompt(options?.allowedKeys, options?.keyLabels);
  const response = await callGeminiMultimodal(
    { provider: 'gemini', model, apiKey: geminiKey },
    prompt,
    base64Audio,
    mimeType,
    'audio'
  );

  const normalized = normalizeVoiceExtractionPayload(response.text, options?.allowedKeys);

  return {
    measurements: normalized.measurements,
    notes: normalized.notes,
    lowConfidenceFields: normalized.lowConfidenceFields,
    transcript: normalized.transcript,
    provider: 'gemini',
    model: response.usedModel || model,
    tokenUsage: response.tokenUsage,
    latencyMs: Date.now() - startedAt,
  };
}

