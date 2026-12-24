'use client';

import { useRef, useState, useMemo, useEffect } from 'react';
import Symbol from '@/components/ui/Symbol/Symbol';
import MeasureGuide from '@/components/orders/MeasureGuide/MeasureGuide';
import VoiceTapeHUD from '@/components/orders/VoiceTapeHUD/VoiceTapeHUD';
import { useVoiceTape } from '@/hooks/useVoiceTape';
import { useAiVoiceTape, type VoiceCaptureMode } from '@/hooks/useAiVoiceTape';
import { useOptionalData } from '@/contexts/DataContext';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import type { StyleMeasureSpec } from '@/lib/constants';
import type { Measurements } from '@/lib/types';
import styles from './StyleMeasureForm.module.css';

export interface MeasureImportSource {
  label: string;
  icon: string;
  measurements: Measurements;
  onImported?: () => void;
}

interface StyleMeasureFormProps {
  spec: StyleMeasureSpec;
  values: Record<string, string>;
  onChange: (key: string, val: string) => void;
  importSources?: MeasureImportSource[];
  activeKey?: string | null;
  onActiveKeyChange?: (key: string) => void;
  /** Keys pre-filled from the customer's body profile — rendered read-only
   *  until the tailor unchecks that field's lock, so an auto-filled body
   *  number can't be silently overwritten mid-fitting. */
  lockedKeys?: Set<string>;
  onToggleLock?: (key: string) => void;
  /** Points this style's spec doesn't already cover, picked from the
   *  customer's full body-measurement catalog rather than freely typed —
   *  keeps keys canonical so a body-profile value can be imported by key,
   *  not just by guessing a matching label. Omit (or empty) to hide the
   *  affordance — the customer profile's per-style editor doesn't offer this. */
  addableFields?: { key: string; label: string; hasBodyValue: boolean }[];
  onAddField?: (field: { key: string; label: string }) => void;
  /** Optional override for workshop ID (falls back to active DataContext shop). */
  shopId?: string;
}

/** Guide + import shortcuts + per-point input cards for one garment style's
 *  measurements — shared by the order wizard's measure step and the customer
 *  profile's per-style measurement editor so both stay in sync. */
