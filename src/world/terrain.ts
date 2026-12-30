import { AudioDNA, TerrainField, TerrainPoint } from '../types';
import { mulberry32, Simplex2D } from './noise';

/** Piecewise linear spline evaluator (Minecraft-style terrain shaping curve). */
function evalSpline(x: number, points: ReadonlyArray<[number, number]>): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    if (x <= x1) {
      const t = (x - x0) / Math.max(0.0001, x1 - x0);
      // Smoothstep within each spline segment for natural cliff/plain transitions
      const s = t * t * (3 - 2 * t);
      return y0 + (y1 - y0) * s;
    }
  }
  return points[points.length - 1][1];
}

function normalizeField(arr: Float32Array): void {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] < min) min = arr[i];
    if (arr[i] > max) max = arr[i];
  }
  const span = Math.max(0.0001, max - min);
  for (let i = 0; i < arr.length; i++) {
    arr[i] = (arr[i] - min) / span;
  }
}

/**
 * Stage 1: Minecraft-style Multi-Noise + Spline Terrain Engine.
 * Combines 3 independent normalized 2D Simplex fields:
 *  - Continentalness (ocean -> coast -> broad plain -> high interior)
 *  - Erosion (low = sheer jagged crags, high = flat rolling plains/mesas)
 *  - Peaks & Valleys (folded ridge/valley carving for rivers & mountain spines)
 * ZERO circular masks, ZERO concentric rings.
 */
