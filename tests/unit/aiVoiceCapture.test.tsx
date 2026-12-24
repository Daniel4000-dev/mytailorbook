// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

vi.mock('server-only', () => ({}));

const mockGetSmartCaptureQuotaAction = vi.fn();
const mockExtractVoiceMeasurementsAction = vi.fn();

vi.mock('@/app/actions/notebookImport', () => ({
  getSmartCaptureQuotaAction: (...args: unknown[]) => mockGetSmartCaptureQuotaAction(...args),
  extractVoiceMeasurementsAction: (...args: unknown[]) => mockExtractVoiceMeasurementsAction(...args),
}));

vi.mock('@/contexts/DataContext', () => ({
  useOptionalData: () => ({
    currentShop: { id: 'shop-voice-1', name: 'Victoria Island Bespoke' },
  }),
}));

import { getSmartCaptureTierLimits } from '@/lib/subscription';
import { normalizeVoiceExtractionPayload } from '@/lib/ai/notebookExtractor';
import { trimPcmSilence, encodeMonoWav } from '@/lib/audioSilenceTrimmer';
import { resetAiVoiceJobStoreForTests } from '@/hooks/useAiVoiceTape';
import StyleMeasureForm from '@/components/orders/StyleMeasureForm/StyleMeasureForm';
import type { StyleMeasureSpec } from '@/lib/constants';

const KAFTAN_SPEC: StyleMeasureSpec = {
  id: 'kaftan',
  label: 'Kaftan / Senator',
  hasDiagram: false,
  points: [
    { key: 'chest', label: 'Chest', hint: 'Around fullest chest', gx: 50, gy: 30 },
    { key: 'waist', label: 'Waist', hint: 'Around natural waist', gx: 50, gy: 48 },
    { key: 'thigh', label: 'Thigh / Lap', hint: 'Around fullest thigh', gx: 44, gy: 66 },
    { key: 'sleeveLength', label: 'Sleeve Length', hint: 'Shoulder to wrist', gx: 22, gy: 42 },
  ],
};

