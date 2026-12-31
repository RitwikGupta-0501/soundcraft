export type ViewMode = '2d' | '2.5d';

export type QualityMode = 'low' | 'high';

export type WeatherType = 'clear' | 'mist' | 'rain' | 'snow' | 'storm' | 'embers';

export type MirBackend = 'essentia-wasm' | 'dsp-fallback';

export type BiomeId =
  | 'deep_water'
  | 'shallow_water'
  | 'sand'
  | 'meadow'
  | 'forest'
  | 'highland'
  | 'rock'
  | 'snow'
  | 'volcanic';

export type LandmarkKind =
  | 'harbor'
  | 'lighthouse'
  | 'ruins'
  | 'tower'
  | 'summit'
  | 'observatory'
  | 'campfire'
  | 'flower_field'
  | 'sakura_tree';

export type HeroFormationKind =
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

export interface HeroFormation {
  kind: HeroFormationKind;
  name: string;
  x: number;
  z: number;
  height: number;
}

export interface SyncedLyricLine {
  time: number;
  text: string;
}

export interface TimelineSample {
  /** Normalized position in song [0..1] */
  t: number;
  /** Time in seconds */
  time: number;
  /** Overall normalized energy [0..1] */
  energy: number;
  /** Low-frequency energy [0..1] */
  bass: number;
  /** Mid-frequency energy [0..1] */
  mid: number;
  /** High-frequency energy [0..1] */
  treble: number;
  /** Spectral brightness [0..1] */
  brightness: number;
  /** Roughness / percussive grit [0..1] */
  grit: number;
}

export interface PeakEvent {
  /** Normalized position in song [0..1] */
  t: number;
  time: number;
  intensity: number;
  label: string;
}

export interface TerrainPoint {
  x: number;
  z: number;
  h: number;
}

export interface TerrainFeatures {
  peaks: TerrainPoint[];
  valleys: TerrainPoint[];
  coasts: TerrainPoint[];
}

export interface TerrainSummary {
  landRatio: number;
  maxHeight: number;
  ruggedness: number;
  peakCount: number;
  valleyCount: number;
  coastCount: number;
  hasRiver: boolean;
  graphProjection: 'linear' | 'radial' | 'diagonal';
}

export interface TerrainField {
  seed: number;
  resolution: number;
  heights: Float32Array;
  seaLevel: number;
  elevationScale: number;
  river: Array<{ x: number; z: number }>;
  features: TerrainFeatures;
  summary: TerrainSummary;
}

export interface LandmarkDirective {
  featureType: 'peak' | 'valley' | 'coast';
  featureIndex: number;
  kind: LandmarkKind;
  name: string;
}

export interface ColorPalette {
  name: string;
  sky: string;
  fog: string;
  deepWater: string;
  shallowWater: string;
  sand: string;
  meadow: string;
  forest: string;
  highland: string;
  rock: string;
  snow: string;
  volcanic: string;
  accent: string;
  sunColor: string;
  ambientColor: string;
}

export interface WeatherInterval {
  startSec: number;
  endSec: number;
  weather: WeatherType;
  label: string;
}

export interface WorldBlueprint {
  worldTitle: string;
  worldSubtitle: string;
  themes: string[];
  hero: HeroFormationKind | 'none';
  weather: WeatherType;
  weatherTimeline?: WeatherInterval[];
  palette?: Partial<ColorPalette>;
  overlay?: {
    forestDensity?: number;
    volcanicPeaks?: boolean;
  };
  /** Preview-only hint when a 30s snippet clearly misrepresents a known full song */
  terrainHint?: {
    energy?: number;
    arousal?: number;
    grit?: number;
  };
  regionNames: string[];
  landmarks: LandmarkDirective[];
}

export interface AudioDNA {
  trackTitle: string;
  artist: string;
  duration: number;
  seed: number;
  mirBackend: MirBackend;
  bpm: number;
  energy: number;
  valence: number;
  arousal: number;
  brightness: number;
  grit: number;
  danceability: number;
  bass: number;
  mid: number;
  treble: number;
  key: string;
  mode: 'major' | 'minor';
  tags: string[];
  mood: string;
  timeline: TimelineSample[];
  peaks: PeakEvent[];
  analysisMs: number;
}

export interface Landmark {
  id: string;
  kind: LandmarkKind;
  name: string;
  x: number;
  z: number;
  height: number;
  time: number;
  t: number;
  intensity: number;
}

export interface RegionLabel {
  id: string;
  name: string;
  x: number;
  z: number;
  height: number;
}

export interface PropPlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotation: number;
  kind: 'tree' | 'pine' | 'rock' | 'crystal';
}

export interface WorldMap {
  dna: AudioDNA;
  resolution: number;
  heights: Float32Array;
  biomes: Uint8Array;
  seaLevel: number;
  elevationScale: number;
  palette: ColorPalette;
  weather: WeatherType;
  weatherTimeline: WeatherInterval[];
  worldTitle: string;
  worldSubtitle: string;
  themes: string[];
  usedGemini: boolean;
  blueprint?: WorldBlueprint;
  landmarks: Landmark[];
  hero?: HeroFormation;
  regions: RegionLabel[];
  props: PropPlacement[];
  dominantBiome: string;
  river: Array<{ x: number; z: number }>;
  summary: TerrainSummary;
}

export interface LiveAudioFrame {
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  beat: number;
  currentTime: number;
  duration: number;
  playing: boolean;
}

export type LLMProvider = 'gemini' | 'openai' | 'openrouter';

export interface GeminiConfig {
  provider?: LLMProvider;
  apiKey: string;
  model: string;
}

export type LyricsLookupStatus = 'idle' | 'searching' | 'found' | 'not-found' | 'error';
export type GeminiStatus = 'idle' | 'generating' | 'done' | 'error';
