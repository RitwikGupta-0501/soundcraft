import { useCallback, useState } from 'react';
import { fetchLyricsFromLRCLIB, parseArtistTitle } from '../audio/lyrics';
import { analyzeAudio } from '../audio/providers';
import { AnalysisLevel, AudioDNA, L3Config, LyricsLookupStatus, WorldMap } from '../types';
import { generateWorld } from '../world/generator';

interface UseSongAnalysisOptions {
  onWorldReady: (world: WorldMap) => void;
  onBufferReady: (buffer: AudioBuffer) => void;
  decodeAudioFile: (file: File) => Promise<AudioBuffer>;
}

const GEMINI_KEY_STORAGE = 'soundcraft.geminiKey';
const GEMINI_MODEL_STORAGE = 'soundcraft.geminiModel';

function loadStored(key: string, fallback: string): string {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function useSongAnalysis({
  onWorldReady,
  onBufferReady,
  decodeAudioFile,
}: UseSongAnalysisOptions) {
  const [trackTitle, setTrackTitle] = useState<string>('');
  const [level, setLevel] = useState<AnalysisLevel>(1);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [lyricsStatus, setLyricsStatus] = useState<LyricsLookupStatus>('idle');
  const [dnaByLevel, setDnaByLevel] = useState<Partial<Record<AnalysisLevel, AudioDNA>>>({});
  const [currentWorld, setCurrentWorld] = useState<WorldMap | null>(null);
  const [l3Config, setL3ConfigState] = useState<L3Config>(() => ({
    artist: '',
    track: '',
    lyrics: '',
    syncedLyrics: [],
    geminiApiKey: loadStored(GEMINI_KEY_STORAGE, ''),
    geminiModel: loadStored(GEMINI_MODEL_STORAGE, 'gemini-2.5-flash'),
  }));

  const setL3Config = useCallback((next: L3Config) => {
    setL3ConfigState(next);
    try {
      window.localStorage.setItem(GEMINI_KEY_STORAGE, next.geminiApiKey);
      window.localStorage.setItem(GEMINI_MODEL_STORAGE, next.geminiModel);
    } catch {
      // ignore storage errors
    }
  }, []);

  const applyWorld = useCallback(
    (dna: AudioDNA) => {
      const world = generateWorld(dna);
      setCurrentWorld(world);
      onWorldReady(world);
    },
    [onWorldReady]
  );

  const runAllLevels = useCallback(
    async (buf: AudioBuffer, title: string, cfg: L3Config, activeLvl: AnalysisLevel) => {
      setIsAnalyzing(true);
      try {
        const [d1, d2, d3] = await Promise.all([
          analyzeAudio(buf, title, 1, cfg),
          analyzeAudio(buf, title, 2, cfg),
          analyzeAudio(buf, title, 3, cfg),
        ]);
        const nextMap: Record<AnalysisLevel, AudioDNA> = { 1: d1, 2: d2, 3: d3 };
        setDnaByLevel(nextMap);
        applyWorld(nextMap[activeLvl]);
      } finally {
        setIsAnalyzing(false);
      }
    },
    [applyWorld]
  );

  const lookupLyrics = useCallback(
    async (
      buf: AudioBuffer | null,
      overrideArtist?: string,
      overrideTrack?: string,
      currentCfg?: L3Config,
      autoSwitchToL3 = false
    ) => {
      const cfg = currentCfg ?? l3Config;
      const artist = overrideArtist ?? cfg.artist;
      const track = overrideTrack ?? (cfg.track || trackTitle);
      if (!track.trim()) return;

      setLyricsStatus('searching');
      try {
        const found = await fetchLyricsFromLRCLIB(track, artist, buf?.duration);
        if (!found) {
          setLyricsStatus('not-found');
          return;
        }
        const nextCfg: L3Config = {
          ...cfg,
          artist: found.matchedArtist || artist,
          track: found.matchedTitle || track,
          lyrics: found.plainLyrics,
          syncedLyrics: found.syncedLyrics,
        };
        setL3Config(nextCfg);
        setLyricsStatus('found');

        if (buf) {
          const d3 = await analyzeAudio(buf, nextCfg.track || trackTitle, 3, nextCfg);
          setDnaByLevel((prev) => ({ ...prev, 3: d3 }));
          if (autoSwitchToL3 || level === 3) {
            setLevel(3);
            applyWorld(d3);
          }
        }
      } catch {
        setLyricsStatus('error');
      }
    },
    [applyWorld, l3Config, level, trackTitle]
  );

  const uploadFile = useCallback(
    async (file: File) => {
      setIsAnalyzing(true);
      const parsed = parseArtistTitle(file.name);
      const displayTitle = parsed.title || file.name.replace(/\.[^.]+$/, '');
      setTrackTitle(displayTitle);
      setLyricsStatus('idle');

      const nextCfg: L3Config = {
        ...l3Config,
        artist: parsed.artist,
        track: displayTitle,
        lyrics: '',
        syncedLyrics: [],
      };
      setL3Config(nextCfg);

      try {
        const buf = await decodeAudioFile(file);
        onBufferReady(buf);
        await runAllLevels(buf, displayTitle, nextCfg, level);
        // Fire-and-forget LRCLIB lookup so map renders immediately
        void lookupLyrics(buf, parsed.artist, displayTitle, nextCfg, false);
      } catch {
        setIsAnalyzing(false);
        setTrackTitle('');
        alert(
          'Could not decode that audio file. Supported formats depend on your browser (typically MP3, WAV, OGG, M4A/AAC, FLAC, WebM).'
        );
      }
    },
    [decodeAudioFile, l3Config, level, lookupLyrics, onBufferReady, runAllLevels]
  );

  const switchLevel = useCallback(
    (next: AnalysisLevel) => {
      setLevel(next);
      const dna = dnaByLevel[next];
      if (dna) applyWorld(dna);
    },
    [applyWorld, dnaByLevel]
  );

  const refreshL3 = useCallback(
    async (buffer: AudioBuffer | null) => {
      if (!buffer) return;
      setIsAnalyzing(true);
      try {
        const d3 = await analyzeAudio(buffer, trackTitle, 3, l3Config);
        setDnaByLevel((prev) => ({ ...prev, 3: d3 }));
        setLevel(3);
        applyWorld(d3);
      } finally {
        setIsAnalyzing(false);
      }
    },
    [applyWorld, l3Config, trackTitle]
  );

  return {
    trackTitle,
    level,
    isAnalyzing,
    lyricsStatus,
    dnaByLevel,
    activeDNA: dnaByLevel[level] ?? null,
    currentWorld,
    l3Config,
    setL3Config,
    uploadFile,
    lookupLyrics,
    switchLevel,
    refreshL3,
  };
}