export function generateTerrain(dna: AudioDNA, resolution = 144): TerrainField {
  const rand = mulberry32(dna.seed);
  const contNoise = new Simplex2D(dna.seed + 11);
  const erosionNoise = new Simplex2D(dna.seed + 197);
  const pvNoise = new Simplex2D(dna.seed + 409);
  const warpX = new Simplex2D(dna.seed + 71);
  const warpZ = new Simplex2D(dna.seed + 139);

  // Bold song-driven multi-noise & spline personality
  const baseFreq = 1.25 + dna.arousal * 1.15 + Math.max(0, dna.bpm - 75) / 140;
  const warpStrength = 0.26 + dna.danceability * 0.34;
  const octaves = Math.max(4, Math.min(6, Math.round(4 + dna.grit * 2.0)));
  const seaLevel = 0.34;
  // Calm songs stay low & gentle (~0.7); heavy tracks soar dramatically (~2.15)
  const elevationScale = 0.68 + dna.energy * 0.85 + dna.arousal * 0.62;

  const offX = (rand() - 0.5) * 240;
  const offZ = (rand() - 0.5) * 240;

  // Precompute organic massif anchors directly from the song's real peaks[] (choruses/drops)
  const massifAnchors = dna.peaks.slice(0, 6).map((peak, i) => ({
    x: -0.34 + peak.t * 0.68 + (rand() - 0.5) * 0.08,
    z: (rand() - 0.5) * 0.56,
    radius: 0.14 + peak.intensity * 0.1,
    lift: peak.intensity * (0.14 + dna.arousal * 0.22 + dna.grit * 0.12),
    aspectX: 0.8 + ((i * 37) % 10) * 0.06,
    aspectZ: 0.8 + ((i * 53) % 10) * 0.06,
  }));

  const contArr = new Float32Array(resolution * resolution);
  const eroArr = new Float32Array(resolution * resolution);
  const pvArr = new Float32Array(resolution * resolution);
  const massifArr = new Float32Array(resolution * resolution);

  // Pass 1: Sample 3 independent domain-warped Simplex fields + warped peak massifs
  for (let gz = 0; gz < resolution; gz++) {
    const vz = gz / (resolution - 1);
    const nz = vz - 0.5;
    for (let gx = 0; gx < resolution; gx++) {
      const vx = gx / (resolution - 1);
      const nx = vx - 0.5;
      const idx = gz * resolution + gx;

      const wx = (warpX.fbm(vx * 2.1 + offX, vz * 2.1 + offZ, 3) - 0.5) * warpStrength;
      const wz = (warpZ.fbm(vx * 2.1 + offX, vz * 2.1 + offZ, 3) - 0.5) * warpStrength;
      const sx = vx + wx;
      const sz = vz + wz;

      contArr[idx] = contNoise.fbm(sx * baseFreq * 0.85 + offX, sz * baseFreq * 0.85 + offZ, 4, 2.0, 0.5);
      eroArr[idx] = erosionNoise.fbm(sx * baseFreq * 1.2 + offX * 0.6, sz * baseFreq * 1.2 - offZ * 0.4, octaves, 2.05, 0.52);
      const rawPV = pvNoise.fbm(sx * baseFreq * 1.7 - offX * 0.3, sz * baseFreq * 1.7 + offZ * 0.5, octaves, 2.08, 0.5);
      const folded = 1 - Math.abs(rawPV * 2 - 1);
      pvArr[idx] = folded * folded;

      // Warp distance to each song peak so massifs form organic ridges (never circles!)
      let mLift = 0;
      for (const m of massifAnchors) {
        const dx = (nx + wx * 0.45 - m.x) * m.aspectX;
        const dz = (nz + wz * 0.45 - m.z) * m.aspectZ;
        const d = Math.hypot(dx, dz);
        if (d < m.radius) {
          const t = 1 - d / m.radius;
          mLift = Math.max(mLift, t * t * (3 - 2 * t) * m.lift);
        }
      }
      massifArr[idx] = mLift;
    }
  }

  // Normalize all 3 fields cleanly to [0..1] BEFORE splines
  normalizeField(contArr);
  normalizeField(eroArr);
  normalizeField(pvArr);

  // True musical intensity (avoids penalizing dynamic 1980s rock/metal masters vs loudness-war pop)
  const intensity = dna.arousal * 0.55 + dna.grit * 0.25 + dna.energy * 0.2;

  // Bold song-driven continentalness: calm = wide oceans/beaches, intense = broad mountain continents
  const contBias = (intensity - 0.42) * 0.28;
  const inlandLift = Math.max(0, intensity - 0.35) * 0.22;
  const contSpline: ReadonlyArray<[number, number]> = [
    [0.0, 0.04],
    [Math.max(0.08, 0.22 - contBias), 0.16],  // deep ocean basin
    [Math.max(0.14, 0.32 - contBias), 0.31],  // shallow coastal shelf
    [Math.max(0.2, 0.42 - contBias), 0.36],   // sandy beach
    [Math.max(0.28, 0.54 - contBias), 0.42 + inlandLift * 0.45], // coastal plain / foothills
    [0.7, 0.5 + inlandLift * 0.75],           // inland plains / highlands
    [0.84, 0.72 + inlandLift * 0.4],          // steep mountain belt
    [1.0, 0.92],                              // high continental spine
  ];

  // Intensity shifts HOW MUCH of the map allows mountains (calm = mostly flat, intense = dramatic ranges!)
  const flatThreshold = Math.min(0.85, 0.36 + intensity * 0.45);
  const sharpBoost = 0.42 + intensity * 1.15 + dna.grit * 0.35;
  const erosionSpline: ReadonlyArray<[number, number]> = [
    [0.0, 1.35 * sharpBoost],
    [flatThreshold * 0.55, 0.95 * sharpBoost],
    [flatThreshold, 0.48 * Math.max(0.6, sharpBoost * 0.75)],
    [Math.min(0.95, flatThreshold + 0.18), 0.16],
    [1.0, 0.04],
  ];

  // Peaks & Valleys offset: calmer troughs, strong rising spines starting earlier
  const pvSpline: ReadonlyArray<[number, number]> = [
    [0.0, -0.11],  // valley / gorge
    [0.24, -0.02],
    [0.42, 0.02],  // quiet plain band
    [0.68, 0.22],
    [1.0, 0.48],   // towering mountain spine
  ];

  const heights = new Float32Array(resolution * resolution);
  let landCells = 0;
  let maxHeight = 0;

  for (let i = 0; i < heights.length; i++) {
    const c = evalSpline(contArr[i], contSpline);
    const eMult = evalSpline(eroArr[i], erosionSpline);
    const pv = evalSpline(pvArr[i], pvSpline);

    // Ramp full mountain relief in cleanly past the sandy beach
    const landMask = Math.max(0, Math.min(1, (c - 0.36) / 0.12));
    const baseH = c + pv * eMult * landMask;
    const h = Math.max(0, Math.min(1, baseH + massifArr[i] * (0.4 + landMask * 0.6)));
    heights[i] = h;
  }

  // 1 light pass of adaptive smoothing: kills 1-vertex aliasing spikes while
  // keeping epic mountain ridges & cliffs sharp (inversely scaled by song grit).
  const smoothBlend = 0.45 - dna.grit * 0.27; // calm ~0.45, gritty ~0.18
  const smoothed = new Float32Array(heights);
  for (let gz = 1; gz < resolution - 1; gz++) {
    for (let gx = 1; gx < resolution - 1; gx++) {
      const idx = gz * resolution + gx;
      const avg =
        (heights[idx - 1] +
          heights[idx + 1] +
          heights[idx - resolution] +
          heights[idx + resolution]) *
        0.25;
      smoothed[idx] = heights[idx] * (1 - smoothBlend) + avg * smoothBlend;
    }
  }
  heights.set(smoothed);

  for (let i = 0; i < heights.length; i++) {
    if (heights[i] > seaLevel) landCells++;
    if (heights[i] > maxHeight) maxHeight = heights[i];
  }

  // Compute objective slope / ruggedness across land
  let slopeSum = 0;
  let slopeSamples = 0;
  for (let gz = 1; gz < resolution - 1; gz += 2) {
    for (let gx = 1; gx < resolution - 1; gx += 2) {
      const idx = gz * resolution + gx;
      if (heights[idx] <= seaLevel) continue;
      const dx = Math.abs(heights[idx + 1] - heights[idx - 1]);
      const dz = Math.abs(heights[idx + resolution] - heights[idx - resolution]);
      slopeSum += Math.hypot(dx, dz);
      slopeSamples++;
    }
  }
  const ruggedness = Math.max(0, Math.min(1, (slopeSum / Math.max(1, slopeSamples)) * 9.0));

  // Extract natural topological features across the full cube
  const rawPeaks: TerrainPoint[] = [];
  const rawValleys: TerrainPoint[] = [];
  const rawCoasts: TerrainPoint[] = [];
  const stride = 3;

  for (let gz = stride * 2; gz < resolution - stride * 2; gz += stride) {
    for (let gx = stride * 2; gx < resolution - stride * 2; gx += stride) {
      const h = heights[gz * resolution + gx];
      const nx = gx / (resolution - 1) - 0.5;
      const nz = gz / (resolution - 1) - 0.5;

      if (h >= seaLevel - 0.005 && h <= seaLevel + 0.055) {
        rawCoasts.push({ x: nx, z: nz, h });
      }
      if (h <= seaLevel + 0.06) continue;

      let isMax = true;
      let isMin = true;
      for (let dz = -stride; dz <= stride; dz += stride) {
        for (let dx = -stride; dx <= stride; dx += stride) {
          if (dx === 0 && dz === 0) continue;
          const nh = heights[(gz + dz) * resolution + (gx + dx)];
          if (nh > h) isMax = false;
          if (nh < h) isMin = false;
        }
      }
      if (isMax) rawPeaks.push({ x: nx, z: nz, h });
      else if (isMin && h < seaLevel + 0.25) rawValleys.push({ x: nx, z: nz, h });
    }
  }

  const pickSpaced = (pts: TerrainPoint[], maxCount: number, minDist: number): TerrainPoint[] => {
    const out: TerrainPoint[] = [];
    for (const p of pts) {
      if (out.length >= maxCount) break;
      if (out.every((q) => Math.hypot(p.x - q.x, p.z - q.z) >= minDist)) out.push(p);
    }
    return out;
  };

  rawPeaks.sort((a, b) => b.h - a.h);
  rawValleys.sort((a, b) => a.h - b.h);
  const peaks = pickSpaced(rawPeaks, 7, 0.14);
  const valleys = pickSpaced(rawValleys, 5, 0.14);
  const coasts = pickSpaced(
    rawCoasts.sort((a, b) => Math.abs(a.h - (seaLevel + 0.02)) - Math.abs(b.h - (seaLevel + 0.02))),
    5,
    0.18
  );

  // Downhill river hydrology from the highest peak toward the sea
  const sampleH = (nx: number, nz: number): number => {
    const gx = Math.max(0, Math.min(resolution - 1, Math.round((nx + 0.5) * (resolution - 1))));
    const gz = Math.max(0, Math.min(resolution - 1, Math.round((nz + 0.5) * (resolution - 1))));
    return heights[gz * resolution + gx];
  };

  const river: Array<{ x: number; z: number }> = [];
  if (peaks[0]) {
    let rx = peaks[0].x;
    let rz = peaks[0].z;
    const step = 1 / resolution;
    for (let s = 0; s < 75; s++) {
      const ch = sampleH(rx, rz);
      if (ch <= seaLevel || Math.abs(rx) > 0.48 || Math.abs(rz) > 0.48) break;
      river.push({ x: rx, z: rz });
      let bestNx = rx;
      let bestNz = rz;
      let bestNh = ch;
      for (let d = 0; d < 8; d++) {
        const ang = (d / 8) * Math.PI * 2;
        const nx = rx + Math.cos(ang) * step * 1.6;
        const nz = rz + Math.sin(ang) * step * 1.6;
        const nh = sampleH(nx, nz);
        if (nh < bestNh) {
          bestNh = nh;
          bestNx = nx;
          bestNz = nz;
        }
      }
      if (bestNx === rx && bestNz === rz) {
        const mag = Math.hypot(rx, rz) || 0.01;
        rx += (rx / mag) * step * 1.9 + (rand() - 0.5) * step * 1.2;
        rz += (rz / mag) * step * 1.9 + (rand() - 0.5) * step * 1.2;
      } else {
        rx = bestNx;
        rz = bestNz;
      }
    }
  }

  return {
    seed: dna.seed,
    resolution,
    heights,
    seaLevel,
    elevationScale,
    river,
    features: { peaks, valleys, coasts },
    summary: {
      landRatio: landCells / (resolution * resolution),
      maxHeight,
      ruggedness,
      peakCount: peaks.length,
      valleyCount: valleys.length,
      coastCount: coasts.length,
      hasRiver: river.length > 3,
      graphProjection: 'diagonal',
    },
  };
}
