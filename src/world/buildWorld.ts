import { deriveSeed32, mulberry32 } from '../audio/hash';
import {
  BIOME_DEFAULTS,
  HeroAssetKind,
  LANDFORM_AMP_MULT,
  PropAssetKind,
  SectionType,
  WorldSpec,
} from '../types/worldSpec';
import { Simplex2D } from './noise';
import { buildBiomePaletteOKLCH, OKLCHPalette } from './oklch';
import { samplePoissonDisc } from './poisson';

export interface PlacedRegion {
  type: SectionType;
  name: string;
  x: number;
  y: number;
  sigma: number;
  base: number;
  amp: number;
  ridge: number;
  landform: string;
  water: string;
  E: number;
  R: number;
  W: number;
  V: number;
  A: number;
  heightAtCenter: number;
}

export interface PlacedProp {
  asset: PropAssetKind;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotation: number;
}

export interface PlacedLandmark {
  id: string;
  asset: HeroAssetKind;
  type: SectionType;
  name: string;
  time: number;
  x: number;
  y: number;
  z: number;
}

export interface PathBridge {
  x: number;
  y: number;
  z: number;
  angle: number;
  length: number;
}

export interface BuiltWorld {
  spec: WorldSpec;
  resolution: number;
  heights: Float32Array;
  waterLevel: number;
  waterQ: number;
  palette: OKLCHPalette;
  regions: PlacedRegion[];
  pathPoints: Array<{ x: number; y: number; z: number; sectionType: SectionType }>;
  bridges: PathBridge[];
  landmarks: PlacedLandmark[];
  props: PlacedProp[];
  /** Vertex RGB [0..1] computed in OKLCH by height & slope */
  colors: Float32Array;
  stats: {
    meanHeight: number;
    meanSlope: number;
    waterFraction: number;
  };
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-6, e1 - e0)));
  return t * t * (3 - 2 * t);
}

function hexToRgb01(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

function computeQuantile(arr: Float32Array, q: number): number {
  const clampedQ = Math.max(0, Math.min(0.6, q));
  const step = Math.max(1, Math.floor(arr.length / 4096));
  const sample: number[] = [];
  for (let i = 0; i < arr.length; i += step) sample.push(arr[i]);
  sample.sort((a, b) => a - b);
  const idx = Math.max(0, Math.min(sample.length - 1, Math.floor(clampedQ * (sample.length - 1))));
  return sample[idx];
}

/**
 * Hybrid Minecraft Multi-Noise + WorldSpec Terrain Builder:
 *  - 3 independent domain-warped 2D Simplex fields (Continentalness, Erosion, Peaks & Valleys)
 *    shaped by piecewise splines driven by WorldSpec song metrics (no linear A->B->C split!)
 *  - Regions & hero landmarks snap organically to matching natural terrain features
 *  - Exact post-processing order: erosion -> quantile water q -> path + bridges -> landmark pads
 */
function evalSpline(x: number, points: ReadonlyArray<[number, number]>): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    if (x <= x1) {
      const t = (x - x0) / Math.max(1e-5, x1 - x0);
      const s = t * t * (3 - 2 * t);
      return y0 + (y1 - y0) * s;
    }
  }
  return points[points.length - 1][1];
}

function normalize01(arr: Float32Array): void {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] < min) min = arr[i];
    if (arr[i] > max) max = arr[i];
  }
  const span = Math.max(1e-6, max - min);
  for (let i = 0; i < arr.length; i++) {
    arr[i] = (arr[i] - min) / span;
  }
}

