import {
  AudioDNA,
  HeroFormation,
  HeroFormationKind,
  Landmark,
  LandmarkKind,
  PropPlacement,
  RegionLabel,
  TerrainField,
  TerrainPoint,
  WorldBlueprint,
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
  volcanicPeaks: boolean
): number {
  if (h < seaLevel - 0.085) return BIOME_INDEX.deep_water;
  if (h < seaLevel) return BIOME_INDEX.shallow_water;
  if (h < seaLevel + 0.058) return BIOME_INDEX.sand;

  if (h > 0.78) return volcanicPeaks ? BIOME_INDEX.volcanic : BIOME_INDEX.snow;
  if (h > 0.63) return volcanicPeaks && moisture < 0.56 ? BIOME_INDEX.volcanic : BIOME_INDEX.rock;
  if (h > 0.48) return moisture > 0.52 ? BIOME_INDEX.forest : BIOME_INDEX.highland;
  return moisture > 0.47 ? BIOME_INDEX.forest : BIOME_INDEX.meadow;
}

function defaultLandmarkKind(index: number, h: number, seaLevel: number, dna: AudioDNA): LandmarkKind {
  if (h < seaLevel + 0.085) return index % 2 === 0 ? 'harbor' : 'lighthouse';
  if (h > 0.72) return dna.arousal > 0.58 ? 'tower' : 'summit';
  if (dna.valence > 0.54) return index % 2 === 0 ? 'observatory' : 'campfire';
  return index % 2 === 0 ? 'ruins' : 'tower';
}

function chooseHeroOverlay(
  terrain: TerrainField,
  dna: AudioDNA,
  blueprint?: WorldBlueprint
): HeroFormation | undefined {
  const heroNames: Record<HeroFormationKind, string> = {
    volcano: 'Active Caldera',
    crystal_spire: 'Crystal Spire',
    sunken_arch: 'Sunken Arch',
    alpine_sanctuary: 'Alpine Sanctuary',
    citadel: 'Hilltop Citadel',
    monolith_ring: 'Monolith Ring',
    radio_tower: 'Signal Tower',
    giant_tree: 'Ancient Canopy',
    lighthouse_fort: 'Grand Lighthouse',
    skyline_city: 'Skyline District',
    village: 'Harbor Village',
    sunken_city: 'Sunken City',
  };

  if (blueprint) {
    if (blueprint.hero === 'none') return undefined;
    const anchor =
      blueprint.hero === 'sunken_arch' || blueprint.hero === 'sunken_city'
        ? terrain.features.coasts[0] ?? terrain.features.peaks[0]
        : terrain.features.peaks[0] ?? terrain.features.coasts[0];
    if (!anchor) return undefined;
    return {
      kind: blueprint.hero,
      name: heroNames[blueprint.hero],
      x: anchor.x,
      z: anchor.z,
      height: anchor.h,
    };
  }

  // Fallback acoustic-only placement (no forced centerpiece on modest terrain)
  const topPeak = terrain.features.peaks[0];
  const coast = terrain.features.coasts[0];
  if (topPeak && topPeak.h >= 0.8 && dna.arousal >= 0.6 && dna.valence < 0.46) {
    return { kind: 'volcano', name: 'Volcanic Crater', x: topPeak.x, z: topPeak.z, height: topPeak.h };
  }
  if (topPeak && topPeak.h >= 0.82 && dna.arousal >= 0.58 && dna.valence >= 0.56) {
    return { kind: 'crystal_spire', name: 'Crystal Spire', x: topPeak.x, z: topPeak.z, height: topPeak.h };
  }
  if (coast && dna.energy < 0.36 && dna.valence < 0.46) {
    return { kind: 'sunken_arch', name: 'Sunken Arch', x: coast.x, z: coast.z, height: coast.h };
  }
  if (topPeak && topPeak.h >= 0.72 && dna.valence >= 0.58 && dna.arousal < 0.52) {
    return { kind: 'alpine_sanctuary', name: 'Alpine Sanctuary', x: topPeak.x, z: topPeak.z, height: topPeak.h };
  }
  return undefined;
}

/**
 * Stage 2: Overlays biomes, palette, weather, hero centerpiece, landmarks,
 * region labels, and props onto a pre-generated TerrainField WITHOUT altering terrain shape.
 */
