import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { CompareDrawer } from './components/CompareDrawer';
import { LandmarkPins } from './components/LandmarkPins';
import { MapOverlays } from './components/MapOverlays';
import { PlayerBar } from './components/PlayerBar';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { useSongAnalysis } from './hooks/useSongAnalysis';
import { ProjectedLandmark, ProjectedRegion, SoundcraftEngine } from './render/SoundcraftEngine';
import { QualityMode, ViewMode, WorldMap } from './types';

export function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SoundcraftEngine | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('2.5d');
  const [quality, setQuality] = useState<QualityMode>('high');
  const [fps, setFps] = useState<number>(60);
  const [azimuthRad, setAzimuthRad] = useState<number>(Math.PI * 0.25);
  const [showCompare, setShowCompare] = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);
  const [projectedLandmarks, setProjectedLandmarks] = useState<ProjectedLandmark[]>([]);
  const [projectedRegions, setProjectedRegions] = useState<ProjectedRegion[]>([]);

  const player = useAudioPlayer();

  const handleWorldReady = useCallback((world: WorldMap) => {
    engineRef.current?.setWorld(world);
  }, []);

  const analysis = useSongAnalysis({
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
      onRegionsProjected: setProjectedRegions,
      onAzimuthChange: setAzimuthRad,
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [player.getLiveFrame]);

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

  const hasAudio = Boolean(analysis.activeDNA);

  return (
    <div
      className="app-root"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      <div ref={canvasHostRef} className="canvas-host" />

      <MapOverlays
        regions={projectedRegions}
        azimuthRad={azimuthRad}
        hasAudio={hasAudio}
      />

      {hasAudio && (
        <LandmarkPins
          items={projectedLandmarks}
          currentTime={player.currentTime}
          duration={player.duration}
          onJump={(sec) => player.play(sec)}
        />
      )}

      {!hasAudio && !analysis.isAnalyzing && (
        <label className="glass-card empty-state-card">
          <Upload size={22} color="#38bdf8" />
          <div style={{ fontSize: 16, fontWeight: 700 }}>Drop an audio file to craft its map</div>
          <div style={{ fontSize: 12, color: '#9aa7b8' }}>
            Supports MP3, WAV, OGG, M4A, AAC, FLAC, WebM (browser-decoded, 100% local)
          </div>
          <input
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.webm"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void analysis.uploadFile(f);
            }}
          />
        </label>
      )}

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
        level={analysis.level}
        activeDNA={analysis.activeDNA}
        currentWorld={analysis.currentWorld}
        l3Config={analysis.l3Config}
        lyricsStatus={analysis.lyricsStatus}
        hasAudio={hasAudio}
        onToggleOpen={setShowSidebar}
        onUploadFile={(file) => void analysis.uploadFile(file)}
        onL3ConfigChange={analysis.setL3Config}
        onFetchLyrics={() => void analysis.lookupLyrics(player.activeBufferRef.current, undefined, undefined, undefined, true)}
        onRefreshL3={() => void analysis.refreshL3(player.activeBufferRef.current)}
      />

      {showCompare && hasAudio && (
        <CompareDrawer
          trackTitle={analysis.trackTitle}
          activeLevel={analysis.level}
          dnaByLevel={analysis.dnaByLevel}
          onSelectLevel={analysis.switchLevel}
          onClose={() => setShowCompare(false)}
        />
      )}

      {hasAudio && (
        <PlayerBar
          trackTitle={analysis.trackTitle}
          isPlaying={player.isPlaying}
          currentTime={player.currentTime}
          duration={player.duration}
          viewMode={viewMode}
          onTogglePlay={player.togglePlay}
          onSeek={player.seek}
        />
      )}
    </div>
  );
}

export default App;
