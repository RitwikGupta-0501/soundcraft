import { BeatFrameVector } from './segmenter';

export interface DSPAnalysisPayload {
  samples: Float32Array;
  sampleRate: number;
  duration: number;
}

export interface DSPResult {
  seed: number;
  /** Folded tempo in [70..160] BPM */
  bpm: number;
  /** Estimated beat timestamps in seconds */
  beats: number[];
  /** 10 Hz loudness curve normalized [0..1] */
  loudnessValues: number[];
  loudnessHz: number;
  /** Global raw feature averages (pre-percentile norm) */
  loudnessDb: number;
  onsetRate: number;
  logCentroid: number;
  flatness: number;
  percussiveShare: number;
  loShare: number;
  hiShare: number;
  /** Key label, mode sign (+1 major / -1 minor), and margin confidence κ ∈ [0..1] */
  key: string;
  mode: 'major' | 'minor';
  K: 1 | -1;
  kappa: number;
  /** Raw valence & arousal estimates [0..1] */
  valence: number;
  arousal: number;
  /** Compact Shazam-style spectrogram constellation fingerprint (encoding/trim resilient) */
  fingerprint: string;
  /** Per-window vectors for structure segmentation */
  segmentFrames: BeatFrameVector[];
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hashSeed(samples: Float32Array, duration: number): number {
  let h = 2166136261 >>> 0;
  const step = Math.max(1, Math.floor(samples.length / 256));
  for (let i = 0; i < samples.length; i += step) {
    const q = Math.round((samples[i] + 1) * 1000) & 0xffff;
    h ^= q;
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= Math.round(duration * 100);
  h = Math.imul(h, 16777619) >>> 0;
  return h >>> 0;
}

function fft(real: Float32Array, imag: Float32Array): void {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = real[i]; real[i] = real[j]; real[j] = tr;
      const ti = imag[i]; imag[i] = imag[j]; imag[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenR = Math.cos(ang);
    const wlenI = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wR = 1;
      let wI = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uR = real[i + j];
        const uI = imag[i + j];
        const vR = real[i + j + half] * wR - imag[i + j + half] * wI;
        const vI = real[i + j + half] * wI + imag[i + j + half] * wR;
        real[i + j] = uR + vR;
        imag[i + j] = uI + vI;
        real[i + j + half] = uR - vR;
        imag[i + j + half] = uI - vI;
        const nextWR = wR * wlenR - wI * wlenI;
        wI = wR * wlenI + wI * wlenR;
        wR = nextWR;
      }
    }
  }
}

function correlate(a: Float32Array | number[], b: number[], offset: number): number {
  let sumA = 0, sumB = 0, sumAB = 0, sumA2 = 0, sumB2 = 0;
  for (let i = 0; i < 12; i++) {
    const av = a[(i + offset) % 12];
    const bv = b[i];
    sumA += av;
    sumB += bv;
    sumAB += av * bv;
    sumA2 += av * av;
    sumB2 += bv * bv;
  }
  const num = 12 * sumAB - sumA * sumB;
  const den = Math.sqrt((12 * sumA2 - sumA * sumA) * (12 * sumB2 - sumB * sumB));
  return den === 0 ? 0 : num / den;
}