describe('Smart Captures Tier Quotas & 1-Call Gemini AI Voice Capture', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAiVoiceJobStoreForTests();
    // Simulate MediaRecorder + getUserMedia support in happy-dom
    (globalThis as unknown as Record<string, unknown>).MediaRecorder = class MockMediaRecorder {
      static isTypeSupported = () => true;
      mimeType = 'audio/webm';
      state = 'inactive';
      ondataavailable: ((ev: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob([new Uint8Array(512)], { type: 'audio/webm' }) });
        this.onstop?.();
      }
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: vi.fn() }],
        }),
      },
    });
  });

  afterEach(() => {
    cleanup();
    resetAiVoiceJobStoreForTests();
  });

  it('Tier Quota Matrix & Voice Normalizer: enforces Free 8/mo (max 4/day), Pro 20/day, Business 40/day and parses spoken Nigerian tailoring terms', () => {
    expect(getSmartCaptureTierLimits('free')).toEqual({
      tier: 'free',
      dailyLimit: 4,
      monthlyLimit: 8,
    });
    expect(getSmartCaptureTierLimits('pro')).toEqual({
      tier: 'pro',
      dailyLimit: 20,
      monthlyLimit: null,
    });
    expect(getSmartCaptureTierLimits('business')).toEqual({
      tier: 'business',
      dailyLimit: 40,
      monthlyLimit: null,
    });

    const parsed = normalizeVoiceExtractionPayload(
      JSON.stringify({
        transcript: 'Chest 42, waist 37, lap 24 and half, hand 25',
        measurements: {
          chest: 42,
          waist: '37',
          lap: '24½',
          hand: '25',
          unknownMetric: '12',
        },
        notes: 'Keep cuff slightly loose',
        lowConfidenceFields: ['waist'],
      }),
      ['chest', 'waist', 'thigh', 'sleeveLength']
    );

    expect(parsed.measurements).toEqual({
      chest: 42,
      waist: 37,
      thigh: 24.5,
      sleeveLength: 25,
    });
    expect(parsed.lowConfidenceFields).toEqual(['waist']);
    expect(parsed.notes).toContain('Keep cuff slightly loose');
    expect(parsed.notes).toContain('unknownMetric: 12');
  });

  it('State 1 (Rich Data): defaults to AI Voice when Smart Captures remain, populates all fields on Stop, and highlights amber low-confidence values', async () => {
    mockGetSmartCaptureQuotaAction.mockResolvedValue({
      success: true,
      quota: {
        tier: 'free',
        dailyUsed: 0,
        dailyLimit: 4,
        dailyRemaining: 4,
        monthlyUsed: 1,
        monthlyLimit: 8,
        monthlyRemaining: 7,
        remaining: 4,
        canCapture: true,
        blockedReason: null,
      },
    });
    mockExtractVoiceMeasurementsAction.mockResolvedValue({
      success: true,
      measurements: { chest: 42, waist: 37 },
      notes: '',
      lowConfidenceFields: ['waist'],
      transcript: 'Chest 42, waist 37',
      quota: {
        tier: 'free',
        dailyUsed: 1,
        dailyLimit: 4,
        dailyRemaining: 3,
        monthlyUsed: 2,
        monthlyLimit: 8,
        monthlyRemaining: 6,
        remaining: 3,
        canCapture: true,
        blockedReason: null,
      },
    });

    const onChange = vi.fn();
    render(
      <StyleMeasureForm
        spec={KAFTAN_SPEC}
        values={{ chest: '', waist: '', thigh: '', sleeveLength: '' }}
        onChange={onChange}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('AI Voice Capture')).toBeDefined();
      expect(screen.getByText(/4\/4 left today/i)).toBeDefined();
      expect(screen.getByText(/7 of 8 left this month/i)).toBeDefined();
    });

    // Tap to start recording, then tap to stop & fill
    const micBtn = screen.getByRole('button', { name: /Start AI Voice Capture/i });
    fireEvent.click(micBtn);

    await waitFor(() => {
      expect(screen.getByText('AI Voice Recording')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /Stop and fill measurements/i }));

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('chest', '42');
      expect(onChange).toHaveBeenCalledWith('waist', '37');
      expect(screen.getByText(/Verify 1 amber field/i)).toBeDefined();
    });

    // User can 1-tap toggle to Standard Mic anytime
    fireEvent.click(screen.getByRole('tab', { name: /Standard Mic/i }));
    expect(screen.getByText('Speak Measurements')).toBeDefined();
  });

  it('State 2 (Sparse Data / Pro Tier): displays daily remaining quota for Pro workshop with empty fields', async () => {
    mockGetSmartCaptureQuotaAction.mockResolvedValue({
      success: true,
      quota: {
        tier: 'pro',
        dailyUsed: 3,
        dailyLimit: 20,
        dailyRemaining: 17,
        monthlyUsed: 3,
        monthlyLimit: null,
        monthlyRemaining: null,
        remaining: 17,
        canCapture: true,
        blockedReason: null,
      },
    });

    render(
      <StyleMeasureForm
        spec={KAFTAN_SPEC}
        values={{}}
        onChange={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/17\/20 left today/i)).toBeDefined();
      expect(screen.getByText(/Resets daily/i)).toBeDefined();
    });
  });

  it('State 3 (Edge-Case / Quota Depleted): auto-falls back to Standard Mic and displays Upgrade to Pro prompt', async () => {
    mockGetSmartCaptureQuotaAction.mockResolvedValue({
      success: true,
      quota: {
        tier: 'free',
        dailyUsed: 4,
        dailyLimit: 4,
        dailyRemaining: 0,
        monthlyUsed: 8,
        monthlyLimit: 8,
        monthlyRemaining: 0,
        remaining: 0,
        canCapture: false,
        blockedReason: 'monthly_limit',
      },
    });

    render(
      <StyleMeasureForm
        spec={KAFTAN_SPEC}
        values={{}}
        onChange={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Speak Measurements')).toBeDefined();
      expect(screen.getByText(/0 of 8 Smart Captures left this month — using Standard Mic/i)).toBeDefined();
      expect(screen.getByRole('link', { name: /Upgrade to Pro/i })).toBeDefined();
    });
  });

  it('Persistence Across Page Navigation: continues AI extraction after unmount and delivers measurements on return', async () => {
    mockGetSmartCaptureQuotaAction.mockResolvedValue({
      success: true,
      quota: {
        tier: 'pro',
        dailyUsed: 1,
        dailyLimit: 20,
        dailyRemaining: 19,
        monthlyUsed: 1,
        monthlyLimit: null,
        monthlyRemaining: null,
        remaining: 19,
        canCapture: true,
        blockedReason: null,
      },
    });

    let resolveExtraction!: (val: unknown) => void;
    mockExtractVoiceMeasurementsAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveExtraction = resolve;
        })
    );

    const onChangeBeforeLeave = vi.fn();
    const { unmount } = render(
      <StyleMeasureForm
        spec={KAFTAN_SPEC}
        values={{ chest: '', waist: '', thigh: '', sleeveLength: '' }}
        onChange={onChangeBeforeLeave}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('AI Voice Capture')).toBeDefined();
    });

    // Start recording and tap Stop & Fill (extraction now in-flight)
    fireEvent.click(screen.getByRole('button', { name: /Start AI Voice Capture/i }));
    await waitFor(() => {
      expect(screen.getByText('AI Voice Recording')).toBeDefined();
    });
    fireEvent.click(screen.getByRole('button', { name: /Stop and fill measurements/i }));

    await waitFor(() => {
      expect(screen.getByText('AI Voice Processing')).toBeDefined();
    });

    // User leaves the page while extraction is still running
    unmount();

    // Server finishes extraction while user is on another page
    resolveExtraction({
      success: true,
      measurements: { chest: 44, waist: 38 },
      notes: 'Relaxed fit',
      lowConfidenceFields: ['waist'],
      transcript: 'Chest 44, waist 38',
      quota: {
        tier: 'pro',
        dailyUsed: 2,
        dailyLimit: 20,
        dailyRemaining: 18,
        monthlyUsed: 2,
        monthlyLimit: null,
        monthlyRemaining: null,
        remaining: 18,
        canCapture: true,
        blockedReason: null,
      },
    });
    await Promise.resolve();
    await Promise.resolve();

    // User navigates back — form remounts and immediately receives extracted measurements
    const onChangeAfterReturn = vi.fn();
    render(
      <StyleMeasureForm
        spec={KAFTAN_SPEC}
        values={{ chest: '', waist: '', thigh: '', sleeveLength: '' }}
        onChange={onChangeAfterReturn}
      />
    );

    await waitFor(() => {
      expect(onChangeAfterReturn).toHaveBeenCalledWith('chest', '44');
      expect(onChangeAfterReturn).toHaveBeenCalledWith('waist', '38');
      expect(screen.getByText(/Verify 1 amber field/i)).toBeDefined();
    });
  });

  it('Silence Trimming & Hybrid Live Preview: trims long silent gaps from PCM audio and fills fields live while AI Voice records', async () => {
    // 1. Verify PCM silence trimmer shrinks a 20s recording with 4s of speech + 16s silence
    const sampleRate = 16000;
    const totalSamples = sampleRate * 20;
    const pcm = new Float32Array(totalSamples);
    // Insert 2s of speech at t=2..4s and 2s of speech at t=14..16s
    for (let i = sampleRate * 2; i < sampleRate * 4; i++) {
      pcm[i] = 0.25 * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
    }
    for (let i = sampleRate * 14; i < sampleRate * 16; i++) {
      pcm[i] = 0.25 * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
    }

    const trimmed = trimPcmSilence(pcm, sampleRate);
    expect(trimmed.trimmed).toBe(true);
    expect(trimmed.originalSeconds).toBeCloseTo(20, 1);
    expect(trimmed.trimmedSeconds).toBeLessThan(7);
    expect(trimmed.trimmedSeconds).toBeGreaterThan(3.5);

    const wavBlob = encodeMonoWav(trimmed.samples, sampleRate);
    expect(wavBlob.type).toBe('audio/wav');
    expect(wavBlob.size).toBe(44 + trimmed.samples.length * 2);

    // All-silent clip should return trimmed: false safely
    const silentRes = trimPcmSilence(new Float32Array(sampleRate * 5), sampleRate);
    expect(silentRes.trimmed).toBe(false);

    // 2. Verify Hybrid Live Preview fills fields immediately while AI Voice records, then Gemini polishes on Stop
    let activeRecInstance: {
      onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
      stop: () => void;
    } | null = null;

    (window as unknown as Record<string, unknown>).SpeechRecognition = class MockSpeechRecognition {
      continuous = false;
      interimResults = false;
      lang = '';
      onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        activeRecInstance = this;
      }
      stop() {}
      abort() {}
    };

    mockGetSmartCaptureQuotaAction.mockResolvedValue({
      success: true,
      quota: {
        tier: 'pro',
        dailyUsed: 0,
        dailyLimit: 20,
        dailyRemaining: 20,
        monthlyUsed: 0,
        monthlyLimit: null,
        monthlyRemaining: null,
        remaining: 20,
        canCapture: true,
        blockedReason: null,
      },
    });
    mockExtractVoiceMeasurementsAction.mockResolvedValue({
      success: true,
      measurements: { chest: 42.5, waist: 36 },
      notes: '',
      lowConfidenceFields: [],
      transcript: 'Chest 42.5, waist 36',
    });

    const onChange = vi.fn();
    render(
      <StyleMeasureForm
        spec={KAFTAN_SPEC}
        values={{ chest: '', waist: '', thigh: '', sleeveLength: '' }}
        onChange={onChange}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('AI Voice Capture')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /Start AI Voice Capture/i }));
    await waitFor(() => {
      expect(screen.getByText('AI Voice Recording')).toBeDefined();
      expect(activeRecInstance).not.toBeNull();
    });

    // Simulate live speech mid-recording (before tapping Stop!)
    activeRecInstance?.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript: 'Chest 42' } }],
    });

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('chest', '42');
      expect(screen.getByText(/Live filled 1 field/i)).toBeDefined();
    });

    // Tap Stop & Fill -> Gemini AI polishes chest to 42.5 and adds waist 36
    fireEvent.click(screen.getByRole('button', { name: /Stop and fill measurements/i }));
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('chest', '42.5');
      expect(onChange).toHaveBeenCalledWith('waist', '36');
    });

    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
  });
});

