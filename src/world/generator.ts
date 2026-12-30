import {
  AudioDNA,
  HeroFormation,
  HeroFormationKind,
  Landmark,
  LandmarkKind,
  PropPlacement,
  RegionLabel,
  TimelineSample,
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

function pickLandmarkKind(index: number, h: number, seaLevel: number, dna: AudioDNA): LandmarkKind {
  if (h < seaLevel + 0.085) return index % 2 === 0 ? 'harbor' : 'lighthouse';
  if (h > 0.72) return dna.arousal > 0.58 ? 'tower' : 'summit';
  if (dna.valence > 0.54) return index % 2 === 0 ? 'observatory' : 'campfire';
  return index % 2 === 0 ? 'ruins' : 'tower';
}

function decideOptionalHero(
  dna: AudioDNA,
  highestPeak: { x: number; z: number; h: number } | null,
  coastalSpot: { x: number; z: number; h: number } | null
): HeroFormation | undefined {
  const bpHero = dna.blueprint?.hero;
  const heroNames: Record<HeroFormationKind, string> = {
    volcano: 'Active Caldera',
    crystal_spire: 'Crystal Spire',
    sunken_arch: 'Sunken Arch',
    alpine_sanctuary: 'Alpine Sanctuary',
  };

  // Explicit Gemini art direction places a hero on the best matching natural feature
  if (bpHero) {
    const anchor = bpHero === 'sunken_arch' ? coastalSpot ?? highestPeak : highestPeak;
    if (!anchor) return undefined;
    return {
      kind: bpHero,
      name: heroNames[bpHero],
      x: anchor.x,
      z: anchor.z,
      height: anchor.h,
    };
  }

  // Terrain-driven decision: ONLY place a dramatic centerpiece when geography earns it!
  if (highestPeak && highestPeak.h >= 0.8 && dna.arousal >= 0.58 && dna.valence < 0.5) {
    return { kind: 'volcano', name: 'Volcanic Crater', x: highestPeak.x, z: highestPeak.z, height: highestPeak.h };
  }
  if (highestPeak && highestPeak.h >= 0.82 && dna.arousal >= 0.55 && dna.valence >= 0.5) {
    return { kind: 'crystal_spire', name: 'Crystal Spire', x: highestPeak.x, z: highestPeak.z, height: highestPeak.h };
  }
  if (coastalSpot && dna.energy < 0.38 && dna.valence < 0.48) {
    return { kind: 'sunken_arch', name: 'Sunken Arch', x: coastalSpot.x, z: coastalSpot.z, height: coastalSpot.h };
  }
  if (highestPeak && highestPeak.h >= 0.72 && dna.valence >= 0.58 && dna.arousal < 0.55) {
    return { kind: 'alpine_sanctuary', name: 'Alpine Sanctuary', x: highestPeak.x, z: highestPeak.z, height: highestPeak.h };
  }

  // Otherwise leave the landscape pure & natural with its discovered landmarks only
  return undefined;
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
  const frequency = 1.6 + dna.arousal * 1.8 + Math.max(0, dna.bpm - 75) / 140;
  const octaves = Math.max(4, Math.min(7, Math.round(4 + dna.grit * 2.4 + dna.arousal * 0.8)));
  const persistence = 0.45 + dna.grit * 0.16;
  const ridgeWeight =
    bpTerrain?.jaggedness !== undefined
      ? bpTerrain.jaggedness * 0.85
      : 0.22 + dna.energy * 0.34 + dna.grit * 0.28;
  const domainWarp = 0.26 + dna.danceability * 0.34 + dna.brightness * 0.16;
  const redistribution = 0.9 + (1 - dna.energy) * 0.65;
  const seaLevel = bpTerrain?.seaLevel ?? 0.34 + (0.5 - dna.energy) * 0.14;
  const elevationScale = bpTerrain?.elevationScale ?? 0.95 + dna.energy * 0.78 + dna.arousal * 0.38;
  const forestBias =
    bpTerrain?.forestDensity !== undefined
      ? (bpTerrain.forestDensity - 0.5) * 0.5
      : (dna.bass - 0.45) * 0.28;

  // How the music's timeline graph is projected onto the 2D noise field:
  // 0 = linear (west->east rotated), 1 = radial (center echo rings), 2 = diagonal wave
  const graphMode = dna.seed % 3;
  const graphAngle = rand() * Math.PI * 2;
  const cosG = Math.cos(graphAngle);
  const sinG = Math.sin(graphAngle);

  const offsetX = (rand() - 0.5) * 180;
  const offsetZ = (rand() - 0.5) * 180;
  const isVolcanicMood =
    (dna.blueprint?.hero === 'volcano') || (dna.arousal > 0.58 && dna.valence < 0.5);
  const biomeCounts = new Uint32Array(BIOME_LABELS.length);

  // Pass 1: Merge the song's actual graph (energy + bass + treble) into Simplex fBm
  const rawNoise = new Float32Array(resolution * resolution);
  let minRaw = Infinity;
  let maxRaw = -Infinity;

  for (let gz = 0; gz < resolution; gz++) {
    const vz = gz / (resolution - 1);
    const nz = vz - 0.5;
    for (let gx = 0; gx < resolution; gx++) {
      const vx = gx / (resolution - 1);
      const nx = vx - 0.5;

      // Project (nx, nz) onto song position t in [0..1]
      let songT = vx;
      if (graphMode === 0) {
        songT = Math.max(0, Math.min(1, nx * cosG + nz * sinG + 0.5));
      } else if (graphMode === 1) {
        songT = Math.max(0, Math.min(1, Math.hypot(nx, nz) * 2.1));
      } else {
        songT = Math.max(0, Math.min(1, (nx * cosG - nz * sinG) * 0.8 + Math.sin(nz * 5.0) * 0.12 + 0.5));
      }

      const music = sampleTimeline(dna.timeline, songT);

      // Domain warp modulated lightly by the song's local energy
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

      // True merge: Simplex terrain + music's actual energy/bass graph!
      const noiseVal = base * (1 - ridgeWeight) + ridge * ridgeWeight;
      const musicVal = music.energy * 0.65 + music.bass * 0.35;
      const merged = noiseVal * 0.68 + musicVal * 0.32;

      const idx = gz * resolution + gx;
      rawNoise[idx] = merged;
      if (merged < minRaw) minRaw = merged;
      if (merged > maxRaw) maxRaw = merged;
    }
  }

  // Pass 2: Normalize to full [0..1] range + gentle outer ocean fade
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

      const edgeDist = Math.hypot(nx, nz) * 2.0;
      const edgeFade = edgeDist < 0.62 ? 1.0 : Math.max(0, 1 - Math.pow((edgeDist - 0.62) / 0.38, 1.8));
      heights[idx] = Math.max(0, Math.min(1, shaped * edgeFade));
    }
  }

  // Discover natural topography: true local peaks & scenic coastal spots
  const localPeaks: Array<{ x: number; z: number; h: number }> = [];
  let coastalSpot: { x: number; z: number; h: number } | null = null;
  let bestCoastalScore = Infinity;

  const stride = 3;
  for (let gz = stride * 2; gz < resolution - stride * 2; gz += stride) {
    for (let gx = stride * 2; gx < resolution - stride * 2; gx += stride) {
      const h = heights[gz * resolution + gx];
      const nx = gx / (resolution - 1) - 0.5;
      const nz = gz / (resolution - 1) - 0.5;
      if (Math.hypot(nx, nz) > 0.44) continue;

      if (h >= seaLevel - 0.01 && h <= seaLevel + 0.05) {
        const score = Math.abs(h - (seaLevel + 0.015));
        if (score < bestCoastalScore) {
          bestCoastalScore = score;
          coastalSpot = { x: nx, z: nz, h };
        }
      }

      if (h <= seaLevel + 0.04) continue;

      // Check local maximum across 8-neighbor ring
      let isMax = true;
      for (let dz = -stride; dz <= stride && isMax; dz += stride) {
        for (let dx = -stride; dx <= stride; dx += stride) {
          if (dx === 0 && dz === 0) continue;
          if (heights[(gz + dz) * resolution + (gx + dx)] > h) {
            isMax = false;
            break;
          }
        }
      }
      if (isMax) {
        localPeaks.push({ x: nx, z: nz, h });
      }
    }
  }

  localPeaks.sort((a, b) => b.h - a.h);
  const highestPeak = localPeaks[0] ?? null;

  // Decide if this world naturally earns a centerpiece hero structure
  const hero = decideOptionalHero(dna, highestPeak, coastalSpot);

  // If a volcano is placed, sculpt a natural crater at that summit
  if (hero?.kind === 'volcano') {
    const craterRadius = 0.14;
    for (let gz = 0; gz < resolution; gz++) {
      const nz = gz / (resolution - 1) - 0.5;
      for (let gx = 0; gx < resolution; gx++) {
        const nx = gx / (resolution - 1) - 0.5;
        const d = Math.hypot(nx - hero.x, nz - hero.z);
        if (d < craterRadius) {
          const idx = gz * resolution + gx;
          const u = d / craterRadius;
          if (u < 0.34) {
            heights[idx] = Math.max(heights[idx], 0.62 + (u / 0.34) * 0.24);
          } else {
            const rim = 1 - (u - 0.34) / 0.66;
            heights[idx] = Math.max(heights[idx], heights[idx] * (1 - rim * 0.65) + 0.92 * rim * 0.85);
          }
        }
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

  if (hero) {
    hero.height = sampleH(hero.x, hero.z);
  }

  // Choose landmark count & positions strictly from the ACTUAL terrain features (1..7)
  const chosenSpots: Array<{ x: number; z: number; h: number }> = [];
  const minSep = 0.14;
  for (const p of localPeaks) {
    if (chosenSpots.length >= 7) break;
    if (hero && Math.hypot(p.x - hero.x, p.z - hero.z) < 0.11) continue;
    if (chosenSpots.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < minSep)) continue;
    chosenSpots.push(p);
  }
  // If flat terrain yielded very few peaks, add a coastal spot
  if (chosenSpots.length < 2 && coastalSpot) {
    if (!hero || Math.hypot(coastalSpot.x - hero.x, coastalSpot.z - hero.z) > 0.1) {
      chosenSpots.push(coastalSpot);
    }
  }

  // Order discovered landmarks west->east (or outward) and link them to song timestamps
  chosenSpots.sort((a, b) => a.x - b.x);
  const landmarks: Landmark[] = chosenSpots.map((spot, i) => {
    const t = chosenSpots.length === 1 ? 0.5 : i / (chosenSpots.length - 1);
    const time = t * dna.duration;
    return {
      id: `lm-${i}-${dna.level}`,
      kind: pickLandmarkKind(i, spot.h, seaLevel, dna),
      name: dna.landmarkNames[i] ?? `Point ${i + 1}`,
      x: spot.x,
      z: spot.z,
      height: spot.h,
      time,
      t,
      intensity: Math.max(0.35, Math.min(1, spot.h)),
    };
  });

  // Trace one downhill river from highest interior point toward the sea
  const river: Array<{ x: number; z: number }> = [];
  if (highestPeak) {
    let rx = highestPeak.x;
    let rz = highestPeak.z;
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

  // Scatter instanced props naturally across biomes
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
    if (hero && Math.hypot(hero.x - px, hero.z - pz) < 0.095) continue;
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

  // Up to 3 region labels placed where those elevation bands actually exist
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
    if (count < 4) return;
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
