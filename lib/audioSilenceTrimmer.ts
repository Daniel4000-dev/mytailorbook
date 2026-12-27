/**
 * Client-side Audio Silence Trimmer (VAD) for AI Voice Tape.
 *
 * In a 1–3 minute measuring session, 40–60% of the clip is usually silent gaps
 * while the tailor moves the tape between body points. Trimming long dead-air
 * gaps on the device before uploading cuts Gemini audio token processing time
 * roughly in half (and lowers token cost) while preserving 250ms speech padding
 * so word onsets and endings are never clipped.
 */

const TARGET_SAMPLE_RATE = 16000;
const FRAME_MS = 50;
const PAD_FRAMES = 5; // 250ms padding before & after active speech
const MIN_SILENCE_BRIDGE_FRAMES = 7; // Keep natural <350ms pauses between words
const MIN_TRIM_BYTES = 18 * 1024; // Skip clips <~9s (already fast)

export interface PcmTrimResult {
  samples: Float32Array;
  originalSeconds: number;
  trimmedSeconds: number;
  trimmed: boolean;
}

/**
 * Pure PCM silence trimmer (unit-testable without Web Audio APIs).
 * Uses an adaptive noise floor (20th percentile RMS) so busy workshop hum
 * does not defeat trimming and quiet voices are preserved.
 */
export function trimPcmSilence(samples: Float32Array, sampleRate: number): PcmTrimResult {
  const originalSeconds = sampleRate > 0 ? samples.length / sampleRate : 0;
  if (samples.length === 0 || sampleRate <= 0) {
    return { samples, originalSeconds: 0, trimmedSeconds: 0, trimmed: false };
  }

  const frameSize = Math.max(1, Math.round((sampleRate * FRAME_MS) / 1000));
  const frameCount = Math.ceil(samples.length / frameSize);
  if (frameCount < 20) {
    return { samples, originalSeconds, trimmedSeconds: originalSeconds, trimmed: false };
  }

  const rmsValues = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    const start = f * frameSize;
    const end = Math.min(samples.length, start + frameSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = samples[i];
      sumSq += s * s;
    }
    rmsValues[f] = Math.sqrt(sumSq / Math.max(1, end - start));
  }

  // Adaptive noise floor from the quietest 20% of frames
  const sortedRms = Array.from(rmsValues).sort((a, b) => a - b);
  const noiseFloor = sortedRms[Math.floor(sortedRms.length * 0.2)] || 0;
  const peakRms = sortedRms[sortedRms.length - 1] || 0;

  // If the entire clip is near-silent, return untouched so caller's empty-speech handler runs cleanly
  if (peakRms < 0.008) {
    return { samples, originalSeconds, trimmedSeconds: originalSeconds, trimmed: false };
  }

  const threshold = Math.max(0.012, Math.min(peakRms * 0.35, noiseFloor * 2.2));
  const keep = new Uint8Array(frameCount);

  for (let f = 0; f < frameCount; f++) {
    if (rmsValues[f] >= threshold) {
      const from = Math.max(0, f - PAD_FRAMES);
      const to = Math.min(frameCount - 1, f + PAD_FRAMES);
      for (let k = from; k <= to; k++) keep[k] = 1;
    }
  }

  // Bridge brief natural pauses between words
  let i = 0;
  while (i < frameCount) {
    if (keep[i] === 0) {
      const gapStart = i;
      while (i < frameCount && keep[i] === 0) i++;
      const gapLen = i - gapStart;
      if (gapStart > 0 && i < frameCount && gapLen <= MIN_SILENCE_BRIDGE_FRAMES) {
        for (let k = gapStart; k < i; k++) keep[k] = 1;
      }
    } else {
      i++;
    }
  }

  let keptSamples = 0;
  for (let f = 0; f < frameCount; f++) {
    if (keep[f] === 1) {
      const start = f * frameSize;
      keptSamples += Math.min(samples.length, start + frameSize) - start;
    }
  }

  // Require at least 0.5s of speech and at least 25% reduction to bother re-encoding
  const trimmedSeconds = keptSamples / sampleRate;
  if (trimmedSeconds < 0.5 || trimmedSeconds > originalSeconds * 0.75) {
    return { samples, originalSeconds, trimmedSeconds: originalSeconds, trimmed: false };
  }

  const out = new Float32Array(keptSamples);
  let offset = 0;
  for (let f = 0; f < frameCount; f++) {
    if (keep[f] === 1) {
      const start = f * frameSize;
      const end = Math.min(samples.length, start + frameSize);
      out.set(samples.subarray(start, end), offset);
      offset += end - start;
    }
  }

  return { samples: out, originalSeconds, trimmedSeconds, trimmed: true };
}

function downsampleMono(audioBuffer: AudioBuffer, targetRate: number): { samples: Float32Array; sampleRate: number } {
  const numChannels = audioBuffer.numberOfChannels;
  const srcRate = audioBuffer.sampleRate;
  const srcLen = audioBuffer.length;

  // Mix down to mono
  const mono = new Float32Array(srcLen);
  for (let ch = 0; ch < numChannels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < srcLen; i++) {
      mono[i] += data[i] / numChannels;
    }
  }

  if (srcRate <= targetRate) {
    return { samples: mono, sampleRate: srcRate };
  }

  const ratio = srcRate / targetRate;
  const outLen = Math.max(1, Math.floor(srcLen / ratio));
  const downsampled = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(srcLen, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += mono[j];
    downsampled[i] = sum / Math.max(1, end - start);
  }
  return { samples: downsampled, sampleRate: targetRate };
}

export function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const dataLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // 16-bit
  writeStr(36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export interface AudioTrimOutput {
  blob: Blob;
  mimeType: string;
  trimmed: boolean;
  originalSeconds?: number;
  trimmedSeconds?: number;
}

/**
 * Trims long silent pauses from a recorded audio Blob on-device before upload.
 * Always falls back safely to the original Blob if Web Audio is unavailable,
 * decoding fails, or the clip is already short/dense.
 */
export async function trimAudioSilence(
  blob: Blob,
  fallbackMimeType: string
): Promise<AudioTrimOutput> {
  const origMime = blob.type || fallbackMimeType || 'audio/webm';
  if (typeof window === 'undefined' || blob.size < MIN_TRIM_BYTES) {
    return { blob, mimeType: origMime, trimmed: false };
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return { blob, mimeType: origMime, trimmed: false };
  }

  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtx();
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const { samples, sampleRate } = downsampleMono(decoded, TARGET_SAMPLE_RATE);
    const result = trimPcmSilence(samples, sampleRate);

    if (!result.trimmed) {
      return {
        blob,
        mimeType: origMime,
        trimmed: false,
        originalSeconds: result.originalSeconds,
        trimmedSeconds: result.trimmedSeconds,
      };
    }

    const wavBlob = encodeMonoWav(result.samples, sampleRate);
    // Guard mobile data: never send a WAV much larger than the compressed original
    if (wavBlob.size > Math.max(blob.size * 2.5, 450 * 1024)) {
      return {
        blob,
        mimeType: origMime,
        trimmed: false,
        originalSeconds: result.originalSeconds,
        trimmedSeconds: result.trimmedSeconds,
      };
    }

    return {
      blob: wavBlob,
      mimeType: 'audio/wav',
      trimmed: true,
      originalSeconds: result.originalSeconds,
      trimmedSeconds: result.trimmedSeconds,
    };
  } catch {
    return { blob, mimeType: origMime, trimmed: false };
  } finally {
    if (ctx) {
      try {
        await ctx.close();
      } catch {
        // ignore close errors
      }
    }
  }
}
