import { SyncedLyricLine } from '../types';
import {
  BIOME_DEFAULTS,
  BiomeKind,
  HeroAssetKind,
  LandformKind,
  ParticleKind,
  PropAssetKind,
  SectionType,
  SpecLandmark,
  SpecRegion,
  WorldSpec,
} from '../types/worldSpec';
import { DSPResult, runDSPAnalysis } from './dspCore';
import { runGeminiSemanticStage } from './geminiSpec';
import { sha256Hex } from './hash';
import {
  blendNormRel,
  computeDerivedControls,
  medianOf,
  normPercentile,
  REFERENCE_BOUNDS,
} from './normalize';
import { segmentFromLyrics, segmentSongStructure } from './segmenter';

let dspWorker: Worker | null = null;
let dspSeq = 0;

function getDSPWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!dspWorker) {
    try {
      dspWorker = new Worker(new URL('./analyzerWorker.ts', import.meta.url), { type: 'module' });
    } catch {
      return null;
    }
  }
  return dspWorker;
}

function downsampleMono(
  buffer: AudioBuffer,
  maxSamples = 22050 * 60
): { samples: Float32Array; sampleRate: number } {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const total = ch0.length;
  const stride = Math.max(1, Math.floor(total / maxSamples));
  const outLen = Math.ceil(total / stride);
  const out = new Float32Array(outLen);
  for (let i = 0, o = 0; i < total; i += stride, o++) {
    out[o] = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
  }
  return { samples: out, sampleRate: buffer.sampleRate / stride };
}

async function computeDSP(buffer: AudioBuffer): Promise<DSPResult> {
  const { samples, sampleRate } = downsampleMono(buffer);
  const worker = getDSPWorker();
  if (!worker) {
    return runDSPAnalysis({ samples, sampleRate, duration: buffer.duration });
  }
  return new Promise<DSPResult>((resolve) => {
    const id = ++dspSeq;
    const onMsg = (ev: MessageEvent<{ id: number; result?: DSPResult }>) => {
      if (ev.data.id !== id) return;
      worker.removeEventListener('message', onMsg);
      resolve(ev.data.result ?? runDSPAnalysis({ samples, sampleRate, duration: buffer.duration }));
    };
    worker.addEventListener('message', onMsg);
    worker.postMessage({ id, payload: { samples, sampleRate, duration: buffer.duration } });
  });
}

function defaultBiomeFromAudio(V: number, A: number, B: number, F: number): BiomeKind {
  if (B > 0.65 && V < 0.48) return 'snow';
  if (A > 0.62 && F > 0.45) return 'city';
  if (V > 0.6 && B > 0.52) return 'coast';
  if (V > 0.55 && F < 0.35) return 'desert';
  return 'forest';
}

function defaultParticlesFromBiome(biome: BiomeKind, A: number): ParticleKind {
  if (biome === 'snow') return 'snow';
  if (biome === 'coast') return A > 0.5 ? 'rain' : 'mist';
  if (biome === 'city') return A > 0.6 ? 'rain' : 'dust';
  if (biome === 'desert') return 'dust';
  return A > 0.65 ? 'rain' : 'mist';
}

function defaultLandformFromControls(E: number, R: number): LandformKind {
  if (E < 0.3) return 'plains';
  if (R > 0.68) return 'peaks';
  if (R > 0.5 && E < 0.55) return 'canyon';
  if (E > 0.65 && R < 0.4) return 'plateau';
  if (E < 0.48) return 'valley';
  return 'hills';
}

function defaultPropsForBiome(biome: BiomeKind): PropAssetKind[] {
  if (biome === 'snow') return ['pine', 'rock'];
  if (biome === 'city') return ['building', 'lamp_post'];
  if (biome === 'desert') return ['rock', 'ruin_pillar'];
  if (biome === 'coast') return ['tree', 'rock'];
  return ['tree', 'pine', 'flower_field'];
}

