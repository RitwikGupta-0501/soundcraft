import { PeakEvent, TimelineSample } from '../types';

export interface DSPAnalysisPayload {
  samples: Float32Array;
  sampleRate: number;
  duration: number;
}

export interface DSPResult {
  seed: number;
  bpm: number;
  energy: number;
  bass: number;
  mid: number;
  treble: number;
  brightness: number;
  grit: number;
  valence: number;
  arousal: number;
  danceability: number;
  key: string;
  mode: 'major' | 'minor';
  harmonicRatio: number;
  dynamicRange: number;
  spectralRolloff: number;
  timeline: TimelineSample[];
  peaks: PeakEvent[];
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
// Krumhansl-Schmuckler key profiles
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

/** In-place iterative radix-2 Cooley-Tukey FFT */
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

function correlate(a: number[], b: number[], offset: number): number {
  let sumA = 0;
  let sumB = 0;
  let sumAB = 0;
  let sumA2 = 0;
  let sumB2 = 0;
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

  const windowSize = 1024;
  const hann = new Float32Array(windowSize);
  for (let i = 0; i < windowSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (windowSize - 1)));
  }

  const timelineBins = 64;
  const hop = Math.max(256, Math.floor((samples.length - windowSize) / Math.max(1, timelineBins - 1)));
  const real = new Float32Array(windowSize);
  const imag = new Float32Array(windowSize);
  const mag = new Float32Array(windowSize / 2);

  const rawTimeline: TimelineSample[] = [];
  const chroma = new Array<number>(12).fill(0);

  let maxEnergy = 0.0001;
  let minEnergy = 999;
  let totalFlatness = 0;
  let totalRolloff = 0;
  let totalHarmonic = 0;

  for (let w = 0; w < timelineBins; w++) {
    const start = Math.min(Math.max(0, w * hop), Math.max(0, samples.length - windowSize));
    let sumSq = 0;
    let zcr = 0;
    for (let i = 0; i < windowSize; i++) {
      const s = samples[start + i] || 0;
      sumSq += s * s;
      if (i > 0 && ((samples[start + i - 1] >= 0) !== (s >= 0))) zcr++;
      real[i] = s * hann[i];
      imag[i] = 0;
    }

    const rms = Math.sqrt(sumSq / windowSize);
    if (rms > maxEnergy) maxEnergy = rms;
    if (rms < minEnergy) minEnergy = rms;

    fft(real, imag);

    let bassSum = 0, midSum = 0, trebleSum = 0;
    let bassCount = 0, midCount = 0, trebleCount = 0;
    let weightedFreq = 0;
    let totalMag = 0.00001;
    let logSum = 0;

    const half = windowSize / 2;
    const nyquist = sampleRate / 2;
    const binHz = nyquist / half;

    for (let k = 1; k < half; k++) {
      const m = Math.hypot(real[k], imag[k]);
      mag[k] = m;
      const freq = k * binHz;
      totalMag += m;
      weightedFreq += m * freq;
      logSum += Math.log(m + 1e-6);

      if (freq < 220) {
        bassSum += m; bassCount++;
      } else if (freq < 2000) {
        midSum += m; midCount++;
      } else if (freq < 10000) {
        trebleSum += m; trebleCount++;
      }

      if (freq >= 65 && freq <= 1800 && m > 0.05) {
        const midi = Math.round(69 + 12 * Math.log2(freq / 440));
        const pitchClass = ((midi % 12) + 12) % 12;
        chroma[pitchClass] += m;
      }
    }

    // Spectral rolloff (85% cumulative energy)
    let cum = 0;
    let rolloffBin = half - 1;
    const target = totalMag * 0.85;
    for (let k = 1; k < half; k++) {
      cum += mag[k];
      if (cum >= target) {
        rolloffBin = k;
        break;
      }
    }
    const rolloffNorm = clamp01((rolloffBin * binHz) / 9000);
    totalRolloff += rolloffNorm;

    const centroidHz = weightedFreq / totalMag;
    const brightness = clamp01((centroidHz - 250) / 3800);
    const geomMean = Math.exp(logSum / (half - 1));
    const arithMean = totalMag / (half - 1);
    const flatness = clamp01(geomMean / (arithMean + 1e-6));
    totalFlatness += flatness;
    totalHarmonic += clamp01(1 - flatness * 1.4);

    const grit = clamp01(flatness * 0.55 + (zcr / windowSize) * 1.65);

    rawTimeline.push({
      t: timelineBins <= 1 ? 0 : w / (timelineBins - 1),
      time: (w / Math.max(1, timelineBins - 1)) * duration,
      energy: rms,
      bass: bassSum / Math.max(1, bassCount),
      mid: midSum / Math.max(1, midCount),
      treble: trebleSum / Math.max(1, trebleCount),
      brightness,
      grit,
    });
  }

  // Normalize energy & band curves nicely
  const maxBass = Math.max(0.0001, ...rawTimeline.map((s) => s.bass));
  const maxMid = Math.max(0.0001, ...rawTimeline.map((s) => s.mid));
  const maxTreble = Math.max(0.0001, ...rawTimeline.map((s) => s.treble));

  const timeline: TimelineSample[] = rawTimeline.map((s) => ({
    ...s,
    energy: clamp01(s.energy / maxEnergy),
    bass: clamp01(s.bass / maxBass),
    mid: clamp01(s.mid / maxMid),
    treble: clamp01(s.treble / maxTreble),
  }));

  const avg = (fn: (s: TimelineSample) => number) =>
    timeline.reduce((acc, s) => acc + fn(s), 0) / Math.max(1, timeline.length);

  // Use true average RMS (not peak) so mastered tracks don't all saturate near 1.0
  const avgRawRms = rawTimeline.reduce((acc, s) => acc + s.energy, 0) / Math.max(1, rawTimeline.length);
  const energy = clamp01((avgRawRms - 0.04) / 0.34);
  const bass = avg((s) => s.bass);
  const mid = avg((s) => s.mid);
  const treble = avg((s) => s.treble);
  const brightness = avg((s) => s.brightness);
  const grit = clamp01(avg((s) => s.grit));
  const harmonicRatio = clamp01(totalHarmonic / timelineBins);
  const spectralRolloff = clamp01(totalRolloff / timelineBins);
  const dynamicRange = clamp01((maxEnergy - minEnergy) / maxEnergy);

  // Beat / BPM estimation using high-resolution onset envelope + autocorrelation
  const envRate = 50; // Hz
  const envStep = Math.max(1, Math.floor(sampleRate / envRate));
  const envLen = Math.min(2000, Math.floor(samples.length / envStep));
  const env = new Float32Array(envLen);
  for (let i = 0; i < envLen; i++) {
    let sum = 0;
    const base = i * envStep;
    const end = Math.min(samples.length, base + envStep);
    for (let j = base; j < end; j++) {
      const v = samples[j];
      sum += v * v;
    }
    env[i] = Math.sqrt(sum / Math.max(1, end - base));
  }
  const onset = new Float32Array(envLen);
  let onsetEnergy = 0;
  for (let i = 1; i < envLen; i++) {
    const diff = env[i] - env[i - 1];
    onset[i] = diff > 0 ? diff : 0;
    onsetEnergy += onset[i];
  }

  const calcAutocorr = (lag: number): number => {
    let s = 0;
    for (let i = 0; i < envLen - lag; i++) {
      s += onset[i] * onset[i + lag];
    }
    return s;
  };

  let bestLag = Math.round((envRate * 60) / 110);
  let bestScore = -1;
  let bestRawScore = 0;
  const minLag = Math.max(1, Math.round((envRate * 60) / 170));
  const maxLag = Math.min(envLen - 2, Math.round((envRate * 60) / 68));
  for (let lag = minLag; lag <= maxLag; lag++) {
    const score = calcAutocorr(lag);
    // Gentle prior toward 90-135 BPM to reduce octave errors
    const candidateBpm = (envRate * 60) / lag;
    const prior = 1 - Math.min(0.18, Math.abs(candidateBpm - 112) / 400);
    if (score * prior > bestScore) {
      bestScore = score * prior;
      bestRawScore = score;
      bestLag = lag;
    }
  }

  // Octave-fold check: prevent slow ballads (e.g. 76 BPM) from locking onto double-time (152 BPM)
  let detectedBpm = (envRate * 60) / Math.max(1, bestLag);
  const doubleLag = bestLag * 2;
  if (detectedBpm > 132 && doubleLag < envLen - 2) {
    const halfTempoScore = calcAutocorr(doubleLag);
    if (halfTempoScore >= bestRawScore * 0.85) {
      detectedBpm = detectedBpm / 2;
    }
  }
  const bpm = Math.round(Math.max(66, Math.min(172, detectedBpm)));

  // Key estimation
  let bestKeyIdx = 0;
  let bestMode: 'major' | 'minor' = 'major';
  let bestCorr = -Infinity;
  for (let k = 0; k < 12; k++) {
    const maj = correlate(chroma, MAJOR_PROFILE, k);
    if (maj > bestCorr) {
      bestCorr = maj;
      bestKeyIdx = k;
      bestMode = 'major';
    }
    const min = correlate(chroma, MINOR_PROFILE, k);
    if (min > bestCorr) {
      bestCorr = min;
      bestKeyIdx = k;
      bestMode = 'minor';
    }
  }
  const key = `${NOTE_NAMES[bestKeyIdx]} ${bestMode === 'major' ? 'Major' : 'Minor'}`;

  // Russell Circumplex coordinates (calibrated for real commercial masters & rock/metal)
  const onsetDensity = clamp01((onsetEnergy / Math.max(1, envLen)) * 18);
  const tempoScore = clamp01((bpm - 65) / 85);
  const loudnessScore = clamp01(energy * 1.45);

  // High distortion/grit, bright cymbals, onset density & tempo drive AROUSAL
  const arousal = clamp01(
    loudnessScore * 0.32 +
      tempoScore * 0.26 +
      onsetDensity * 0.2 +
      grit * 0.22
  );

  // Mode & harmonic warmth drive VALENCE; raw grit/aggression pulls valence darker
  // (prevents distorted metal guitars/cymbals from reading as "88% happy"!)
  const modeBonus = bestMode === 'major' ? 0.16 : -0.18;
  const warmth = clamp01(1 - Math.abs(brightness - 0.42) * 1.5);
  const valence = clamp01(
    0.5 + modeBonus + (harmonicRatio - 0.5) * 0.22 + (warmth - 0.5) * 0.16 - grit * 0.38
  );

  const danceability = clamp01(
    onsetDensity * 0.45 + (1 - Math.abs(bpm - 118) / 90) * 0.35 + bass * 0.2
  );

  // Peak / Landmark detection
  const peaks: PeakEvent[] = [];
  const smoothed = timeline.map((_, i) => {
    const prev = timeline[Math.max(0, i - 1)].energy;
    const curr = timeline[i].energy;
    const next = timeline[Math.min(timeline.length - 1, i + 1)].energy;
    return prev * 0.25 + curr * 0.5 + next * 0.25;
  });

  const candidates: Array<{ idx: number; val: number }> = [];
  for (let i = 2; i < smoothed.length - 2; i++) {
    if (smoothed[i] >= smoothed[i - 1] && smoothed[i] >= smoothed[i + 1] && smoothed[i] > 0.35) {
      candidates.push({ idx: i, val: smoothed[i] });
    }
  }
  candidates.sort((a, b) => b.val - a.val);

  for (const c of candidates) {
    if (peaks.length >= 6) break;
    if (peaks.every((p) => Math.abs(p.t - timeline[c.idx].t) > 0.12)) {
      const s = timeline[c.idx];
      peaks.push({
        t: s.t,
        time: s.time,
        intensity: c.val,
        label: s.t < 0.22 ? 'Intro Peak' : s.t > 0.78 ? 'Outro Crest' : c.val > 0.8 ? 'Main Drop' : 'Chorus Ridge',
      });
    }
  }
  peaks.sort((a, b) => a.t - b.t);
  if (peaks.length < 3) {
    [0.2, 0.52, 0.82].forEach((t, i) => {
      if (peaks.every((p) => Math.abs(p.t - t) > 0.11)) {
        peaks.push({
          t,
          time: t * duration,
          intensity: 0.55 + (i === 1 ? 0.25 : 0),
          label: i === 0 ? 'First Rise' : i === 1 ? 'Heart of Track' : 'Final Vista',
        });
      }
    });
    peaks.sort((a, b) => a.t - b.t);
  }

  return {
    seed,
    bpm,
    energy,
    bass,
    mid,
    treble,
    brightness,
    grit,
    valence,
    arousal,
    danceability,
    key,
    mode: bestMode,
    harmonicRatio,
    dynamicRange,
    spectralRolloff,
    timeline,
    peaks,
  };
}
