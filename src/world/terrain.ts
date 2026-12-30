import { AudioDNA, TerrainField, TerrainPoint, TimelineSample } from '../types';
import { mulberry32, Simplex2D } from './noise';

function sampleTimeline(timeline: TimelineSample[], t: number): TimelineSample {
  if (timeline.length === 0) {
    return { t, time: 0, energy: 0.5, bass: 0.5, mid: 0.5, treble: 0.5, brightness: 0.5, grit: 0.3 };
  }
  const f = Math.max(0, Math.min(1, t)) * (timeline.length - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(timeline.length - 1, i0 + 1);
  const a = f - i0;
  const s0 = timeline[i0];
  const s1 = timeline[i1];
  return {
    t,
    time: s0.time * (1 - a) + s1.time * a,
    energy: s0.energy * (1 - a) + s1.energy * a,
    bass: s0.bass * (1 - a) + s1.bass * a,
    mid: s0.mid * (1 - a) + s1.mid * a,
    treble: s0.treble * (1 - a) + s1.treble * a,
    brightness: s0.brightness * (1 - a) + s1.brightness * a,
    grit: s0.grit * (1 - a) + s1.grit * a,
  };
}

/**
 * Stage 1: Generates a PURE physical TerrainField strictly from the song's
 * acoustic DNA and timeline graph (zero lyrics, zero LLM, zero forced craters).
 */
export function generateTerrain(dna: AudioDNA, resolution = 112): TerrainField {
  const rand = mulberry32(dna.seed);
  const elevNoise = new Simplex2D(dna.seed);
  const ridgeNoise = new Simplex2D(dna.seed + 409);
  const warpNoiseX = new Simplex2D(dna.seed + 71);
  const warpNoiseZ = new Simplex2D(dna.seed + 193);

  const frequency = 1.6 + dna.arousal * 1.8 + Math.max(0, dna.bpm - 75) / 140;
  const octaves = Math.max(4, Math.min(7, Math.round(4 + dna.grit * 2.4 + dna.arousal * 0.8)));
  const persistence = 0.45 + dna.grit * 0.16;
  const ridgeWeight = 0.22 + dna.energy * 0.34 + dna.grit * 0.28;
  const domainWarp = 0.26 + dna.danceability * 0.34 + dna.brightness * 0.16;
  const redistribution = 0.9 + (1 - dna.energy) * 0.65;
  const seaLevel = 0.33 + (0.5 - dna.energy) * 0.14;
  const elevationScale = 0.95 + dna.energy * 0.78 + dna.arousal * 0.38;

  const projectionIdx = dna.seed % 3;
  const graphProjection: 'linear' | 'radial' | 'diagonal' =
    projectionIdx === 0 ? 'linear' : projectionIdx === 1 ? 'radial' : 'diagonal';
  const graphAngle = rand() * Math.PI * 2;
  const cosG = Math.cos(graphAngle);
  const sinG = Math.sin(graphAngle);

  const offsetX = (rand() - 0.5) * 180;
  const offsetZ = (rand() - 0.5) * 180;

  // Pass 1: Merge song timeline graph with domain-warped 2D Simplex noise
  const rawNoise = new Float32Array(resolution * resolution);
  let minRaw = Infinity;
  let maxRaw = -Infinity;

  for (let gz = 0; gz < resolution; gz++) {
    const vz = gz / (resolution - 1);
    const nz = vz - 0.5;
    for (let gx = 0; gx < resolution; gx++) {
      const vx = gx / (resolution - 1);
      const nx = vx - 0.5;

      let songT = vx;
      if (graphProjection === 'linear') {
        songT = Math.max(0, Math.min(1, nx * cosG + nz * sinG + 0.5));
      } else if (graphProjection === 'radial') {
        songT = Math.max(0, Math.min(1, Math.hypot(nx, nz) * 2.1));
      } else {
        songT = Math.max(0, Math.min(1, (nx * cosG - nz * sinG) * 0.8 + Math.sin(nz * 5.0) * 0.12 + 0.5));
      }

      const music = sampleTimeline(dna.timeline, songT);
      const localWarp = domainWarp * (0.75 + music.bass * 0.55);
      const wx = (warpNoiseX.fbm(vx * 2.2 + offsetX, vz * 2.2 + offsetZ, 3) - 0.5) * localWarp;
      const wz = (warpNoiseZ.fbm(vx * 2.2 + offsetX, vz * 2.2 + offsetZ, 3) - 0.5) * localWarp;

      const sx = (vx + wx) * frequency + offsetX;
      const sz = (vz + wz) * frequency + offsetZ;

      const base = elevNoise.fbm(sx, sz, octaves, 2.04, persistence);
      const ridge = ridgeNoise.ridgedFbm(
        sx * (1.05 + music.treble * 0.35),
        sz * (1.05 + music.treble * 0.35),
        Math.max(3, octaves - 1),
        2.08,
        persistence
      );

      const noiseVal = base * (1 - ridgeWeight) + ridge * ridgeWeight;
      const musicVal = music.energy * 0.65 + music.bass * 0.35;
      const merged = noiseVal * 0.68 + musicVal * 0.32;

      const idx = gz * resolution + gx;
      rawNoise[idx] = merged;
      if (merged < minRaw) minRaw = merged;
      if (merged > maxRaw) maxRaw = merged;
    }
  }

  // Pass 2: Full [0..1] normalization + NOISE-WARPED irregular ocean boundary (never circular!)
  const heights = new Float32Array(resolution * resolution);
  const rawSpan = Math.max(0.0001, maxRaw - minRaw);
  const maskNoise = new Simplex2D(dna.seed + 557);
  let landCells = 0;
  let maxHeight = 0;

  for (let gz = 0; gz < resolution; gz++) {
    const vz = gz / (resolution - 1);
    const nz = vz - 0.5;
    for (let gx = 0; gx < resolution; gx++) {
      const vx = gx / (resolution - 1);
      const nx = vx - 0.5;
      const idx = gz * resolution + gx;

      const norm = (rawNoise[idx] - minRaw) / rawSpan;
      const shaped = Math.pow(Math.max(0, norm), redistribution);

      // Rotate & noise-warp the edge distance so coastlines form wild bays, straits & peninsulas
      const rx = nx * cosG - nz * sinG;
      const rz = nx * sinG + nz * cosG;
      const aniso = Math.hypot(rx * 1.15, rz * 0.85) * 2.0;
      const edgeWarp = (maskNoise.fbm(vx * 3.0 + offsetX * 0.25, vz * 3.0 + offsetZ * 0.25, 3) - 0.5) * 0.62;
      const edgeDist = Math.max(0, aniso + edgeWarp);
      const edgeFade = edgeDist < 0.52 ? 1.0 : Math.max(0, 1 - Math.pow((edgeDist - 0.52) / 0.52, 1.55));
      const h = Math.max(0, Math.min(1, shaped * edgeFade));
      heights[idx] = h;
      if (h > seaLevel) landCells++;
      if (h > maxHeight) maxHeight = h;
    }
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
  const ruggedness = Math.max(0, Math.min(1, (slopeSum / Math.max(1, slopeSamples)) * 9.5));

  // Extract natural topological features (peaks, valleys, coastal coves)
  const rawPeaks: TerrainPoint[] = [];
  const rawValleys: TerrainPoint[] = [];
  const rawCoasts: TerrainPoint[] = [];
  const stride = 3;

  for (let gz = stride * 2; gz < resolution - stride * 2; gz += stride) {
    for (let gx = stride * 2; gx < resolution - stride * 2; gx += stride) {
      const h = heights[gz * resolution + gx];
      const nx = gx / (resolution - 1) - 0.5;
      const nz = gz / (resolution - 1) - 0.5;
      if (Math.hypot(nx, nz) > 0.44) continue;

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
    for (let s = 0; s < 55; s++) {
      const ch = sampleH(rx, rz);
      if (ch <= seaLevel) break;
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
      graphProjection,
    },
  };
}
