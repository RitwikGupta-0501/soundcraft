import { SyncedLyricLine } from '../types';
import {
  ALLOWED_BIOMES,
  ALLOWED_HEROES,
  ALLOWED_LANDFORMS,
  ALLOWED_PARTICLES,
  ALLOWED_PROPS,
  ALLOWED_WATERS,
  BIOME_DEFAULTS,
  BiomeKind,
  HeroAssetKind,
  LandformKind,
  ParticleKind,
  PropAssetKind,
  SectionType,
  SpecLandmark,
  SpecRegion,
  SpecTimelineSegment,
  WaterKind,
  WorldSpec,
} from '../types/worldSpec';
import { sha256Hex } from './hash';

export interface LLMOnlySpecInput {
  title: string;
  artist: string;
  durationSec?: number;
  lyrics?: string;
  syncedLyrics?: SyncedLyricLine[];
  geminiApiKey: string;
  geminiModel?: string;
}

const SECTION_LABELS: SectionType[] = ['A', 'B', 'C', 'D', 'E', 'F'];

const SYSTEM_PROMPT = `You are a cinematic 3D world director for Soundcraft.
Given ONLY a song's title, artist, and optional lyrics, design a COMPLETE, evocative 3D diorama world using the exact JSON schema and allowed enums.
No audio DSP analysis is provided — rely on your musical knowledge of the song if you genuinely know it, and on the title/lyrics/tone otherwise. If you do not recognize the song, infer honestly from title, artist style, and lyrics rather than inventing fake facts.
Give every song a distinct, bold personality: calm/sparse songs should have lower E/R and gentler landforms (plains, valley, islands); intense/rock/cinematic songs should have higher E/R, dramatic peaks or canyons, and richer contrast between quiet verses and loud choruses.
Ensure every value uses ONLY the allowed enums and stays within numeric bounds.
Output ONLY valid JSON.`;

