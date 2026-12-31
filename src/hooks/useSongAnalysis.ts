import { useCallback, useRef, useState } from 'react';
import { compileWorldSpec } from '../audio/compileSpec';
import { fetchLyricsFromLRCLIB, parseArtistTitle } from '../audio/lyrics';
import { PipelineStage } from '../components/GenesisLoader';
import { GeminiConfig, LyricsLookupStatus, SyncedLyricLine } from '../types';
import { WorldSpec } from '../types/worldSpec';
import { buildWorldFromSpec, BuiltWorld } from '../world/buildWorld';

const GEMINI_KEY_STORAGE = 'soundcraft.geminiKey';
const GEMINI_MODEL_STORAGE = 'soundcraft.geminiModel';
const LLM_PROVIDER_STORAGE = 'soundcraft.llmProvider';

function loadStored(key: string, fallback: string): string {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

let terrainWorker: Worker | null = null;
let terrainSeq = 0;

function getTerrainWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!terrainWorker) {
    try {
      terrainWorker = new Worker(new URL('../world/terrainWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      return null;
    }
  }
  return terrainWorker;
}

async function runTerrainBuild(spec: WorldSpec, resolution: number): Promise<BuiltWorld> {
  const worker = getTerrainWorker();
  if (!worker) return buildWorldFromSpec(spec, resolution);
  return new Promise<BuiltWorld>((resolve) => {
    const id = ++terrainSeq;
    const onMsg = (ev: MessageEvent<{ id: number; world?: BuiltWorld }>) => {
      if (ev.data.id !== id) return;
      worker.removeEventListener('message', onMsg);
      resolve(ev.data.world ?? buildWorldFromSpec(spec, resolution));
    };
    worker.addEventListener('message', onMsg);
    worker.postMessage({ id, spec, resolution });
  });
}

interface UseSongAnalysisOptions {
  onWorldReady: (world: BuiltWorld) => void;
  onBufferReady: (buffer: AudioBuffer) => void;
  decodeAudioFile: (file: File) => Promise<AudioBuffer>;
}

export function useSongAnalysis({
  onWorldReady,
  onBufferReady,
  decodeAudioFile,
}: UseSongAnalysisOptions) {
  const lastBufferRef = useRef<AudioBuffer | null>(null);
  const lastPreviewRef = useRef<{ isPreview: boolean; fullDurationSec?: number }>({ isPreview: false });

  const [trackTitle, setTrackTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [lyrics, setLyrics] = useState('');

  const [resolution, setResolution] = useState<161 | 257>(161);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [pipelineStage, setPipelineStage] = useState<PipelineStage>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [lyricsStatus, setLyricsStatus] = useState<LyricsLookupStatus>('idle');
  const [currentWorld, setCurrentWorld] = useState<BuiltWorld | null>(null);

  const [geminiConfig, setGeminiConfigState] = useState<GeminiConfig>(() => ({
    provider: (loadStored(LLM_PROVIDER_STORAGE, 'gemini') as 'gemini' | 'openai' | 'openrouter') || 'gemini',
    apiKey: loadStored(GEMINI_KEY_STORAGE, import.meta.env.VITE_GEMINI_API_KEY ?? ''),
    model: loadStored(GEMINI_MODEL_STORAGE, 'gemini-3.5-flash-lite'),
  }));

  const setGeminiConfig = useCallback((next: GeminiConfig) => {
    setGeminiConfigState(next);
    try {
      window.localStorage.setItem(LLM_PROVIDER_STORAGE, next.provider ?? 'gemini');
      window.localStorage.setItem(GEMINI_KEY_STORAGE, next.apiKey);
      window.localStorage.setItem(GEMINI_MODEL_STORAGE, next.model);
    } catch {
      // ignore
    }
  }, []);

  const loadAudioBuffer = useCallback(
    async (buf: AudioBuffer, title: string, knownArtist = '', fullDurationSec?: number) => {
      const isPreview = Boolean(fullDurationSec && fullDurationSec > buf.duration + 10);
      lastBufferRef.current = buf;
      lastPreviewRef.current = { isPreview, fullDurationSec };

      setIsAnalyzing(true);
      setPipelineStage('listening');
      setTrackTitle(title);
      setArtist(knownArtist);
      setLyrics('');
      setLyricsStatus('searching');
      setStatusMessage('Listening to the song and mapping its harmonic signature…');

      try {
        onBufferReady(buf);

        const found = await fetchLyricsFromLRCLIB(title, knownArtist, fullDurationSec ?? buf.duration);
        let lText = '';
        let lSynced: SyncedLyricLine[] = [];
        let mTitle = title;
        let mArtist = knownArtist;
        if (found) {
          lText = found.plainLyrics;
          lSynced = found.syncedLyrics;
          mTitle = found.matchedTitle || title;
          mArtist = found.matchedArtist || knownArtist;
          setLyrics(lText);
          setTrackTitle(mTitle);
          setArtist(mArtist);
          setLyricsStatus('found');
        } else {
          setLyricsStatus('not-found');
        }

        setPipelineStage('reading');
        setStatusMessage(
          geminiConfig.apiKey.trim()
            ? 'Translating lyrics, mood, and musical arc into a world blueprint…'
            : 'Shaping biome and atmosphere from audio features…'
        );

        const spec = await compileWorldSpec({
          buffer: buf,
          title: mTitle,
          artist: mArtist,
          isPreview,
          fullDurationSec,
          lyrics: lText,
          syncedLyrics: lSynced,
          geminiProvider: geminiConfig.provider ?? 'gemini',
          geminiApiKey: geminiConfig.apiKey,
          geminiProxyUrl: import.meta.env.VITE_GEMINI_PROXY_URL ?? '',
          geminiModel: geminiConfig.model,
        });

        setPipelineStage('sculpting');
        setStatusMessage('Raising ridges, carving coastlines, and lighting the sky…');
        const world = await runTerrainBuild(spec, resolution);
        setCurrentWorld(world);
        onWorldReady(world);
        setPipelineStage('done');
      } finally {
        setIsAnalyzing(false);
        setStatusMessage('');
      }
    },
    [geminiConfig, onBufferReady, resolution]
  );

  const uploadFile = useCallback(
    async (file: File) => {
      const parsed = parseArtistTitle(file.name);
      const displayTitle = parsed.title || file.name.replace(/\.[^.]+$/, '');
      setIsAnalyzing(true);
      setPipelineStage('listening');
      setTrackTitle(displayTitle);
      setArtist(parsed.artist);
      try {
        const buf = await decodeAudioFile(file);
        await loadAudioBuffer(buf, displayTitle, parsed.artist);
      } catch {
        setIsAnalyzing(false);
        setPipelineStage('idle');
        setTrackTitle('');
        alert('Could not decode that audio file. Try MP3, WAV, OGG, M4A, AAC, FLAC, or WebM.');
      }
    },
    [decodeAudioFile, loadAudioBuffer]
  );

  const toggleResolution = useCallback(() => {
    const next: 161 | 257 = resolution === 161 ? 257 : 161;
    setResolution(next);
    if (currentWorld) {
      void runTerrainBuild(currentWorld.spec, next).then((w) => {
        setCurrentWorld(w);
        onWorldReady(w);
      });
    }
  }, [currentWorld, onWorldReady, resolution]);

  const beginLoading = useCallback((title: string, knownArtist = '') => {
    setIsAnalyzing(true);
    setPipelineStage('listening');
    setTrackTitle(title);
    setArtist(knownArtist);
    setStatusMessage('Fetching preview audio and preparing analysis…');
  }, []);

  const resetToLanding = useCallback(() => {
    setIsAnalyzing(false);
    setPipelineStage('idle');
    setStatusMessage('');
  }, []);

  return {
    trackTitle,
    artist,
    lyrics,
    resolution,
    toggleResolution,
    isAnalyzing,
    pipelineStage,
    statusMessage,
    lyricsStatus,
    geminiConfig,
    setGeminiConfig,
    currentWorld,
    loadAudioBuffer,
    uploadFile,
    beginLoading,
    resetToLanding,
  };
}
