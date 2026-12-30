import { AudioDNA, Landmark, LandmarkKind, PropPlacement, RegionLabel, WorldMap } from '../types';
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
  if (h < seaLevel + 0.085) return index === 0 ? 'harbor' : 'lighthouse';
  if (h > 0.68) return dna.arousal > 0.58 ? 'tower' : 'summit';
  if (dna.valence > 0.54) return index % 2 === 0 ? 'observatory' : 'campfire';
  return index % 2 === 0 ? 'ruins' : 'tower';
}

export function generateWorld(dna: AudioDNA, resolution = 112): WorldMap {
  const rand = mulberry32(dna.seed);
  const heights = new Float32Array(resolution * resolution);
  const biomes = new Uint8Array(resolution * resolution);
  const palette = selectPalette(dna);
  const weather = selectWeather(dna);

  const seaLevel = 0.24 + (0.5 - dna.energy) * 0.14 + (rand() - 0.5) * 0.08;
  const jagged = 0.25 + dna.grit * 0.55 + Math.max(0, dna.bpm - 85) / 160;
  const noiseScale = 2.4 + dna.arousal * 1.9 + rand() * 0.9;
  const elevationScale = 0.95 + dna.energy * 0.8 + dna.arousal * 0.4;

  // Choose a distinct landmass archetype deterministically per song
  const archetypePick = dna.seed % 4;
  // 0: Archipelago, 1: Twin Peaks, 2: Crescent Atoll, 3: Ridge Continent
  const angleOffset = rand() * Math.PI * 2;
  const cosA = Math.cos(angleOffset);
  const sinA = Math.sin(angleOffset);
  const stretchX = 0.9 + rand() * 0.55;
  const stretchZ = 0.9 + rand() * 0.55;
  const warpStrength = 0.28 + rand() * 0.22;
  const offX = (rand() - 0.5) * 0.14;
  const offZ = (rand() - 0.5) * 0.14;

  const biomeCounts = new Uint32Array(BIOME_LABELS.length);

  for (let gz = 0; gz < resolution; gz++) {
    const vz = gz / (resolution - 1);
    const nz = vz - 0.5;
    for (let gx = 0; gx < resolution; gx++) {
      const vx = gx / (resolution - 1);
      const nx = vx - 0.5;

      // Rotated & warped coordinates for wild, unique coastlines
      const rx = (nx - offX) * cosA - (nz - offZ) * sinA;
      const rz = (nx - offX) * sinA + (nz - offZ) * cosA;
      const warpX = (fbm2D(vx * 3.2, vz * 3.2, dna.seed + 71, 3) - 0.5) * warpStrength;
      const warpZ = (fbm2D(vx * 3.2, vz * 3.2, dna.seed + 193, 3) - 0.5) * warpStrength;

      const base = fbm2D(
        (vx + warpX) * noiseScale,
        (vz + warpZ) * noiseScale,
        dna.seed,
        5
      );
      const ridge = ridgedFbm2D(
        (vx + warpX * 0.6) * (noiseScale * 1.25),
        (vz + warpZ * 0.6) * (noiseScale * 1.25),
        dna.seed + 409,
        4
      );

      // Shape envelope varies dramatically by archetype
      let envelope = 0;
      const dist = Math.hypot((rx + warpX * 0.5) * stretchX, (rz + warpZ * 0.5) * stretchZ);
      if (archetypePick === 0) {
        // Archipelago: wide low falloff so noise carves multiple distinct islands
        const outer = Math.max(0, 1 - Math.pow(dist / 0.52, 2.0));
        const cluster = fbm2D(vx * 3.6, vz * 3.6, dna.seed + 777, 2);
        envelope = outer * (0.45 + cluster * 0.9);
      } else if (archetypePick === 1) {
        // Twin Peaks: two separated landmasses / summits
        const d1 = Math.hypot((rx + 0.17 + warpX * 0.3) * 1.25, (rz - 0.05 + warpZ * 0.3) * 1.15);
        const d2 = Math.hypot((rx - 0.17 + warpX * 0.3) * 1.25, (rz + 0.06 + warpZ * 0.3) * 1.15);
        const e1 = Math.max(0, 1 - Math.pow(d1 / 0.34, 1.9));
        const e2 = Math.max(0, 1 - Math.pow(d2 / 0.32, 1.9));
        envelope = Math.max(e1, e2);
      } else if (archetypePick === 2) {
        // Crescent Atoll: lagoon carved inside a curved ring
        const ring = Math.max(0, 1 - Math.abs(dist - 0.25) / 0.19);
        const gap = 0.55 + 0.45 * Math.cos(Math.atan2(rz, rx) - angleOffset);
        envelope = ring * (0.55 + 0.55 * gap);
      } else {
        // Ridge Continent: elongated spine with sharp fjords
        const spine = Math.max(0, 1 - Math.pow(Math.hypot(rx * 0.85, rz * 1.55) / 0.46, 1.8));
        envelope = spine;
      }

      // Song timeline shapes height across X axis (intro -> peaks -> outro)
      const timelineSample = sampleTimeline(dna, vx);
      const timelineBoost = (timelineSample.energy - 0.42) * 0.36 + (timelineSample.bass - 0.45) * 0.12;

      const combined = base * (1 - jagged * 0.48) + ridge * (jagged * 0.48);
      const h = Math.max(0, Math.min(1, envelope * (0.14 + combined * 1.05 + timelineBoost)));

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
      // Push gently outward toward the sea when hitting a flat local pocket
      const mag = Math.hypot(rx, rz) || 0.01;
      rx += (rx / mag) * step * 1.9 + (rand() - 0.5) * step * 1.2;
      rz += (rz / mag) * step * 1.9 + (rand() - 0.5) * step * 1.2;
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

  // Compute 3 non-overlapping cartographic region labels across elevation bands
  const regionNames =
    dna.regionNames.length >= 3
      ? dna.regionNames
      : ['Coastal Reach', 'Central Highlands', 'Summit Ridge'];
  const regions: RegionLabel[] = [];
  const bands: Array<[number, number]> = [
    [seaLevel + 0.02, seaLevel + 0.16],
    [seaLevel + 0.16, 0.58],
    [0.58, 1.0],
  ];
  bands.forEach(([minH, maxH], bi) => {
    let sumX = 0;
    let sumZ = 0;
    let count = 0;
    for (let gz = 6; gz < resolution - 6; gz += 3) {
      for (let gx = 6; gx < resolution - 6; gx += 3) {
        const h = heights[gz * resolution + gx];
        if (h >= minH && h <= maxH) {
          sumX += gx / (resolution - 1) - 0.5;
          sumZ += gz / (resolution - 1) - 0.5;
          count++;
        }
      }
    }
    if (count === 0) return;
    let rx = sumX / count;
    let rz = sumZ / count;
    // Nudge slightly apart if too close to another region label
    for (const other of regions) {
      const d = Math.hypot(rx - other.x, rz - other.z);
      if (d < 0.22) {
        const ang = bi * 2.1 + (dna.seed % 10);
        rx = Math.max(-0.38, Math.min(0.38, rx + Math.cos(ang) * 0.22));
        rz = Math.max(-0.38, Math.min(0.38, rz + Math.sin(ang) * 0.22));
      }
    }
    regions.push({
      id: `rg-${bi}-${dna.level}`,
      name: regionNames[bi],
      x: rx,
      z: rz,
      height: sampleH(rx, rz),
    });
  });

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
    regions,
    props,
    dominantBiome: BIOME_LABELS[domIdx],
    river,
  };
}
