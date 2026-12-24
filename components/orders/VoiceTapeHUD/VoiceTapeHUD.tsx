'use client';

import React from 'react';
import Link from 'next/link';
import Symbol from '@/components/ui/Symbol/Symbol';
import { triggerHaptic } from '@/lib/haptics';
import type { SmartCaptureQuotaStatus } from '@/app/actions/notebookImport';
import type { VoiceCaptureMode } from '@/hooks/useAiVoiceTape';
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
  // Optional 1-call Gemini AI Voice Capture props (backward compatible)
  voiceMode?: VoiceCaptureMode;
  onVoiceModeChange?: (mode: VoiceCaptureMode) => void;
  aiSupported?: boolean;
  aiProcessing?: boolean;
  aiElapsedSeconds?: number;
  aiMaxSeconds?: number;
  aiLivePreviewCount?: number;
  aiQuota?: SmartCaptureQuotaStatus | null;
  aiLowConfidenceCount?: number;
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export default function VoiceTapeHUD({
  isListening,
  onToggleListening,
  lastCapture,
  onUndoLastCapture,
  isSupported = true,
  interimTranscript,
  errorMessage,
  voiceMode = 'standard',
  onVoiceModeChange,
  aiSupported = false,
  aiProcessing = false,
  aiElapsedSeconds = 0,
  aiMaxSeconds = 180,
  aiLivePreviewCount = 0,
  aiQuota = null,
  aiLowConfidenceCount = 0,
}: VoiceTapeHUDProps) {
  const showModeToggle = Boolean(onVoiceModeChange && aiSupported);
  const isAiMode = showModeToggle && voiceMode === 'ai';
  const quotaDepleted = Boolean(aiQuota && !aiQuota.canCapture);

  const handleBarToggle = () => {
    if (aiProcessing) return;
    triggerHaptic('medium');
    onToggleListening();
  };

  const quotaPillText = aiQuota
    ? `${aiQuota.dailyRemaining}/${aiQuota.dailyLimit} left today`
    : null;

  const dailyPct = aiQuota && aiQuota.dailyLimit > 0
    ? Math.max(0, Math.min(100, Math.round((aiQuota.dailyRemaining / aiQuota.dailyLimit) * 100)))
    : 100;
  const isLowDailyQuota = Boolean(aiQuota && aiQuota.canCapture && aiQuota.dailyRemaining <= 1);

  const subText = errorMessage
    ? errorMessage
    : aiProcessing
      ? 'Extracting measurements — safe to keep working or leave this page'
      : isAiMode
        ? isListening
          ? aiLivePreviewCount > 0
            ? `Live filled ${aiLivePreviewCount} ${aiLivePreviewCount === 1 ? 'field' : 'fields'} (${formatTimer(aiElapsedSeconds)}) — tap Stop & Fill for AI polish`
            : `Speak naturally (${formatTimer(aiElapsedSeconds)} / ${formatTimer(aiMaxSeconds)}) — tap Stop & Fill when done`
          : 'Tap to record all measurements in one go, then tap Stop to auto-fill'
        : isListening
          ? interimTranscript
            ? `Listening: "${interimTranscript}"`
            : 'Say e.g. "Chest 42, Waist 36, Sleeve 25"'
          : isSupported
            ? 'Tap to speak measurements while holding tape'
            : 'Voice not supported on this browser (use the fields below)';

  const titleText = aiProcessing
    ? 'AI Voice Processing'
    : isAiMode
      ? isListening
        ? 'AI Voice Recording'
        : 'AI Voice Capture'
      : isListening
        ? 'Listening for Measurements'
        : 'Speak Measurements';

  const badgeText = aiProcessing
    ? 'Extracting...'
    : isAiMode
      ? isListening
        ? `Stop & Fill · ${formatTimer(aiElapsedSeconds)}`
        : quotaPillText || 'AI Ready'
      : isListening
        ? 'Listening'
        : 'Free · Live';

  return (
    <div className={styles.hudWrap}>
      {showModeToggle && (
        <div className={styles.modeRow}>
          <div className={styles.modeToggle} role="tablist" aria-label="Voice capture mode">
            <button
              type="button"
              role="tab"
              aria-selected={voiceMode === 'ai'}
              disabled={isListening || aiProcessing || quotaDepleted}
              className={`${styles.modeBtn} ${voiceMode === 'ai' ? styles.modeBtnActive : ''}`}
              onClick={() => onVoiceModeChange?.('ai')}
            >
              <Symbol name="auto_awesome" size={13} />
              <span>AI Voice</span>
              {aiQuota && (
                <span className={styles.modeCount} title={`${aiQuota.dailyRemaining} of ${aiQuota.dailyLimit} AI Voice captures left today`}>
                  {aiQuota.dailyRemaining}/{aiQuota.dailyLimit}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={voiceMode === 'standard'}
              disabled={isListening || aiProcessing}
              className={`${styles.modeBtn} ${voiceMode === 'standard' ? styles.modeBtnActive : ''}`}
              onClick={() => onVoiceModeChange?.('standard')}
            >
              <Symbol name="mic" size={13} />
              <span>Standard Mic</span>
            </button>
          </div>

          {aiLowConfidenceCount > 0 && (
            <span className={styles.verifyHint} role="status">
              <Symbol name="warning" size={13} />
              <span>Verify {aiLowConfidenceCount} amber {aiLowConfidenceCount === 1 ? 'field' : 'fields'}</span>
            </span>
          )}
        </div>
      )}

      <div
        className={`${styles.voiceBar} ${isListening ? styles.voiceBarListening : ''} ${aiProcessing ? styles.voiceBarProcessing : ''}`}
        onClick={handleBarToggle}
      >
        <div className={styles.voiceLeft}>
          <button
            type="button"
            className={`${styles.micBtn} ${isListening ? styles.micBtnActive : ''}`}
            disabled={aiProcessing}
            onClick={(e) => {
              e.stopPropagation();
              handleBarToggle();
            }}
            title={
              aiProcessing
                ? 'Processing AI Voice'
                : isListening
                  ? isAiMode
                    ? 'Stop and fill measurements'
                    : 'Stop Listening'
                  : isAiMode
                    ? 'Start AI Voice Capture'
                    : 'Start Speaking Measurements'
            }
            aria-label={
              aiProcessing
                ? 'Processing AI Voice'
                : isListening
                  ? isAiMode
                    ? 'Stop and fill measurements'
                    : 'Stop Listening'
                  : isAiMode
                    ? 'Start AI Voice Capture'
                    : 'Start Speaking Measurements'
            }
          >
            <Symbol
              name={aiProcessing ? 'sync' : isListening ? 'mic' : isAiMode ? 'auto_awesome' : 'mic_none'}
              size={18}
            />
          </button>

          <div className={styles.voiceInfo}>
            <div className={styles.voiceTitleRow}>
              <span className={styles.voiceTitle}>{titleText}</span>
              <span className={`${styles.statusBadge} ${isListening ? styles.statusBadgeLive : ''}`}>
                {badgeText}
              </span>
            </div>
            <span
              className={`${styles.voiceSub} ${
                errorMessage ? styles.errorSub : interimTranscript ? styles.interimSub : ''
              }`}
            >
              {subText}
            </span>
          </div>
        </div>

        <div className={styles.voiceRightActions} onClick={(e) => e.stopPropagation()}>
          {lastCapture && !isAiMode && (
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

      {showModeToggle && isAiMode && aiQuota && !quotaDepleted && (
        <div
          className={`${styles.quotaMeterRow} ${isLowDailyQuota ? styles.quotaMeterRowLow : ''}`}
          aria-label="Daily AI Tape usage"
        >
          <div className={styles.quotaMeterTop}>
            <span className={styles.quotaMeterLabel}>
              AI Tape today: <strong>{aiQuota.dailyRemaining} of {aiQuota.dailyLimit}</strong> left
            </span>
            <span className={styles.quotaMeterMeta}>
              {aiQuota.monthlyLimit !== null
                ? `${aiQuota.monthlyRemaining ?? aiQuota.remaining} of ${aiQuota.monthlyLimit} left this month`
                : 'Resets daily'}
            </span>
          </div>
          <div className={styles.quotaMeterTrack} aria-hidden="true">
            <div
              className={`${styles.quotaMeterFill} ${isLowDailyQuota ? styles.quotaMeterFillLow : ''}`}
              style={{ width: `${dailyPct}%` }}
            />
          </div>
        </div>
      )}

      {showModeToggle && quotaDepleted && aiQuota && (
        <div className={styles.quotaBanner} role="status">
          <span className={styles.quotaBannerText}>
            {aiQuota.blockedReason === 'monthly_limit' && aiQuota.monthlyLimit !== null
              ? `0 of ${aiQuota.monthlyLimit} Smart Captures left this month — using Standard Mic.`
              : `Daily Smart Capture limit (${aiQuota.dailyLimit}/day) reached — using Standard Mic (resets in 24h).`}
          </span>
          {aiQuota.tier === 'free' && (
            <Link href="/settings/billing?from=ai_voice_capture" className={styles.quotaUpgradeLink}>
              Upgrade to Pro
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
