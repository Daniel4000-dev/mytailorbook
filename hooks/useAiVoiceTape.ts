'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { isDeviceOffline } from '@/lib/offline/requireOnline';
import { trimAudioSilence } from '@/lib/audioSilenceTrimmer';
import { parseVoiceTapeSpeech, parseVoiceTapeSpeechMultiple } from '@/lib/voiceTape';
import {
  extractVoiceMeasurementsAction,
  getSmartCaptureQuotaAction,
  type SmartCaptureQuotaStatus,
} from '@/app/actions/notebookImport';
import { triggerHaptic } from '@/lib/haptics';

export type VoiceCaptureMode = 'ai' | 'standard';

export const MAX_AI_VOICE_SECONDS = 180; // 3-minute hard session cap

export interface AiVoiceBatchResult {
  measurements: Record<string, number>;
  notes: string;
  lowConfidenceFields: string[];
  transcript: string;
}

interface UseAiVoiceTapeOptions {
  shopId?: string | null;
  allowedKeys?: string[];
  keyLabels?: Record<string, string>;
  onBatchCaptured: (result: AiVoiceBatchResult, targetId?: string) => void;
  /** Optional instant live-preview callback: runs free on-device speech parsing while AI Voice records, then 1-call Gemini AI polishes everything on Stop */
  onLivePreviewPoint?: (key: string, value: string) => void;
  onQuotaDepleted?: (quota: SmartCaptureQuotaStatus) => void;
  /** Stable key (e.g. `order:${shopId}`) so in-flight AI extraction survives page navigation */
  persistKey?: string;
  /** Optional localStorage draft key (e.g. `mtb_new_order_draft`) to patch directly if extraction finishes while away */
  draftStorageKey?: string;
  /** Resolves the active garment/target ID when a recording is submitted */
  getTargetId?: () => string | undefined;
}

interface PersistedAiVoiceJob {
  key: string;
  targetId?: string;
  status: 'processing' | 'completed' | 'error';
  startedAt: number;
  result?: AiVoiceBatchResult;
  quota?: SmartCaptureQuotaStatus;
  error?: string;
  delivered: boolean;
}

const activeVoiceJobs = new Map<string, PersistedAiVoiceJob>();
const jobSubscribers = new Map<string, Set<(job: PersistedAiVoiceJob) => void>>();

function notifyJobSubscribers(key: string, job: PersistedAiVoiceJob) {
  const subs = jobSubscribers.get(key);
  if (!subs) return;
  subs.forEach((cb) => cb(job));
}

function subscribeToVoiceJob(key: string, cb: (job: PersistedAiVoiceJob) => void): () => void {
  let subs = jobSubscribers.get(key);
  if (!subs) {
    subs = new Set();
    jobSubscribers.set(key, subs);
  }
  subs.add(cb);
  return () => {
    subs?.delete(cb);
    if (subs && subs.size === 0) {
      jobSubscribers.delete(key);
    }
  };
}

/** Merges completed AI voice measurements directly into the saved order draft in localStorage
 *  so even a full page leave or reload while extracting never loses the tailor's measurements. */
function patchOrderDraftWithVoiceResult(
  draftStorageKey: string,
  targetId: string | undefined,
  result: AiVoiceBatchResult
) {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(draftStorageKey);
    if (!raw) return;
    const draft = JSON.parse(raw) as {
      garments?: Array<{
        id: string;
        measures?: Record<string, string>;
        measurementNotes?: string;
        [key: string]: unknown;
      }>;
      timestamp?: number;
      [key: string]: unknown;
    };
    if (!Array.isArray(draft.garments) || draft.garments.length === 0) return;

    const targetIdx = targetId
      ? draft.garments.findIndex((g) => g.id === targetId)
      : 0;
    const resolvedIdx = targetIdx >= 0 ? targetIdx : 0;
    const target = draft.garments[resolvedIdx];
    if (!target) return;

    const nextMeasures: Record<string, string> = { ...(target.measures || {}) };
    for (const [k, num] of Object.entries(result.measurements)) {
      nextMeasures[k] = String(num);
    }

    let nextNotes = target.measurementNotes || '';
    if (result.notes && !nextNotes.includes(result.notes)) {
      nextNotes = nextNotes ? `${nextNotes}. ${result.notes}` : result.notes;
    }

    draft.garments[resolvedIdx] = {
      ...target,
      measures: nextMeasures,
      measurementNotes: nextNotes,
    };
    draft.timestamp = Date.now();
    localStorage.setItem(draftStorageKey, JSON.stringify(draft));
  } catch {
    // Non-fatal: in-memory job store still delivers result on return
  }
}

export function resetAiVoiceJobStoreForTests() {
  activeVoiceJobs.clear();
  jobSubscribers.clear();
}

function pickBestAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((t) => MediaRecorder.isTypeSupported(t)) || '';
}

function formatFriendlyNetworkError(err: unknown): string {
  const msg = err instanceof Error ? err.message : '';
  const lower = msg.toLowerCase();
  if (lower.includes('load failed') || lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Upload timed out or connection dropped. Check your internet and try again, or switch to Standard Mic.';
  }
  return msg || 'Could not process the voice recording. Try again or switch to Standard Mic.';
}

export function useAiVoiceTape({
  shopId,
  allowedKeys,
  keyLabels,
  onBatchCaptured,
  onLivePreviewPoint,
  onQuotaDepleted,
  persistKey,
  draftStorageKey,
  getTargetId,
}: UseAiVoiceTapeOptions) {
  const effectivePersistKey = persistKey || (shopId ? `voice:${shopId}` : undefined);
  const initialJob = effectivePersistKey ? activeVoiceJobs.get(effectivePersistKey) : undefined;

  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(initialJob?.status === 'processing');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [livePreviewCount, setLivePreviewCount] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastTranscript, setLastTranscript] = useState<string>(initialJob?.result?.transcript || '');
  const [lowConfidenceKeys, setLowConfidenceKeys] = useState<string[]>(initialJob?.result?.lowConfidenceFields || []);
  const [quota, setQuota] = useState<SmartCaptureQuotaStatus | null>(initialJob?.quota || null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [isSupported, setIsSupported] = useState(true);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const liveRecognitionRef = useRef<{ stop?: () => void; abort?: () => void } | null>(null);
  const liveFilledKeysRef = useRef<Set<string>>(new Set());
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isRecordingRef = useRef(false);

  const allowedKeysRef = useRef(allowedKeys);
  const keyLabelsRef = useRef(keyLabels);
  const shopIdRef = useRef(shopId);
  const onBatchCapturedRef = useRef(onBatchCaptured);
  const onLivePreviewPointRef = useRef(onLivePreviewPoint);
  const onQuotaDepletedRef = useRef(onQuotaDepleted);
  const persistKeyRef = useRef(effectivePersistKey);
  const draftStorageKeyRef = useRef(draftStorageKey);
  const getTargetIdRef = useRef(getTargetId);

  useEffect(() => {
    allowedKeysRef.current = allowedKeys;
    keyLabelsRef.current = keyLabels;
    shopIdRef.current = shopId;
    onBatchCapturedRef.current = onBatchCaptured;
    onLivePreviewPointRef.current = onLivePreviewPoint;
    onQuotaDepletedRef.current = onQuotaDepleted;
    persistKeyRef.current = effectivePersistKey;
    draftStorageKeyRef.current = draftStorageKey;
    getTargetIdRef.current = getTargetId;
  }, [allowedKeys, keyLabels, shopId, onBatchCaptured, onLivePreviewPoint, onQuotaDepleted, effectivePersistKey, draftStorageKey, getTargetId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const supported =
      typeof MediaRecorder !== 'undefined' &&
      Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');
    setIsSupported(supported);
  }, []);

  const refreshQuota = useCallback(async () => {
    if (!shopId) return;
    setQuotaLoading(true);
    try {
      const res = await getSmartCaptureQuotaAction(shopId);
      if (res.success && res.quota) {
        setQuota(res.quota);
      }
    } catch {
      // Non-fatal: server still enforces quota on submission
    } finally {
      setQuotaLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    refreshQuota();
  }, [refreshQuota]);

  const stopLivePreview = useCallback(() => {
    const rec = liveRecognitionRef.current;
    liveRecognitionRef.current = null;
    if (!rec) return;
    try {
      rec.stop?.();
    } catch {
      try {
        rec.abort?.();
      } catch {
        // ignore
      }
    }
  }, []);

  /** Runs free on-device SpeechRecognition silently alongside MediaRecorder so tailors see
   *  clear measurements fill immediately as they speak, while 1-call Gemini AI polishes everything on Stop.
   *  Fully isolated: if the browser doesn't support concurrent mic access, AI recording continues unaffected. */
  const startLivePreview = useCallback(() => {
    if (typeof window === 'undefined' || !onLivePreviewPointRef.current) return;
    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => Record<string, unknown>; webkitSpeechRecognition?: new () => Record<string, unknown> })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => Record<string, unknown> })
        .webkitSpeechRecognition;
    if (!SpeechRecCtor) return;

    liveFilledKeysRef.current = new Set();
    setLivePreviewCount(0);

    try {
      const rec = new SpeechRecCtor() as {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
      rec.continuous = true;
      rec.interimResults = false;
      rec.lang = 'en-NG';

      rec.onresult = (event) => {
        if (!isRecordingRef.current || !onLivePreviewPointRef.current) return;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          if (!res?.isFinal) continue;
          const text = res[0]?.transcript?.trim();
          if (!text) continue;

          const allowed = allowedKeysRef.current;
          const labels = keyLabelsRef.current;
          let parsed = parseVoiceTapeSpeechMultiple(text, allowed, labels);
          if (parsed.length === 0) {
            const single = parseVoiceTapeSpeech(text, allowed, labels);
            if (single) parsed = [single];
          }
          for (const item of parsed) {
            if (item.matchedKey && item.value) {
              onLivePreviewPointRef.current(item.matchedKey, item.value);
              liveFilledKeysRef.current.add(item.matchedKey);
              setLivePreviewCount(liveFilledKeysRef.current.size);
            }
          }
        }
      };

      rec.onerror = () => {
        // Silent fallback — MediaRecorder + Gemini AI continues uninterrupted
        liveRecognitionRef.current = null;
      };

      rec.onend = () => {
        // Auto-restart while AI recording is still active
        if (isRecordingRef.current && liveRecognitionRef.current === rec) {
          try {
            rec.start();
          } catch {
            liveRecognitionRef.current = null;
          }
        }
      };

      liveRecognitionRef.current = rec;
      rec.start();
    } catch {
      liveRecognitionRef.current = null;
    }
  }, []);

  const cleanupMedia = useCallback(() => {
    stopLivePreview();
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    isRecordingRef.current = false;
    setIsRecording(false);
  }, [stopLivePreview]);

  const deliverJobUpdate = useCallback((job: PersistedAiVoiceJob) => {
    if (job.quota) {
      setQuota(job.quota);
      if (!job.quota.canCapture) {
        onQuotaDepletedRef.current?.(job.quota);
      }
    }

    if (job.status === 'processing') {
      setIsProcessing(true);
      setErrorMessage(null);
      return;
    }

    setIsProcessing(false);

    if (job.delivered) return;
    job.delivered = true;

    if (job.status === 'error') {
      setErrorMessage(job.error || 'Could not extract measurements from this recording.');
      return;
    }

    if (job.status === 'completed' && job.result) {
      setLastTranscript(job.result.transcript);
      setLowConfidenceKeys(job.result.lowConfidenceFields);
      triggerHaptic('success');
      onBatchCapturedRef.current(job.result, job.targetId);
    }
  }, []);

  // Re-attach to any in-flight or recently completed background extraction on mount
  useEffect(() => {
    if (!effectivePersistKey) return;
    const existing = activeVoiceJobs.get(effectivePersistKey);
    if (existing) {
      if (existing.status === 'processing' || !existing.delivered) {
        deliverJobUpdate(existing);
      }
    }
    return subscribeToVoiceJob(effectivePersistKey, deliverJobUpdate);
  }, [effectivePersistKey, deliverJobUpdate]);

  const submitRecording = useCallback(async (chunks: Blob[], mimeType: string) => {
    const activeShopId = shopIdRef.current;
    if (!activeShopId) {
      setErrorMessage('Missing workshop context. Please reload and try again.');
      return;
    }

    const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
    if (blob.size < 256) {
      setErrorMessage('Recording was too short. Tap AI Voice, speak your measurements, then tap Stop.');
      return;
    }

    const jobKey = persistKeyRef.current || `voice:${activeShopId}`;
    const targetId = getTargetIdRef.current?.();
    const draftKey = draftStorageKeyRef.current;

    const job: PersistedAiVoiceJob = {
      key: jobKey,
      targetId,
      status: 'processing',
      startedAt: Date.now(),
      delivered: false,
    };
    activeVoiceJobs.set(jobKey, job);
    notifyJobSubscribers(jobKey, job);

    try {
      // Strip long silent gaps on-device before upload so 1–3 min measuring sessions
      // upload faster and process ~2x faster on Gemini at lower token cost.
      const trimmed = await trimAudioSilence(blob, mimeType || 'audio/webm');
      const uploadBlob = trimmed.blob;
      const uploadMime = trimmed.mimeType;
      const ext = uploadMime.includes('wav')
        ? 'wav'
        : uploadMime.includes('mp4')
        ? 'm4a'
        : uploadMime.includes('ogg')
        ? 'ogg'
        : 'webm';
      const file = new File([uploadBlob], `voice-capture-${Date.now()}.${ext}`, {
        type: uploadMime,
      });

      const formData = new FormData();
      formData.append('shopId', activeShopId);
      formData.append('file', file);
      if (allowedKeysRef.current && allowedKeysRef.current.length > 0) {
        formData.append('allowedKeys', JSON.stringify(allowedKeysRef.current));
      }
      if (keyLabelsRef.current && Object.keys(keyLabelsRef.current).length > 0) {
        formData.append('keyLabels', JSON.stringify(keyLabelsRef.current));
      }

      const res = await extractVoiceMeasurementsAction(formData);
      if (res.quota) {
        job.quota = res.quota;
      }

      if (!res.success) {
        job.status = 'error';
        job.error = res.error || 'Could not extract measurements from this recording.';
        activeVoiceJobs.set(jobKey, job);
        notifyJobSubscribers(jobKey, job);
        return;
      }

      const measurements = res.measurements || {};
      const notes = res.notes || '';
      const lowConfidence = res.lowConfidenceFields || [];
      const transcript = res.transcript || '';

      if (Object.keys(measurements).length === 0 && !notes) {
        job.status = 'error';
        job.error = 'No measurements were detected in that clip. Try speaking numbers clearly, e.g. "Chest 42, Waist 36".';
        activeVoiceJobs.set(jobKey, job);
        notifyJobSubscribers(jobKey, job);
        return;
      }

      const batchResult: AiVoiceBatchResult = {
        measurements,
        notes,
        lowConfidenceFields: lowConfidence,
        transcript,
      };

      // Always patch the saved order draft in localStorage immediately so leaving or
      // reloading the page while extracting never loses the tailor's measurements.
      if (draftKey) {
        patchOrderDraftWithVoiceResult(draftKey, targetId, batchResult);
      }

      job.status = 'completed';
      job.result = batchResult;
      activeVoiceJobs.set(jobKey, job);
      notifyJobSubscribers(jobKey, job);
    } catch (err) {
      job.status = 'error';
      job.error = formatFriendlyNetworkError(err);
      activeVoiceJobs.set(jobKey, job);
      notifyJobSubscribers(jobKey, job);
    }
  }, []);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || !isRecordingRef.current) {
      cleanupMedia();
      return;
    }
    try {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        cleanupMedia();
      }
    } catch {
      cleanupMedia();
    }
  }, [cleanupMedia]);

  const startRecording = useCallback(async () => {
    if (isProcessing || isRecordingRef.current) return;
    if (isDeviceOffline()) {
      setErrorMessage('AI Voice Capture requires an internet connection. Go online or switch to Standard Mic.');
      return;
    }
    if (!isSupported) {
      setErrorMessage('Audio recording is not supported on this browser. Switch to Standard Mic or enter manually.');
      return;
    }
    if (quota && !quota.canCapture) {
      onQuotaDepletedRef.current?.(quota);
      return;
    }

    setErrorMessage(null);
    setElapsedSeconds(0);
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = pickBestAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 16000 })
        : new MediaRecorder(stream);

      const resolvedMime = recorder.mimeType || mimeType || 'audio/webm';

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const recordedChunks = [...chunksRef.current];
        chunksRef.current = [];
        cleanupMedia();
        void submitRecording(recordedChunks, resolvedMime);
      };

      recorder.onerror = () => {
        cleanupMedia();
        setErrorMessage('Microphone stopped unexpectedly. Check permissions and try again.');
      };

      mediaRecorderRef.current = recorder;
      isRecordingRef.current = true;
      setIsRecording(true);
      setLivePreviewCount(0);
      triggerHaptic('medium');
      recorder.start(1000);
      startLivePreview();

      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_AI_VOICE_SECONDS) {
            stopRecording();
            return MAX_AI_VOICE_SECONDS;
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      cleanupMedia();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorMessage('Microphone access is blocked. Allow microphone permission in your browser settings and try again.');
      } else if (name === 'NotFoundError') {
        setErrorMessage('No microphone was detected on this device.');
      } else {
        setErrorMessage('Could not start AI Voice recording. Try again or switch to Standard Mic.');
      }
    }
  }, [cleanupMedia, isProcessing, isSupported, quota, startLivePreview, stopRecording, submitRecording]);

  const toggleRecording = useCallback(() => {
    if (isRecordingRef.current) {
      stopRecording();
    } else {
      void startRecording();
    }
  }, [startRecording, stopRecording]);

  const clearLowConfidenceKey = useCallback((key: string) => {
    setLowConfidenceKeys((prev) => prev.filter((k) => k !== key));
  }, []);

  useEffect(() => {
    return () => {
      cleanupMedia();
    };
  }, [cleanupMedia]);

  return {
    isRecording,
    isProcessing,
    isSupported,
    elapsedSeconds,
    maxSeconds: MAX_AI_VOICE_SECONDS,
    livePreviewCount,
    errorMessage,
    lastTranscript,
    lowConfidenceKeys,
    quota,
    quotaLoading,
    startRecording,
    stopRecording,
    toggleRecording,
    refreshQuota,
    clearLowConfidenceKey,
  };
}

