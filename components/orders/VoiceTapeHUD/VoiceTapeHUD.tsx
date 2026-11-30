'use client';

import React, { useState, useRef, useEffect } from 'react';
import Symbol from '@/components/ui/Symbol/Symbol';
import { triggerHaptic } from '@/lib/haptics';
import styles from './VoiceTapeHUD.module.css';

interface VoiceTapeHUDProps {
  isListening: boolean;
  onToggleListening: () => void;
  lastCapture: { label: string; value: string; key: string } | null;
  onUndoLastCapture: () => void;
  activePoint?: { key: string; label: string; value: string } | null;
  onNudgeActive?: (delta: number) => void;
  onNextActive?: () => void;
  isSupported?: boolean;
  interimTranscript?: string;
  errorMessage?: string | null;
  onManualDictation?: (phrase: string) => boolean;
}

export default function VoiceTapeHUD({
  isListening,
  onToggleListening,
  lastCapture,
  onUndoLastCapture,
  activePoint,
  onNudgeActive,
  onNextActive,
  isSupported = true,
  interimTranscript,
  errorMessage,
  onManualDictation,
}: VoiceTapeHUDProps) {
  const [dictationOpen, setDictationOpen] = useState(false);
  const [dictationText, setDictationText] = useState('');
  const dictationInputRef = useRef<HTMLInputElement | null>(null);
  const autoApplyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showDictationRow = isListening || dictationOpen || Boolean(errorMessage) || !isSupported;

  useEffect(() => {
    if (errorMessage || !isSupported) {
      setDictationOpen(true);
    }
  }, [errorMessage, isSupported]);

  useEffect(() => {
    return () => {
      if (autoApplyTimerRef.current) {
        clearTimeout(autoApplyTimerRef.current);
      }
    };
  }, []);

  const handleBarToggle = () => {
    triggerHaptic('medium');
    if (!isSupported) {
      setDictationOpen((prev) => !prev);
      setTimeout(() => dictationInputRef.current?.focus(), 50);
      return;
    }
    if (!isListening) {
      setDictationOpen(true);
    }
    onToggleListening();
  };

  const handleApplyDictation = (textToProcess?: string) => {
    const phrase = (textToProcess ?? dictationText).trim();
    if (!phrase || !onManualDictation) return;
    const captured = onManualDictation(phrase);
    if (captured) {
      if (autoApplyTimerRef.current) {
        clearTimeout(autoApplyTimerRef.current);
        autoApplyTimerRef.current = null;
      }
      setDictationText('');
    }
  };

  const handleDictationChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setDictationText(val);

    if (autoApplyTimerRef.current) {
      clearTimeout(autoApplyTimerRef.current);
    }
    // When user dictates via iOS/Android keyboard microphone and pauses for 900ms, auto-apply valid measurements
    if (val.trim() && /\d/.test(val)) {
      autoApplyTimerRef.current = setTimeout(() => {
        handleApplyDictation(val);
      }, 900);
    }
  };

  const handleNudge = (delta: number) => {
    triggerHaptic('light');
    onNudgeActive?.(delta);
  };

  const handleNext = () => {
    triggerHaptic('medium');
    onNextActive?.();
  };

  return (
    <div className={styles.hudWrap}>
      {/* ── 1. Voice Tape Header Bar (Full Bar Interactive) ── */}
      <div
        className={`${styles.voiceBar} ${isListening ? styles.voiceBarListening : ''}`}
        onClick={handleBarToggle}
      >
        <div className={styles.voiceLeft}>
          <button
            type="button"
            className={`${styles.micBtn} ${isListening ? styles.micBtnActive : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              handleBarToggle();
            }}
            title={isListening ? 'Stop Voice Tape' : 'Start Voice Tape Dictation'}
            aria-label={isListening ? 'Stop Voice Tape' : 'Start Voice Tape Dictation'}
          >
            <Symbol name={isListening ? 'mic' : 'mic_none'} size={18} />
          </button>

          <div className={styles.voiceInfo}>
            <div className={styles.voiceTitleRow}>
              <span className={styles.voiceTitle}>
                {isListening ? 'Voice Tape Active' : 'Hands-Free Voice Tape'}
              </span>
              <span className={`${styles.statusBadge} ${isListening ? styles.statusBadgeLive : ''}`}>
                {isListening ? 'Listening' : 'Tap to Speak'}
              </span>
            </div>
            <span
              className={`${styles.voiceSub} ${
                errorMessage
                  ? styles.errorSub
                  : interimTranscript
                    ? styles.interimSub
                    : ''
              }`}
            >
              {errorMessage
                ? errorMessage
                : isListening
                  ? interimTranscript
                    ? `Listening: "${interimTranscript}"`
                    : 'Speak e.g. "Chest 42, Waist 36, Sleeve 25" or speak a number'
                  : isSupported
                    ? 'Tap to speak measurements while holding tape'
                    : 'Voice not supported on this browser (use dial)'}
            </span>
          </div>
        </div>

        <div className={styles.voiceRightActions} onClick={(e) => e.stopPropagation()}>
          {lastCapture && (
            <div className={styles.voiceCapturePill}>
              <span>
                {lastCapture.label}: {lastCapture.value}″
              </span>
              <button
                type="button"
                className={styles.undoBtn}
                onClick={() => {
                  triggerHaptic('selection');
                  onUndoLastCapture();
                }}
                title="Undo last recorded measurement"
              >
                Undo
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── 2. Live Voice / Keyboard Dictation Input Row (Works on all iOS PWAs & Android devices) ── */}
      {showDictationRow && onManualDictation && (
        <div className={styles.dictationRow}>
          <input
            ref={dictationInputRef}
            type="text"
            className={styles.dictationInput}
            value={dictationText}
            onChange={handleDictationChange}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleApplyDictation();
              }
            }}
            placeholder='Tap keyboard mic or say e.g. "Chest 42, Waist 36, Shoulder 18.5"'
            aria-label="Voice dictation measurement input"
          />
          {dictationText.trim() ? (
            <button
              type="button"
              className={styles.dictationApplyBtn}
              onClick={() => handleApplyDictation()}
            >
              Apply
            </button>
          ) : (
            <button
              type="button"
              className={styles.dictationCloseBtn}
              onClick={() => {
                if (isListening) {
                  onToggleListening();
                }
                setDictationOpen(false);
              }}
              aria-label="Close voice input"
            >
              Done
            </button>
          )}
        </div>
      )}

      {/* ── 3. One-Thumb Stepper Bar (Active when tailor focuses a field) ── */}
      {activePoint && onNudgeActive && (
        <div className={styles.thumbStepperBar}>
          <button
            type="button"
            className={styles.stepperBtn}
            onClick={() => handleNudge(-1)}
            aria-label="Decrease by 1 inch"
          >
            -1
          </button>
          <button
            type="button"
            className={styles.stepperBtn}
            onClick={() => handleNudge(-0.5)}
            aria-label="Decrease by half inch"
          >
            -½
          </button>

          <div className={styles.stepperCenter}>
            <span className={styles.stepperLabel}>{activePoint.label}</span>
            <span className={styles.stepperValue}>{activePoint.value || '0.0'}″</span>
          </div>

          <button
            type="button"
            className={styles.stepperBtn}
            onClick={() => handleNudge(0.5)}
            aria-label="Increase by half inch"
          >
            +½
          </button>
          <button
            type="button"
            className={styles.stepperBtn}
            onClick={() => handleNudge(1)}
            aria-label="Increase by 1 inch"
          >
            +1
          </button>

          {onNextActive && (
            <button
              type="button"
              className={styles.stepperNextBtn}
              onClick={handleNext}
              aria-label="Next measurement point"
            >
              <span>Next</span>
              <Symbol name="arrow_forward" size={15} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

