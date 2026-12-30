import { useCallback, useRef, useState } from 'react';
import { generateGeminiBlueprint } from '../audio/geminiBlueprint';
import { fetchLyricsFromLRCLIB, parseArtistTitle } from '../audio/lyrics';
import { analyzeSong } from '../audio/providers';
import {
  AudioDNA,
  GeminiConfig,
  GeminiStatus,
  LyricsLookupStatus,
  SyncedLyricLine,
  TerrainField,
  WorldMap,
} from '../types';
import { applyOverlay, generateTerrain } from '../world/generator';

const GEMINI_KEY_STORAGE = 'soundcraft.geminiKey';
const GEMINI_MODEL_STORAGE = 'soundcraft.geminiModel';

function loadStored(key: string, fallback: string): string {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

interface UseSongAnalysisOptions {
  onWorldReady: (world: WorldMap) => void;
  onBufferReady: (buffer: AudioBuffer) => void;
  decodeAudioFile: (file: File) => Promise<AudioBuffer>;
}

export function useSongAnalysis({
  onWorldReady,
  onBufferReady,
  decodeAudioFile,
}: UseSongAnalysisOptions) {
  const terrainRef = useRef<TerrainField | null>(null);
  const dnaRef = useRef<AudioDNA | null>(null);

  const [trackTitle, setTrackTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [syncedLyrics, setSyncedLyrics] = useState<SyncedLyricLine[]>([]);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [lyricsStatus, setLyricsStatus] = useState<LyricsLookupStatus>('idle');
  const [geminiStatus, setGeminiStatus] = useState<GeminiStatus>('idle');
  const [geminiError, setGeminiError] = useState('');
  const [currentWorld, setCurrentWorld] = useState<WorldMap | null>(null);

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
      // ignore storage errors
    }
  }, []);

  const runGeminiOverlay = useCallback(
    async (
      terrain: TerrainField,
      dna: AudioDNA,
      nextLyrics: string,
      cfg: GeminiConfig,
      isPreview = false
    ) => {
      if (!cfg.apiKey.trim()) {
        setGeminiStatus('idle');
        setGeminiError('');
        return;
      }
      setGeminiStatus('generating');
      setGeminiError('');
      const res = await generateGeminiBlueprint({
        apiKey: cfg.apiKey,
        model: cfg.model,
        dna,
        terrain,
        lyrics: nextLyrics,
        isPreview,
      });
      if (res.blueprint) {
        let nextTerrain = terrain;
        let nextDna = dna;
        const hint = res.blueprint.terrainHint;
        if (isPreview && hint && (hint.energy !== undefined || hint.arousal !== undefined || hint.grit !== undefined)) {
          nextDna = {
            ...dna,
            energy: hint.energy ?? dna.energy,
            arousal: hint.arousal ?? dna.arousal,
            grit: hint.grit ?? dna.grit,
          };
          nextTerrain = generateTerrain(nextDna);
          dnaRef.current = nextDna;
          terrainRef.current = nextTerrain;
        }
        const nextWorld = applyOverlay(nextTerrain, nextDna, res.blueprint);
        setCurrentWorld(nextWorld);
        onWorldReady(nextWorld);
        setGeminiStatus('done');
      } else {
        setGeminiStatus('error');
        setGeminiError(res.error ?? 'Gemini failed.');
      }
    },
    [onWorldReady]
  );

  const loadAudioBuffer = useCallback(
    async (buf: AudioBuffer, title: string, knownArtist = '', fullDurationSec?: number) => {
      setIsAnalyzing(true);
      setGeminiStatus('idle');
      setGeminiError('');
      setLyricsStatus('idle');
      setLyrics('');
      setSyncedLyrics([]);
      setTrackTitle(title);
      setArtist(knownArtist);

      try {
        onBufferReady(buf);

        const dna = await analyzeSong(buf, title, knownArtist);
        // Use full track duration for Gemini weatherTimeline when loading a 30s preview
        if (fullDurationSec && fullDurationSec > dna.duration) {
          dna.duration = fullDurationSec;
        }
        const terrain = generateTerrain(dna);
        dnaRef.current = dna;
        terrainRef.current = terrain;

        const initialWorld = applyOverlay(terrain, dna);
        setCurrentWorld(initialWorld);
        onWorldReady(initialWorld);
        setIsAnalyzing(false);

        let fetchedLyrics = '';
        setLyricsStatus('searching');
        const found = await fetchLyricsFromLRCLIB(title, knownArtist, fullDurationSec ?? buf.duration);
        if (found) {
          fetchedLyrics = found.plainLyrics;
          setLyrics(found.plainLyrics);
          setSyncedLyrics(found.syncedLyrics);
          if (found.matchedArtist) setArtist(found.matchedArtist);
          if (found.matchedTitle) setTrackTitle(found.matchedTitle);
          dna.artist = found.matchedArtist || knownArtist;
          dna.trackTitle = found.matchedTitle || title;
          setLyricsStatus('found');
        } else {
          setLyricsStatus('not-found');
        }

        if (geminiConfig.apiKey.trim()) {
          await runGeminiOverlay(
            terrain,
            dna,
            fetchedLyrics,
            geminiConfig,
            Boolean(fullDurationSec && fullDurationSec > buf.duration)
          );
        }
      } catch {
        setIsAnalyzing(false);
      }
    },
    [geminiConfig, onBufferReady, onWorldReady, runGeminiOverlay]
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
        alert(
          'Could not decode that audio file. Supported formats depend on your browser (typically MP3, WAV, OGG, M4A/AAC, FLAC, WebM).'
        );
      }
    },
    [decodeAudioFile, loadAudioBuffer]
  );

  const fetchLyricsManually = useCallback(
    async (durationSec?: number) => {
      if (!trackTitle.trim()) return;
      setLyricsStatus('searching');
      const found = await fetchLyricsFromLRCLIB(trackTitle, artist, durationSec);
      if (!found) {
        setLyricsStatus('not-found');
        return;
      }
      setLyrics(found.plainLyrics);
      setSyncedLyrics(found.syncedLyrics);
      if (found.matchedArtist) setArtist(found.matchedArtist);
      if (found.matchedTitle) setTrackTitle(found.matchedTitle);
      setLyricsStatus('found');

      if (terrainRef.current && dnaRef.current && geminiConfig.apiKey.trim()) {
        dnaRef.current.artist = found.matchedArtist || artist;
        dnaRef.current.trackTitle = found.matchedTitle || trackTitle;
        await runGeminiOverlay(terrainRef.current, dnaRef.current, found.plainLyrics, geminiConfig);
      }
    },
    [artist, geminiConfig, runGeminiOverlay, trackTitle]
  );

  const regenerateOverlay = useCallback(async () => {
    if (!terrainRef.current || !dnaRef.current) return;
    if (geminiConfig.apiKey.trim()) {
      await runGeminiOverlay(terrainRef.current, dnaRef.current, lyrics, geminiConfig);
    } else {
      const world = applyOverlay(terrainRef.current, dnaRef.current);
      setCurrentWorld(world);
      onWorldReady(world);
    }
  }, [geminiConfig, lyrics, onWorldReady, runGeminiOverlay]);

  return {
    trackTitle,
    setTrackTitle,
    artist,
    setArtist,
    lyrics,
    setLyrics,
    syncedLyrics,
    isAnalyzing,
    lyricsStatus,
    geminiStatus,
    geminiError,
    geminiConfig,
    setGeminiConfig,
    currentWorld,
    loadAudioBuffer,
    uploadFile,
    fetchLyricsManually,
    regenerateOverlay,
  };
}