export interface CompileSpecInput {
  buffer: AudioBuffer;
  title: string;
  artist: string;
  isPreview: boolean;
  fullDurationSec?: number;
  lyrics: string;
  syncedLyrics: SyncedLyricLine[];
  geminiProvider?: 'gemini' | 'openai' | 'openrouter';
  geminiApiKey?: string;
  geminiProxyUrl?: string;
  geminiModel?: string;
}

export async function compileWorldSpec(input: CompileSpecInput): Promise<WorldSpec> {
  const { buffer, title, artist, isPreview, lyrics, syncedLyrics } = input;
  const duration = isPreview && input.fullDurationSec ? input.fullDurationSec : buffer.duration;

  const dsp = await computeDSP(buffer);
  const hashInput = isPreview
    ? `preview:${artist}:${title}:${Math.round(duration)}`
    : dsp.fingerprint
    ? `fp:${dsp.fingerprint}`
    : buffer.getChannelData(0).slice(0, 65536).buffer;
  const seed = await sha256Hex(hashInput);

  // Global normalized features (Section 3.4)
  const gL = normPercentile(dsp.loudnessDb, REFERENCE_BOUNDS.L);
  const gO = normPercentile(dsp.onsetRate, REFERENCE_BOUNDS.O);
  const gC = normPercentile(dsp.logCentroid, REFERENCE_BOUNDS.C);
  const gF = normPercentile(dsp.flatness, REFERENCE_BOUNDS.F);
  const gP = normPercentile(dsp.percussiveShare, REFERENCE_BOUNDS.P);
  const gLo = normPercentile(dsp.loShare, REFERENCE_BOUNDS.Lo);
  const gHi = normPercentile(dsp.hiShare, REFERENCE_BOUNDS.Hi);
  const gV = Math.max(0, Math.min(1, dsp.valence));
  const gA = Math.max(0, Math.min(1, dsp.arousal));
  const gControls = computeDerivedControls({
    L: gL,
    A: gA,
    O: gO,
    P: gP,
    F: gF,
    V: gV,
    C: gC,
    K: dsp.K,
    kappa: dsp.kappa,
  });

  // Structure segmentation (full audio vs. preview lyrics with audio fallback)
  let timeline = isPreview
    ? segmentFromLyrics(syncedLyrics, duration)
    : segmentSongStructure(dsp.segmentFrames, dsp.beats, buffer.duration);

  if (isPreview && timeline.length <= 1) {
    const previewSegs = segmentSongStructure(dsp.segmentFrames, dsp.beats, buffer.duration);
    if (previewSegs.length > 1) {
      const scale = duration / Math.max(0.1, buffer.duration);
      timeline = previewSegs.map((s) => ({
        type: s.type,
        start: Number((s.start * scale).toFixed(2)),
        end: Number((s.end * scale).toFixed(2)),
      }));
    } else {
      const aEnd = Number((duration * 0.32).toFixed(2));
      const bEnd = Number((duration * 0.68).toFixed(2));
      timeline = [
        { type: 'A', start: 0, end: aEnd },
        { type: 'B', start: aEnd, end: bEnd },
        { type: 'C', start: bEnd, end: Number(duration.toFixed(2)) },
      ];
    }
  }

  const uniqueTypes = Array.from(new Set(timeline.map((s) => s.type))) as SectionType[];
  const totalTimelineDur = timeline.reduce((a, s) => a + Math.max(0.1, s.end - s.start), 0);

  // Song medians for relative contrast
  const medL = medianOf(dsp.segmentFrames.map((f) => f.loudnessDb));
  const medO = medianOf(dsp.segmentFrames.map((f) => f.onsetRate));
  const medF = medianOf(dsp.segmentFrames.map((f) => f.flatness));
  const medP = medianOf(dsp.segmentFrames.map((f) => f.percussive));
  const medC = medianOf(dsp.segmentFrames.map((f) => f.logCentroid));

  const fallbackBiome = defaultBiomeFromAudio(gV, gA, gControls.B, gF);
  const fallbackParticles = defaultParticlesFromBiome(fallbackBiome, gA);

  const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

  // Compile per-section SpecRegion stats
  // Full audio uses real matching beat frames; previews map proportional slices of the
  // 30s audio plus a deterministic structural arc centered on the global baseline so
  // sections don't collapse into a single uniform noise sheet.
  const baseRegions: SpecRegion[] = uniqueTypes.map((st, idx) => {
    const segs = timeline.filter((s) => s.type === st);
    const durShare = segs.reduce((a, s) => a + Math.max(0.1, s.end - s.start), 0) / totalTimelineDur;

    let ctrl = gControls;
    let secV = gV;
    let secA = gA;

    const previewScale = isPreview ? buffer.duration / Math.max(0.1, duration) : 1;
    const matchingFrames = dsp.segmentFrames.filter((f) =>
      segs.some((s) => {
        const s0 = s.start * previewScale;
        const s1 = s.end * previewScale;
        return f.start >= s0 && f.start < s1;
      })
    );
    if (matchingFrames.length > 0) {
      const avg = (fn: (f: typeof matchingFrames[number]) => number) =>
        matchingFrames.reduce((a, f) => a + fn(f), 0) / matchingFrames.length;
      const sL = blendNormRel(avg((f) => f.loudnessDb), medL, REFERENCE_BOUNDS.L);
      const sO = blendNormRel(avg((f) => f.onsetRate), medO, REFERENCE_BOUNDS.O);
      const sF = blendNormRel(avg((f) => f.flatness), medF, REFERENCE_BOUNDS.F);
      const sP = blendNormRel(avg((f) => f.percussive), medP, REFERENCE_BOUNDS.P);
      const sC = blendNormRel(avg((f) => f.logCentroid), medC, REFERENCE_BOUNDS.C);
      secA = clamp01(sL * 0.4 + sO * 0.25 + sP * 0.2 + sF * 0.15);
      secV = clamp01(gV * 0.72 + (1 - sF) * 0.18 + sC * 0.1);
      ctrl = computeDerivedControls({
        L: sL,
        A: secA,
        O: sO,
        P: sP,
        F: sF,
        V: secV,
        C: sC,
        K: dsp.K,
        kappa: dsp.kappa,
      });
    }

    if (isPreview && uniqueTypes.length > 1) {
      // Subtle deterministic energy/ruggedness arc (e.g. intro/verse low -> chorus high)
      const phase = (idx / Math.max(1, uniqueTypes.length - 1)) * Math.PI;
      const arc = Math.sin(phase) * 0.18 - 0.06;
      const seedJitter = ((parseInt(seed.slice(idx * 2, idx * 2 + 2), 16) || 128) / 255 - 0.5) * 0.12;
      ctrl = {
        ...ctrl,
        E: clamp01(ctrl.E + arc + seedJitter),
        R: clamp01(ctrl.R + arc * 0.9 - seedJitter * 0.6),
      };
    }

    return {
      type: st,
      name: `Section ${st}`,
      share: Number(durShare.toFixed(3)),
      E: Number(ctrl.E.toFixed(3)),
      R: Number(ctrl.R.toFixed(3)),
      W: Number(ctrl.W.toFixed(3)),
      V: Number(secV.toFixed(3)),
      A: Number(secA.toFixed(3)),
      landform: defaultLandformFromControls(ctrl.E, ctrl.R),
      water: idx === 0 && fallbackBiome === 'coast' ? 'sea' : ctrl.E < 0.42 ? 'river' : 'none',
      props: defaultPropsForBiome(fallbackBiome).map((asset) => ({ asset, density: 0.55 })),
    };
  });

  // Optional grounded Gemini semantic stage (Section 4)
  let biome: BiomeKind = fallbackBiome;
  let particles: ParticleKind = fallbackParticles;
  let theme = `${fallbackBiome} soundscape`;
  let emotionalArc: string[] = [];
  let lyricValence = gV;
  let confidence = 0.5;
  let usedLLM = false;
  let llmError: string | undefined;
  let regions = baseRegions;
  let landmarks: SpecLandmark[] = [];

  if (input.geminiApiKey?.trim() || (input.geminiProvider !== 'openai' && input.geminiProvider !== 'openrouter' && input.geminiProxyUrl?.trim())) {
    const g = await runGeminiSemanticStage({
      provider: input.geminiProvider ?? 'gemini',
      apiKey: input.geminiApiKey,
      proxyUrl: input.geminiProxyUrl,
      model: input.geminiModel ?? 'gemini-3.5-flash-lite',
      title,
      artist,
      isPreview,
      lyrics,
      syncedLyrics,
      regions: baseRegions,
      timeline,
    });
    if (g.output) {
      usedLLM = true;
      const out = g.output;
      confidence = out.confidence;
      biome = out.biome;
      particles = out.particles;
      theme = out.theme;
      emotionalArc = out.emotional_arc;
      // Confidence blending: p = c*p_llm + (1-c)*p_default
      lyricValence = confidence * out.lyric_valence + (1 - confidence) * gV;

      regions = baseRegions.map((br) => {
        const match = out.regions.find((lr) => lr.section_type === br.type);
        if (!match) return br;
        return {
          ...br,
          name: match.name,
          landform: match.landform,
          water: match.water,
          props: match.props.length > 0 ? match.props : br.props,
          evidence: match.evidence,
        };
      });

      const firstSegOfHero = timeline.find((s) => s.type === out.hero.section_type);
      if (out.hero.asset !== 'none') {
        const lmTime =
          out.hero.at_line && syncedLyrics[out.hero.at_line - 1]
            ? syncedLyrics[out.hero.at_line - 1].time
            : firstSegOfHero?.start ?? duration * 0.5;
        landmarks = [
          {
            asset: out.hero.asset,
            type: out.hero.section_type,
            time: Number(Math.min(duration, lmTime).toFixed(2)),
            label: regions.find((r) => r.type === out.hero.section_type)?.name ?? out.hero.asset,
          },
        ];
      }
    } else {
      llmError = g.error;
    }
  }

  // Fallback hero if no LLM hero placed
  if (landmarks.length === 0 && regions.length > 0) {
    const peakRegion = [...regions].sort((a, b) => b.E - a.E)[0];
    const peakSeg = timeline.find((s) => s.type === peakRegion.type);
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
    landmarks = [
      {
        asset: fallbackHero,
        type: peakRegion.type,
        time: Number((peakSeg?.start ?? duration * 0.5).toFixed(2)),
        label: peakRegion.name,
      },
    ];
  }

  const waterQ = Math.max(0, Math.min(0.6, BIOME_DEFAULTS[biome].waterQ));

  return {
    version: 1,
    generatorVersion: '1.0.0',
    seed,
    title,
    artist,
    duration: Number(duration.toFixed(2)),
    isPreview,
    global: {
      tempo: dsp.bpm,
      biome,
      particles,
      water_q: waterQ,
      gain: Number((0.4 + 0.15 * gHi).toFixed(3)),
      B: Number(gControls.B.toFixed(3)),
      Lo: Number(gLo.toFixed(3)),
      Hi: Number(gHi.toFixed(3)),
      lyricValence: Number(lyricValence.toFixed(3)),
      M: Number(gControls.M.toFixed(3)),
      key: dsp.key,
      keyConfidence: Number(dsp.kappa.toFixed(3)),
      theme,
      emotionalArc,
      confidence: Number(confidence.toFixed(2)),
      usedLLM,
      llmError,
    },
    beats: dsp.beats,
    loudness: {
      hz: dsp.loudnessHz,
      values: dsp.loudnessValues,
    },
    regions,
    timeline,
    landmarks,
  };
}
