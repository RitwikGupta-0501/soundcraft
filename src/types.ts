export type AnalysisLevel = 1 | 2 | 3;

export type ViewMode = '2d' | '2.5d';

export type QualityMode = 'low' | 'high';

export type WeatherType = 'clear' | 'mist' | 'rain' | 'snow' | 'storm' | 'embers';

export type L2Backend = 'essentia-wasm' | 'heuristics-fallback';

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
  | 'campfire';

export type HeroFormationKind =
  | 'volcano'
  | 'crystal_spire'
  | 'sunken_arch'
  | 'alpine_sanctuary';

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

export interface WorldBlueprint {
  hero?: HeroFormationKind;
  weather?: WeatherType;
  palette?: Partial<ColorPalette>;
  terrain?: {
    seaLevel?: number;
    jaggedness?: number;
    forestDensity?: number;
    elevationScale?: number;
  };
}

export interface AudioDNA {
  level: AnalysisLevel;
  engineName: string;
  l2Backend?: L2Backend;
  trackTitle: string;
  duration: number;
  /** Deterministic 32-bit seed derived from audio fingerprint */
  seed: number;
  /** Estimated beats per minute */
  bpm: number;
  /** Average RMS energy [0..1] */
  energy: number;
  /** Emotional valence: 0 (dark/melancholic) -> 1 (bright/uplifting) */
  valence: number;
  /** Arousal: 0 (calm/ambient) -> 1 (intense/driving) */
  arousal: number;
  /** Spectral brightness [0..1] */
  brightness: number;
  /** Surface roughness / distortion [0..1] */
  grit: number;
  /** Estimated danceability / groove [0..1] */
  danceability: number;
  /** Frequency band averages [0..1] */
  bass: number;
  mid: number;
  treble: number;
  /** Estimated key string, e.g., "A Minor" or "D Major" */
  key: string;
  /** Mode derived from chroma/template matching */
  mode: 'major' | 'minor';
  /** High-level style tags */
  tags: string[];
  /** Mood descriptor */
  mood: string;
  /** World naming & subtitle (enriched in Level 3) */
  worldTitle: string;
  worldSubtitle: string;
  regionNames: string[];
  landmarkNames: string[];
  /** Optional timestamped lyrics from LRCLIB */
  syncedLyrics?: SyncedLyricLine[];
  /** Optional Gemini-directed art direction & terrain blueprint (L3) */
  blueprint?: WorldBlueprint;
  /** Per-window timeline samples for geography shaping */
  timeline: TimelineSample[];
  /** Major energy peaks / drops for landmark placement */
  peaks: PeakEvent[];
  /** Level-specific insights shown in comparison panel */
  insights: string[];
  /** Analysis execution time in ms */
  analysisMs: number;
}

export interface Landmark {
  id: string;
  kind: LandmarkKind;
  name: string;
  /** Normalized map coordinate [-0.5..0.5] */
  x: number;
  /** Normalized map coordinate [-0.5..0.5] */
  z: number;
  /** Height at coordinate [0..1] */
  height: number;
  /** Corresponding song timestamp in seconds */
  time: number;
  /** Corresponding normalized song position [0..1] */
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

export interface WorldMap {
  dna: AudioDNA;
  /** Grid resolution (e.g., 112 x 112) */
  resolution: number;
  /** Terrain heights [0..1], length = resolution * resolution */
  heights: Float32Array;
  /** Biome IDs encoded as index, length = resolution * resolution */
  biomes: Uint8Array;
  /** Sea level threshold [0..1] */
  seaLevel: number;
  /** Vertical exaggeration factor for 2.5D terrain */
  elevationScale: number;
  /** Color palette derived from mood/valence/energy */
  palette: ColorPalette;
  /** Active weather effect */
  weather: WeatherType;
  /** Placed landmarks tied to song timestamps */
  landmarks: Landmark[];
  /** Optional centerpiece formation — only placed when the terrain & song warrant it */
  hero?: HeroFormation;
  /** Named cartographic regions */
  regions: RegionLabel[];
  /** Instanced prop placements */
  props: PropPlacement[];
  /** Dominant biome label */
  dominantBiome: string;
  /** Seeded PRNG river polyline in normalized [-0.5..0.5] coords */
  river: Array<{ x: number; z: number }>;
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

export interface L3Config {
  artist: string;
  track: string;
  lyrics: string;
  syncedLyrics: SyncedLyricLine[];
  /** User-supplied Google Gemini API key */
  geminiApiKey: string;
  /** Gemini model ID (default: gemini-2.5-flash) */
  geminiModel: string;
}

export type LyricsLookupStatus = 'idle' | 'searching' | 'found' | 'not-found' | 'error';