function clamp01(v: unknown, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function formatLyricsExcerpt(lyrics?: string, synced?: SyncedLyricLine[]): string {
  const lines =
    synced && synced.length > 0
      ? synced.map((l) => l.text.trim()).filter(Boolean)
      : (lyrics ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return '(No lyrics available.)';
  return lines.slice(0, 60).join('\n');
}

function synthesizeBeatsAndLoudness(
  tempo: number,
  duration: number,
  timeline: SpecTimelineSegment[],
  regions: SpecRegion[]
): { beats: number[]; loudness: { hz: number; values: number[] } } {
  const safeTempo = Math.max(60, Math.min(180, tempo));
  const beatStep = 60 / safeTempo;
  const beats: number[] = [];
  for (let t = 0; t < duration; t += beatStep) {
    beats.push(Number(t.toFixed(3)));
  }

  const hz = 2;
  const count = Math.max(2, Math.ceil(duration * hz));
  const regMap = new Map<SectionType, SpecRegion>();
  for (const r of regions) regMap.set(r.type, r);

  const values: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / hz;
    const seg = timeline.find((s) => t >= s.start && t < s.end) ?? timeline[timeline.length - 1];
    const baseE = regMap.get(seg?.type ?? 'A')?.E ?? 0.45;
    const wave = Math.sin(t * 0.45) * 0.08 + Math.cos(t * 1.1) * 0.04;
    values.push(Number(Math.max(0.05, Math.min(1, baseE + wave)).toFixed(3)));
  }

  return { beats, loudness: { hz, values } };
}

function validateAndNormalize(
  raw: Record<string, unknown>,
  duration: number
): { specData?: Omit<WorldSpec, 'version' | 'generatorVersion' | 'seed' | 'title' | 'artist' | 'duration' | 'isPreview'>; error?: string } {
  const rawGlobal = (raw.global && typeof raw.global === 'object' ? raw.global : {}) as Record<string, unknown>;
  const biome = String(rawGlobal.biome ?? '').toLowerCase();
  const particles = String(rawGlobal.particles ?? '').toLowerCase();
  if (!ALLOWED_BIOMES.includes(biome as BiomeKind)) {
    return { error: `Invalid global.biome "${biome}". Allowed: ${ALLOWED_BIOMES.join(', ')}` };
  }
  if (!ALLOWED_PARTICLES.includes(particles as ParticleKind)) {
    return { error: `Invalid global.particles "${particles}". Allowed: ${ALLOWED_PARTICLES.join(', ')}` };
  }

  const rawRegions = raw.regions;
  if (!Array.isArray(rawRegions) || rawRegions.length < 2) {
    return { error: 'Must provide at least 2 distinct regions in "regions".' };
  }

  const regions: SpecRegion[] = [];
  for (let i = 0; i < Math.min(6, rawRegions.length); i++) {
    const r = rawRegions[i] as Record<string, unknown>;
    const type = SECTION_LABELS[i];
    const landform = String(r.landform ?? '').toLowerCase();
    const water = String(r.water ?? '').toLowerCase();
    if (!ALLOWED_LANDFORMS.includes(landform as LandformKind)) {
      return { error: `Invalid landform "${landform}" in region ${type}.` };
    }
    if (!ALLOWED_WATERS.includes(water as WaterKind)) {
      return { error: `Invalid water "${water}" in region ${type}.` };
    }
    const props: Array<{ asset: PropAssetKind; density: number }> = [];
    if (Array.isArray(r.props)) {
      for (const p of r.props.slice(0, 4)) {
        const po = p as Record<string, unknown>;
        const asset = String(po.asset ?? '').toLowerCase();
        if (ALLOWED_PROPS.includes(asset as PropAssetKind)) {
          props.push({ asset: asset as PropAssetKind, density: clamp01(po.density, 0.5) });
        }
      }
    }
    if (props.length === 0) {
      props.push({ asset: biome === 'city' ? 'building' : biome === 'desert' ? 'rock' : 'tree', density: 0.5 });
    }
    regions.push({
      type,
      name: String(r.name || `Region ${type}`).trim().slice(0, 36),
      share: Math.max(0.08, typeof r.share === 'number' && Number.isFinite(r.share) ? r.share : 1 / rawRegions.length),
      E: Number(clamp01(r.E, 0.45).toFixed(3)),
      R: Number(clamp01(r.R, 0.4).toFixed(3)),
      W: Number(clamp01(r.W, 0.5).toFixed(3)),
      V: Number(clamp01(r.V, 0.5).toFixed(3)),
      A: Number(clamp01(r.A, 0.45).toFixed(3)),
      landform: landform as LandformKind,
      water: water as WaterKind,
      props,
    });
  }

  // Normalize shares to sum to 1.0 and construct sequential timeline
  const shareSum = regions.reduce((acc, r) => acc + r.share, 0) || 1;
  let cursor = 0;
  const timeline: SpecTimelineSegment[] = regions.map((r, i) => {
    r.share = Number((r.share / shareSum).toFixed(3));
    const start = Number(cursor.toFixed(2));
    const end = i === regions.length - 1 ? Number(duration.toFixed(2)) : Number((cursor + r.share * duration).toFixed(2));
    cursor = end;
    return { type: r.type, start, end };
  });

  // Hero landmark(s)
  const landmarks: SpecLandmark[] = [];
  const rawLandmarks = Array.isArray(raw.landmarks) ? raw.landmarks : raw.hero ? [raw.hero] : [];
  for (const lm of rawLandmarks.slice(0, 2)) {
    const lo = lm as Record<string, unknown>;
    const asset = String(lo.asset ?? '').toLowerCase();
    if (!ALLOWED_HEROES.includes(asset as HeroAssetKind) || asset === 'none') continue;
    const reqType = String(lo.section_type ?? lo.type ?? regions[0].type).toUpperCase() as SectionType;
    const targetReg = regions.find((r) => r.type === reqType) ?? regions[0];
    const seg = timeline.find((s) => s.type === targetReg.type);
    landmarks.push({
      asset: asset as HeroAssetKind,
      type: targetReg.type,
      time: Number((seg?.start ?? duration * 0.5).toFixed(2)),
      label: String(lo.label || targetReg.name).trim().slice(0, 36),
    });
  }
  if (landmarks.length === 0) {
    const peakReg = [...regions].sort((a, b) => b.E - a.E)[0];
    const seg = timeline.find((s) => s.type === peakReg.type);
    const fallbackHero: HeroAssetKind =
      biome === 'snow'
        ? 'alpine_sanctuary'
        : biome === 'city'
        ? 'skyline_city'
        : biome === 'coast'
        ? 'lighthouse_fort'
        : biome === 'desert'
        ? 'monolith_ring'
        : 'giant_tree';
    landmarks.push({
      asset: fallbackHero,
      type: peakReg.type,
      time: Number((seg?.start ?? duration * 0.5).toFixed(2)),
      label: peakReg.name,
    });
  }

  const tempo =
    typeof rawGlobal.tempo === 'number' && Number.isFinite(rawGlobal.tempo)
      ? Math.round(Math.max(60, Math.min(180, rawGlobal.tempo)))
      : 112;
  const B = Number(clamp01(rawGlobal.B, 0.5).toFixed(3));
  const Lo = Number(clamp01(rawGlobal.Lo, 0.4).toFixed(3));
  const Hi = Number(clamp01(rawGlobal.Hi, 0.4).toFixed(3));
  const lyricValence = Number(clamp01(rawGlobal.lyricValence, 0.5).toFixed(3));
  const M = Number(clamp01(rawGlobal.M, 0.5).toFixed(3));
  const waterQ = Number(
    Math.max(0, Math.min(0.6, typeof rawGlobal.water_q === 'number' ? rawGlobal.water_q : BIOME_DEFAULTS[biome as BiomeKind].waterQ)).toFixed(3)
  );
  const confidence = Number(clamp01(rawGlobal.confidence, 0.72).toFixed(2));
  const { beats, loudness } = synthesizeBeatsAndLoudness(tempo, duration, timeline, regions);

  return {
    specData: {
      global: {
        tempo,
        biome: biome as BiomeKind,
        particles: particles as ParticleKind,
        water_q: waterQ,
        gain: Number((0.4 + 0.15 * Hi).toFixed(3)),
        B,
        Lo,
        Hi,
        lyricValence,
        M,
        key: String(rawGlobal.key || 'C Minor').slice(0, 24),
        keyConfidence: Number(clamp01(rawGlobal.keyConfidence, 0.65).toFixed(3)),
        theme: String(rawGlobal.theme || `${biome} world`).slice(0, 100),
        emotionalArc: Array.isArray(rawGlobal.emotionalArc)
          ? rawGlobal.emotionalArc.map(String).slice(0, 5)
          : [],
        confidence,
        usedLLM: true,
      },
      beats,
      loudness,
      regions,
      timeline,
      landmarks,
    },
  };
}

/**
 * Pure LLM-only WorldSpec generator (no audio DSP analysis).
 * Leaves the entire world layout, elevations, mood, palette inputs,
 * biome, regions, and hero landmarks directly to Gemini.
 */
export async function compileWorldSpecFromLLMOnly(
  input: LLMOnlySpecInput
): Promise<{ spec?: WorldSpec; error?: string }> {
  const apiKey = input.geminiApiKey.trim();
  if (!apiKey) {
    return { error: 'LLM-Only mode requires a Gemini API key in the sidebar or .env.local.' };
  }

  const title = input.title.trim() || 'Untitled Track';
  const artist = input.artist.trim();
  const duration = Math.max(30, input.durationSec ?? 210);
  const model = (input.geminiModel ?? 'gemini-3.5-flash-lite').trim() || 'gemini-3.5-flash-lite';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const seed = await sha256Hex(`llm-only:${artist}:${title}:${Math.round(duration)}`);
  const lyricsBlock = formatLyricsExcerpt(input.lyrics, input.syncedLyrics);

  const basePrompt = `Song: "${title}"${artist ? ` by ${artist}` : ''}
Estimated Duration: ${Math.round(duration)}s

LYRICS EXCERPT
${lyricsBlock}

ALLOWED ENUMS
- biome: ${ALLOWED_BIOMES.join(', ')}
- particles: ${ALLOWED_PARTICLES.join(', ')}
- landform: ${ALLOWED_LANDFORMS.join(', ')}
- water: ${ALLOWED_WATERS.join(', ')}
- landmarks[].asset: ${ALLOWED_HEROES.join(', ')}
- regions[].props[].asset: ${ALLOWED_PROPS.join(', ')}

Return ONLY JSON matching this exact schema (3 to 5 regions with rich variety matching the song's real vibe/dynamics):
{
  "global": {
    "tempo": 120,
    "key": "A Minor",
    "keyConfidence": 0.7,
    "biome": "one allowed biome",
    "particles": "one allowed particle",
    "water_q": 0.0 to 0.55,
    "B": 0.0 to 1.0 (brightness/clarity — lower for dark moody tracks, higher for bright tracks),
    "Lo": 0.0 to 1.0 (bass heaviness),
    "Hi": 0.0 to 1.0 (air/treble/crispness),
    "lyricValence": 0.0 to 1.0 (sad/dark to happy/bright),
    "M": 0.0 to 1.0 (0=minor/dark, 1=major/bright),
    "theme": "short evocative phrase",
    "emotionalArc": ["word1", "word2", "word3"],
    "confidence": 0.0 to 1.0
  },
  "regions": [
    {
      "name": "2-4 Evocative Words",
      "share": 0.25,
      "E": 0.0 to 1.0 (energy/elevation — low for quiet/flat, high for loud/tall),
      "R": 0.0 to 1.0 (ruggedness/roughness — low for smooth/flat, high for jagged peaks),
      "W": 0.0 to 1.0 (warmth — 0=cool/blue, 1=warm/amber),
      "V": 0.0 to 1.0 (valence/mood),
      "A": 0.0 to 1.0 (arousal/intensity),
      "landform": "one allowed landform",
      "water": "one allowed water",
      "props": [{ "asset": "one allowed prop", "density": 0.5 }]
    }
  ],
  "landmarks": [
    { "asset": "one allowed hero", "section_type": "A", "label": "Landmark Name" }
  ]
}`;

  const callOnce = async (extraNote = ''): Promise<{ raw?: Record<string, unknown>; error?: string }> => {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [
            { parts: [{ text: extraNote ? `${basePrompt}\n\nFIX PREVIOUS ERROR: ${extraNote}` : basePrompt }] },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.65,
          },
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        return { error: `Gemini HTTP ${res.status}: ${body.slice(0, 140) || res.statusText}` };
      }
      const data = await res.json();
      const rawText: string = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      const m = rawText.match(/\{[\s\S]*\}/);
      if (!m) return { error: 'Response did not contain valid JSON.' };
      return { raw: JSON.parse(m[0]) as Record<string, unknown> };
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Gemini request failed.' };
    }
  };

  const attempt1 = await callOnce();
  if (attempt1.error || !attempt1.raw) return { error: attempt1.error };
  const v1 = validateAndNormalize(attempt1.raw, duration);
  if (v1.specData) {
    return {
      spec: {
        version: 1,
        generatorVersion: '1.0.0',
        seed,
        title,
        artist,
        duration: Number(duration.toFixed(2)),
        isPreview: false,
        ...v1.specData,
      },
    };
  }

  const attempt2 = await callOnce(v1.error);
  if (attempt2.error || !attempt2.raw) return { error: attempt2.error ?? v1.error };
  const v2 = validateAndNormalize(attempt2.raw, duration);
  if (v2.specData) {
    return {
      spec: {
        version: 1,
        generatorVersion: '1.0.0',
        seed,
        title,
        artist,
        duration: Number(duration.toFixed(2)),
        isPreview: false,
        ...v2.specData,
      },
    };
  }

  return { error: v2.error ?? 'LLM-only validation failed after retry.' };
}
