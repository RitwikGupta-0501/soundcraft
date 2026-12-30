import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DEMO_TRACKS } from './audio/demos';
import { CompareDrawer } from './components/CompareDrawer';
import { LandmarkPins } from './components/LandmarkPins';
import { PlayerBar } from './components/PlayerBar';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { useSongAnalysis } from './hooks/useSongAnalysis';
import { ProjectedLandmark, SoundcraftEngine } from './render/SoundcraftEngine';
import { QualityMode, ViewMode, WorldMap } from './types';

export function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SoundcraftEngine | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('2.5d');
  const [quality, setQuality] = useState<QualityMode>('high');
  const [fps, setFps] = useState<number>(60);
  const [showCompare, setShowCompare] = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);
  const [projectedLandmarks, setProjectedLandmarks] = useState<ProjectedLandmark[]>([]);

  const player = useAudioPlayer();

  const handleWorldReady = useCallback((world: WorldMap) => {
    engineRef.current?.setWorld(world);
  }, []);

  const analysis = useSongAnalysis({
    initialDemoId: DEMO_TRACKS[1].id,
    onWorldReady: handleWorldReady,
    onBufferReady: player.setBuffer,
    decodeAudioFile: player.decodeAudioFile,
  });

  // Boot Three.js engine once
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const engine = new SoundcraftEngine(host, player.getLiveFrame, {
      onFPS: setFps,
      onLandmarksProjected: setProjectedLandmarks,
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [player.getLiveFrame]);

  // Load initial demo on mount
  useEffect(() => {
    void analysis.loadDemo(DEMO_TRACKS[1].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    engineRef.current?.setViewMode(mode);
  };

  const handleToggleQuality = () => {
    const next: QualityMode = quality === 'high' ? 'low' : 'high';
    setQuality(next);
    engineRef.current?.setQuality(next);
  };

  const handleExportPoster = () => {
    const dataUrl = engineRef.current?.capturePosterPNG();
    if (!dataUrl) return;
    const slug = (analysis.activeDNA?.worldTitle ?? 'map').toLowerCase().replace(/\s+/g, '-');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `soundcraft-${slug}-L${analysis.level}.png`;
    a.click();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f) void analysis.uploadFile(f);
  };

  return (
    <div
      className="app-root"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      <div ref={canvasHostRef} className="canvas-host" />

      <LandmarkPins
        items={projectedLandmarks}
        currentTime={player.currentTime}
        duration={player.duration}
        onJump={(sec) => player.play(sec)}
      />

      {analysis.isAnalyzing && (
        <div className="loading-banner">Analyzing audio across L1 / L2 / L3...</div>
      )}

      <TopBar
        activeDNA={analysis.activeDNA}
        level={analysis.level}
        viewMode={viewMode}
        quality={quality}
        fps={fps}
        showCompare={showCompare}
        onLevelChange={analysis.switchLevel}
        onViewModeChange={handleViewModeChange}
        onToggleCompare={() => setShowCompare((s) => !s)}
        onToggleQuality={handleToggleQuality}
        onResetCamera={() => engineRef.current?.resetCamera()}
        onExportPoster={handleExportPoster}
      />

      <Sidebar
        open={showSidebar}
        selectedDemoId={analysis.selectedDemoId}
        level={analysis.level}
        activeDNA={analysis.activeDNA}
        currentWorld={analysis.currentWorld}
        l3Config={analysis.l3Config}
        onToggleOpen={setShowSidebar}
        onSelectDemo={(id) => void analysis.loadDemo(id)}
        onUploadFile={(file) => void analysis.uploadFile(file)}
        onL3ConfigChange={analysis.setL3Config}
        onRefreshL3={() => void analysis.refreshL3(player.activeBufferRef.current)}
      />

      {showCompare && (
        <CompareDrawer
          trackTitle={analysis.trackTitle}
          activeLevel={analysis.level}
          dnaByLevel={analysis.dnaByLevel}
          onSelectLevel={analysis.switchLevel}
          onClose={() => setShowCompare(false)}
        />
      )}

      <PlayerBar
        trackTitle={analysis.trackTitle}
        isPlaying={player.isPlaying}
        currentTime={player.currentTime}
        duration={player.duration}
        viewMode={viewMode}
        onTogglePlay={player.togglePlay}
        onSeek={player.seek}
      />
    </div>
  );
}

export default App;
