import { ColorPalette, HeroFormationKind, WeatherType, WorldBlueprint } from '../types';

export interface GeminiBlueprintInput {
  apiKey: string;
  model: string;
  title: string;
  artist: string;
  durationSec: number;
  bpm: number;
  key: string;
  energy: number;
  valence: number;
  arousal: number;
  brightness: number;
  grit: number;
  danceability: number;
  lyrics: string;
}

export interface GeminiBlueprintResult {
  worldTitle: string;
  worldSubtitle: string;
  regionNames: string[];
  landmarkNames: string[];
  extractedThemes: string[];
  blueprint: WorldBlueprint;
}

const VALID_HEROES: ReadonlySet<HeroFormationKind> = new Set([
  'volcano',
  'crystal_spire',
  'sunken_arch',
  'alpine_sanctuary',
]);

const VALID_WEATHERS: ReadonlySet<WeatherType> = new Set([
  'clear',
  'mist',
  'rain',
  'snow',
  'storm',
  'embers',
]);

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function clamp(v: unknown, min: number, max: number): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  return Math.max(min, Math.min(max, v));
}

function sanitizePalette(raw: unknown): Partial<ColorPalette> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const keys: Array<keyof ColorPalette> = [
    'sky',
    'fog',
    'deepWater',
    'shallowWater',
    'sand',
    'meadow',
    'forest',
    'highland',
    'rock',
    'snow',
    'volcanic',
    'accent',
  ];
  const out: Partial<ColorPalette> = {};
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === 'string' && HEX_RE.test(val.trim())) {
      out[k] = val.trim();
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export async function generateGeminiBlueprint(
  input: GeminiBlueprintInput
): Promise<{ result?: GeminiBlueprintResult; error?: string }> {
  const apiKey = input.apiKey.trim();
  if (!apiKey) return { error: 'No Gemini API key provided.' };

  const model = input.model.trim() || 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const prompt = `You are the Art Director for a procedural 3D Song-to-Map Generator called Soundcraft.
Design a cohesive, deeply evocative miniature world blueprint that captures the true emotional vibe, genre, and imagery of this song.

Song: "${input.title}"${input.artist ? ` by ${input.artist}` : ''} (${Math.round(input.durationSec)}s)
Audio Features:
- Tempo: ${input.bpm} BPM
- Key: ${input.key}
- Energy: ${input.energy.toFixed(2)} (0=quiet, 1=loud/dense)
- Valence: ${input.valence.toFixed(2)} (0=dark/melancholic, 1=bright/uplifting)
- Arousal: ${input.arousal.toFixed(2)} (0=calm, 1=intense)
- Brightness: ${input.brightness.toFixed(2)} (0=warm/muffled, 1=crisp/airy)
- Grit: ${input.grit.toFixed(2)} (0=smooth, 1=distorted/percussive)
- Danceability: ${input.danceability.toFixed(2)}
Lyrics:
${input.lyrics.trim() ? input.lyrics.slice(0, 1800) : '(no lyrics available — infer purely from title, artist, and audio features)'}

Rules:
- Avoid clichés (do NOT default to volcanic unless truly intense/dark/rock/fire, and do NOT default to snow unless genuinely wintry/icy/alpine).
- Create a harmonious, distinct color palette using 6-digit hex codes with strong contrast between water, shore, vegetation, peaks, and sky.
- Return ONLY a single valid JSON object matching this exact structure:
{
  "worldTitle": "2-4 evocative words",
  "worldSubtitle": "One poetic sentence describing the island's mood",
  "themes": ["Theme 1", "Theme 2"],
  "hero": "volcano" | "crystal_spire" | "sunken_arch" | "alpine_sanctuary",
  "weather": "clear" | "mist" | "rain" | "snow" | "storm" | "embers",
  "palette": {
    "sky": "#rrggbb",
    "fog": "#rrggbb",
    "deepWater": "#rrggbb",
    "shallowWater": "#rrggbb",
    "sand": "#rrggbb",
    "meadow": "#rrggbb",
    "forest": "#rrggbb",
    "highland": "#rrggbb",
    "rock": "#rrggbb",
    "snow": "#rrggbb",
    "volcanic": "#rrggbb",
    "accent": "#rrggbb"
  },
  "terrain": {
    "seaLevel": 0.24 to 0.44,
    "jaggedness": 0.15 to 0.9,
    "forestDensity": 0.15 to 0.9,
    "elevationScale": 0.8 to 2.0
  },
  "regionNames": ["Low coast region", "Midland region", "Highland/summit region"],
  "landmarkNames": ["Landmark 1", "Landmark 2", "Landmark 3", "Landmark 4", "Landmark 5", "Landmark 6"]
}`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.85,
        },
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return { error: `Gemini HTTP ${res.status}: ${errBody.slice(0, 140) || res.statusText}` };
    }

    const data = await res.json();
    const rawText: string =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return { error: 'Gemini response did not contain valid JSON.' };
    }

    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    const heroRaw = String(parsed.hero ?? '');
    const weatherRaw = String(parsed.weather ?? '');
    const rawTerrain = (parsed.terrain ?? {}) as Record<string, unknown>;

    const blueprint: WorldBlueprint = {
      hero: VALID_HEROES.has(heroRaw as HeroFormationKind)
        ? (heroRaw as HeroFormationKind)
        : undefined,
      weather: VALID_WEATHERS.has(weatherRaw as WeatherType)
        ? (weatherRaw as WeatherType)
        : undefined,
      palette: sanitizePalette(parsed.palette),
      terrain: {
        seaLevel: clamp(rawTerrain.seaLevel, 0.22, 0.46),
        jaggedness: clamp(rawTerrain.jaggedness, 0.1, 0.95),
        forestDensity: clamp(rawTerrain.forestDensity, 0.1, 0.95),
        elevationScale: clamp(rawTerrain.elevationScale, 0.7, 2.2),
      },
    };

    const regionNames = Array.isArray(parsed.regionNames)
      ? parsed.regionNames.map(String).slice(0, 3)
      : ['Coastal Reach', 'Central Highlands', 'Summit Ridge'];
    const landmarkNames = Array.isArray(parsed.landmarkNames)
      ? parsed.landmarkNames.map(String).slice(0, 6)
      : [];
    const extractedThemes = Array.isArray(parsed.themes)
      ? parsed.themes.map(String).slice(0, 3)
      : ['Gemini World'];

    return {
      result: {
        worldTitle: String(parsed.worldTitle || `${input.title} Realm`),
        worldSubtitle: String(parsed.worldSubtitle || 'Art-directed by Gemini'),
        regionNames,
        landmarkNames,
        extractedThemes,
        blueprint,
      },
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Failed to reach Gemini API.',
    };
  }
}
