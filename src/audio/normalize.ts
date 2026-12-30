/**
 * Percentile reference normalization (Section 3.4) and derived controls (Section 3.5).
 * Starting p5/p95 bounds calibrated for varied commercial music.
 */
export interface FeatureBounds {
  p5: number;
  p95: number;
}

export const REFERENCE_BOUNDS = {
  L: { p5: -28, p95: -6 } as FeatureBounds,        // RMS dB
  T: { p5: 72, p95: 152 } as FeatureBounds,        // BPM folded 70..160
  O: { p5: 0.6, p95: 6.2 } as FeatureBounds,       // onsets / sec
  C: { p5: 6.2, p95: 8.3 } as FeatureBounds,       // log(centroid Hz)
  F: { p5: 0.02, p95: 0.38 } as FeatureBounds,     // spectral flatness
  P: { p5: 0.12, p95: 0.68 } as FeatureBounds,     // percussive share
  Lo: { p5: 0.12, p95: 0.62 } as FeatureBounds,    // < 250 Hz share
  Hi: { p5: 0.03, p95: 0.35 } as FeatureBounds,    // > 4 kHz share
  V: { p5: 0.18, p95: 0.85 } as FeatureBounds,     // valence
  A: { p5: 0.18, p95: 0.88 } as FeatureBounds,     // arousal
};

function clip01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function normPercentile(x: number, bounds: FeatureBounds): number {
  return clip01((x - bounds.p5) / Math.max(1e-6, bounds.p95 - bounds.p5));
}

export function relPercentile(x: number, songMedian: number, bounds: FeatureBounds): number {
  return clip01(0.5 + (x - songMedian) / Math.max(1e-6, bounds.p95 - bounds.p5));
}

/** Section 3.4 blended score: z_i = 0.7 * norm(x_i) + 0.3 * rel(x_i) */
export function blendNormRel(x: number, songMedian: number, bounds: FeatureBounds): number {
  return clip01(0.7 * normPercentile(x, bounds) + 0.3 * relPercentile(x, songMedian, bounds));
}

export function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) * 0.5 : sorted[mid];
}

export interface DerivedControls {
  /** Energy E = 0.5*L + 0.3*A + 0.2*O */
  E: number;
  /** Ruggedness R = 0.5*A + 0.3*P + 0.2*F */
  R: number;
  /** Mode score M = 0.5 + 0.5*K*κ */
  M: number;
  /** Warmth W = 0.8*V + 0.2*M */
  W: number;
  /** Brightness B = C */
  B: number;
}

export function computeDerivedControls(input: {
  L: number;
  A: number;
  O: number;
  P: number;
  F: number;
  V: number;
  C: number;
  K: 1 | -1;
  kappa: number;
}): DerivedControls {
  const M = clip01(0.5 + 0.5 * input.K * input.kappa);
  return {
    E: clip01(0.5 * input.L + 0.3 * input.A + 0.2 * input.O),
    R: clip01(0.5 * input.A + 0.3 * input.P + 0.2 * input.F),
    M,
    W: clip01(0.8 * input.V + 0.2 * M),
    B: clip01(input.C),
  };
}
