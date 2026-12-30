import { AnalysisLevel, AudioDNA, L3Config } from '../types';
import { DSPResult, runDSPAnalysis } from './dspCore';

let workerInstance: Worker | null = null;
let workerSeq = 0;

function getDSPWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!workerInstance) {
    try {
      workerInstance = new Worker(new URL('./analyzerWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      return null;
    }
  }
  return workerInstance;
}

function downsampleMono(buffer: AudioBuffer, maxSamples = 22050 * 45): { samples: Float32Array; sampleRate: number } {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const total = ch0.length;
  const stride = Math.max(1, Math.floor(total / maxSamples));
  const outLen = Math.ceil(total / stride);
  const out = new Float32Array(outLen);
  for (let i = 0, o = 0; i < total; i += stride, o++) {
    out[o] = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
  }
  return {
    samples: out,
    sampleRate: buffer.sampleRate / stride,
  };
}

async function computeDSP(buffer: AudioBuffer): Promise<DSPResult> {
  const { samples, sampleRate } = downsampleMono(buffer);
  const worker = getDSPWorker();
  if (!worker) {
    return runDSPAnalysis({ samples, sampleRate, duration: buffer.duration });
  }
  return new Promise<DSPResult>((resolve) => {
    const id = ++workerSeq;
    const onMessage = (event: MessageEvent<{ id: number; result?: DSPResult; error?: string }>) => {
      if (event.data.id !== id) return;
      worker.removeEventListener('message', onMessage);
      if (event.data.result) {
        resolve(event.data.result);
      } else {
        resolve(runDSPAnalysis({ samples, sampleRate, duration: buffer.duration }));
      }
    };
    worker.addEventListener('message', onMessage);
    worker.postMessage({ id, payload: { samples, sampleRate, duration: buffer.duration } });
  });
}

function classifyMood(valence: number, arousal: number): string {
  if (arousal >= 0.58 && valence >= 0.52) return 'Euphoric & Driving';
  if (arousal >= 0.58 && valence < 0.52) return 'Tempestuous & Intense';
  if (arousal < 0.58 && valence >= 0.52) return 'Sunlit & Serene';
  return 'Misty & Melancholic';
}

function inferTags(dsp: DSPResult): string[] {
  const tags: string[] = [];
  if (dsp.bpm >= 132) tags.push('High-Tempo');
  else if (dsp.bpm >= 105) tags.push('Mid-Groove');
  else tags.push('Downtempo');

  if (dsp.bass > 0.62 && dsp.grit > 0.42) tags.push('Bass-Heavy');
  if (dsp.brightness > 0.55) tags.push('Bright-Timbre');
  if (dsp.brightness < 0.36) tags.push('Warm-LoFi');
  if (dsp.harmonicRatio > 0.62) tags.push('Harmonic');
  if (dsp.grit > 0.52) tags.push('Percussive');
  if (dsp.danceability > 0.58) tags.push('Danceable');
  tags.push(dsp.mode === 'major' ? 'Major-Tone' : 'Minor-Tone');
  return tags.slice(0, 5);
}

interface SemanticLore {
  worldTitle: string;
  worldSubtitle: string;
  regionNames: string[];
  landmarkNames: string[];
  extractedThemes: string[];
  usedLLM: boolean;
}

const THEME_LEXICON: Array<{
  words: string[];
  theme: string;
  titles: string[];
  regions: string[];
  landmarks: string[];
}> = [
  {
    words: ['harbor', 'pier', 'tide', 'sea', 'ocean', 'wave', 'shore', 'coast', 'lantern', 'salt', 'fog'],
    theme: 'Maritime',
    titles: ['Isle of Lanterns', 'The Driftwood Archipelago', 'Tidehaven Atoll'],
    regions: ['Saltwind Reach', 'Lantern Bay', 'Fogbank Shoals'],
    landmarks: ['Harbor Bell', 'Driftwood Pier', 'Amber Beacon', 'Tidewatch Point', 'Mist Cove', 'Quiet Quay'],
  },
  {
    words: ['neon', 'chrome', 'highway', 'skyline', 'electric', 'violet', 'midnight', 'tower', 'glass', 'rain'],
    theme: 'Cyber-Nocturne',
    titles: ['Neon Meridian', 'The Violet Skyline', 'Mirage Causeway'],
    regions: ['Chrome District', 'Rain-Slick Quay', 'Signal Spire'],
    landmarks: ['Relay Citadel', 'Prism Overpass', 'Midnight Beacon', 'Glass Obelisk', 'Pulse Tower', 'Echo Terminal'],
  },
  {
    words: ['thunder', 'storm', 'lightning', 'ash', 'ember', 'volcanic', 'basalt', 'stone', 'iron', 'scar', 'fire'],
    theme: 'Volcanic Storm',
    titles: ['Obsidian Caldera', 'The Ashen Throne', 'Squallbreaker Isle'],
    regions: ['Basalt Reach', 'Ember Hollow', 'Iron Tempest'],
    landmarks: ['Thunderforge', 'Ashfall Crag', 'Lightning Spire', 'Cinder Monolith', 'Basalt Gate', 'Storm Crest'],
  },
  {
    words: ['gold', 'sun', 'snow', 'pine', 'valley', 'river', 'summit', 'crystal', 'frost', 'morning', 'ridge'],
    theme: 'Alpine Dawn',
    titles: ['Sunbreak Massif', 'The Silver Valley', 'Frostglow Highlands'],
    regions: ['Pinecrest Terrace', 'Crystal Basin', 'Sunlit Pass'],
    landmarks: ['Dawnspire', 'Silver Rapids', 'Frostglass Peak', 'Amber Meadow', 'Whispering Pines', 'Skyward Cairn'],
  },
];

function extractLocalLore(title: string, lyrics: string, dsp: DSPResult): SemanticLore {
  const lower = `${title} ${lyrics}`.toLowerCase();
  const scored = THEME_LEXICON.map((entry) => ({
    entry,
    hits: entry.words.reduce((acc, w) => acc + (lower.includes(w) ? 1 : 0), 0),
  })).sort((a, b) => b.hits - a.hits);

  const top = scored[0].hits > 0 ? scored[0].entry : dsp.valence > 0.52 ? THEME_LEXICON[3] : THEME_LEXICON[0];
  const themes = scored.filter((s) => s.hits > 0).map((s) => s.entry.theme);
  if (themes.length === 0) themes.push(top.theme);

  const pick = (arr: string[], offset: number) => arr[(dsp.seed + offset) % arr.length];
  const cleanTitle = title.trim();
  const worldTitle = lyrics.trim() ? pick(top.titles, 0) : `${cleanTitle} Isle`;

  return {
    worldTitle,
    worldSubtitle: `Themes: ${themes.join(' · ')} — shaped by lyrics & ${dsp.key} acoustics`,
    regionNames: top.regions,
    landmarkNames: top.landmarks,
    extractedThemes: themes,
    usedLLM: false,
  };
}

async function fetchLLMLore(
  title: string,
  dsp: DSPResult,
  config: L3Config
): Promise<SemanticLore | null> {
  if (!config.llmEndpoint.trim() || !config.lyrics.trim()) return null;
  try {
    const endpoint = config.llmEndpoint.replace(/\/$/, '') + '/chat/completions';
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (config.llmApiKey.trim()) {
      headers.Authorization = `Bearer ${config.llmApiKey.trim()}`;
    }
    const prompt = `Create evocative cartographic world names for a song titled "${title}".
Audio profile: ${dsp.bpm} BPM, key ${dsp.key}, valence ${dsp.valence.toFixed(2)}, arousal ${dsp.arousal.toFixed(2)}.
Lyrics:\n${config.lyrics.slice(0, 1200)}

Respond ONLY with compact JSON:
{"worldTitle":"...","worldSubtitle":"...","regionNames":["...","...","..."],"landmarkNames":["...","...","...","...","...","..."],"extractedThemes":["...","..."]}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: config.llmModel.trim() || 'gpt-4o-mini',
        temperature: 0.8,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const content: string = data?.choices?.[0]?.message?.content ?? '';
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) return null;
    const parsed = JSON.parse(match[0]);
    if (!parsed.worldTitle || !Array.isArray(parsed.landmarkNames)) return null;
    return {
      worldTitle: String(parsed.worldTitle),
      worldSubtitle: String(parsed.worldSubtitle || 'Named by LLM Worldsmith'),
      regionNames: Array.isArray(parsed.regionNames) ? parsed.regionNames.map(String) : ['Central Reach'],
      landmarkNames: parsed.landmarkNames.map(String),
      extractedThemes: Array.isArray(parsed.extractedThemes) ? parsed.extractedThemes.map(String) : ['Custom Lore'],
      usedLLM: true,
    };
  } catch {
    return null;
  }
}

export async function analyzeAudio(
  buffer: AudioBuffer,
  trackTitle: string,
  level: AnalysisLevel,
  l3Config: L3Config
): Promise<AudioDNA> {
  const t0 = performance.now();
  const dsp = await computeDSP(buffer);

  // Level 1: Pure DSP Signal Engine
  if (level === 1) {
    const mood = classifyMood(dsp.valence, dsp.arousal);
    return {
      level: 1,
      engineName: 'L1 · Pure DSP (Web Worker FFT)',
      trackTitle,
      duration: buffer.duration,
      seed: dsp.seed,
      bpm: dsp.bpm,
      energy: dsp.energy,
      valence: dsp.valence,
      arousal: dsp.arousal,
      brightness: dsp.brightness,
      grit: dsp.grit,
      danceability: dsp.danceability,
      bass: dsp.bass,
      mid: dsp.mid,
      treble: dsp.treble,
      key: dsp.key,
      mode: dsp.mode,
      tags: inferTags(dsp).slice(0, 3),
      mood,
      worldTitle: `${trackTitle} Sector`,
      worldSubtitle: `Raw FFT profile · ${dsp.bpm} BPM · ${dsp.key}`,
      regionNames: ['Low-Freq Basin', 'Midrange Slope', 'High-Freq Ridge'],
      landmarkNames: dsp.peaks.map((p, i) => `Peak ${i + 1} (${Math.round(p.time)}s)`),
      timeline: dsp.timeline,
      peaks: dsp.peaks,
      insights: [
        `FFT spectral centroid brightness: ${(dsp.brightness * 100).toFixed(0)}%`,
        `Krumhansl-Schmuckler key match: ${dsp.key}`,
        `Zero ML models, zero network calls — pure waveform math.`,
      ],
      analysisMs: Math.round(performance.now() - t0),
    };
  }

  // Level 2: Acoustic MIR / Model-Ready Engine (Essentia-style descriptors)
  const refinedValence = Math.min(
    1,
    Math.max(0, dsp.valence * 0.72 + dsp.harmonicRatio * 0.18 + (dsp.mode === 'major' ? 0.1 : -0.05))
  );
  const refinedArousal = Math.min(
    1,
    Math.max(0, dsp.arousal * 0.78 + dsp.dynamicRange * 0.12 + dsp.spectralRolloff * 0.1)
  );
  const refinedMood = classifyMood(refinedValence, refinedArousal);
  const tags = inferTags(dsp);
  if (dsp.dynamicRange > 0.65) tags.push('Cinematic');
  if (dsp.spectralRolloff > 0.55) tags.push('Airy-Mix');

  const mirRegionNames =
    refinedArousal > 0.6
      ? refinedValence < 0.5
        ? ['Iron Shelf', 'Tempest Caldera', 'Surge Ridge']
        : ['Radiant Coast', 'Solar Highlands', 'Crestwind Plateau']
      : refinedValence < 0.5
      ? ['Veiled Lagoon', 'Hollow Marsh', 'Dusk Terrace']
      : ['Amber Shallows', 'Meadow Reach', 'Sunlit Terrace'];

  const mirLandmarks = [
    'Cadence Spire',
    'Harmonic Arch',
    'Resonance Keep',
    'Timberline Beacon',
    'Echo Observatory',
    'Overtone Cairn',
  ];

  if (level === 2) {
    return {
      level: 2,
      engineName: 'L2 · MIR Acoustic Model (Essentia-Ready)',
      trackTitle,
      duration: buffer.duration,
      seed: dsp.seed,
      bpm: dsp.bpm,
      energy: dsp.energy,
      valence: refinedValence,
      arousal: refinedArousal,
      brightness: dsp.brightness,
      grit: dsp.grit,
      danceability: dsp.danceability,
      bass: dsp.bass,
      mid: dsp.mid,
      treble: dsp.treble,
      key: dsp.key,
      mode: dsp.mode,
      tags: Array.from(new Set(tags)).slice(0, 5),
      mood: refinedMood,
      worldTitle: `${refinedMood.split(' ')[0]} ${trackTitle}`,
      worldSubtitle: `MIR descriptors · Danceability ${(dsp.danceability * 100).toFixed(0)}% · Harmonic ${(dsp.harmonicRatio * 100).toFixed(0)}%`,
      regionNames: mirRegionNames,
      landmarkNames: dsp.peaks.map((_, i) => mirLandmarks[i % mirLandmarks.length]),
      timeline: dsp.timeline,
      peaks: dsp.peaks,
      insights: [
        `Harmonic/noise separation ratio: ${(dsp.harmonicRatio * 100).toFixed(0)}%`,
        `Spectral rolloff (85% energy): ${(dsp.spectralRolloff * 100).toFixed(0)}%`,
        `Dynamic range & groove index boost mood accuracy over L1.`,
      ],
      analysisMs: Math.round(performance.now() - t0),
    };
  }

  // Level 3: Lyrics + LLM Worldsmith
  const llmLore = await fetchLLMLore(trackTitle, dsp, l3Config);
  const lore = llmLore ?? extractLocalLore(trackTitle, l3Config.lyrics, dsp);

  return {
    level: 3,
    engineName: lore.usedLLM ? 'L3 · Lyrics + Live LLM' : 'L3 · Lyrics Semantic Engine',
    trackTitle,
    duration: buffer.duration,
    seed: dsp.seed,
    bpm: dsp.bpm,
    energy: dsp.energy,
    valence: refinedValence,
    arousal: refinedArousal,
    brightness: dsp.brightness,
    grit: dsp.grit,
    danceability: dsp.danceability,
    bass: dsp.bass,
    mid: dsp.mid,
    treble: dsp.treble,
    key: dsp.key,
    mode: dsp.mode,
    tags: Array.from(new Set([...lore.extractedThemes, ...tags])).slice(0, 5),
    mood: refinedMood,
    worldTitle: lore.worldTitle,
    worldSubtitle: lore.worldSubtitle,
    regionNames: lore.regionNames,
    landmarkNames: lore.landmarkNames,
    timeline: dsp.timeline,
    peaks: dsp.peaks,
    insights: [
      lore.usedLLM
        ? `Generated custom lore via LLM (${l3Config.llmModel || 'default'}).`
        : `Extracted imagery locally from ${l3Config.lyrics.trim() ? 'song lyrics' : 'track title'} (add an LLM endpoint for AI lore).`,
      `Detected themes: ${lore.extractedThemes.join(', ')}`,
      `Combines L2 acoustics with semantic naming for landmarks & regions.`,
    ],
    analysisMs: Math.round(performance.now() - t0),
  };
}