export function buildWorldFromSpec(
  spec: WorldSpec,
  resolution = 161,
  erosionIterations = 4
): BuiltWorld {
  const layoutRand = mulberry32(deriveSeed32(spec.seed, 'layout', spec.generatorVersion));
  const noiseSeed = deriveSeed32(spec.seed, 'noise', spec.generatorVersion);
  const propsRand = mulberry32(deriveSeed32(spec.seed, 'props', spec.generatorVersion));

  const contNoise = new Simplex2D(noiseSeed);
  const eroNoise = new Simplex2D(noiseSeed + 197);
  const pvNoise = new Simplex2D(noiseSeed + 409);
  const warpXNoise = new Simplex2D(noiseSeed + 71);
  const warpYNoise = new Simplex2D(noiseSeed + 139);

  const biomeDef = BIOME_DEFAULTS[spec.global.biome];
  const gain = Math.max(0.35, Math.min(0.62, spec.global.gain || 0.4 + 0.15 * spec.global.Hi));

  const fbm = (n: Simplex2D, x: number, y: number, octaves: number, freq: number): number => {
    let sum = 0;
    let norm = 0;
    let amp = 1;
    let f = freq;
    for (let k = 0; k < octaves; k++) {
      sum += amp * (n.noise(x * f, y * f) * 2 - 1);
      norm += amp;
      amp *= gain;
      f *= 2.04;
    }
    return sum / norm;
  };

  // Aggregate WorldSpec metrics to shape the Minecraft-style terrain splines
  const regCount = Math.max(1, spec.regions.length);
  const meanE = spec.regions.reduce((a, r) => a + r.E, 0) / regCount;
  const meanR = spec.regions.reduce((a, r) => a + r.R, 0) / regCount;
  const meanA = spec.regions.reduce((a, r) => a + r.A, 0) / regCount;
  const hasPeaks = spec.regions.some((r) => r.landform === 'peaks');
  const peakBoost = hasPeaks ? 0.12 : 0;

  // Song-metric-driven domain frequency & warp
  const baseFreq = 0.95 + meanA * 0.45 + Math.max(0, spec.global.tempo - 75) / 220;
  const warpStrength = 0.18 + meanA * 0.22;
  const offX = (layoutRand() - 0.5) * 180;
  const offY = (layoutRand() - 0.5) * 180;

  const totalCells = resolution * resolution;
  const contArr = new Float32Array(totalCells);
  const eroArr = new Float32Array(totalCells);
  const pvArr = new Float32Array(totalCells);

  // Pass 1: Sample 3 independent domain-warped Simplex fields across the entire 2D slab
  for (let j = 0; j < resolution; j++) {
    const ny = (2 * j) / (resolution - 1) - 1;
    for (let i = 0; i < resolution; i++) {
      const nx = (2 * i) / (resolution - 1) - 1;
      const idx = j * resolution + i;

      const wx = nx + fbm(warpXNoise, nx * 0.9 + offX, ny * 0.9 + offY, 3, 1.4) * warpStrength;
      const wy = ny + fbm(warpYNoise, nx * 0.9 + offX, ny * 0.9 + offY, 3, 1.4) * warpStrength;

      contArr[idx] = fbm(contNoise, wx + offX * 0.3, wy + offY * 0.3, 4, baseFreq * 0.85);
      eroArr[idx] = fbm(eroNoise, wx - offX * 0.2, wy + offY * 0.4, 5, baseFreq * 1.15);
      const rawPV = fbm(pvNoise, wx + offX * 0.5, wy - offY * 0.3, 5, baseFreq * 1.55);
      // Folded ridge: sharp spines in high areas, open valleys in troughs
      const folded = 1 - Math.abs(rawPV);
      pvArr[idx] = folded * folded;
    }
  }

  normalize01(contArr);
  normalize01(eroArr);
  normalize01(pvArr);

  // Pass 2: Evaluate Minecraft-style piecewise splines shaped by WorldSpec (E, R, biome)
  // Calibrated so calm songs sit ~1.4-2.0u tall, mid ~2.8-3.8u, and intense ~4.6-5.8u on a 22x22 slab.
  const intensity = Math.max(0, Math.min(1, meanE * 0.6 + meanR * 0.25 + meanA * 0.15));
  const contLift = 0.03 + meanE * 0.14;
  const reliefScale = 0.28 + meanE * 0.42;
  const contSpline: ReadonlyArray<[number, number]> = [
    [0.0, 0.04],
    [0.24, 0.04 + 0.06 * reliefScale + contLift * 0.2],
    [0.42, 0.04 + 0.12 * reliefScale + contLift * 0.35],
    [0.65, 0.04 + 0.2 * reliefScale + contLift * 0.5],
    [0.85, 0.04 + 0.29 * reliefScale + contLift * 0.65],
    [1.0, 0.04 + 0.36 * reliefScale + contLift * 0.78],
  ];

  // Low R -> mostly flat plains/rolling hills; high R -> crisp mountain ridges (without giant spikes)
  const flatThreshold = Math.min(0.82, 0.22 + meanR * 0.42 + peakBoost * 0.6);
  const sharpBoost = (0.1 + meanR * 0.72 + peakBoost * 0.5) * biomeDef.heightScale;
  const eroSpline: ReadonlyArray<[number, number]> = [
    [0.0, 0.95 * sharpBoost],
    [flatThreshold * 0.5, 0.58 * sharpBoost],
    [flatThreshold, 0.22 * sharpBoost],
    [Math.min(0.95, flatThreshold + 0.16), 0.07 * biomeDef.heightScale],
    [1.0, 0.02 * biomeDef.heightScale],
  ];

  const pvSpline: ReadonlyArray<[number, number]> = [
    [0.0, -0.05],
    [0.26, -0.012],
    [0.46, 0.01],
    [0.72, 0.12 + intensity * 0.08],
    [1.0, 0.24 + meanR * 0.2],
  ];

  const h = new Float32Array(totalCells);
  for (let i = 0; i < totalCells; i++) {
    const c = evalSpline(contArr[i], contSpline);
    const eMult = evalSpline(eroArr[i], eroSpline);
    const pv = evalSpline(pvArr[i], pvSpline);
    h[i] = Math.max(0, Math.min(1, c + pv * eMult));
  }

  // Optional subtle biome landform shaping (e.g., terraced plateau / canyon channels)
  const hasPlateau = spec.regions.some((r) => r.landform === 'plateau');
  const hasCanyon = spec.regions.some((r) => r.landform === 'canyon');
  if (hasPlateau || hasCanyon) {
    for (let i = 0; i < totalCells; i++) {
      let elev = h[i];
      if (hasPlateau && eroArr[i] > 0.6 && elev > 0.3) {
        const steps = 6;
        const terraced = Math.round(elev * steps) / steps;
        elev = elev * 0.6 + terraced * 0.4;
      }
      if (hasCanyon && pvArr[i] < 0.24) {
        elev -= (0.24 - pvArr[i]) * 0.45;
      }
      h[i] = Math.max(0, elev);
    }
  }

  // Temporary placeholders replaced right after erosion + waterLevel by organic feature snapping
  const regions: PlacedRegion[] = spec.regions.map((r) => ({
    type: r.type,
    name: r.name,
    x: 0,
    y: 0,
    sigma: 0.55 * Math.sqrt(Math.max(0.08, r.share)),
    base: 0.06 + 0.42 * Math.pow(r.E, 1.25),
    amp: (0.06 + 0.28 * r.R) * LANDFORM_AMP_MULT[r.landform] * biomeDef.heightScale,
    ridge: r.landform === 'peaks' ? 1 : smoothstep(0.5, 0.8, r.R),
    landform: r.landform,
    water: r.water,
    E: r.E,
    R: r.R,
    W: r.W,
    V: r.V,
    A: r.A,
    heightAtCenter: 0,
  }));

  // Post-processing 1: Light thermal erosion (Section 6.6)
  const tau = 0.022;
  const tmp = new Float32Array(h.length);
  for (let iter = 0; iter < erosionIterations; iter++) {
    tmp.set(h);
    for (let j = 1; j < resolution - 1; j++) {
      for (let i = 1; i < resolution - 1; i++) {
        const idx = j * resolution + i;
        const ch = h[idx];
        const neighbors = [idx - 1, idx + 1, idx - resolution, idx + resolution];
        for (const nIdx of neighbors) {
          const drop = ch - h[nIdx];
          if (drop > tau) {
            const move = (0.5 * (drop - tau)) / 4;
            tmp[idx] -= move;
            tmp[nIdx] += move;
          }
        }
      }
    }
    h.set(tmp);
  }

  // Post-processing 2: Quantile water level q (Section 6.6)
  const waterQ = Math.max(0, Math.min(0.6, spec.global.water_q));
  const waterLevel = computeQuantile(h, waterQ);

  // Snap each WorldSpec region organically onto a matching natural terrain feature
  // (peaks -> highest ridge, plains/valley -> calm lowland above water, coast/water -> shoreline)
  const candidates: Array<{ x: number; y: number; elev: number; slope: number }> = [];
  const step = Math.max(3, Math.floor(resolution / 22));
  const margin = Math.max(6, Math.floor(resolution * 0.14));
  for (let j = margin; j < resolution - margin; j += step) {
    const ny = (2 * j) / (resolution - 1) - 1;
    for (let i = margin; i < resolution - margin; i += step) {
      const nx = (2 * i) / (resolution - 1) - 1;
      const idx = j * resolution + i;
      const elev = h[idx];
      const dx = Math.abs(h[idx + 1] - h[idx - 1]);
      const dy = Math.abs(h[idx + resolution] - h[idx - resolution]);
      candidates.push({ x: nx, y: ny, elev, slope: Math.hypot(dx, dy) });
    }
  }

  const chosenCoords: Array<{ x: number; y: number }> = [];
  const minSep = 0.42;
  for (const reg of regions) {
    const isPeak = reg.landform === 'peaks' || reg.landform === 'plateau';
    const isWater = reg.water === 'sea' || reg.water === 'lake' || reg.landform === 'islands';
    const isFlat = reg.landform === 'plains' || reg.landform === 'valley';

    const scoreCandidate = (c: { x: number; y: number; elev: number; slope: number }): number => {
      if (isWater) {
        return -Math.abs(c.elev - (waterLevel + 0.03)) * 6 - c.slope * 2;
      }
      if (isPeak) {
        return c.elev * 2.4 + c.slope * 1.4;
      }
      if (isFlat) {
        const above = c.elev > waterLevel + 0.02 ? 1 : -1;
        return above * 0.8 - Math.abs(c.elev - (waterLevel + 0.12)) * 2.5 - c.slope * 8;
      }
      const above = c.elev > waterLevel + 0.02 ? 1 : -0.8;
      return above + c.elev * 0.8 - Math.abs(c.slope - 0.04) * 3;
    };

    const sorted = [...candidates].sort((a, b) => scoreCandidate(b) - scoreCandidate(a));
    let picked = sorted[0];
    for (const c of sorted) {
      if (chosenCoords.every((p) => Math.hypot(p.x - c.x, p.y - c.y) >= minSep)) {
        picked = c;
        break;
      }
    }
    if (picked) {
      reg.x = picked.x;
      reg.y = picked.y;
      chosenCoords.push({ x: picked.x, y: picked.y });
    }
  }

  const sampleH = (nx: number, ny: number): number => {
    const gx = Math.max(0, Math.min(resolution - 1, Math.round(((nx + 1) * 0.5) * (resolution - 1))));
    const gy = Math.max(0, Math.min(resolution - 1, Math.round(((ny + 1) * 0.5) * (resolution - 1))));
    return h[gy * resolution + gx];
  };

  // Post-processing 3: Build path spline through section order & blend heights
  const regByType = new Map<SectionType, PlacedRegion>();
  for (const r of regions) regByType.set(r.type, r);

  const pathControlPts = spec.timeline
    .map((seg) => regByType.get(seg.type))
    .filter((r): r is PlacedRegion => Boolean(r));

  const pathPoints: Array<{ x: number; y: number; z: number; sectionType: SectionType }> = [];
  const bridges: PathBridge[] = [];

  if (pathControlPts.length >= 2) {
    const stepsPerSeg = 14;
    for (let s = 0; s < pathControlPts.length - 1; s++) {
      const a = pathControlPts[s];
      const b = pathControlPts[s + 1];
      for (let k = 0; k < stepsPerSeg; k++) {
        const t = k / stepsPerSeg;
        const st = t * t * (3 - 2 * t);
        const px = a.x + (b.x - a.x) * st;
        const py = a.y + (b.y - a.y) * st;
        pathPoints.push({ x: px, y: py, z: sampleH(px, py), sectionType: a.type });
      }
    }
    const last = pathControlPts[pathControlPts.length - 1];
    pathPoints.push({ x: last.x, y: last.y, z: sampleH(last.x, last.y), sectionType: last.type });

    // Record bridges where path crosses deep water; blend land gently near path
    for (let pIdx = 0; pIdx < pathPoints.length; pIdx++) {
      const pt = pathPoints[pIdx];
      if (pt.z < waterLevel - 0.015 && pIdx % 3 === 0 && pIdx < pathPoints.length - 1) {
        const next = pathPoints[pIdx + 1];
        bridges.push({
          x: pt.x,
          y: pt.y,
          z: waterLevel + 0.025,
          angle: Math.atan2(next.y - pt.y, next.x - pt.x),
          length: Math.hypot(next.x - pt.x, next.y - pt.y) * 2.4,
        });
      }
      pt.z = Math.max(waterLevel + 0.016, pt.z);
    }

    // Soft Gaussian path flattening (radius ~0.03)
    const sigmaP2 = 2 * 0.03 * 0.03;
    for (let j = 0; j < resolution; j++) {
      const y = (2 * j) / (resolution - 1) - 1;
      for (let i = 0; i < resolution; i++) {
        const x = (2 * i) / (resolution - 1) - 1;
        let minD2 = Infinity;
        let targetZ = 0;
        for (let k = 0; k < pathPoints.length; k += 2) {
          const d2 = (x - pathPoints[k].x) ** 2 + (y - pathPoints[k].y) ** 2;
          if (d2 < minD2) {
            minD2 = d2;
            targetZ = pathPoints[k].z;
          }
        }
        if (minD2 < 0.008) {
          const blend = Math.exp(-minD2 / sigmaP2) * 0.65;
          const idx = j * resolution + i;
          h[idx] = h[idx] * (1 - blend) + targetZ * blend;
        }
      }
    }
  } else if (regions[0]) {
    pathPoints.push({ x: regions[0].x, y: regions[0].y, z: Math.max(waterLevel + 0.02, sampleH(regions[0].x, regions[0].y)), sectionType: regions[0].type });
  }

  // Post-processing 4: Landmark pads (flatten circle r, fade to 2r)
  const landmarks: PlacedLandmark[] = spec.landmarks
    .filter((lm) => lm.asset !== 'none')
    .map((lm, i) => {
      const reg = regByType.get(lm.type) ?? regions[0];
      const padR = 0.095;
      const targetH = Math.max(waterLevel + 0.025, sampleH(reg.x, reg.y));
      for (let j = 0; j < resolution; j++) {
        const y = (2 * j) / (resolution - 1) - 1;
        for (let iIdx = 0; iIdx < resolution; iIdx++) {
          const x = (2 * iIdx) / (resolution - 1) - 1;
          const d = Math.hypot(x - reg.x, y - reg.y);
          if (d < padR * 2) {
            const idx = j * resolution + iIdx;
            const blend = d <= padR ? 1 : 1 - smoothstep(padR, padR * 2, d);
            h[idx] = h[idx] * (1 - blend * 0.85) + targetH * (blend * 0.85);
          }
        }
      }
      return {
        id: `lm-${i}`,
        asset: lm.asset,
        type: lm.type,
        name: lm.label || reg.name,
        time: lm.time,
        x: reg.x,
        y: reg.y,
        z: sampleH(reg.x, reg.y),
      };
    });

  for (const r of regions) {
    r.heightAtCenter = sampleH(r.x, r.y);
  }

  // Compute OKLCH biome palette + vertex colors by height & slope
  const avgW = regions.reduce((a, r) => a + r.W, 0) / regions.length;
  const avgV = regions.reduce((a, r) => a + r.V, 0) / regions.length;
  const avgA = regions.reduce((a, r) => a + r.A, 0) / regions.length;
  const palette = buildBiomePaletteOKLCH(spec.global.biome, avgW, avgV, spec.global.B, avgA);

  const cDeep = hexToRgb01(palette.deepWater);
  const cShallow = hexToRgb01(palette.shallowWater);
  const cSand = hexToRgb01(palette.sand);
  const cGround = hexToRgb01(palette.ground);
  const cRock = hexToRgb01(palette.rock);
  const cSnow = hexToRgb01(palette.snow);

  const colors = new Float32Array(resolution * resolution * 3);
  const cellSpan = 2 / (resolution - 1);
  let sumH = 0;
  let sumSlope = 0;
  let waterCount = 0;

  for (let j = 0; j < resolution; j++) {
    for (let i = 0; i < resolution; i++) {
      const idx = j * resolution + i;
      const elev = h[idx];
      sumH += elev;
      if (elev <= waterLevel) waterCount++;

      const iL = Math.max(0, i - 1);
      const iR = Math.min(resolution - 1, i + 1);
      const jD = Math.max(0, j - 1);
      const jU = Math.min(resolution - 1, j + 1);
      const dx = (h[j * resolution + iR] - h[j * resolution + iL]) / (2 * cellSpan);
      const dy = (h[jU * resolution + i] - h[jD * resolution + i]) / (2 * cellSpan);
      const slope = Math.hypot(dx, dy);
      sumSlope += slope;

      let rgb: [number, number, number];
      if (elev < waterLevel - 0.04) rgb = cDeep;
      else if (elev < waterLevel) rgb = cShallow;
      else if (elev < waterLevel + 0.028) rgb = cSand;
      else if (slope > 0.72) rgb = cRock;
      else if (biomeDef.snowLine !== null && elev > waterLevel + biomeDef.snowLine * 0.55 && slope < 0.65) rgb = cSnow;
      else rgb = cGround;

      const shade = elev > waterLevel ? 0.92 + Math.min(0.18, (elev - waterLevel) * 0.25) : 1.0;
      colors[idx * 3] = Math.min(1, rgb[0] * shade);
      colors[idx * 3 + 1] = Math.min(1, rgb[1] * shade);
      colors[idx * 3 + 2] = Math.min(1, rgb[2] * shade);
    }
  }

  // Poisson-disc prop sampling (richer spacing for the 22×22 diorama slab)
  const samples = samplePoissonDisc(0.058, propsRand, 900);
  const props: PlacedProp[] = [];
  for (const pt of samples) {
    const z = sampleH(pt.x, pt.y);
    if (z <= waterLevel + 0.015) continue;

    // Keep clear of landmarks & path
    if (landmarks.some((lm) => Math.hypot(pt.x - lm.x, pt.y - lm.y) < 0.12)) continue;
    if (pathPoints.some((pp, k) => k % 2 === 0 && Math.hypot(pt.x - pp.x, pt.y - pp.y) < 0.042)) continue;

    // Check slope
    const eps = 0.02;
    const slope = Math.hypot(sampleH(pt.x + eps, pt.y) - sampleH(pt.x - eps, pt.y), sampleH(pt.x, pt.y + eps) - sampleH(pt.x, pt.y - eps)) / (2 * eps);
    if (slope > 0.88) continue;

    // Nearest region determines prop pool
    let nearest = spec.regions[0];
    let bestD = Infinity;
    for (let k = 0; k < regions.length; k++) {
      const d = Math.hypot(pt.x - regions[k].x, pt.y - regions[k].y);
      if (d < bestD) {
        bestD = d;
        nearest = spec.regions[k];
      }
    }

    const pool = nearest?.props ?? [];
    let asset: PropAssetKind =
      spec.global.biome === 'snow' ? 'pine' : spec.global.biome === 'city' ? 'building' : spec.global.biome === 'desert' ? 'rock' : 'tree';
    if (pool.length > 0) {
      const choice = pool[Math.floor(propsRand() * pool.length)];
      if (propsRand() > Math.min(1, choice.density + 0.45)) continue;
      asset = choice.asset;
    }

    props.push({
      asset,
      x: pt.x,
      y: pt.y,
      z,
      scale: 0.92 + propsRand() * 0.72,
      rotation: propsRand() * Math.PI * 2,
    });
  }

  return {
    spec,
    resolution,
    heights: h,
    waterLevel,
    waterQ,
    palette,
    regions,
    pathPoints,
    bridges,
    landmarks,
    props,
    colors,
    stats: {
      meanHeight: sumH / h.length,
      meanSlope: sumSlope / h.length,
      waterFraction: waterCount / h.length,
    },
  };
}
