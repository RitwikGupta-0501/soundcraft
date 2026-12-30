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

  const prompt = `You are the creative worldbuilder and art director for Soundcraft — a living 3D miniature world sculpted from a single song.

Imagine the listener dropping into an overhead diorama: an island or small continent rising from an animated ocean with shoreline foam, a winding river, scattered trees/rocks/crystals, a single centerpiece structure, dynamic weather, and a dashed journey trail linking six moments of the song from intro to outro.

Your job is to translate this song's soul — its genre, production texture, emotional arc, and lyrical world — into a cohesive, memorable place someone would genuinely want to explore. Think like a cinematographer and fantasy cartographer: surprise the listener with specific, atmospheric color stories (e.g., windswept autumn heather under slate skies, ochre desert canyon at golden hour, bioluminescent jade lagoon in warm rain, misty indigo fjord, sun-bleached Mediterranean cliffside, electric midnight harbor — whatever truly fits this song).

SONG
Title: "${input.title}"${input.artist ? `\nArtist: ${input.artist}` : ''}
Length: ${Math.round(input.durationSec)}s

AUDIO PROFILE (use as texture and intuition, not rigid rules)
- Tempo: ${input.bpm} BPM | Key: ${input.key}
- Energy: ${input.energy.toFixed(2)} (0 = sparse/hushed, 1 = dense/explosive)
- Mood / Valence: ${input.valence.toFixed(2)} (0 = shadowed/melancholic, 1 = warm/radiant)
- Intensity / Arousal: ${input.arousal.toFixed(2)} (0 = drifting/still, 1 = urgent/kinetic)
- Timbre Brightness: ${input.brightness.toFixed(2)} (0 = velvety/dark, 1 = crisp/sparkling)
- Grit / Texture: ${input.grit.toFixed(2)} (0 = smooth/acoustic, 1 = raw/distorted/percussive)
- Groove / Danceability: ${input.danceability.toFixed(2)}

LYRICS
${input.lyrics.trim() ? input.lyrics.slice(0, 2000) : '(No lyrics available — dream up the world from the title, artist vibe, and sound alone.)'}

CENTERPIECE OPTIONS (pick the silhouette that best embodies the song's heart)
- "volcano": dramatic carved caldera with glowing molten core & jagged obsidian spines
- "crystal_spire": tall rotating translucent monolith ringed by shards
- "sunken_arch": weathered stone sea-arch framing a hovering glowing orb over shallow water
- "alpine_sanctuary": serene hilltop pavilion perched on a flattened terrace

WEATHER OPTIONS (sets the living sky & particle mood)
- "clear", "mist", "rain", "snow", "storm", "embers"

COLOR GUIDANCE
Choose harmonious 6-digit hex colors with clear visual separation between deep ocean, shallow coastal water, shoreline sand, meadows, forests, highlands, exposed rock, highest peaks, and the glowing accent used for beacons and landmarks. Make the sky and fog complement the mood so the island pops crisply.

Respond ONLY with a single valid JSON object:
{
  "worldTitle": "2-4 evocative, original words",
  "worldSubtitle": "One vivid sentence capturing what it feels like to stand here",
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
  "regionNames": ["Coastal region", "Heartland region", "Summit region"],
  "landmarkNames": ["Intro moment", "Early shift", "Rising point", "Heart/chorus", "Bridge/turn", "Outro vista"]
}`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.95,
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
