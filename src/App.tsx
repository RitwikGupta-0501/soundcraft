import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { fetchPreviewAudioBuffer, SongSearchResult } from './audio/itunes';
import { DebugGallery } from './components/DebugGallery';
import { LandmarkPins } from './components/LandmarkPins';
import { MapOverlays } from './components/MapOverlays';
import { PlayerBar } from './components/PlayerBar';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { useSongAnalysis } from './hooks/useSongAnalysis';
import { useTabCapture } from './hooks/useTabCapture';
import { ProjectedLandmark, ProjectedRegion, SoundcraftEngine } from './render/SoundcraftEngine';
import { QualityMode, ViewMode, WorldMap } from './types';

export function App() {
  const isDebugGallery =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('debug') === 'gallery';

  if (isDebugGallery) {
    return <DebugGallery />;
  }

  return <SoundcraftMain />;
}

function SoundcraftMain() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SoundcraftEngine | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('2.5d');
  const [quality, setQuality] = useState<QualityMode>('high');
  const [fps, setFps] = useState<number>(60);
  const [azimuthRad, setAzimuthRad] = useState<number>(Math.PI * 0.25);
  const [activeWeatherLabel, setActiveWeatherLabel] = useState<string>('');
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

  const tabCapture = useTabCapture({
    decodeArrayBuffer: player.decodeArrayBuffer,
    onCaptured: async (buf, suggestedTitle) => {
      await analysis.loadAudioBuffer(buf, suggestedTitle, '');
    },
  });

  const handleSelectSearchResult = useCallback(
    async (song: SongSearchResult) => {
      try {
        const buf = await fetchPreviewAudioBuffer(song.previewUrl, player.decodeArrayBuffer);
        await analysis.loadAudioBuffer(buf, song.title, song.artist, song.fullDurationSec);
      } catch {
        alert('Could not load preview audio for that song.');
      }
    },
    [analysis, player.decodeArrayBuffer]
  );

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const engine = new SoundcraftEngine(host, player.getLiveFrame, {
      onFPS: setFps,
      onLandmarksProjected: setProjectedLandmarks,
      onRegionsProjected: setProjectedRegions,
      onAzimuthChange: setAzimuthRad,
      onActiveWeatherChange: (w, label) => setActiveWeatherLabel(`${w} · ${label}`),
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
    const slug = (analysis.currentWorld?.worldTitle ?? 'map').toLowerCase().replace(/\s+/g, '-');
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

  const hasWorld = Boolean(analysis.currentWorld);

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
        hasAudio={hasWorld}
      />

      {hasWorld && (
        <LandmarkPins
          items={projectedLandmarks}
          currentTime={player.currentTime}
          duration={player.duration}
          onJump={(sec) => player.play(sec)}
        />
      )}

      {!hasWorld && !analysis.isAnalyzing && (
        <label className="glass-card empty-state-card">
          <Upload size={22} color="#38bdf8" />
          <div style={{ fontSize: 16, fontWeight: 700 }}>Drop an audio file to craft its world</div>
          <div style={{ fontSize: 12, color: '#9aa7b8' }}>
            Supports MP3, WAV, OGG, M4A, AAC, FLAC, WebM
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
        <div className="loading-banner">Sculpting world from song acoustics...</div>
      )}

      {!analysis.isAnalyzing && analysis.geminiStatus === 'generating' && (
        <div className="loading-banner">Gemini is dressing the world...</div>
      )}

      <TopBar
        world={analysis.currentWorld}
        viewMode={viewMode}
        quality={quality}
        fps={fps}
        onViewModeChange={handleViewModeChange}
        onToggleQuality={handleToggleQuality}
        onResetCamera={() => engineRef.current?.resetCamera()}
        onExportPoster={handleExportPoster}
      />

      <Sidebar
        open={showSidebar}
        world={analysis.currentWorld}
        artist={analysis.artist}
        trackTitle={analysis.trackTitle}
        lyrics={analysis.lyrics}
        lyricsStatus={analysis.lyricsStatus}
        geminiConfig={analysis.geminiConfig}
        geminiStatus={analysis.geminiStatus}
        geminiError={analysis.geminiError}
        captureState={tabCapture.state}
        captureElapsed={tabCapture.elapsedSec}
        captureMax={tabCapture.maxSeconds}
        captureError={tabCapture.error}
        onToggleOpen={setShowSidebar}
        onUploadFile={(file) => void analysis.uploadFile(file)}
        onSelectSearchResult={(song) => void handleSelectSearchResult(song)}
        onStartCapture={() => void tabCapture.startCapture()}
        onStopCapture={tabCapture.stopCapture}
        onArtistChange={analysis.setArtist}
        onTrackTitleChange={analysis.setTrackTitle}
        onLyricsChange={analysis.setLyrics}
        onGeminiConfigChange={analysis.setGeminiConfig}
        onFetchLyrics={() => void analysis.fetchLyricsManually(player.duration || undefined)}
        onRegenerateOverlay={() => void analysis.regenerateOverlay()}
      />

      {hasWorld && (
        <PlayerBar
          trackTitle={analysis.trackTitle}
          isPlaying={player.isPlaying}
          currentTime={player.currentTime}
          duration={player.duration}
          viewMode={viewMode}
          weatherLabel={activeWeatherLabel}
          onTogglePlay={player.togglePlay}
          onSeek={player.seek}
        />
      )}
    </div>
  );
}

export default App;
