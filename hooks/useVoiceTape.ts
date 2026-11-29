'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { parseVoiceTapeSpeech } from '@/lib/voiceTape';
import { triggerHaptic } from '@/lib/haptics';

interface UseVoiceTapeOptions {
  allowedKeys?: string[];
  keyLabels?: Record<string, string>;
  onPointCaptured: (key: string, value: string) => void;
  onCustomNoteCaptured?: (note: string) => void;
}

export function useVoiceTape({
  allowedKeys,
  keyLabels = {},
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
  const allowedKeysRef = useRef(allowedKeys);
  const keyLabelsRef = useRef(keyLabels);
  const onPointCapturedRef = useRef(onPointCaptured);
  const onCustomNoteCapturedRef = useRef(onCustomNoteCaptured);

  useEffect(() => {
    allowedKeysRef.current = allowedKeys;
    keyLabelsRef.current = keyLabels;
    onPointCapturedRef.current = onPointCaptured;
    onCustomNoteCapturedRef.current = onCustomNoteCaptured;
  }, [allowedKeys, keyLabels, onPointCaptured, onCustomNoteCaptured]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setIsSupported(false);
    }
  }, []);

  const handleSpeechResult = useCallback((transcript: string) => {
    // First try matching with style-specific allowed keys
    let parsed = parseVoiceTapeSpeech(transcript, allowedKeysRef.current);
    // If not matched, try global tailor dictionary so tailor points outside default view are still captured
    if (!parsed) {
      parsed = parseVoiceTapeSpeech(transcript);
    }
    if (!parsed) return;

    if (parsed.matchedKey && parsed.value) {
      const key = parsed.matchedKey;
      const value = parsed.value;
      const label = keyLabelsRef.current[key] || key;

      triggerHaptic('success');
      setLastCapture({ key, label, value });
      onPointCapturedRef.current(key, value);
      setInterimTranscript('');
    } else if (parsed.isCustomNote && parsed.value && onCustomNoteCapturedRef.current) {
      triggerHaptic('selection');
      onCustomNoteCapturedRef.current(parsed.value);
      setInterimTranscript('');
    }
  }, []);

  const stopListening = useCallback(() => {
    isListeningRef.current = false;
    setIsListening(false);
    setInterimTranscript('');
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  }, []);

  const startListening = useCallback(() => {
    if (typeof window === 'undefined') return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setIsSupported(false);
      setErrorMessage('Voice recognition is not supported on this browser.');
      return;
    }

    try {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }

      setErrorMessage(null);
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;

      // Safe Nigerian English locale with fallback for Safari / iOS
      try {
        rec.lang = 'en-NG';
      } catch {
        rec.lang = (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
      }

      rec.onstart = () => {
        isListeningRef.current = true;
        setIsListening(true);
        setErrorMessage(null);
      };

      rec.onresult = (event: any) => {
        let currentInterim = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const item = event.results[i];
          if (item.isFinal) {
            const transcript = item[0]?.transcript || '';
            handleSpeechResult(transcript);
          } else {
            currentInterim += item[0]?.transcript || '';
          }
        }
        if (currentInterim) {
          setInterimTranscript(currentInterim);
        }
      };

      rec.onerror = (event: any) => {
        if (event.error === 'no-speech') {
          // User paused while measuring - keep session alive
          return;
        }

        if (event.error === 'not-allowed') {
          isListeningRef.current = false;
          setIsListening(false);
          setErrorMessage('Microphone access was blocked. Please enable microphone permissions in your browser.');
          return;
        }

        if (event.error === 'language-not-supported') {
          try {
            rec.lang = 'en-US';
            rec.start();
            return;
          } catch {
            // fallback failed
          }
        }

        // On other non-critical errors, don't kill unless aborted
        if (event.error === 'aborted') {
          return;
        }
      };

      rec.onend = () => {
        // If user didn't explicitly call stopListening, auto-restart to stay hands-free
        if (isListeningRef.current) {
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
      isListeningRef.current = true;
      rec.start();
    } catch {
      isListeningRef.current = false;
      setIsListening(false);
      setErrorMessage('Could not start voice recognition. Please try again.');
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
    lastCapture,
    undoLastCapture,
  };
}

