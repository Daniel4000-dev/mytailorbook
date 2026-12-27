'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { parseVoiceTapeSpeech, parseVoiceTapeSpeechMultiple } from '@/lib/voiceTape';
import { triggerHaptic } from '@/lib/haptics';

interface UseVoiceTapeOptions {
  allowedKeys?: string[];
  keyLabels?: Record<string, string>;
  activeKey?: string | null;
  onPointCaptured: (key: string, value: string) => void;
  onCustomNoteCaptured?: (note: string) => void;
}

export function useVoiceTape({
  allowedKeys,
  keyLabels = {},
  activeKey,
  onPointCaptured,
  onCustomNoteCaptured,
}: UseVoiceTapeOptions) {
  const [isListening, setIsListening] = useState(false);
  const [isSupported, setIsSupported] = useState(true);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastCapture, setLastCapture] = useState<{
    key: string;
    label: string;
    value: string;
    prevValue?: string;
  } | null>(null);

  const recognitionRef = useRef<any>(null);
  const isListeningRef = useRef(false);
  const didStartRef = useRef(false);
  const startTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const silentEndCountRef = useRef(0);
  const latestInterimRef = useRef('');
  const lastCommittedInterimRef = useRef('');
  const interimTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const allowedKeysRef = useRef(allowedKeys);
  const keyLabelsRef = useRef(keyLabels);
  const activeKeyRef = useRef(activeKey);
  const onPointCapturedRef = useRef(onPointCaptured);
  const onCustomNoteCapturedRef = useRef(onCustomNoteCaptured);

  useEffect(() => {
    allowedKeysRef.current = allowedKeys;
    keyLabelsRef.current = keyLabels;
    activeKeyRef.current = activeKey;
    onPointCapturedRef.current = onPointCaptured;
    onCustomNoteCapturedRef.current = onCustomNoteCaptured;
  }, [allowedKeys, keyLabels, activeKey, onPointCaptured, onCustomNoteCaptured]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setIsSupported(false);
    }
  }, []);

  const handleSpeechResult = useCallback((transcript: string, options?: { isInterim?: boolean }): boolean => {
    const clean = transcript.trim();
    if (!clean) return false;

    const allowed = allowedKeysRef.current;
    const labels = keyLabelsRef.current;

    // Strictly match against the active garment's measurement list when provided
    let parsedList = parseVoiceTapeSpeechMultiple(clean, allowed, labels);
    if (parsedList.length === 0) {
      const single = parseVoiceTapeSpeech(clean, allowed, labels);
      if (single) parsedList = [single];
    }
    if (parsedList.length === 0) return false;

    let capturedAny = false;
    for (const parsed of parsedList) {
      if (parsed.matchedKey && parsed.value) {
        const key = parsed.matchedKey;
        const value = parsed.value;
        const label = keyLabelsRef.current[key] || key;

        triggerHaptic('success');
        setLastCapture({ key, label, value });
        onPointCapturedRef.current(key, value);
        capturedAny = true;
      } else if (!options?.isInterim && !parsed.matchedKey && !parsed.isCustomNote && parsed.value) {
        // Standalone spoken number (e.g. "42"): ONLY apply when the tailor's cursor is
        // actively focused inside a specific measurement input — NEVER guess or overwrite
        // an unfocused field (prevents wrong cutting numbers!).
        const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
        const isInputFocused = activeEl instanceof HTMLInputElement && activeEl.type !== 'search';
        const targetKey = isInputFocused ? activeKeyRef.current : null;
        if (targetKey) {
          const value = parsed.value;
          const label = keyLabelsRef.current[targetKey] || targetKey;
          triggerHaptic('success');
          setLastCapture({ key: targetKey, label, value });
          onPointCapturedRef.current(targetKey, value);
          capturedAny = true;
        }
      } else if (!options?.isInterim && parsed.isCustomNote && parsed.value && onCustomNoteCapturedRef.current) {
        triggerHaptic('selection');
        onCustomNoteCapturedRef.current(parsed.value);
        capturedAny = true;
      }
    }

    if (capturedAny) {
      setInterimTranscript('');
      latestInterimRef.current = '';
      setErrorMessage(null);
    }
    return capturedAny;
  }, []);

  const stopListening = useCallback(() => {
    if (interimTimerRef.current) {
      clearTimeout(interimTimerRef.current);
      interimTimerRef.current = null;
    }
    if (startTimeoutRef.current) {
      clearTimeout(startTimeoutRef.current);
      startTimeoutRef.current = null;
    }
    didStartRef.current = false;
    silentEndCountRef.current = 0;
    // Commit any pending interim speech before closing microphone
    if (latestInterimRef.current && latestInterimRef.current !== lastCommittedInterimRef.current) {
      const pending = latestInterimRef.current;
      lastCommittedInterimRef.current = pending;
      handleSpeechResult(pending);
    }
    isListeningRef.current = false;
    setIsListening(false);
    setInterimTranscript('');
    latestInterimRef.current = '';
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
      recognitionRef.current = null;
    }
  }, [handleSpeechResult]);

  const startListening = useCallback(() => {
    if (typeof window === 'undefined') return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setIsSupported(false);
      setErrorMessage('Voice input is not supported on this browser. Use the measurement fields below.');
      return;
    }

    try {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }

      setErrorMessage(null);
      latestInterimRef.current = '';
      lastCommittedInterimRef.current = '';
      didStartRef.current = false;
      silentEndCountRef.current = 0;

      const isStandalonePwa =
        (typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)')?.matches) ||
        Boolean((navigator as any)?.standalone);

      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 5;
      // Use device/browser English locale so iOS WebKit never rejects with language-not-supported
      const browserLang = (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
      rec.lang = browserLang.startsWith('en') ? browserLang : 'en-US';

      // Set listening state immediately for responsive button feedback, guarded by startup watchdog
      isListeningRef.current = true;
      setIsListening(true);

      if (startTimeoutRef.current) clearTimeout(startTimeoutRef.current);
      startTimeoutRef.current = setTimeout(() => {
        if (isListeningRef.current && !didStartRef.current) {
          isListeningRef.current = false;
          setIsListening(false);
          try {
            rec.abort();
          } catch {
            // ignore
          }
          setErrorMessage(
            isStandalonePwa
              ? 'Voice Tape is blocked or unsupported inside installed web apps on this OS. Check microphone permissions in Settings or open in Chrome/Safari.'
              : 'Microphone did not respond. Check microphone permissions and tap again.'
          );
        }
      }, 3500);

      rec.onstart = () => {
        didStartRef.current = true;
        silentEndCountRef.current = 0;
        if (startTimeoutRef.current) {
          clearTimeout(startTimeoutRef.current);
          startTimeoutRef.current = null;
        }
        isListeningRef.current = true;
        setIsListening(true);
        setErrorMessage(null);
      };

      rec.onresult = (event: any) => {
        let currentInterim = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const item = event.results[i];
          if (item.isFinal) {
            // Check all speech recognition alternatives (up to 5) so accent/homophone candidates
            // that match an active measurement point win over a misheard top-1 transcript.
            let capturedFromFinal = false;
            const altCount = Math.min(item.length || 1, 5);
            for (let a = 0; a < altCount; a++) {
              const transcript = (item[a]?.transcript || '').trim();
              if (transcript && transcript !== lastCommittedInterimRef.current) {
                if (interimTimerRef.current) {
                  clearTimeout(interimTimerRef.current);
                  interimTimerRef.current = null;
                }
                if (handleSpeechResult(transcript)) {
                  lastCommittedInterimRef.current = transcript;
                  capturedFromFinal = true;
                  break;
                }
              }
            }
            if (!capturedFromFinal && item[0]?.transcript) {
              lastCommittedInterimRef.current = item[0].transcript.trim();
            }
          } else {
            currentInterim += item[0]?.transcript || '';
          }
        }
        const trimmedInterim = currentInterim.trim();
        if (trimmedInterim) {
          latestInterimRef.current = trimmedInterim;
          setInterimTranscript(trimmedInterim);
          if (interimTimerRef.current) {
            clearTimeout(interimTimerRef.current);
          }
          // On iOS Safari, continuous SpeechRecognition often delays isFinal; commit ONLY explicit key+value hits after 1.1s pause
          interimTimerRef.current = setTimeout(() => {
            if (latestInterimRef.current && latestInterimRef.current !== lastCommittedInterimRef.current) {
              const candidate = latestInterimRef.current;
              const captured = handleSpeechResult(candidate, { isInterim: true });
              if (captured) {
                lastCommittedInterimRef.current = candidate;
              }
            }
          }, 1100);
        }
      };

      rec.onerror = (event: any) => {
        const errCode = event?.error;
        if (errCode === 'no-speech') {
          // User paused while measuring - keep session alive
          return;
        }
        if (errCode === 'aborted') {
          return;
        }

        isListeningRef.current = false;
        setIsListening(false);

        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          setErrorMessage('Microphone access is blocked. Allow the microphone (and Speech Recognition on iPhone) for this app in Settings, then tap the mic again.');
          return;
        }
        if (errCode === 'audio-capture') {
          setErrorMessage('No microphone was detected on this device.');
          return;
        }
        if (errCode === 'network') {
          setErrorMessage('Voice service could not connect. Check your internet and tap the mic again.');
          return;
        }
        setErrorMessage('Voice stopped unexpectedly. Tap the mic to try again.');
      };

      rec.onend = () => {
        if (startTimeoutRef.current) {
          clearTimeout(startTimeoutRef.current);
          startTimeoutRef.current = null;
        }
        // Flush any uncommitted interim transcript when recognition session ends
        if (latestInterimRef.current && latestInterimRef.current !== lastCommittedInterimRef.current) {
          const pending = latestInterimRef.current;
          lastCommittedInterimRef.current = pending;
          handleSpeechResult(pending);
        }
        // If recognition ended without ever starting (common in standalone PWAs), stop instead of looping
        if (!didStartRef.current) {
          isListeningRef.current = false;
          setIsListening(false);
          setErrorMessage(
            isStandalonePwa
              ? 'Voice dictation could not start in this installed app window. Check microphone permission in System Settings or use Chrome/Safari.'
              : 'Microphone could not start. Check microphone permission and tap again.'
          );
          return;
        }
        // If user didn't explicitly call stopListening and no fatal error occurred, auto-restart (capped)
        if (isListeningRef.current) {
          silentEndCountRef.current += 1;
          if (silentEndCountRef.current > 3) {
            isListeningRef.current = false;
            setIsListening(false);
            return;
          }
          try {
            rec.start();
          } catch {
            isListeningRef.current = false;
            setIsListening(false);
          }
        } else {
          setIsListening(false);
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      isListeningRef.current = false;
      setIsListening(false);
      setErrorMessage('Could not start the microphone. Tap the mic to try again.');
    }
  }, [handleSpeechResult]);

  const toggleListening = useCallback(() => {
    if (isListeningRef.current) {
      stopListening();
    } else {
      startListening();
    }
  }, [startListening, stopListening]);

  const undoLastCapture = useCallback(() => {
    if (lastCapture) {
      onPointCapturedRef.current(lastCapture.key, lastCapture.prevValue || '');
      setLastCapture(null);
    }
  }, [lastCapture]);

  useEffect(() => {
    return () => {
      if (interimTimerRef.current) {
        clearTimeout(interimTimerRef.current);
      }
      if (startTimeoutRef.current) {
        clearTimeout(startTimeoutRef.current);
      }
      isListeningRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return {
    isListening,
    isSupported,
    interimTranscript,
    errorMessage,
    startListening,
    stopListening,
    toggleListening,
    processManualTranscript: handleSpeechResult,
    lastCapture,
    undoLastCapture,
  };
}

