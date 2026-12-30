import {
  AudioDNA,
  ColorPalette,
  HeroFormationKind,
  LandmarkDirective,
  LandmarkKind,
  TerrainField,
  WeatherInterval,
  WeatherType,
  WorldBlueprint,
} from '../types';

export interface GeminiBlueprintInput {
  apiKey: string;
  model: string;
  dna: AudioDNA;
  terrain: TerrainField;
  lyrics: string;
  isPreview?: boolean;
}

const VALID_HEROES: ReadonlySet<HeroFormationKind | 'none'> = new Set([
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
  'none',
]);

const VALID_WEATHERS: ReadonlySet<WeatherType> = new Set([
  'clear',
  'mist',
  'rain',
  'snow',
  'storm',
  'embers',
]);

const VALID_LANDMARK_KINDS: ReadonlySet<LandmarkKind> = new Set([
  'harbor',
  'lighthouse',
  'ruins',
  'tower',
  'summit',
  'observatory',
  'campfire',
  'flower_field',
  'sakura_tree',
]);

const LANDMARK_ALIASES: Record<string, LandmarkKind> = {
  harbor: 'harbor',
  harbour: 'harbor',
  port: 'harbor',
  dock: 'harbor',
  pier: 'harbor',
  lighthouse: 'lighthouse',
  beacon: 'lighthouse',
  ruins: 'ruins',
  ruin: 'ruins',
  arch: 'ruins',
  temple: 'ruins',
  tower: 'tower',
  spire: 'tower',
  citadel: 'tower',
  fort: 'tower',
  summit: 'summit',
  peak: 'summit',
  cairn: 'summit',
  ridge: 'summit',
  observatory: 'observatory',
  dome: 'observatory',
  campfire: 'campfire',
  camp: 'campfire',
  campsite: 'campfire',
  fire: 'campfire',
  village: 'campfire',
  flowerfield: 'flower_field',
  flowers: 'flower_field',
  flower: 'flower_field',
  meadow: 'flower_field',
  garden: 'flower_field',
  sakuratree: 'sakura_tree',
  sakura: 'sakura_tree',
  cherryblossom: 'sakura_tree',
  blossom: 'sakura_tree',
};

