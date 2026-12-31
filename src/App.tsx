import React, { useCallback, useEffect, useRef, useState } from 'react';
import { fetchPreviewAudioBuffer, SongSearchResult } from './audio/itunes';
import { GenesisLoader } from './components/GenesisLoader';
import { LandingScreen, NotesModal } from './components/LandingScreen';
import { WorldChrome } from './components/WorldChrome';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { useSongAnalysis } from './hooks/useSongAnalysis';
import { SoundcraftEngine, ViewMode } from './render/SoundcraftEngine';
import { SectionType } from './types/worldSpec';
import { BuiltWorld } from './world/buildWorld';

export function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SoundcraftEngine | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('2.5d');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [activeSection, setActiveSection] = useState<SectionType | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);

  const player = useAudioPlayer();

  const handleWorldReady = useCallback((world: BuiltWorld) => {
    engineRef.current?.setWorld(world);
  }, []);

  const analysis = useSongAnalysis({
    onWorldReady: handleWorldReady,
    onBufferReady: player.setBuffer,
    decodeAudioFile: player.decodeAudioFile,
  });

  const handleSelectSong = useCallback(
    async (song: SongSearchResult) => {
      analysis.beginLoading(song.title, song.artist);
      try {
        const buf = await fetchPreviewAudioBuffer(song.previewUrl, player.decodeArrayBuffer);
        await analysis.loadAudioBuffer(buf, song.title, song.artist, song.fullDurationSec);
      } catch {
        analysis.resetToLanding();
        alert('Could not load preview audio for that song.');
      }
    },
    [analysis, player.decodeArrayBuffer]
  );

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const engine = new SoundcraftEngine(
      host,
      () => {
        const frame = player.getLiveFrame();
        return { currentTime: frame.currentTime, duration: frame.duration, playing: frame.playing };
      },
      {
        onActiveSectionChange: setActiveSection,
      }
    );
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [player.getLiveFrame]);

  const handleToggleViewMode = () => {
    const next: ViewMode = viewMode === '2.5d' ? '2d' : '2.5d';
    setViewMode(next);
    engineRef.current?.setViewMode(next);
  };

  const handleToggleReducedMotion = () => {
    const next = !reducedMotion;
    setReducedMotion(next);
    engineRef.current?.setReducedMotion(next);
  };

  const handleExportPoster = () => {
    const dataUrl = engineRef.current?.capturePosterPNG();
    if (!dataUrl) return;
    const slug = (analysis.currentWorld?.spec.title ?? 'world').toLowerCase().replace(/\s+/g, '-');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `soundcraft-${slug}.png`;
    a.click();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f) void analysis.uploadFile(f);
  };

  const showLanding = !analysis.isAnalyzing && (analysis.pipelineStage === 'idle' || !analysis.currentWorld);
  const showGenesis = analysis.isAnalyzing;
  const showWorld = !analysis.isAnalyzing && analysis.pipelineStage === 'done' && Boolean(analysis.currentWorld);
  const showBackdrop = showLanding || showGenesis;

  return (
    <div className="nc-app" onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
      {/* Live Full-Bleed Three.js Diorama Canvas */}
      <div ref={canvasHostRef} className="nc-canvas-host" />

      {/* Single persistent backdrop shared by Act I & Act II — eliminates flash on transition */}
      <div className={`nc-shared-backdrop ${showBackdrop ? '' : 'hidden'} ${showGenesis ? 'dimmed' : ''}`}>
        <img src="/exploration_a_backdrop.jpg" alt="" aria-hidden="true" className="nc-backdrop-img" />
        <div className="nc-backdrop" />
        <div className="nc-grain" />
      </div>

      {/* Act I — Nocturnal Cinema Landing */}
      <LandingScreen
        visible={showLanding}
        onSelectSong={(song) => void handleSelectSong(song)}
        onUploadFile={(file) => void analysis.uploadFile(file)}
        onOpenNotes={() => setNotesOpen(true)}
      />

      {/* Act II — Genesis Loading */}
      <GenesisLoader
        visible={showGenesis}
        trackTitle={analysis.trackTitle}
        artist={analysis.artist}
        stage={analysis.pipelineStage}
        statusMessage={analysis.statusMessage}
      />

      {/* Act III — Full-Bleed World + Sleek Floating Player */}
      {showWorld && analysis.currentWorld && (
        <WorldChrome
          world={analysis.currentWorld}
          viewMode={viewMode}
          resolution={analysis.resolution}
          reducedMotion={reducedMotion}
          isPlaying={player.isPlaying}
          currentTime={player.currentTime}
          duration={player.duration}
          activeSection={activeSection}
          geminiConfig={analysis.geminiConfig}
          onNewSong={() => {
            player.stop(0);
            analysis.resetToLanding();
          }}
          onToggleViewMode={handleToggleViewMode}
          onExportPoster={handleExportPoster}
          onToggleResolution={analysis.toggleResolution}
          onToggleReducedMotion={handleToggleReducedMotion}
          onGeminiConfigChange={analysis.setGeminiConfig}
          onOpenNotes={() => setNotesOpen(true)}
          onTogglePlay={player.togglePlay}
          onSeek={player.seek}
        />
      )}

      {/* Notes & Attribution Modal */}
      <NotesModal open={notesOpen} onClose={() => setNotesOpen(false)} />
    </div>
  );
}

export default App;
