import {
  AudioDNA,
  HeroFormation,
  HeroFormationKind,
  Landmark,
  LandmarkKind,
  PropPlacement,
  RegionLabel,
  WorldMap,
} from '../types';
import { mulberry32, Simplex2D } from './noise';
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

function classifyWhittakerBiome(
  h: number,
  seaLevel: number,
  moisture: number,
  isVolcanicMood: boolean
): number {
  if (h < seaLevel - 0.085) return BIOME_INDEX.deep_water;
  if (h < seaLevel) return BIOME_INDEX.shallow_water;
  if (h < seaLevel + 0.04) return BIOME_INDEX.sand;

  if (h > 0.78) {
    return isVolcanicMood ? BIOME_INDEX.volcanic : BIOME_INDEX.snow;
  }
  if (h > 0.63) {
    return isVolcanicMood && moisture < 0.56 ? BIOME_INDEX.volcanic : BIOME_INDEX.rock;
  }
  if (h > 0.48) {
    return moisture > 0.52 ? BIOME_INDEX.forest : BIOME_INDEX.highland;
  }
  return moisture > 0.47 ? BIOME_INDEX.forest : BIOME_INDEX.meadow;
}

function chooseHeroKind(dna: AudioDNA): { kind: HeroFormationKind; name: string } {
  const bpHero = dna.blueprint?.hero;
  if (bpHero) {
    const names: Record<HeroFormationKind, string> = {
      volcano: 'Active Caldera',
      crystal_spire: 'Crystal Spire',
      sunken_arch: 'Sunken Arch',
      alpine_sanctuary: 'Alpine Sanctuary',
    };
    return { kind: bpHero, name: names[bpHero] };
  }
  const tags = dna.tags.join(' ').toLowerCase();
  const title = dna.worldTitle.toLowerCase();

  if (tags.includes('volcanic') || title.includes('caldera') || title.includes('obsidian')) {
    return { kind: 'volcano', name: 'Active Caldera' };
  }
  if (dna.arousal >= 0.56 && dna.valence < 0.5) {
    return { kind: 'volcano', name: 'Volcanic Crater' };
  }
  if (dna.arousal >= 0.56 && dna.valence >= 0.5) {
    return { kind: 'crystal_spire', name: 'Crystal Spire' };
  }
  if (dna.arousal < 0.56 && dna.valence < 0.5) {
    return { kind: 'sunken_arch', name: 'Sunken Arch' };
  }
  return { kind: 'alpine_sanctuary', name: 'Alpine Sanctuary' };
}

function pickLandmarkKind(index: number, h: number, seaLevel: number, dna: AudioDNA): LandmarkKind {
  if (h < seaLevel + 0.085) return index === 0 ? 'harbor' : 'lighthouse';
  if (h > 0.68) return dna.arousal > 0.58 ? 'tower' : 'summit';
  if (dna.valence > 0.54) return index % 2 === 0 ? 'observatory' : 'campfire';
  return index % 2 === 0 ? 'ruins' : 'tower';
}

