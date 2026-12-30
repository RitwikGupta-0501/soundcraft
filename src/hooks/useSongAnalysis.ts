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
      cfg: GeminiConfig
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
      });
      if (res.blueprint) {
        const nextWorld = applyOverlay(terrain, dna, res.blueprint);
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

  const uploadFile = useCallback(
    async (file: File) => {
      setIsAnalyzing(true);
      setGeminiStatus('idle');
      setGeminiError('');
      setLyricsStatus('idle');
      setLyrics('');
      setSyncedLyrics([]);

      const parsed = parseArtistTitle(file.name);
      const displayTitle = parsed.title || file.name.replace(/\.[^.]+$/, '');
      setTrackTitle(displayTitle);
      setArtist(parsed.artist);

      try {
        const buf = await decodeAudioFile(file);
        onBufferReady(buf);

        // Stage 1: Analyze song acoustics + generate pure TerrainField
        const dna = await analyzeSong(buf, displayTitle, parsed.artist);
        const terrain = generateTerrain(dna);
        dnaRef.current = dna;
        terrainRef.current = terrain;

        // Render immediately with acoustic overlay while LRCLIB + Gemini run
        const initialWorld = applyOverlay(terrain, dna);
        setCurrentWorld(initialWorld);
        onWorldReady(initialWorld);
        setIsAnalyzing(false);

        // Fetch lyrics from LRCLIB first (so Gemini receives them!)
        let fetchedLyrics = '';
        setLyricsStatus('searching');
        const found = await fetchLyricsFromLRCLIB(displayTitle, parsed.artist, buf.duration);
        if (found) {
          fetchedLyrics = found.plainLyrics;
          setLyrics(found.plainLyrics);
          setSyncedLyrics(found.syncedLyrics);
          if (found.matchedArtist) setArtist(found.matchedArtist);
          if (found.matchedTitle) setTrackTitle(found.matchedTitle);
          dna.artist = found.matchedArtist || parsed.artist;
          dna.trackTitle = found.matchedTitle || displayTitle;
          setLyricsStatus('found');
        } else {
          setLyricsStatus('not-found');
        }

        // Stage 2: Dress the exact generated terrain with Gemini overlay
        if (geminiConfig.apiKey.trim()) {
          await runGeminiOverlay(terrain, dna, fetchedLyrics, geminiConfig);
        }
      } catch {
        setIsAnalyzing(false);
        setTrackTitle('');
        alert(
          'Could not decode that audio file. Supported formats depend on your browser (typically MP3, WAV, OGG, M4A/AAC, FLAC, WebM).'
        );
      }
    },
    [decodeAudioFile, geminiConfig, onBufferReady, onWorldReady, runGeminiOverlay]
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
    uploadFile,
    fetchLyricsManually,
    regenerateOverlay,
  };
}