function normalizeLandmarkKind(raw: string): LandmarkKind | null {
  const key = raw.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (VALID_LANDMARK_KINDS.has(key as LandmarkKind)) return key as LandmarkKind;
  return LANDMARK_ALIASES[key] ?? null;
}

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
): Promise<{ blueprint?: WorldBlueprint; error?: string }> {
  const apiKey = input.apiKey.trim();
  if (!apiKey) return { error: 'No Gemini API key provided.' };

  const { dna, terrain } = input;
  const { summary, features } = terrain;
  const model = input.model.trim() || 'gemini-3.5-flash-lite';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const energyArc = [0, 0.2, 0.4, 0.6, 0.8, 0.98]
    .map((t) => {
      const idx = Math.min(dna.timeline.length - 1, Math.floor(t * (dna.timeline.length - 1)));
      const s = dna.timeline[idx];
      return s ? `${Math.round(s.time)}s:${s.energy.toFixed(2)}` : '';
    })
    .filter(Boolean)
    .join(', ');

  const prompt = `You are the creative worldbuilder and art director for Soundcraft — a living 3D miniature world sculpted from a single song.

The physical terrain ALREADY EXISTS (generated directly from the song's acoustics using multi-noise splines). Your job is to DRESS this existing landscape with biomes, colors, dynamic weather across timestamps, naming, landmarks, and an optional centerpiece structure so the world feels unmistakably alive and true to the song's heart.

Think like a cinematographer and fantasy cartographer: surprise the listener with cohesive, atmospheric color stories (e.g., windswept autumn heather under slate skies, ochre desert canyon at golden hour, bioluminescent jade lagoon in warm rain, misty indigo fjord, sun-bleached cliffside coast, electric midnight harbor — whatever genuinely embodies this song).

THE EXISTING TERRAIN
- Land coverage: ${Math.round(summary.landRatio * 100)}% of the map
- Highest peak: ${summary.maxHeight.toFixed(2)} (0-1 scale) | Ruggedness: ${summary.ruggedness.toFixed(2)}
- River present: ${summary.hasRiver ? 'yes' : 'no'}
- Available peaks (featureIndex 0..${Math.max(0, features.peaks.length - 1)}): ${features.peaks.length}
- Available valleys (featureIndex 0..${Math.max(0, features.valleys.length - 1)}): ${features.valleys.length}
- Available coastal coves (featureIndex 0..${Math.max(0, features.coasts.length - 1)}): ${features.coasts.length}

SONG
Title: "${dna.trackTitle}"${dna.artist ? `\nArtist: ${dna.artist}` : ''}
Duration: ${Math.round(dna.duration)}s
Tempo: ${dna.bpm} BPM | Key: ${dna.key}
Energy: ${dna.energy.toFixed(2)} | Valence: ${dna.valence.toFixed(2)} | Arousal: ${dna.arousal.toFixed(2)}
Brightness: ${dna.brightness.toFixed(2)} | Grit: ${dna.grit.toFixed(2)} | Groove: ${dna.danceability.toFixed(2)}
Energy arc (time:energy): ${energyArc}

${input.isPreview ? `\nNOTE: The audio features above were measured from a 30-second preview clip, which may miss the full song's true energy, tempo, or arc. If you genuinely recognize this song, blend your knowledge of the full track's genre, pace, and emotional arc with the measured stats. If you are NOT certain which song this is, do NOT guess or assume from the title — rely strictly on the measured audio stats and provided lyrics.
If you genuinely recognize this song AND the 30s snippet clearly misrepresents the full song's intensity (e.g., an acoustic interlude of a metal track), you may also include an optional "terrainHint": { "energy": 0..1, "arousal": 0..1, "grit": 0..1 } to reflect the full song's true drive. Otherwise omit "terrainHint".` : ''}

LYRICS
${input.lyrics.trim() ? input.lyrics.slice(0, 2200) : '(No lyrics available — dream up the world from the title, artist vibe, and sound alone.)'}

CENTERPIECE OPTIONS ("none" is completely valid for natural, understated worlds!)
- "none": pure natural landscape with only landmarks
- "volcano": sculpted caldera crater with glowing molten lava & obsidian rocks
- "crystal_spire": translucent glowing monolith with inner core & rock socket
- "sunken_arch": ancient coastal sea-arch with glowing hovering orb
- "alpine_sanctuary": serene hilltop pavilion
- "citadel": fortified stone keep with 4 turrets & warm windows (epic, rock, cinematic)
- "monolith_ring": standing stone circle with hovering glowing rune (ambient, mystical)
- "radio_tower": modern lattice mast with pulsing beacon (electronic, synthwave, pop)
- "giant_tree": towering ancient tree with glowing canopy blossoms (folk, dream pop, indie)
- "lighthouse_fort": tall coastal lighthouse with sweeping light beam (maritime, ballads)
- "skyline_city": cluster of modern glass skyscrapers with glowing window bands (hip-hop, urban, pop, synthwave)
- "village": cozy cluster of pitched-roof cottages with warm windows & lantern (folk, acoustic, warm nostalgic)
- "sunken_city": Atlantis-style ruined sunken city with concentric broken rings, domes, leaning columns & glowing teal obelisk (grand, aquatic, ambient, ethereal)

WEATHER OPTIONS
- "clear", "mist", "rain", "snow", "storm", "embers"

Create 3 to 6 contiguous weatherTimeline intervals covering 0s to ${Math.round(dna.duration)}s so the sky & weather evolve naturally with the song's arc.

LANDMARK KINDS (choose 1 to 6 total — pick ONLY the real features that deserve a landmark!)
- "harbor", "lighthouse", "ruins", "tower", "summit", "observatory", "campfire", "flower_field", "sakura_tree"

Respond ONLY with a single valid JSON object:
{
  "worldTitle": "2-4 evocative, original words",
  "worldSubtitle": "One vivid sentence capturing what it feels like to stand here",
  "themes": ["Theme 1", "Theme 2"],
  "hero": "none" | "volcano" | "crystal_spire" | "sunken_arch" | "alpine_sanctuary" | "citadel" | "monolith_ring" | "radio_tower" | "giant_tree" | "lighthouse_fort" | "skyline_city" | "village" | "sunken_city",
  "weather": "clear" | "mist" | "rain" | "snow" | "storm" | "embers",
  "weatherTimeline": [
    { "startSec": 0, "endSec": 45, "weather": "mist", "label": "Hushed dawn" }
  ],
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
  "overlay": {
    "forestDensity": 0.1 to 0.95,
    "volcanicPeaks": true | false
  },
  "regionNames": ["Coastal region", "Heartland region", "Summit region"],
  "landmarks": [
    { "featureType": "peak" | "valley" | "coast", "featureIndex": 0, "kind": "lighthouse", "name": "Evocative Name" }
  ]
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
    const rawText: string = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return { error: 'Gemini response did not contain valid JSON.' };
    }

    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    const heroRaw = String(parsed.hero ?? 'none');
    const weatherRaw = String(parsed.weather ?? 'clear');
    const rawOverlay = (parsed.overlay ?? {}) as Record<string, unknown>;

    const landmarks: LandmarkDirective[] = [];
    if (Array.isArray(parsed.landmarks)) {
      for (const item of parsed.landmarks.slice(0, 6)) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const ft = obj.featureType;
        const normalizedKind = normalizeLandmarkKind(String(obj.kind ?? ''));
        const idx = typeof obj.featureIndex === 'number' ? Math.max(0, Math.floor(obj.featureIndex)) : 0;
        const name = String(obj.name ?? '').trim();
        if (
          (ft === 'peak' || ft === 'valley' || ft === 'coast') &&
          normalizedKind &&
          name
        ) {
          landmarks.push({
            featureType: ft,
            featureIndex: idx,
            kind: normalizedKind,
            name,
          });
        }
      }
    }

    const weatherTimeline: WeatherInterval[] = [];
    if (Array.isArray(parsed.weatherTimeline)) {
      for (const item of parsed.weatherTimeline.slice(0, 8)) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const w = String(obj.weather ?? '');
        const startSec = clamp(obj.startSec, 0, dna.duration);
        const endSec = clamp(obj.endSec, 0, dna.duration);
        if (
          VALID_WEATHERS.has(w as WeatherType) &&
          startSec !== undefined &&
          endSec !== undefined &&
          endSec > startSec
        ) {
          weatherTimeline.push({
            startSec,
            endSec,
            weather: w as WeatherType,
            label: String(obj.label || w).slice(0, 32),
          });
        }
      }
      weatherTimeline.sort((a, b) => a.startSec - b.startSec);
    }

    const rawHint = (parsed.terrainHint ?? null) as Record<string, unknown> | null;
    const terrainHint =
      input.isPreview && rawHint && typeof rawHint === 'object'
        ? {
            energy: clamp(rawHint.energy, 0, 1),
            arousal: clamp(rawHint.arousal, 0, 1),
            grit: clamp(rawHint.grit, 0, 1),
          }
        : undefined;

    const blueprint: WorldBlueprint = {
      worldTitle: String(parsed.worldTitle || `${dna.trackTitle} Isle`),
      worldSubtitle: String(parsed.worldSubtitle || 'Art-directed by Gemini'),
      themes: Array.isArray(parsed.themes) ? parsed.themes.map(String).slice(0, 3) : ['Custom World'],
      hero: VALID_HEROES.has(heroRaw as HeroFormationKind | 'none')
        ? (heroRaw as HeroFormationKind | 'none')
        : 'none',
      weather: VALID_WEATHERS.has(weatherRaw as WeatherType)
        ? (weatherRaw as WeatherType)
        : 'clear',
      weatherTimeline: weatherTimeline.length > 0 ? weatherTimeline : undefined,
      palette: sanitizePalette(parsed.palette),
      overlay: {
        forestDensity: clamp(rawOverlay.forestDensity, 0.1, 0.95),
        volcanicPeaks: typeof rawOverlay.volcanicPeaks === 'boolean' ? rawOverlay.volcanicPeaks : undefined,
      },
      terrainHint,
      regionNames: Array.isArray(parsed.regionNames)
        ? parsed.regionNames.map(String).slice(0, 3)
        : ['Coastal Reach', 'Central Highlands', 'Summit Ridge'],
      landmarks,
    };

    return { blueprint };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Failed to reach Gemini API.',
    };
  }
}
