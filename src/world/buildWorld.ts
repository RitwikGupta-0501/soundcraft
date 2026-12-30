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
 * Faithful client-side implementation of Sections 5 & 6:
 *  - Seed-varied/rotated S-curve region layout
 *  - Domain-warped Gaussian softmax blending
 *  - fBm + ridged + landform modifiers
 *  - Exact post-processing order: erosion -> quantile water q -> path + bridges -> landmark pads
 */
export function buildWorldFromSpec(
  spec: WorldSpec,
  resolution = 161,
  erosionIterations = 4
): BuiltWorld {
  const layoutRand = mulberry32(deriveSeed32(spec.seed, 'layout', spec.generatorVersion));
  const noiseSeed = deriveSeed32(spec.seed, 'noise', spec.generatorVersion);
  const propsRand = mulberry32(deriveSeed32(spec.seed, 'props', spec.generatorVersion));

  const noise = new Simplex2D(noiseSeed);
  const biomeDef = BIOME_DEFAULTS[spec.global.biome];
  const gain = spec.global.gain || 0.4 + 0.15 * spec.global.Hi;

  const fractal = (x: number, y: number, ridged: boolean): number => {
    let sum = 0;
    let norm = 0;
    let amp = 1;
    let freq = 1.8;
    for (let k = 0; k < 5; k++) {
      let n = noise.noise(x * freq, y * freq) * 2 - 1; // [-1, 1]
      if (ridged) n = 2 * (1 - Math.abs(n)) * (1 - Math.abs(n)) - 1;
      sum += amp * n;
      norm += amp;
      amp *= gain;
      freq *= 2;
    }
    return sum / norm;
  };

  // Seed-varied rotation & mirror on the S-curve so songs don't all share one diagonal
  const angle = layoutRand() * Math.PI * 2;
  const mirror = layoutRand() < 0.5 ? 1 : -1;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);

  const count = Math.max(1, spec.regions.length);
  const regions: PlacedRegion[] = spec.regions.map((r, i) => {
    const u = count === 1 ? 0.5 : i / (count - 1);
    const lx = (u * 2 - 1) * 0.62;
    const ly = Math.sin(u * Math.PI * 2) * 0.34 * mirror;
    const rx = lx * cosA - ly * sinA;
    const ry = lx * sinA + ly * cosA;
    const sigma = 0.6 * Math.sqrt(Math.max(0.08, r.share));
    const base = 0.06 + 0.42 * Math.pow(r.E, 1.25);
    const amp = (0.06 + 0.28 * r.R) * LANDFORM_AMP_MULT[r.landform] * biomeDef.heightScale;
    const ridge = r.landform === 'peaks' ? 1 : smoothstep(0.5, 0.8, r.R);
    return {
      type: r.type,
      name: r.name,
      x: rx,
      y: ry,
      sigma,
      base,
      amp,
      ridge,
      landform: r.landform,
      water: r.water,
      E: r.E,
      R: r.R,
      W: r.W,
      V: r.V,
      A: r.A,
      heightAtCenter: base,
    };
  });

  // Pass 1: Precompute domain-warped fBm + ridged noise fields and normalize to [0..1]
  // (Prevents 5-octave averaging from squashing relief into [-0.25, 0.25].)
  const totalCells = resolution * resolution;
  const fbmField = new Float32Array(totalCells);
  const ridgeField = new Float32Array(totalCells);
  const warpXField = new Float32Array(totalCells);
  const warpYField = new Float32Array(totalCells);

  let fbmMin = Infinity;
  let fbmMax = -Infinity;
  let ridgeMin = Infinity;
  let ridgeMax = -Infinity;

  for (let j = 0; j < resolution; j++) {
    const y = (2 * j) / (resolution - 1) - 1;
    for (let i = 0; i < resolution; i++) {
      const x = (2 * i) / (resolution - 1) - 1;
      const idx = j * resolution + i;
      const wx = x + 0.16 * fractal(x + 5.2, y + 1.3, false);
      const wy = y + 0.16 * fractal(x - 3.7, y + 8.1, false);
      warpXField[idx] = wx;
      warpYField[idx] = wy;

      const fVal = fractal(wx * 1.15, wy * 1.15, false);
      const rVal = fractal(wx * 1.35 + 3.1, wy * 1.35 - 2.4, true);
      fbmField[idx] = fVal;
      ridgeField[idx] = rVal;
      if (fVal < fbmMin) fbmMin = fVal;
      if (fVal > fbmMax) fbmMax = fVal;
      if (rVal < ridgeMin) ridgeMin = rVal;
      if (rVal > ridgeMax) ridgeMax = rVal;
    }
  }

  const fbmSpan = Math.max(1e-6, fbmMax - fbmMin);
  const ridgeSpan = Math.max(1e-6, ridgeMax - ridgeMin);
  for (let k = 0; k < totalCells; k++) {
    fbmField[k] = (fbmField[k] - fbmMin) / fbmSpan;
    const rn = (ridgeField[k] - ridgeMin) / ridgeSpan;
    // Folded sharp ridge curve so mountain spines soar dramatically above valleys
    ridgeField[k] = rn * rn;
  }

  // Pass 2: Domain-warped Gaussian softmax blending + sculptural relief
  const h = new Float32Array(totalCells);
  const dArr = new Float32Array(regions.length);
  const wArr = new Float32Array(regions.length);

  for (let j = 0; j < resolution; j++) {
    for (let i = 0; i < resolution; i++) {
      const idx = j * resolution + i;
      const wx = warpXField[idx];
      const wy = warpYField[idx];
      const x = (2 * i) / (resolution - 1) - 1;
      const y = (2 * j) / (resolution - 1) - 1;

      let dMin = Infinity;
      for (let k = 0; k < regions.length; k++) {
        const reg = regions[k];
        const dk = ((wx - reg.x) ** 2 + (wy - reg.y) ** 2) / (2 * reg.sigma ** 2);
        dArr[k] = dk;
        if (dk < dMin) dMin = dk;
      }

      let W = 0;
      let base = 0;
      let amp = 0;
      let ridge = 0;
      let regE = 0;
      let plateauW = 0;
      let canyonW = 0;
      let lakeW = 0;
      let islandW = 0;

      for (let k = 0; k < regions.length; k++) {
        const w = Math.exp(dMin - dArr[k]);
        wArr[k] = w;
        const reg = regions[k];
        W += w;
        base += w * reg.base;
        amp += w * reg.amp;
        ridge += w * reg.ridge;
        regE += w * reg.E;
        if (reg.landform === 'plateau') plateauW += w;
        if (reg.landform === 'canyon') canyonW += w;
        if (reg.landform === 'islands') islandW += w;
        if (reg.water === 'lake') lakeW += w;
      }

      const lam = ridge / W;
      const avgE = regE / W;
      // Centered fBm [-0.5..0.5] for smooth plains/hills/valleys;
      // sharp folded ridge spines only blend in as lam (peaks / high R) increases.
      const fbmVal = fbmField[idx] - 0.5;
      const ridgeVal = ridgeField[idx];
      const shape = (1 - lam) * (fbmVal * 1.15) + lam * (ridgeVal * 1.25 - 0.18);

      // Organic massif lift ONLY for true mountain regions (peaks or intense+rugged sections)
      let massifLift = 0;
      for (let k = 0; k < regions.length; k++) {
        const reg = regions[k];
        if (reg.landform === 'peaks' || (reg.R > 0.62 && reg.E > 0.58)) {
          const dist = Math.hypot(wx - reg.x, wy - reg.y);
          const rad = reg.sigma * 0.92;
          if (dist < rad) {
            const t = 1 - dist / rad;
            const smooth = t * t * (3 - 2 * t);
            const rScale = 0.35 + 0.65 * reg.R;
            const strength = (0.12 + 0.24 * reg.E) * rScale * (reg.landform === 'peaks' ? 1.25 : 0.8);
            massifLift = Math.max(massifLift, smooth * strength * (0.45 + 0.55 * ridgeVal));
          }
        }
      }

      let elev = base / W + (amp / W) * (1.25 + avgE * 0.65) * shape + massifLift;

      // Special landform modifiers blended by region weight
      if (plateauW > 0.01) {
        const steps = 6;
        const terraced = Math.round(elev * steps) / steps;
        elev = elev * (1 - (plateauW / W) * 0.65) + terraced * ((plateauW / W) * 0.65);
      }
      if (canyonW > 0.01) {
        const ch = 1 - Math.min(1, Math.abs(fbmVal) / 0.14);
        elev -= ch * 0.18 * (canyonW / W);
      }
      if (islandW > 0.01) {
        elev -= 0.1 * (islandW / W);
      }
      if (lakeW > 0.01) {
        const nearestLake = regions.reduce((best, r) => {
          if (r.water !== 'lake') return best;
          const d = Math.hypot(x - r.x, y - r.y);
          return d < best ? d : best;
        }, 99);
        if (nearestLake < 0.24) {
          elev -= (1 - nearestLake / 0.24) * 0.2 * (lakeW / W);
        }
      }

      h[idx] = elev;
    }
  }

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
