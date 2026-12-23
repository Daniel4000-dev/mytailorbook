'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { isDeviceOffline } from '@/lib/offline/requireOnline';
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
  onBatchCaptured: (result: AiVoiceBatchResult) => void;
  onQuotaDepleted?: (quota: SmartCaptureQuotaStatus) => void;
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
  onQuotaDepleted,
}: UseAiVoiceTapeOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastTranscript, setLastTranscript] = useState<string>('');
  const [lowConfidenceKeys, setLowConfidenceKeys] = useState<string[]>([]);
  const [quota, setQuota] = useState<SmartCaptureQuotaStatus | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [isSupported, setIsSupported] = useState(true);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isRecordingRef = useRef(false);

  const allowedKeysRef = useRef(allowedKeys);
  const keyLabelsRef = useRef(keyLabels);
  const shopIdRef = useRef(shopId);
  const onBatchCapturedRef = useRef(onBatchCaptured);
  const onQuotaDepletedRef = useRef(onQuotaDepleted);

  useEffect(() => {
    allowedKeysRef.current = allowedKeys;
    keyLabelsRef.current = keyLabels;
    shopIdRef.current = shopId;
    onBatchCapturedRef.current = onBatchCaptured;
    onQuotaDepletedRef.current = onQuotaDepleted;
  }, [allowedKeys, keyLabels, shopId, onBatchCaptured, onQuotaDepleted]);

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

  const cleanupMedia = useCallback(() => {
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
  }, []);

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

    setIsProcessing(true);
    setErrorMessage(null);
    try {
      const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
      const file = new File([blob], `voice-capture-${Date.now()}.${ext}`, {
        type: mimeType || 'audio/webm',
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
        setQuota(res.quota);
        if (!res.quota.canCapture) {
          onQuotaDepletedRef.current?.(res.quota);
        }
      }

      if (!res.success) {
        setErrorMessage(res.error || 'Could not extract measurements from this recording.');
        return;
      }

      const measurements = res.measurements || {};
      const notes = res.notes || '';
      const lowConfidence = res.lowConfidenceFields || [];
      const transcript = res.transcript || '';

      setLastTranscript(transcript);
      setLowConfidenceKeys(lowConfidence);

      if (Object.keys(measurements).length === 0 && !notes) {
        setErrorMessage('No measurements were detected in that clip. Try speaking numbers clearly, e.g. "Chest 42, Waist 36".');
        return;
      }

      triggerHaptic('success');
      onBatchCapturedRef.current({
        measurements,
        notes,
        lowConfidenceFields: lowConfidence,
        transcript,
      });
    } catch (err) {
      setErrorMessage(formatFriendlyNetworkError(err));
    } finally {
      setIsProcessing(false);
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
      triggerHaptic('medium');
      recorder.start(1000);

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
  }, [cleanupMedia, isProcessing, isSupported, quota, stopRecording, submitRecording]);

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

