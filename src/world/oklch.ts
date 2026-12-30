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
}

/**
 * Generates a cohesive biome palette in OKLCH (Section 6.7):
 * hue moves along biome cold->warm ramp by W,
 * lightness ≈ 0.35 + 0.2*V + 0.2*B, chroma ≈ 0.04 + 0.10*A.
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
  const L = 0.35 + 0.2 * clamp01(V) + 0.2 * clamp01(B);
  const C = 0.04 + 0.1 * clamp01(A);

  const waterHue = lerpHue(235, 195, W * 0.6 + B * 0.4);
  const accentHue = (baseHue + 145) % 360;

  const skyL = Math.min(0.88, Math.max(0.18, L + 0.18 * (B - 0.35)));
  const sky = oklchToHex(skyL, C * 0.55, lerpHue(waterHue, baseHue, 0.35));
  const fog = oklchToHex(Math.max(0.16, skyL - 0.05), C * 0.42, lerpHue(waterHue, baseHue, 0.35));

  const groundHue =
    biome === 'forest'
      ? lerpHue(160, 108, W)
      : biome === 'desert'
      ? lerpHue(35, 68, W)
      : biome === 'snow'
      ? lerpHue(245, 215, W)
      : biome === 'city'
      ? lerpHue(265, 235, W)
      : lerpHue(145, 85, W);

  const groundL = biome === 'snow' ? Math.min(0.84, L + 0.14) : Math.max(0.28, Math.min(0.66, L - 0.04));
  const groundC = biome === 'snow' ? C * 0.35 : C * 1.15;

  return {
    sky,
    fog,
    deepWater: oklchToHex(Math.max(0.18, L * 0.52), 0.06 + A * 0.04, waterHue),
    shallowWater: oklchToHex(Math.max(0.32, L * 0.78), 0.07 + A * 0.05, lerpHue(waterHue, 190, 0.45)),
    sand: oklchToHex(Math.min(0.84, L + 0.18), 0.06, lerpHue(75, 55, W)),
    ground: oklchToHex(groundL, groundC, groundHue),
    rock: oklchToHex(Math.max(0.28, Math.min(0.58, L * 0.78)), 0.02 + C * 0.25, lerpHue(250, 45, W)),
    snow: oklchToHex(0.92, 0.015, lerpHue(240, 15, W * 0.35)),
    accent: oklchToHex(Math.min(0.8, 0.62 + A * 0.14), Math.min(0.22, 0.14 + A * 0.08), accentHue),
  };
}
