import { useCallback, useRef, useState } from 'react';
import { compileWorldSpec } from '../audio/compileSpec';
import { compileWorldSpecFromLLMOnly } from '../audio/llmOnlySpec';
import { fetchLyricsFromLRCLIB, parseArtistTitle } from '../audio/lyrics';
import { GeminiConfig, LyricsLookupStatus, SyncedLyricLine } from '../types';
import { WorldSpec } from '../types/worldSpec';
import { buildWorldFromSpec, BuiltWorld } from '../world/buildWorld';

const GEMINI_KEY_STORAGE = 'soundcraft.geminiKey';
const GEMINI_MODEL_STORAGE = 'soundcraft.geminiModel';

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
  const [syncedLyrics, setSyncedLyrics] = useState<SyncedLyricLine[]>([]);

  const [resolution, setResolution] = useState<161 | 257>(161);
  const [generationMode, setGenerationMode] = useState<'hybrid' | 'llm-only'>('hybrid');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [lyricsStatus, setLyricsStatus] = useState<LyricsLookupStatus>('idle');
  const [currentWorld, setCurrentWorld] = useState<BuiltWorld | null>(null);

  const [geminiConfig, setGeminiConfigState] = useState<GeminiConfig>(() => ({
    apiKey: loadStored(GEMINI_KEY_STORAGE, import.meta.env.VITE_GEMINI_API_KEY ?? ''),
    model: loadStored(GEMINI_MODEL_STORAGE, 'gemini-3.5-flash-lite'),
  }));

  const setGeminiConfig = useCallback((next: GeminiConfig) => {
    setGeminiConfigState(next);
    try {
      window.localStorage.setItem(GEMINI_KEY_STORAGE, next.apiKey);
      window.localStorage.setItem(GEMINI_MODEL_STORAGE, next.model);
    } catch {
      // ignore
    }
  }, []);

  const compileAndRender = useCallback(
    async (opts: {
      buf: AudioBuffer | null;
      title: string;
      artist: string;
      isPreview: boolean;
      fullDurationSec?: number;
      lyrics: string;
      syncedLyrics: SyncedLyricLine[];
      res: 161 | 257;
      mode?: 'hybrid' | 'llm-only';
    }) => {
      const mode = opts.mode ?? generationMode;
      let spec: WorldSpec;

      if (mode === 'llm-only') {
        setStatusMessage('Asking Gemini to design the complete world (LLM Only)...');
        const res = await compileWorldSpecFromLLMOnly({
          title: opts.title,
          artist: opts.artist,
          durationSec: opts.fullDurationSec ?? opts.buf?.duration ?? 210,
          lyrics: opts.lyrics,
          syncedLyrics: opts.syncedLyrics,
          geminiApiKey: geminiConfig.apiKey,
          geminiModel: geminiConfig.model,
        });
        if (!res.spec) {
          alert(res.error || 'LLM-Only generation failed.');
          setStatusMessage('');
          return;
        }
        spec = res.spec;
      } else {
        if (!opts.buf) return;
        setStatusMessage(geminiConfig.apiKey.trim() ? 'Compiling World Spec & directing with Gemini...' : 'Compiling World Spec...');
        spec = await compileWorldSpec({
          buffer: opts.buf,
          title: opts.title,
          artist: opts.artist,
          isPreview: opts.isPreview,
          fullDurationSec: opts.fullDurationSec,
          lyrics: opts.lyrics,
          syncedLyrics: opts.syncedLyrics,
          geminiApiKey: geminiConfig.apiKey,
          geminiModel: geminiConfig.model,
        });
      }

      setStatusMessage(`Building ${opts.res}×${opts.res} terrain...`);
      const world = await runTerrainBuild(spec, opts.res);
      setCurrentWorld(world);
      onWorldReady(world);
      setStatusMessage('');
    },
    [geminiConfig, generationMode, onWorldReady]
  );

  const generateLLMOnlyWorld = useCallback(
    async (title: string, knownArtist = '', durationSec?: number) => {
      const cleanTitle = title.trim();
      if (!cleanTitle) return;
      setIsAnalyzing(true);
      setTrackTitle(cleanTitle);
      setArtist(knownArtist);
      setLyrics('');
      setSyncedLyrics([]);
      setLyricsStatus('searching');
      setStatusMessage('Fetching lyrics for Gemini (LLM Only)...');
      try {
        const found = await fetchLyricsFromLRCLIB(cleanTitle, knownArtist, durationSec);
        let lText = '';
        let lSynced: SyncedLyricLine[] = [];
        let mTitle = cleanTitle;
        let mArtist = knownArtist;
        if (found) {
          lText = found.plainLyrics;
          lSynced = found.syncedLyrics;
          mTitle = found.matchedTitle || cleanTitle;
          mArtist = found.matchedArtist || knownArtist;
          setLyrics(lText);
          setSyncedLyrics(lSynced);
          setTrackTitle(mTitle);
          setArtist(mArtist);
          setLyricsStatus('found');
        } else {
          setLyricsStatus('not-found');
        }
        await compileAndRender({
          buf: lastBufferRef.current,
          title: mTitle,
          artist: mArtist,
          isPreview: false,
          fullDurationSec: durationSec ?? lastPreviewRef.current.fullDurationSec ?? lastBufferRef.current?.duration,
          lyrics: lText,
          syncedLyrics: lSynced,
          res: resolution,
          mode: 'llm-only',
        });
      } finally {
        setIsAnalyzing(false);
        setStatusMessage('');
      }
    },
    [compileAndRender, resolution]
  );

  const loadAudioBuffer = useCallback(
    async (buf: AudioBuffer, title: string, knownArtist = '', fullDurationSec?: number) => {
      const isPreview = Boolean(fullDurationSec && fullDurationSec > buf.duration + 10);
      lastBufferRef.current = buf;
      lastPreviewRef.current = { isPreview, fullDurationSec };

      setIsAnalyzing(true);
      setTrackTitle(title);
      setArtist(knownArtist);
      setLyrics('');
      setSyncedLyrics([]);
      setLyricsStatus('searching');
      setStatusMessage('Fetching lyrics & analyzing audio...');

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
          setSyncedLyrics(lSynced);
          setTrackTitle(mTitle);
          setArtist(mArtist);
          setLyricsStatus('found');
        } else {
          setLyricsStatus('not-found');
        }

        await compileAndRender({
          buf,
          title: mTitle,
          artist: mArtist,
          isPreview,
          fullDurationSec,
          lyrics: lText,
          syncedLyrics: lSynced,
          res: resolution,
        });
      } finally {
        setIsAnalyzing(false);
        setStatusMessage('');
      }
    },
    [compileAndRender, onBufferReady, resolution]
  );

  const uploadFile = useCallback(
    async (file: File) => {
      const parsed = parseArtistTitle(file.name);
      const displayTitle = parsed.title || file.name.replace(/\.[^.]+$/, '');
      setIsAnalyzing(true);
      try {
        const buf = await decodeAudioFile(file);
        await loadAudioBuffer(buf, displayTitle, parsed.artist);
      } catch {
        setIsAnalyzing(false);
        setTrackTitle('');
        alert('Could not decode that audio file. Try MP3, WAV, OGG, M4A, AAC, FLAC, or WebM.');
      }
    },
    [decodeAudioFile, loadAudioBuffer]
  );

  const fetchLyricsManually = useCallback(async () => {
    if (!trackTitle.trim()) return;
    setLyricsStatus('searching');
    const found = await fetchLyricsFromLRCLIB(trackTitle, artist, lastPreviewRef.current.fullDurationSec ?? lastBufferRef.current?.duration);
    if (!found) {
      setLyricsStatus('not-found');
      return;
    }
    setLyrics(found.plainLyrics);
    setSyncedLyrics(found.syncedLyrics);
    if (found.matchedArtist) setArtist(found.matchedArtist);
    if (found.matchedTitle) setTrackTitle(found.matchedTitle);
    setLyricsStatus('found');
  }, [artist, trackTitle]);

  const regenerateWorld = useCallback(
    async (overrideRes?: 161 | 257) => {
      const buf = lastBufferRef.current;
      if (generationMode === 'hybrid' && !buf) return;
      if (generationMode === 'llm-only' && !trackTitle.trim()) return;
      const targetRes = overrideRes ?? resolution;
      setIsAnalyzing(true);
      try {
        await compileAndRender({
          buf,
          title: trackTitle,
          artist,
          isPreview: lastPreviewRef.current.isPreview,
          fullDurationSec: lastPreviewRef.current.fullDurationSec,
          lyrics,
          syncedLyrics,
          res: targetRes,
          mode: generationMode,
        });
      } finally {
        setIsAnalyzing(false);
      }
    },
    [artist, compileAndRender, generationMode, lyrics, resolution, syncedLyrics, trackTitle]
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

  return {
    trackTitle,
    setTrackTitle,
    artist,
    setArtist,
    lyrics,
    setLyrics,
    resolution,
    toggleResolution,
    generationMode,
    setGenerationMode,
    isAnalyzing,
    statusMessage,
    lyricsStatus,
    geminiConfig,
    setGeminiConfig,
    currentWorld,
    loadAudioBuffer,
    generateLLMOnlyWorld,
    uploadFile,
    fetchLyricsManually,
    regenerateWorld,
  };
}
