import { useCallback, useState } from 'react';
import { DEMO_TRACKS, renderDemoTrack } from '../audio/demos';
import { analyzeAudio } from '../audio/providers';
import { AnalysisLevel, AudioDNA, L3Config, WorldMap } from '../types';
import { generateWorld } from '../world/generator';

interface UseSongAnalysisOptions {
  initialDemoId: string;
  onWorldReady: (world: WorldMap) => void;
  onBufferReady: (buffer: AudioBuffer) => void;
  decodeAudioFile: (file: File) => Promise<AudioBuffer>;
}

export function useSongAnalysis({
  initialDemoId,
  onWorldReady,
  onBufferReady,
  decodeAudioFile,
}: UseSongAnalysisOptions) {
  const initialDemo = DEMO_TRACKS.find((d) => d.id === initialDemoId) ?? DEMO_TRACKS[0];

  const [selectedDemoId, setSelectedDemoId] = useState<string>(initialDemo.id);
  const [trackTitle, setTrackTitle] = useState<string>(initialDemo.title);
  const [level, setLevel] = useState<AnalysisLevel>(1);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [dnaByLevel, setDnaByLevel] = useState<Partial<Record<AnalysisLevel, AudioDNA>>>({});
  const [currentWorld, setCurrentWorld] = useState<WorldMap | null>(null);
  const [l3Config, setL3Config] = useState<L3Config>({
    lyrics: initialDemo.sampleLyrics,
    llmEndpoint: '',
    llmApiKey: '',
    llmModel: 'gpt-4o-mini',
  });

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

  const loadDemo = useCallback(
    async (demoId: string) => {
      const spec = DEMO_TRACKS.find((d) => d.id === demoId);
      if (!spec) return;
      setSelectedDemoId(demoId);
      setTrackTitle(spec.title);
      setIsAnalyzing(true);

      const nextCfg = { ...l3Config, lyrics: spec.sampleLyrics };
      setL3Config(nextCfg);

      const buf = await renderDemoTrack(spec);
      onBufferReady(buf);
      await runAllLevels(buf, spec.title, nextCfg, level);
    },
    [l3Config, level, onBufferReady, runAllLevels]
  );

  const uploadFile = useCallback(
    async (file: File) => {
      setIsAnalyzing(true);
      setSelectedDemoId('upload');
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      setTrackTitle(cleanName);
      try {
        const buf = await decodeAudioFile(file);
        onBufferReady(buf);
        await runAllLevels(buf, cleanName, l3Config, level);
      } catch {
        setIsAnalyzing(false);
        alert('Could not decode that audio file. Please try MP3, WAV, or OGG.');
      }
    },
    [decodeAudioFile, l3Config, level, onBufferReady, runAllLevels]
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
    selectedDemoId,
    trackTitle,
    level,
    isAnalyzing,
    dnaByLevel,
    activeDNA: dnaByLevel[level] ?? null,
    currentWorld,
    l3Config,
    setL3Config,
    loadDemo,
    uploadFile,
    switchLevel,
    refreshL3,
  };
}