export function runDSPAnalysis(payload: DSPAnalysisPayload): DSPResult {
  const { samples, sampleRate, duration } = payload;
  const seed = hashSeed(samples, duration);

  const windowSize = 2048;
  const hann = new Float32Array(windowSize);
  for (let i = 0; i < windowSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (windowSize - 1)));
  }

  // 10 Hz loudness curve for real-time particle & traveller sync
  const loudnessHz = 10;
  const lCount = Math.max(4, Math.min(2400, Math.round(duration * loudnessHz)));
  const lStep = Math.max(1, Math.floor(samples.length / lCount));
  const rawLoud = new Float32Array(lCount);
  let maxLoud = 1e-6;
  for (let i = 0; i < lCount; i++) {
    const base = i * lStep;
    const end = Math.min(samples.length, base + lStep);
    let s2 = 0;
    for (let j = base; j < end; j++) s2 += samples[j] * samples[j];
    const r = Math.sqrt(s2 / Math.max(1, end - base));
    rawLoud[i] = r;
    if (r > maxLoud) maxLoud = r;
  }
  const loudnessValues = Array.from(rawLoud, (r) => Number(clamp01(r / maxLoud).toFixed(3)));

  // Spectral analysis across evenly spaced windows for global features + segmentation
  const frameCount = Math.max(16, Math.min(96, Math.round(duration / 2.2)));
  const hop = Math.max(512, Math.floor(Math.max(0, samples.length - windowSize) / Math.max(1, frameCount - 1)));
  const real = new Float32Array(windowSize);
  const imag = new Float32Array(windowSize);
  const prevMag = new Float32Array(windowSize / 2);

  const globalChroma = new Float32Array(12);
  const segmentFrames: BeatFrameVector[] = [];

  let sumLoudDb = 0;
  let sumLogCentroid = 0;
  let sumFlatness = 0;
  let sumPercussive = 0;
  let sumLoShare = 0;
  let sumHiShare = 0;
  let onsetCountTotal = 0;

  const half = windowSize / 2;
  const binHz = sampleRate / windowSize;
  const fpBands: ReadonlyArray<[number, number]> = [
    [60, 200],
    [200, 500],
    [500, 1200],
    [1200, 2800],
    [2800, 6000],
  ];
  const constellationPeaks: Array<Array<number>> = [];

  for (let w = 0; w < frameCount; w++) {
    const start = Math.min(Math.max(0, w * hop), Math.max(0, samples.length - windowSize));
    let sumSq = 0;
    for (let i = 0; i < windowSize; i++) {
      const s = samples[start + i] || 0;
      sumSq += s * s;
      real[i] = s * hann[i];
      imag[i] = 0;
    }
    const rms = Math.sqrt(sumSq / windowSize);
    const loudDb = 20 * Math.log10(Math.max(rms, 1e-5));
    sumLoudDb += loudDb;

    fft(real, imag);

    let totalE = 1e-9;
    let totalMag = 1e-6;
    let weightedFreq = 0;
    let logSum = 0;
    let loE = 0;
    let hiE = 0;
    let flux = 0;
    const chroma = new Float32Array(12);

    const bandMaxMag = new Float32Array(fpBands.length);
    const bandMaxFreq = new Float32Array(fpBands.length);

    for (let k = 1; k < half; k++) {
      const m = Math.hypot(real[k], imag[k]);
      const e = m * m;
      const freq = k * binHz;
      totalMag += m;
      totalE += e;
      weightedFreq += m * freq;
      logSum += Math.log(m + 1e-6);

      if (freq < 250) loE += e;
      else if (freq > 4000) hiE += e;

      for (let b = 0; b < fpBands.length; b++) {
        if (freq >= fpBands[b][0] && freq < fpBands[b][1] && m > bandMaxMag[b]) {
          bandMaxMag[b] = m;
          bandMaxFreq[b] = freq;
        }
      }

      const diff = m - prevMag[k];
      if (diff > 0) flux += diff;
      prevMag[k] = m;

      if (freq >= 65 && freq <= 1800 && m > 0.04) {
        const midi = Math.round(69 + 12 * Math.log2(freq / 440));
        const pc = ((midi % 12) + 12) % 12;
        chroma[pc] += m;
        globalChroma[pc] += m;
      }
    }

    // Keep quantized local peak stars that exceed the frame's mean magnitude (noise-robust)
    const meanFrameMag = totalMag / Math.max(1, half - 1);
    const frameStars: number[] = [];
    for (let b = 0; b < fpBands.length; b++) {
      if (bandMaxMag[b] > meanFrameMag * 1.35 && bandMaxFreq[b] > 0) {
        // Semitone-quantized frequency bin so MP3/FLAC/resampling jitter stays stable
        const qMidi = Math.max(0, Math.min(127, Math.round(69 + 12 * Math.log2(bandMaxFreq[b] / 440))));
        frameStars.push(qMidi);
      }
    }
    constellationPeaks.push(frameStars);

    const centroidHz = Math.max(80, weightedFreq / totalMag);
    const logCentroid = Math.log(centroidHz);
    const geomMean = Math.exp(logSum / (half - 1));
    const arithMean = totalMag / (half - 1);
    const flatness = clamp01(geomMean / (arithMean + 1e-6));
    const loShare = clamp01(loE / totalE);
    const hiShare = clamp01(hiE / totalE);
    const percussive = clamp01((flux / (totalMag * 1.45)) * 1.25);

    sumLogCentroid += logCentroid;
    sumFlatness += flatness;
    sumPercussive += percussive;
    sumLoShare += loShare;
    sumHiShare += hiShare;

    if (w > 0 && flux > totalMag * 0.28) onsetCountTotal++;

    const vec = new Float32Array(17);
    const chromaMax = Math.max(1e-5, ...chroma);
    for (let c = 0; c < 12; c++) vec[c] = chroma[c] / chromaMax;
    vec[12] = loShare;
    vec[13] = hiShare;
    vec[14] = clamp01((logCentroid - 5.5) / 3.0);
    vec[15] = flatness;
    vec[16] = clamp01((loudDb + 32) / 28);

    const frameStart = (w / frameCount) * duration;
    const frameEnd = ((w + 1) / frameCount) * duration;
    segmentFrames.push({
      start: frameStart,
      end: frameEnd,
      vec,
      loudnessDb: loudDb,
      onsetRate: percussive * 5.0,
      logCentroid,
      flatness,
      percussive,
      loShare,
      hiShare,
    });
  }

  // Onset envelope autocorrelation for tempo + beat timestamps
  const envRate = 50;
  const envStep = Math.max(1, Math.floor(sampleRate / envRate));
  const envLen = Math.min(2200, Math.floor(samples.length / envStep));
  const env = new Float32Array(envLen);
  for (let i = 0; i < envLen; i++) {
    const base = i * envStep;
    const end = Math.min(samples.length, base + envStep);
    let s2 = 0;
    for (let j = base; j < end; j++) s2 += samples[j] * samples[j];
    env[i] = Math.sqrt(s2 / Math.max(1, end - base));
  }
  const onset = new Float32Array(envLen);
  let strongOnsets = 0;
  let maxOnset = 1e-6;
  for (let i = 1; i < envLen; i++) {
    const d = Math.max(0, env[i] - env[i - 1]);
    onset[i] = d;
    if (d > maxOnset) maxOnset = d;
  }
  for (let i = 1; i < envLen; i++) {
    if (onset[i] > maxOnset * 0.24 && onset[i] >= onset[i - 1] && (i + 1 >= envLen || onset[i] >= onset[i + 1])) {
      strongOnsets++;
    }
  }
  const envDuration = envLen / envRate;
  const onsetRate = Math.max(onsetCountTotal / Math.max(1, duration), strongOnsets / Math.max(1, envDuration));

  const calcAutocorr = (lag: number): number => {
    let s = 0;
    for (let i = 0; i < envLen - lag; i++) s += onset[i] * onset[i + lag];
    return s;
  };

  let bestLag = Math.round((envRate * 60) / 110);
  let bestScore = -1;
  let bestRawScore = 0;
  const minLag = Math.max(1, Math.round((envRate * 60) / 160));
  const maxLag = Math.min(envLen - 2, Math.round((envRate * 60) / 70));
  for (let lag = minLag; lag <= maxLag; lag++) {
    const score = calcAutocorr(lag);
    const candidateBpm = (envRate * 60) / lag;
    const prior = 1 - Math.min(0.16, Math.abs(candidateBpm - 110) / 420);
    if (score * prior > bestScore) {
      bestScore = score * prior;
      bestRawScore = score;
      bestLag = lag;
    }
  }

  let detectedBpm = (envRate * 60) / Math.max(1, bestLag);
  const doubleLag = bestLag * 2;
  if (detectedBpm > 128 && doubleLag < envLen - 2 && calcAutocorr(doubleLag) >= bestRawScore * 0.85) {
    detectedBpm /= 2;
  }
  const bpm = Math.round(Math.max(70, Math.min(160, detectedBpm)));

  const beatInterval = 60 / bpm;
  let firstBeatOffset = 0;
  let firstMax = 0;
  const searchLen = Math.min(envLen, Math.round(envRate * beatInterval));
  for (let i = 0; i < searchLen; i++) {
    if (onset[i] > firstMax) {
      firstMax = onset[i];
      firstBeatOffset = i / envRate;
    }
  }
  const beats: number[] = [];
  for (let t = firstBeatOffset; t < duration; t += beatInterval) {
    beats.push(Number(t.toFixed(3)));
  }

  // Krumhansl-Kessler 24 key fit + margin confidence κ
  let bestKeyIdx = 0;
  let bestMajCorr = -Infinity;
  let bestMinCorr = -Infinity;
  let bestMajIdx = 0;
  let bestMinIdx = 0;
  for (let k = 0; k < 12; k++) {
    const maj = correlate(globalChroma, MAJOR_PROFILE, k);
    if (maj > bestMajCorr) {
      bestMajCorr = maj;
      bestMajIdx = k;
    }
    const min = correlate(globalChroma, MINOR_PROFILE, k);
    if (min > bestMinCorr) {
      bestMinCorr = min;
      bestMinIdx = k;
    }
  }
  const isMajor = bestMajCorr >= bestMinCorr;
  bestKeyIdx = isMajor ? bestMajIdx : bestMinIdx;
  const K: 1 | -1 = isMajor ? 1 : -1;
  const kappa = clamp01(Math.abs(bestMajCorr - bestMinCorr) * 2.6);
  const mode: 'major' | 'minor' = isMajor ? 'major' : 'minor';
  const key = `${NOTE_NAMES[bestKeyIdx]} ${isMajor ? 'Major' : 'Minor'}`;

  const loudnessDb = sumLoudDb / frameCount;
  const logCentroid = sumLogCentroid / frameCount;
  const flatness = sumFlatness / frameCount;
  const percussiveShare = sumPercussive / frameCount;
  const loShare = sumLoShare / frameCount;
  const hiShare = sumHiShare / frameCount;

  const loudnessNorm = clamp01((loudnessDb + 28) / 22);
  const tempoNorm = clamp01((bpm - 70) / 90);
  const arousal = clamp01(loudnessNorm * 0.34 + tempoNorm * 0.24 + percussiveShare * 0.22 + flatness * 0.2);
  const harmonic = clamp01(1 - flatness * 1.45);
  const valence = clamp01(0.5 + K * kappa * 0.22 + (harmonic - 0.5) * 0.24 - flatness * 0.32);

  // Build compact Shazam-style combinatorial constellation fingerprint: (f1, f2, dt)
  const pairSet = new Set<number>();
  for (let i = 0; i < constellationPeaks.length; i++) {
    const anchors = constellationPeaks[i];
    for (let a = 0; a < anchors.length; a++) {
      const f1 = anchors[a];
      let paired = 0;
      for (let dt = 1; dt <= 4 && i + dt < constellationPeaks.length && paired < 3; dt++) {
        const targets = constellationPeaks[i + dt];
        for (let t = 0; t < targets.length && paired < 3; t++) {
          const f2 = targets[t];
          // Pack (f1:7b, f2:7b, dt:4b) into one compact integer hash
          pairSet.add((f1 << 11) | (f2 << 4) | dt);
          paired++;
        }
      }
    }
  }
  const fingerprint = Array.from(pairSet)
    .sort((x, y) => x - y)
    .map((v) => v.toString(36))
    .join('.');

  return {
    seed,
    bpm,
    beats,
    loudnessValues,
    loudnessHz,
    loudnessDb,
    onsetRate,
    logCentroid,
    flatness,
    percussiveShare,
    loShare,
    hiShare,
    key,
    mode,
    K,
    kappa,
    valence,
    arousal,
    fingerprint,
    segmentFrames,
  };
}
