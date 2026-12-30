import { AudioDNA, Landmark, LandmarkKind, PropPlacement, WorldMap } from '../types';
import { fbm2D, mulberry32, ridgedFbm2D } from './noise';
import { selectPalette, selectWeather } from './palettes';

export const BIOME_INDEX = {
  deep_water: 0,
  shallow_water: 1,
  sand: 2,
  meadow: 3,
  forest: 4,
  highland: 5,
  rock: 6,
  snow: 7,
  volcanic: 8,
} as const;

const BIOME_LABELS = [
  'Deep Sea',
  'Shallows',
  'Coastal Sand',
  'Meadowland',
  'Deep Forest',
  'Highlands',
  'Crag Rock',
  'Alpine Snow',
  'Volcanic Ridge',
];

function sampleTimeline(dna: AudioDNA, t: number): { energy: number; bass: number; treble: number } {
  const tl = dna.timeline;
  if (tl.length === 0) return { energy: 0.5, bass: 0.5, treble: 0.5 };
  const f = Math.max(0, Math.min(1, t)) * (tl.length - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(tl.length - 1, i0 + 1);
  const a = f - i0;
  return {
    energy: tl[i0].energy * (1 - a) + tl[i1].energy * a,
    bass: tl[i0].bass * (1 - a) + tl[i1].bass * a,
    treble: tl[i0].treble * (1 - a) + tl[i1].treble * a,
  };
}

function classifyBiome(
  h: number,
  seaLevel: number,
  dna: AudioDNA,
  localMoisture: number
): number {
  if (h < seaLevel - 0.08) return BIOME_INDEX.deep_water;
  if (h < seaLevel) return BIOME_INDEX.shallow_water;
  if (h < seaLevel + 0.045) return BIOME_INDEX.sand;

  const isVolcanic = dna.arousal > 0.62 && dna.valence < 0.48 && dna.bass > 0.52;
  if (h > 0.78) {
    return isVolcanic ? BIOME_INDEX.volcanic : BIOME_INDEX.snow;
  }
  if (h > 0.64) {
    return isVolcanic && dna.grit > 0.42 ? BIOME_INDEX.volcanic : BIOME_INDEX.rock;
  }
  if (h > 0.49) return BIOME_INDEX.highland;
  if (localMoisture > 0.46 - dna.bass * 0.14) return BIOME_INDEX.forest;
  return BIOME_INDEX.meadow;
}

function pickLandmarkKind(index: number, h: number, seaLevel: number, dna: AudioDNA): LandmarkKind {
  if (h < seaLevel + 0.07) return index === 0 ? 'harbor' : 'lighthouse';
  if (h > 0.72) return dna.arousal > 0.6 ? 'tower' : 'summit';
  if (dna.valence > 0.55) return index % 2 === 0 ? 'observatory' : 'campfire';
  return index % 2 === 0 ? 'ruins' : 'tower';
}

export function generateWorld(dna: AudioDNA, resolution = 112): WorldMap {
  const rand = mulberry32(dna.seed);
  const heights = new Float32Array(resolution * resolution);
  const biomes = new Uint8Array(resolution * resolution);
  const palette = selectPalette(dna);
  const weather = selectWeather(dna);

  const seaLevel = 0.29 + (0.5 - dna.energy) * 0.05;
  const jagged = 0.25 + dna.grit * 0.55 + Math.max(0, dna.bpm - 85) / 170;
  const noiseScale = 2.6 + dna.arousal * 1.65;
  const elevationScale = 0.9 + dna.energy * 0.75 + dna.arousal * 0.35;

  const biomeCounts = new Uint32Array(BIOME_LABELS.length);

  for (let gz = 0; gz < resolution; gz++) {
    const vz = gz / (resolution - 1);
    const nz = vz - 0.5;
    for (let gx = 0; gx < resolution; gx++) {
      const vx = gx / (resolution - 1);
      const nx = vx - 0.5;

      // Slight organic domain warp so coastlines feel hand-drawn
      const warpX = (fbm2D(vx * 3.1, vz * 3.1, dna.seed + 71, 3) - 0.5) * 0.19;
      const warpZ = (fbm2D(vx * 3.1, vz * 3.1, dna.seed + 193, 3) - 0.5) * 0.19;
      const dist = Math.hypot((nx + warpX * 0.45) * 1.06, (nz + warpZ * 0.45) * 1.24);

      const base = fbm2D(
        (vx + warpX) * noiseScale,
        (vz + warpZ) * noiseScale,
        dna.seed,
        5
      );
      const ridge = ridgedFbm2D(
        (vx + warpX * 0.5) * (noiseScale * 1.15),
        (vz + warpZ * 0.5) * (noiseScale * 1.15),
        dna.seed + 409,
        4
      );

      // Song timeline shapes height across X axis (intro -> peaks -> outro)
      const timelineSample = sampleTimeline(dna, vx);
      const timelineBoost = (timelineSample.energy - 0.38) * 0.28 + (timelineSample.bass - 0.4) * 0.08;

      // Smooth island envelope
      const falloff = Math.max(0, 1 - Math.pow(dist / 0.49, 2.25));
      const combined = base * (1 - jagged * 0.42) + ridge * (jagged * 0.42);
      const h = Math.max(0, Math.min(1, falloff * (0.28 + combined * 0.88 + timelineBoost)));

      const idx = gz * resolution + gx;
      heights[idx] = h;

      const moisture = fbm2D(vx * 4.2, vz * 4.2, dna.seed + 911, 3);
      const biome = classifyBiome(h, seaLevel, dna, moisture);
      biomes[idx] = biome;
      if (biome >= 2) biomeCounts[biome]++;
    }
  }

  // Find dominant land biome
  let domIdx = BIOME_INDEX.meadow;
  let domCount = 0;
  for (let b = 2; b < biomeCounts.length; b++) {
    if (biomeCounts[b] > domCount) {
      domCount = biomeCounts[b];
      domIdx = b as typeof domIdx;
    }
  }

  // Sample height helper at normalized [-0.5..0.5]
  const sampleH = (nx: number, nz: number): number => {
    const gx = Math.max(0, Math.min(resolution - 1, Math.round((nx + 0.5) * (resolution - 1))));
    const gz = Math.max(0, Math.min(resolution - 1, Math.round((nz + 0.5) * (resolution - 1))));
    return heights[gz * resolution + gx];
  };

  // Place landmarks aligned to musical peak timestamps along the island
  const landmarks: Landmark[] = dna.peaks.slice(0, 6).map((peak, i) => {
    const targetX = -0.34 + peak.t * 0.68;
    let bestX = targetX;
    let bestZ = (rand() - 0.5) * 0.36;
    let bestScore = -999;

    for (let attempt = 0; attempt < 28; attempt++) {
      const cx = targetX + (rand() - 0.5) * 0.14;
      const cz = (rand() - 0.5) * 0.44;
      if (Math.hypot(cx, cz) > 0.41) continue;
      const ch = sampleH(cx, cz);
      if (ch < seaLevel + 0.025) continue;
      const score = ch * 1.4 - Math.abs(cx - targetX) * 2.2;
      if (score > bestScore) {
        bestScore = score;
        bestX = cx;
        bestZ = cz;
      }
    }

    const h = sampleH(bestX, bestZ);
    const kind = pickLandmarkKind(i, h, seaLevel, dna);
    const name = dna.landmarkNames[i] ?? peak.label;

    return {
      id: `lm-${i}-${dna.level}`,
      kind,
      name,
      x: bestX,
      z: bestZ,
      height: h,
      time: peak.time,
      t: peak.t,
      intensity: peak.intensity,
    };
  });

  // Trace one downhill river from highest interior point
  let peakX = 0;
  let peakZ = 0;
  let peakH = 0;
  for (let gz = Math.floor(resolution * 0.2); gz < resolution * 0.8; gz += 2) {
    for (let gx = Math.floor(resolution * 0.2); gx < resolution * 0.8; gx += 2) {
      const h = heights[gz * resolution + gx];
      if (h > peakH) {
        peakH = h;
        peakX = gx / (resolution - 1) - 0.5;
        peakZ = gz / (resolution - 1) - 0.5;
      }
    }
  }
  const river: Array<{ x: number; z: number }> = [];
  let rx = peakX;
  let rz = peakZ;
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
      rx += (rand() - 0.5) * step * 1.5;
      rz += (rand() < 0.5 ? -1 : 1) * step * 1.5;
    } else {
      rx = bestNx;
      rz = bestNz;
    }
  }

  // Scatter instanced props efficiently (1 draw call per kind!)
  const props: PropPlacement[] = [];
  const targetProps = 420;
  for (let i = 0; i < targetProps * 3 && props.length < targetProps; i++) {
    const px = (rand() - 0.5) * 0.88;
    const pz = (rand() - 0.5) * 0.88;
    const gx = Math.max(0, Math.min(resolution - 1, Math.round((px + 0.5) * (resolution - 1))));
    const gz = Math.max(0, Math.min(resolution - 1, Math.round((pz + 0.5) * (resolution - 1))));
    const idx = gz * resolution + gx;
    const biome = biomes[idx];
    const h = heights[idx];
    if (h < seaLevel + 0.03) continue;

    // Keep clear radius around landmarks
    if (landmarks.some((l) => Math.hypot(l.x - px, l.z - pz) < 0.045)) continue;

    if (biome === BIOME_INDEX.forest || biome === BIOME_INDEX.meadow) {
      if (biome === BIOME_INDEX.meadow && rand() > 0.32) continue;
      props.push({
        x: px,
        y: h,
        z: pz,
        scale: 0.72 + rand() * 0.65,
        rotation: rand() * Math.PI * 2,
        kind: dna.valence > 0.5 ? 'tree' : 'pine',
      });
    } else if (biome === BIOME_INDEX.highland || biome === BIOME_INDEX.rock) {
      if (rand() > 0.45) continue;
      props.push({
        x: px,
        y: h,
        z: pz,
        scale: 0.65 + rand() * 0.85,
        rotation: rand() * Math.PI * 2,
        kind: 'rock',
      });
    } else if (biome === BIOME_INDEX.volcanic || biome === BIOME_INDEX.snow) {
      if (rand() > 0.25) continue;
      props.push({
        x: px,
        y: h,
        z: pz,
        scale: 0.7 + rand() * 0.75,
        rotation: rand() * Math.PI * 2,
        kind: 'crystal',
      });
    }
  }

  return {
    dna,
    resolution,
    heights,
    biomes,
    seaLevel,
    elevationScale,
    palette,
    weather,
    landmarks,
    props,
    dominantBiome: BIOME_LABELS[domIdx],
    river,
  };
}