export function generateWorld(dna: AudioDNA, resolution = 112): WorldMap {
  const rand = mulberry32(dna.seed);
  const elevNoise = new Simplex2D(dna.seed);
  const ridgeNoise = new Simplex2D(dna.seed + 409);
  const warpNoiseX = new Simplex2D(dna.seed + 71);
  const warpNoiseZ = new Simplex2D(dna.seed + 193);
  const moistureNoise = new Simplex2D(dna.seed + 911);

  const heights = new Float32Array(resolution * resolution);
  const biomes = new Uint8Array(resolution * resolution);
  const basePalette = selectPalette(dna);
  const palette = dna.blueprint?.palette
    ? { ...basePalette, ...dna.blueprint.palette, name: 'Gemini Custom' }
    : basePalette;
  const weather = dna.blueprint?.weather ?? selectWeather(dna);

  const bpTerrain = dna.blueprint?.terrain;
  // Pure noise parameters driven directly by song DNA (+ optional Gemini blueprint overrides)
  const frequency = 1.6 + dna.arousal * 1.8 + Math.max(0, dna.bpm - 75) / 140;
  const octaves = Math.max(4, Math.min(7, Math.round(4 + dna.grit * 2.4 + dna.arousal * 0.8)));
  const persistence = 0.45 + dna.grit * 0.16;
  const ridgeWeight =
    bpTerrain?.jaggedness !== undefined
      ? bpTerrain.jaggedness * 0.85
      : 0.22 + dna.energy * 0.34 + dna.grit * 0.28;
  const domainWarp = 0.26 + dna.danceability * 0.34 + dna.brightness * 0.16;
  const redistribution = 0.9 + (1 - dna.energy) * 0.65;
  const seaLevel = bpTerrain?.seaLevel ?? 0.33 + (0.5 - dna.energy) * 0.14;
  const elevationScale = bpTerrain?.elevationScale ?? 0.95 + dna.energy * 0.78 + dna.arousal * 0.38;
  const forestBias = bpTerrain?.forestDensity !== undefined ? (bpTerrain.forestDensity - 0.5) * 0.5 : (dna.bass - 0.45) * 0.28;

  // Wide unique noise window per song
  const offsetX = (rand() - 0.5) * 180;
  const offsetZ = (rand() - 0.5) * 180;

  const isVolcanicMood = dna.arousal > 0.58 && dna.valence < 0.5;
  const biomeCounts = new Uint32Array(BIOME_LABELS.length);

  // Pass 1: Sample raw domain-warped Simplex fBm + ridged multifractal
  const rawNoise = new Float32Array(resolution * resolution);
  let minRaw = Infinity;
  let maxRaw = -Infinity;

  for (let gz = 0; gz < resolution; gz++) {
    const vz = gz / (resolution - 1);
    for (let gx = 0; gx < resolution; gx++) {
      const vx = gx / (resolution - 1);

      const wx = (warpNoiseX.fbm(vx * 2.2 + offsetX, vz * 2.2 + offsetZ, 3) - 0.5) * domainWarp;
      const wz = (warpNoiseZ.fbm(vx * 2.2 + offsetX, vz * 2.2 + offsetZ, 3) - 0.5) * domainWarp;

      const sx = (vx + wx) * frequency + offsetX;
      const sz = (vz + wz) * frequency + offsetZ;

      const base = elevNoise.fbm(sx, sz, octaves, 2.04, persistence);
      const ridge = ridgeNoise.ridgedFbm(sx * 1.15, sz * 1.15, Math.max(3, octaves - 1), 2.08, persistence);

      const val = base * (1 - ridgeWeight) + ridge * ridgeWeight;
      const idx = gz * resolution + gx;
      rawNoise[idx] = val;
      if (val < minRaw) minRaw = val;
      if (val > maxRaw) maxRaw = val;
    }
  }

  // Pass 2: Min-max normalize noise to FULL [0..1] range (fixes CLT pancake bug!)
  // then apply a gentle border falloff only near the very outer rim.
  const rawSpan = Math.max(0.0001, maxRaw - minRaw);
  for (let gz = 0; gz < resolution; gz++) {
    const vz = gz / (resolution - 1);
    const nz = vz - 0.5;
    for (let gx = 0; gx < resolution; gx++) {
      const vx = gx / (resolution - 1);
      const nx = vx - 0.5;
      const idx = gz * resolution + gx;

      const norm = (rawNoise[idx] - minRaw) / rawSpan;
      const shaped = Math.pow(Math.max(0, norm), redistribution);

      // Gentle outer ocean frame only past 62% radius so coastlines stay 100% organic
      const edgeDist = Math.hypot(nx, nz) * 2.0; // 0 center -> 1 edge
      const edgeFade = edgeDist < 0.62 ? 1.0 : Math.max(0, 1 - Math.pow((edgeDist - 0.62) / 0.38, 1.8));
      heights[idx] = Math.max(0, Math.min(1, shaped * edgeFade));
    }
  }

  // Pick hero formation symbolizing the song's energy & mood
  const heroChoice = chooseHeroKind(dna);
  // Find best natural anchor (highest peak for volcano/spire/sanctuary, scenic cove for sunken arch)
  let heroX = 0;
  let heroZ = 0;
  let heroH = heroChoice.kind === 'sunken_arch' ? 999 : -1;

  for (let gz = Math.floor(resolution * 0.24); gz < resolution * 0.76; gz += 2) {
    for (let gx = Math.floor(resolution * 0.24); gx < resolution * 0.76; gx += 2) {
      const h = heights[gz * resolution + gx];
      if (heroChoice.kind === 'sunken_arch') {
        const score = Math.abs(h - (seaLevel + 0.015));
        if (score < heroH) {
          heroH = score;
          heroX = gx / (resolution - 1) - 0.5;
          heroZ = gz / (resolution - 1) - 0.5;
        }
      } else if (h > heroH) {
        heroH = h;
        heroX = gx / (resolution - 1) - 0.5;
        heroZ = gz / (resolution - 1) - 0.5;
      }
    }
  }

  // Sculpt real terrain around the hero centerpiece (e.g., cratered volcano cone!)
  const craterRadius = 0.16;
  for (let gz = 0; gz < resolution; gz++) {
    const nz = gz / (resolution - 1) - 0.5;
    for (let gx = 0; gx < resolution; gx++) {
      const nx = gx / (resolution - 1) - 0.5;
      const d = Math.hypot(nx - heroX, nz - heroZ);
      const idx = gz * resolution + gx;

      if (heroChoice.kind === 'volcano' && d < craterRadius) {
        const u = d / craterRadius;
        if (u < 0.34) {
          // Depressed glowing caldera pit inside the rim
          const pit = 0.62 + (u / 0.34) * 0.24;
          heights[idx] = Math.max(heights[idx], pit);
        } else {
          // Dramatic sloped volcanic cone peaking at the rim
          const rim = 1 - (u - 0.34) / 0.66;
          heights[idx] = Math.max(heights[idx], heights[idx] * (1 - rim * 0.7) + 0.94 * rim * 0.88);
        }
      } else if (heroChoice.kind === 'crystal_spire' && d < 0.13) {
        const lift = Math.pow(1 - d / 0.13, 1.4) * 0.34;
        heights[idx] = Math.min(1, heights[idx] + lift);
      } else if (heroChoice.kind === 'alpine_sanctuary' && d < 0.11) {
        // Flatten a serene alpine terrace plateau
        const blend = Math.pow(1 - d / 0.11, 1.6) * 0.7;
        const target = Math.max(seaLevel + 0.26, heights[idx]);
        heights[idx] = heights[idx] * (1 - blend) + target * blend;
      }
    }
  }

  // Classify Whittaker biomes (Elevation x Moisture)
  for (let gz = 0; gz < resolution; gz++) {
    const vz = gz / (resolution - 1);
    for (let gx = 0; gx < resolution; gx++) {
      const vx = gx / (resolution - 1);
      const idx = gz * resolution + gx;
      const h = heights[idx];
      const moisture = Math.max(
        0,
        Math.min(1, moistureNoise.fbm(vx * 3.1 + offsetX * 0.5, vz * 3.1 + offsetZ * 0.5, 4) + forestBias)
      );
      const biome = classifyWhittakerBiome(h, seaLevel, moisture, isVolcanicMood);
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

  const sampleH = (nx: number, nz: number): number => {
    const gx = Math.max(0, Math.min(resolution - 1, Math.round((nx + 0.5) * (resolution - 1))));
    const gz = Math.max(0, Math.min(resolution - 1, Math.round((nz + 0.5) * (resolution - 1))));
    return heights[gz * resolution + gx];
  };

  const hero: HeroFormation = {
    kind: heroChoice.kind,
    name: heroChoice.name,
    x: heroX,
    z: heroZ,
    height: sampleH(heroX, heroZ),
  };

  // Place landmarks aligned to musical peak timestamps
  const landmarks: Landmark[] = dna.peaks.slice(0, 6).map((peak, i) => {
    const targetX = -0.34 + peak.t * 0.68;
    let bestX = targetX;
    let bestZ = (rand() - 0.5) * 0.38;
    let bestScore = -999;

    for (let attempt = 0; attempt < 32; attempt++) {
      const cx = targetX + (rand() - 0.5) * 0.16;
      const cz = (rand() - 0.5) * 0.48;
      if (Math.hypot(cx, cz) > 0.42) continue;
      if (Math.hypot(cx - hero.x, cz - hero.z) < 0.095) continue;
      const ch = sampleH(cx, cz);
      if (ch < seaLevel + 0.025) continue;
      const score = ch * 1.4 - Math.abs(cx - targetX) * 2.0;
      if (score > bestScore) {
        bestScore = score;
        bestX = cx;
        bestZ = cz;
      }
    }

    const h = sampleH(bestX, bestZ);
    return {
      id: `lm-${i}-${dna.level}`,
      kind: pickLandmarkKind(i, h, seaLevel, dna),
      name: dna.landmarkNames[i] ?? peak.label,
      x: bestX,
      z: bestZ,
      height: h,
      time: peak.time,
      t: peak.t,
      intensity: peak.intensity,
    };
  });

  // Trace one downhill river from high interior point toward the sea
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
      const mag = Math.hypot(rx, rz) || 0.01;
      rx += (rx / mag) * step * 1.9 + (rand() - 0.5) * step * 1.2;
      rz += (rz / mag) * step * 1.9 + (rand() - 0.5) * step * 1.2;
    } else {
      rx = bestNx;
      rz = bestNz;
    }
  }

  // Scatter instanced props (keeping hero & landmark radii clear)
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
    if (Math.hypot(hero.x - px, hero.z - pz) < 0.095) continue;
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

  // 3 non-overlapping cartographic region labels across elevation bands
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
    hero,
    regions,
    props,
    dominantBiome: BIOME_LABELS[domIdx],
    river,
  };
}
