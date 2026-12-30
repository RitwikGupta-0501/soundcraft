import { AudioDNA, MirBackend } from '../types';
import { DSPResult, runDSPAnalysis } from './dspCore';
import type { EssentiaFeatures } from './essentiaWorker';

let dspWorkerInstance: Worker | null = null;
let dspWorkerSeq = 0;

let essentiaWorkerInstance: Worker | null = null;
let essentiaWorkerSeq = 0;

function getDSPWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!dspWorkerInstance) {
    try {
      dspWorkerInstance = new Worker(new URL('./analyzerWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      return null;
    }
  }
  return dspWorkerInstance;
}

function getEssentiaWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!essentiaWorkerInstance) {
    try {
      essentiaWorkerInstance = new Worker(new URL('./essentiaWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      return null;
    }
  }
  return essentiaWorkerInstance;
}

function downsampleMono(
  buffer: AudioBuffer,
  maxSamples = 22050 * 45
): { samples: Float32Array; sampleRate: number } {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const total = ch0.length;
  const stride = Math.max(1, Math.floor(total / maxSamples));
  const outLen = Math.ceil(total / stride);
  const out = new Float32Array(outLen);
  for (let i = 0, o = 0; i < total; i += stride, o++) {
    out[o] = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
  }
  return {
    samples: out,
    sampleRate: buffer.sampleRate / stride,
  };
}

async function computeDSP(
  buffer: AudioBuffer
): Promise<{ dsp: DSPResult; samples: Float32Array; sampleRate: number }> {
  const { samples, sampleRate } = downsampleMono(buffer);
  const worker = getDSPWorker();
  if (!worker) {
    return {
      dsp: runDSPAnalysis({ samples, sampleRate, duration: buffer.duration }),
      samples,
      sampleRate,
    };
  }
  const dsp = await new Promise<DSPResult>((resolve) => {
    const id = ++dspWorkerSeq;
    const onMessage = (event: MessageEvent<{ id: number; result?: DSPResult; error?: string }>) => {
      if (event.data.id !== id) return;
      worker.removeEventListener('message', onMessage);
      resolve(event.data.result ?? runDSPAnalysis({ samples, sampleRate, duration: buffer.duration }));
    };
    worker.addEventListener('message', onMessage);
    worker.postMessage({ id, payload: { samples, sampleRate, duration: buffer.duration } });
  });
  return { dsp, samples, sampleRate };
}

async function computeEssentia(samples: Float32Array, sampleRate: number): Promise<EssentiaFeatures> {
  const worker = getEssentiaWorker();
  if (!worker) return { fallback: true };

  const cap = Math.min(samples.length, Math.floor(sampleRate * 30));
  const slice = samples.length > cap ? samples.slice(0, cap) : samples;

  return new Promise<EssentiaFeatures>((resolve) => {
    const id = ++essentiaWorkerSeq;
    const timer = window.setTimeout(() => {
      worker.removeEventListener('message', onMessage);
      resolve({ fallback: true });
    }, 8000);

    const onMessage = (event: MessageEvent<{ id: number; features?: EssentiaFeatures }>) => {
      if (event.data.id !== id) return;
      window.clearTimeout(timer);
      worker.removeEventListener('message', onMessage);
      resolve(event.data.features ?? { fallback: true });
    };

    worker.addEventListener('message', onMessage);
    worker.postMessage({ id, samples: slice, sampleRate });
  });
}

function classifyMood(valence: number, arousal: number): string {
  if (arousal >= 0.58 && valence >= 0.52) return 'Euphoric & Driving';
  if (arousal >= 0.58 && valence < 0.52) return 'Tempestuous & Intense';
  if (arousal < 0.58 && valence >= 0.52) return 'Sunlit & Serene';
  return 'Misty & Melancholic';
}

function inferTags(dsp: DSPResult, bpm: number, mode: 'major' | 'minor', danceability: number): string[] {
  const tags: string[] = [];
  if (bpm >= 132) tags.push('High-Tempo');
  else if (bpm >= 105) tags.push('Mid-Groove');
  else tags.push('Downtempo');

  if (dsp.bass > 0.62 && dsp.grit > 0.42) tags.push('Bass-Heavy');
  if (dsp.brightness > 0.58) tags.push('Bright-Timbre');
  if (dsp.brightness < 0.36) tags.push('Warm-LoFi');
  if (dsp.grit > 0.52) tags.push('Percussive');
  if (danceability > 0.58) tags.push('Danceable');
  tags.push(mode === 'major' ? 'Major-Tone' : 'Minor-Tone');
  return tags.slice(0, 5);
}

/**
 * Unified song analyzer: runs pure DSP Worker (FFT + timeline graph) and
 * Essentia.js WASM MIR in parallel, returning balanced AudioDNA for Stage 1.
 */
export async function analyzeSong(
  buffer: AudioBuffer,
  trackTitle: string,
  artist: string
): Promise<AudioDNA> {
  const t0 = performance.now();
  const { dsp, samples, sampleRate } = await computeDSP(buffer);
  const ess = await computeEssentia(samples, sampleRate);
  const mirBackend: MirBackend = ess.fallback ? 'dsp-fallback' : 'essentia-wasm';

  const bpm = ess.bpm ?? dsp.bpm;
  const key = ess.key ?? dsp.key;
  const mode = ess.mode ?? dsp.mode;
  const danceability = ess.danceability ?? dsp.danceability;

  // Symmetrical mode adjustment around pure dsp.valence (no upward bias!)
  const valence = Math.min(
    1,
    Math.max(0, dsp.valence + (mode === 'major' ? 0.06 : -0.06))
  );
  const arousal = Math.min(
    1,
    Math.max(0, dsp.arousal * 0.88 + ((bpm - 70) / 110) * 0.12)
  );

  return {
    trackTitle,
    artist,
    duration: buffer.duration,
    seed: dsp.seed,
    mirBackend,
    bpm,
    energy: dsp.energy,
    valence,
    arousal,
    brightness: dsp.brightness,
    grit: dsp.grit,
    danceability,
    bass: dsp.bass,
    mid: dsp.mid,
    treble: dsp.treble,
    key,
    mode,
    tags: inferTags(dsp, bpm, mode, danceability),
    mood: classifyMood(valence, arousal),
    timeline: dsp.timeline,
    peaks: dsp.peaks,
    analysisMs: Math.round(performance.now() - t0),
  };
}
