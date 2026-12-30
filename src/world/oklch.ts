import { BIOME_DEFAULTS, BiomeKind } from '../types/worldSpec';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function linearToSrgb(c: number): number {
  const v = clamp01(c);
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

/** Pure-TS OKLCH (L in [0..1], C in [0..0.4], H in degrees) -> #rrggbb */
export function oklchToHex(L: number, C: number, H: number): string {
  const hRad = (H * Math.PI) / 180;
  const a = C * Math.cos(hRad);
  const b = C * Math.sin(hRad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  const r = Math.round(linearToSrgb(rLin) * 255);
  const g = Math.round(linearToSrgb(gLin) * 255);
  const bl = Math.round(linearToSrgb(bLin) * 255);

  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

function lerpHue(h0: number, h1: number, t: number): number {
  let d = ((h1 - h0 + 540) % 360) - 180;
  return (h0 + d * clamp01(t) + 360) % 360;
}

export interface OKLCHPalette {
  sky: string;
  fog: string;
  deepWater: string;
  shallowWater: string;
  sand: string;
  ground: string;
  rock: string;
  snow: string;
  accent: string;
  foliage: string;
  foliageAlt: string;
  strataTop: string;
  strataMid: string;
  strataDeep: string;
  building: string;
  blossom: string;
}

/**
 * Generates a cohesive biome palette in OKLCH (Section 6.7):
 * hue moves along biome cold->warm ramp by W,
 * lightness ≈ 0.35 + 0.2*V + 0.2*B, chroma ≈ 0.04 + 0.10*A.
 * Clamped so terrain, water, and decor always remain clearly readable.
 */
export function buildBiomePaletteOKLCH(
  biome: BiomeKind,
  W: number,
  V: number,
  B: number,
  A: number
): OKLCHPalette {
  const def = BIOME_DEFAULTS[biome];
  const baseHue = lerpHue(def.hueCold, def.hueWarm, W);
  const L = 0.42 + 0.18 * clamp01(V) + 0.16 * clamp01(B);
  const C = 0.06 + 0.11 * clamp01(A);

  const waterHue = lerpHue(235, 192, W * 0.55 + B * 0.45);
  const accentHue = (baseHue + 145) % 360;

  const skyL = Math.min(0.88, Math.max(0.24, L + 0.16 * (B - 0.32)));
  const sky = oklchToHex(skyL, C * 0.58, lerpHue(waterHue, baseHue, 0.38));
  const fog = oklchToHex(Math.max(0.2, skyL - 0.05), C * 0.45, lerpHue(waterHue, baseHue, 0.38));

  const groundHue =
    biome === 'forest'
      ? lerpHue(162, 102, W)
      : biome === 'desert'
      ? lerpHue(32, 68, W)
      : biome === 'snow'
      ? lerpHue(245, 212, W)
      : biome === 'city'
      ? lerpHue(268, 228, W)
      : lerpHue(148, 82, W);

  const groundL = biome === 'snow' ? Math.min(0.86, L + 0.14) : Math.max(0.36, Math.min(0.68, L - 0.02));
  const groundC = biome === 'snow' ? C * 0.38 : Math.min(0.18, C * 1.25);

  const rockHue = lerpHue(250, 42, W);
  const foliageHue = lerpHue(groundHue + 12, baseHue + 18, 0.32);
  const foliageAltHue = lerpHue(foliageHue, accentHue, 0.25);
  const strataHue = lerpHue(245, 48, W);
  const blossomHue = lerpHue(340, 22, W * 0.7 + V * 0.3);

  return {
    sky,
    fog,
    deepWater: oklchToHex(Math.max(0.24, L * 0.56), 0.08 + A * 0.06, waterHue),
    shallowWater: oklchToHex(Math.max(0.38, L * 0.82), 0.09 + A * 0.06, lerpHue(waterHue, 188, 0.45)),
    sand: oklchToHex(Math.min(0.86, L + 0.16), 0.06 + C * 0.25, lerpHue(78, 52, W)),
    ground: oklchToHex(groundL, groundC, groundHue),
    rock: oklchToHex(Math.max(0.34, Math.min(0.62, L * 0.82)), 0.03 + C * 0.32, rockHue),
    snow: oklchToHex(0.93, 0.018, lerpHue(240, 20, W * 0.38)),
    accent: oklchToHex(Math.min(0.82, 0.64 + A * 0.14), Math.min(0.24, 0.15 + A * 0.09), accentHue),
    foliage: oklchToHex(Math.max(0.28, Math.min(0.56, groundL - 0.12)), Math.min(0.18, groundC * 1.15), foliageHue),
    foliageAlt: oklchToHex(Math.max(0.34, Math.min(0.62, groundL - 0.04)), Math.min(0.19, groundC * 1.1), foliageAltHue),
    strataTop: oklchToHex(Math.max(0.38, Math.min(0.62, L * 0.82)), 0.04 + C * 0.28, lerpHue(strataHue, 58, 0.5)),
    strataMid: oklchToHex(Math.max(0.32, Math.min(0.52, L * 0.68)), 0.03 + C * 0.2, strataHue),
    strataDeep: oklchToHex(Math.max(0.22, Math.min(0.36, L * 0.48)), 0.025 + C * 0.18, lerpHue(strataHue, 250, 0.35)),
    building: oklchToHex(Math.max(0.34, Math.min(0.56, L * 0.72)), 0.03 + C * 0.25, lerpHue(252, 215, W)),
    blossom: oklchToHex(Math.min(0.86, 0.74 + V * 0.1), Math.min(0.18, 0.09 + A * 0.08), blossomHue),
  };
}
