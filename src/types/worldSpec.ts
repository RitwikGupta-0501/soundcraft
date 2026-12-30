export type BiomeKind = 'snow' | 'forest' | 'desert' | 'coast' | 'city';

export type LandformKind =
  | 'plains'
  | 'hills'
  | 'peaks'
  | 'valley'
  | 'plateau'
  | 'canyon'
  | 'islands';

export type WaterKind = 'none' | 'river' | 'lake' | 'sea';

export type ParticleKind = 'none' | 'snow' | 'rain' | 'embers' | 'mist' | 'petals' | 'dust';

export type HeroAssetKind =
  | 'none'
  | 'volcano'
  | 'crystal_spire'
  | 'sunken_arch'
  | 'alpine_sanctuary'
  | 'citadel'
  | 'monolith_ring'
  | 'radio_tower'
  | 'giant_tree'
  | 'lighthouse_fort'
  | 'skyline_city'
  | 'village'
  | 'sunken_city';

export type PropAssetKind =
  | 'pine'
  | 'tree'
  | 'sakura_tree'
  | 'flower_field'
  | 'rock'
  | 'lamp_post'
  | 'ruin_pillar'
  | 'building'
  | 'crystal';

export type SectionType = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

export const ALLOWED_BIOMES: readonly BiomeKind[] = ['snow', 'forest', 'desert', 'coast', 'city'];
export const ALLOWED_LANDFORMS: readonly LandformKind[] = [
  'plains',
  'hills',
  'peaks',
  'valley',
  'plateau',
  'canyon',
  'islands',
];
export const ALLOWED_WATERS: readonly WaterKind[] = ['none', 'river', 'lake', 'sea'];
export const ALLOWED_PARTICLES: readonly ParticleKind[] = [
  'none',
  'snow',
  'rain',
  'embers',
  'mist',
  'petals',
  'dust',
];
export const ALLOWED_HEROES: readonly HeroAssetKind[] = [
  'none',
  'volcano',
  'crystal_spire',
  'sunken_arch',
  'alpine_sanctuary',
  'citadel',
  'monolith_ring',
  'radio_tower',
  'giant_tree',
  'lighthouse_fort',
  'skyline_city',
  'village',
  'sunken_city',
];
export const ALLOWED_PROPS: readonly PropAssetKind[] = [
  'pine',
  'tree',
  'sakura_tree',
  'flower_field',
  'rock',
  'lamp_post',
  'ruin_pillar',
  'building',
  'crystal',
];

export const BIOME_DEFAULTS: Record<
  BiomeKind,
  { waterQ: number; heightScale: number; snowLine: number | null; hueCold: number; hueWarm: number }
> = {
  snow: { waterQ: 0.2, heightScale: 1.2, snowLine: 0.45, hueCold: 255, hueWarm: 15 },
  forest: { waterQ: 0.2, heightScale: 1.0, snowLine: 0.85, hueCold: 185, hueWarm: 98 },
  desert: { waterQ: 0.03, heightScale: 0.8, snowLine: null, hueCold: 325, hueWarm: 62 },
  coast: { waterQ: 0.45, heightScale: 0.8, snowLine: null, hueCold: 235, hueWarm: 28 },
  city: { waterQ: 0.1, heightScale: 0.5, snowLine: null, hueCold: 270, hueWarm: 50 },
};

export const LANDFORM_AMP_MULT: Record<LandformKind, number> = {
  plains: 0.25,
  hills: 0.8,
  peaks: 1.4,
  valley: 0.8,
  plateau: 0.7,
  canyon: 1.0,
  islands: 0.8,
};

export interface SpecPropSpec {
  asset: PropAssetKind;
  density: number;
}

export interface SpecRegion {
  type: SectionType;
  name: string;
  /** Share of total song duration [0..1] */
  share: number;
  /** Energy E [0..1] */
  E: number;
  /** Ruggedness R [0..1] */
  R: number;
  /** Warmth W [0..1] */
  W: number;
  /** Valence V [0..1] */
  V: number;
  /** Arousal A [0..1] */
  A: number;
  landform: LandformKind;
  water: WaterKind;
  props: SpecPropSpec[];
  evidence?: number[];
}

export interface SpecTimelineSegment {
  type: SectionType;
  start: number;
  end: number;
}

export interface SpecLandmark {
  asset: HeroAssetKind;
  type: SectionType;
  time: number;
  label: string;
  evidence?: number[];
}

export interface WorldSpecGlobal {
  tempo: number;
  biome: BiomeKind;
  particles: ParticleKind;
  water_q: number;
  gain: number;
  /** Clarity / brightness B [0..1] */
  B: number;
  /** Low-frequency share Lo [0..1] */
  Lo: number;
  /** High-frequency share Hi [0..1] */
  Hi: number;
  /** Lyric valence [0..1] */
  lyricValence: number;
  /** Mode score M [0..1] */
  M: number;
  /** Key label, e.g. "A Minor" */
  key: string;
  /** Key confidence κ [0..1] */
  keyConfidence: number;
  /** Theme summary */
  theme: string;
  emotionalArc: string[];
  confidence: number;
  usedLLM: boolean;
  llmError?: string;
}

/**
 * The single contract between audio analysis, LLM semantic stage,
 * terrain generator, and Three.js renderer (Section 8).
 */
export interface WorldSpec {
  version: 1;
  generatorVersion: '1.0.0';
  seed: string;
  title: string;
  artist: string;
  duration: number;
  isPreview: boolean;
  global: WorldSpecGlobal;
  beats: number[];
  loudness: {
    hz: number;
    values: number[];
  };
  regions: SpecRegion[];
  timeline: SpecTimelineSegment[];
  landmarks: SpecLandmark[];
}