export function applyOverlay(
  terrain: TerrainField,
  dna: AudioDNA,
  blueprint?: WorldBlueprint
): WorldMap {
  const { resolution, heights, seaLevel, elevationScale, river, features, summary } = terrain;
  const rand = mulberry32(dna.seed + 313);
  const moistureNoise = new Simplex2D(dna.seed + 911);

  const basePalette = selectPalette(dna);
  const palette = blueprint?.palette
    ? { ...basePalette, ...blueprint.palette, name: 'Gemini Custom' }
    : basePalette;
  const weather = blueprint?.weather ?? selectWeather(dna);
  const weatherTimeline =
    blueprint?.weatherTimeline && blueprint.weatherTimeline.length > 0
      ? blueprint.weatherTimeline
      : [{ startSec: 0, endSec: dna.duration, weather, label: weather }];

  const volcanicPeaks =
    blueprint?.overlay?.volcanicPeaks ??
    (blueprint?.hero === 'volcano' || (dna.arousal >= 0.62 && dna.valence < 0.46 && dna.grit >= 0.45));
  const forestBias =
    blueprint?.overlay?.forestDensity !== undefined
      ? (blueprint.overlay.forestDensity - 0.5) * 0.55
      : (dna.bass - 0.45) * 0.25;

  const biomes = new Uint8Array(resolution * resolution);
  const biomeCounts = new Uint32Array(BIOME_LABELS.length);

  for (let gz = 0; gz < resolution; gz++) {
    const vz = gz / (resolution - 1);
    for (let gx = 0; gx < resolution; gx++) {
      const vx = gx / (resolution - 1);
      const idx = gz * resolution + gx;
      const h = heights[idx];
      const moisture = Math.max(
        0,
        Math.min(1, moistureNoise.fbm(vx * 3.1 + (dna.seed % 37), vz * 3.1 + (dna.seed % 53), 4) + forestBias)
      );
      const biome = classifyWhittakerBiome(h, seaLevel, moisture, volcanicPeaks);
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

  const hero = chooseHeroOverlay(terrain, dna, blueprint);

  // Place landmarks from Gemini directives (mapped cleanly onto real TerrainFeatures)
  const usedCoords: Array<{ x: number; z: number }> = [];
  if (hero) usedCoords.push({ x: hero.x, z: hero.z });

  const pickFeature = (type: 'peak' | 'valley' | 'coast', idx: number): TerrainPoint | undefined => {
    const pool =
      type === 'peak' ? features.peaks : type === 'valley' ? features.valleys : features.coasts;
    return pool[idx] ?? pool[0];
  };

  let rawLandmarks: Array<{ point: TerrainPoint; kind: LandmarkKind; name: string }> = [];

  if (blueprint && blueprint.landmarks.length > 0) {
    for (const dir of blueprint.landmarks) {
      const pt = pickFeature(dir.featureType, dir.featureIndex);
      if (!pt) continue;
      if (usedCoords.some((u) => Math.hypot(u.x - pt.x, u.z - pt.z) < 0.08)) continue;
      usedCoords.push({ x: pt.x, z: pt.z });
      rawLandmarks.push({ point: pt, kind: dir.kind, name: dir.name });
    }
  }

  // Fallback acoustic landmarks if Gemini isn't active or returned none
  if (rawLandmarks.length === 0) {
    const fallbackPool: TerrainPoint[] = [...features.peaks, ...features.coasts.slice(0, 2)];
    for (let i = 0; i < fallbackPool.length && rawLandmarks.length < 5; i++) {
      const pt = fallbackPool[i];
      if (usedCoords.some((u) => Math.hypot(u.x - pt.x, u.z - pt.z) < 0.11)) continue;
      usedCoords.push({ x: pt.x, z: pt.z });
      rawLandmarks.push({
        point: pt,
        kind: defaultLandmarkKind(i, pt.h, seaLevel, dna),
        name: pt.h < seaLevel + 0.07 ? `Shore Point ${rawLandmarks.length + 1}` : `Ridge ${rawLandmarks.length + 1}`,
      });
    }
  }

  // Sort west->east and link timestamps along the song
  rawLandmarks.sort((a, b) => a.point.x - b.point.x);
  const landmarks: Landmark[] = rawLandmarks.map((entry, i) => {
    const t = rawLandmarks.length === 1 ? 0.5 : i / (rawLandmarks.length - 1);
    return {
      id: `lm-${i}`,
      kind: entry.kind,
      name: entry.name,
      x: entry.point.x,
      z: entry.point.z,
      height: entry.point.h,
      time: t * dna.duration,
      t,
      intensity: Math.max(0.35, Math.min(1, entry.point.h)),
    };
  });

  // Scatter props strictly from the overlaid biome grid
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
      if (rand() > 0.28) continue;
      // Only scatter glowing crystals when the world actually features a crystal centerpiece
      props.push({
        x: px,
        y: h,
        z: pz,
        scale: 0.65 + rand() * 0.7,
        rotation: rand() * Math.PI * 2,
        kind: hero?.kind === 'crystal_spire' ? 'crystal' : 'rock',
      });
    }
  }

  // Up to 3 region labels placed where those elevation bands actually exist
  const regionNames =
    blueprint && blueprint.regionNames.length >= 3
      ? blueprint.regionNames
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
      id: `rg-${bi}`,
      name: regionNames[bi],
      x: rx,
      z: rz,
      height: sampleH(rx, rz),
    });
  });

  const worldTitle = blueprint?.worldTitle || `${dna.trackTitle} Isle`;
  const worldSubtitle =
    blueprint?.worldSubtitle || `${dna.mood} · ${dna.bpm} BPM · ${dna.key}`;
  const themes = blueprint?.themes ?? dna.tags.slice(0, 3);

  return {
    dna,
    resolution,
    heights,
    biomes,
    seaLevel,
    elevationScale,
    palette,
    weather,
    weatherTimeline,
    worldTitle,
    worldSubtitle,
    themes,
    usedGemini: Boolean(blueprint),
    blueprint,
    landmarks,
    hero,
    regions,
    props,
    dominantBiome: BIOME_LABELS[domIdx],
    river,
    summary,
  };
}