export default function StyleMeasureForm({
  spec,
  values,
  onChange,
  importSources = [],
  activeKey,
  onActiveKeyChange,
  lockedKeys,
  onToggleLock,
  addableFields = [],
  onAddField,
  shopId: shopIdProp,
}: StyleMeasureFormProps) {
  const dataCtx = useOptionalData();
  const resolvedShopId = shopIdProp || dataCtx?.currentShop?.id || null;
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [voiceMode, setVoiceMode] = useState<VoiceCaptureMode>(resolvedShopId ? 'ai' : 'standard');

  const allowedKeys = useMemo(() => spec.points.map((p) => p.key), [spec.points]);
  const keyLabels = useMemo(() => Object.fromEntries(spec.points.map((p) => [p.key, p.label])), [spec.points]);

  const {
    isListening,
    isSupported,
    interimTranscript,
    errorMessage: stdVoiceError,
    toggleListening,
    stopListening,
    lastCapture,
    undoLastCapture,
  } = useVoiceTape({
    allowedKeys,
    keyLabels,
    onPointCaptured: (key, val) => {
      onChange(key, val);
      onActiveKeyChange?.(key);
      inputRefs.current[key]?.focus();
    },
  });

  const aiVoice = useAiVoiceTape({
    shopId: resolvedShopId,
    allowedKeys,
    keyLabels,
    onLivePreviewPoint: (key, val) => {
      if (!lockedKeys?.has(key)) {
        onChange(key, val);
      }
    },
    onBatchCaptured: (result) => {
      const entries = Object.entries(result.measurements);
      for (const [key, num] of entries) {
        if (!lockedKeys?.has(key)) {
          onChange(key, String(num));
        }
      }
      const firstKey = entries[0]?.[0];
      if (firstKey) {
        onActiveKeyChange?.(firstKey);
      }
    },
    onQuotaDepleted: () => {
      setVoiceMode('standard');
    },
  });

  // Auto-fallback to Standard Mic when AI quota hits 0 or MediaRecorder is unavailable
  useEffect(() => {
    if (!resolvedShopId || !aiVoice.isSupported || (aiVoice.quota && !aiVoice.quota.canCapture)) {
      setVoiceMode('standard');
    }
  }, [resolvedShopId, aiVoice.isSupported, aiVoice.quota]);

  const aiEnabled = Boolean(resolvedShopId && aiVoice.isSupported);
  const isAiActive = aiEnabled && voiceMode === 'ai';

  const handleModeChange = (nextMode: VoiceCaptureMode) => {
    if (nextMode === voiceMode) return;
    if (isListening) stopListening();
    if (aiVoice.isRecording) aiVoice.stopRecording();
    setVoiceMode(nextMode);
  };

  const activePointObj = useMemo(() => {
    if (!activeKey) return null;
    const pt = spec.points.find((p) => p.key === activeKey);
    return pt ? { key: pt.key, label: pt.label, value: values[pt.key] || '' } : null;
  }, [activeKey, spec.points, values]);

  const handleNudge = (delta: number) => {
    if (!activeKey) return;
    const currentNum = parseFloat(values[activeKey] || '0') || 0;
    const nextNum = Math.max(0, currentNum + delta);
    onChange(activeKey, String(nextNum % 1 === 0 ? nextNum : Number(nextNum.toFixed(2))));
  };

  const handleNext = () => {
    if (!activeKey) return;
    const idx = spec.points.findIndex((p) => p.key === activeKey);
    const nextPt = spec.points[idx + 1];
    if (nextPt) {
      onActiveKeyChange?.(nextPt.key);
      inputRefs.current[nextPt.key]?.focus();
    }
  };

  const pickField = (field: { key: string; label: string }) => {
    onAddField?.(field);
    setPickerOpen(false);
  };

  const importValues = (source: MeasureImportSource) => {
    Object.entries(source.measurements).forEach(([key, val]) => {
      if (val !== undefined && val !== null && key !== 'notes') onChange(key, String(val));
    });
    source.onImported?.();
  };

  return (
    <div className={styles.wrap}>
      <VoiceTapeHUD
        isListening={isAiActive ? aiVoice.isRecording : isListening}
        onToggleListening={isAiActive ? aiVoice.toggleRecording : toggleListening}
        lastCapture={lastCapture}
        onUndoLastCapture={undoLastCapture}
        activePoint={activePointObj}
        onNudgeActive={handleNudge}
        onNextActive={handleNext}
        isSupported={isAiActive ? aiVoice.isSupported : isSupported}
        interimTranscript={isAiActive ? undefined : interimTranscript}
        errorMessage={isAiActive ? aiVoice.errorMessage : stdVoiceError}
        voiceMode={isAiActive ? 'ai' : 'standard'}
        onVoiceModeChange={aiEnabled ? handleModeChange : undefined}
        aiSupported={aiEnabled}
        aiProcessing={aiVoice.isProcessing}
        aiElapsedSeconds={aiVoice.elapsedSeconds}
        aiMaxSeconds={aiVoice.maxSeconds}
        aiLivePreviewCount={aiVoice.livePreviewCount}
        aiQuota={aiVoice.quota}
        aiLowConfidenceCount={aiVoice.lowConfidenceKeys.length}
      />

      {FEATURE_FLAGS.measureGuideDiagram && spec.hasDiagram !== false && (
        <MeasureGuide
          spec={spec}
          activeKey={activeKey}
          filledKeys={Object.keys(values).filter((k) => values[k])}
          onPointTap={(key) => {
            onActiveKeyChange?.(key);
            inputRefs.current[key]?.focus();
          }}
        />
      )}

      {importSources.length > 0 && (
        <div className={styles.importRow}>
          {importSources.map((src) => (
            <button
              key={src.label}
              type="button"
              className={styles.importBtn}
              onClick={() => importValues(src)}
            >
              <Symbol name={src.icon} size={18} />
              {src.label}
            </button>
          ))}
        </div>
      )}

      <div className={styles.measureList}>
        {spec.points.map((p, i) => {
          const isLocked = lockedKeys?.has(p.key) ?? false;
          const isLowConfidence = aiVoice.lowConfidenceKeys.includes(p.key);
          return (
            <div key={p.key} className={`${styles.measureCard} ${activeKey === p.key ? styles.measureCardActive : ''} ${isLocked ? styles.measureCardLocked : ''} ${isLowConfidence ? styles.measureCardAmber : ''}`}>
              <div className={styles.measureInfo}>
                <label className={styles.measureLabel} htmlFor={`m-${p.key}`}>
                  <span className={styles.measureIndex}>{i + 1}</span> {p.label}
                  {isLowConfidence && <span className={styles.verifyTag}>Verify</span>}
                </label>
                {p.hint && <span className={styles.measureHint}>{p.hint}</span>}
              </div>
              <div className={styles.measureInputWrap}>
                <input
                  id={`m-${p.key}`}
                  ref={(el) => { inputRefs.current[p.key] = el; }}
                  className={styles.measureInput}
                  type="text"
                  inputMode="decimal"
                  enterKeyHint={i < spec.points.length - 1 ? 'next' : 'done'}
                  placeholder="0.0"
                  value={values[p.key] || ''}
                  readOnly={isLocked}
                  onFocus={() => onActiveKeyChange?.(p.key)}
                  onChange={(e) => {
                    onChange(p.key, e.target.value);
                    if (isLowConfidence) aiVoice.clearLowConfidenceKey(p.key);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const nextPoint = spec.points[i + 1];
                      if (nextPoint && inputRefs.current[nextPoint.key]) {
                        inputRefs.current[nextPoint.key]?.focus();
                      } else {
                        inputRefs.current[p.key]?.blur();
                      }
                    }
                  }}
                />
                {isLocked && onToggleLock ? (
                  <label className={styles.lockToggle} title="From body profile — uncheck to edit">
                    <input type="checkbox" checked={isLocked} onChange={() => onToggleLock(p.key)} />
                    <Symbol name="lock" size={16} />
                  </label>
                ) : (
                  <span className={styles.unitTag}>IN</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {onAddField && addableFields.length > 0 && (
        pickerOpen ? (
          <div className={styles.addFieldPicker}>
            <div className={styles.addFieldPickerHeader}>
              <span>Add a measurement</span>
              <button type="button" className={styles.addFieldCancel} onClick={() => setPickerOpen(false)} aria-label="Close">
                <Symbol name="close" size={18} />
              </button>
            </div>
            <div className={styles.addFieldList}>
              {addableFields.map((f) => (
                <button key={f.key} type="button" className={styles.addFieldOption} onClick={() => pickField(f)}>
                  <span>{f.label}</span>
                  {f.hasBodyValue && (
                    <span className={styles.addFieldRecorded}>
                      <Symbol name="check_circle" size={14} />
                      Already recorded
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <button type="button" className={styles.addFieldBtn} onClick={() => setPickerOpen(true)}>
            <Symbol name="add" size={18} />
            Add a measurement
          </button>
        )
      )}
    </div>
  );
}
