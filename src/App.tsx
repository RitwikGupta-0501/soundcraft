import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { fetchPreviewAudioBuffer, SongSearchResult } from './audio/itunes';
import { DebugGallery } from './components/DebugGallery';
import { MapOverlays } from './components/MapOverlays';
import { PlayerBar } from './components/PlayerBar';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { useSongAnalysis } from './hooks/useSongAnalysis';
import { ProjectedLabel, SoundcraftEngine, ViewMode } from './render/SoundcraftEngine';
import { SectionType } from './types/worldSpec';
import { BuiltWorld } from './world/buildWorld';

export function App() {
  const isDebugGallery =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('debug') === 'gallery';

  if (isDebugGallery) return <DebugGallery />;
  return <SoundcraftMain />;
}

function SoundcraftMain() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SoundcraftEngine | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('2.5d');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [fps, setFps] = useState(60);
  const [azimuthRad, setAzimuthRad] = useState(Math.PI * 0.25);
  const [activeSection, setActiveSection] = useState<SectionType | null>(null);
  const [showSidebar, setShowSidebar] = useState(true);
  const [labels, setLabels] = useState<ProjectedLabel[]>([]);

  const player = useAudioPlayer();

  const handleWorldReady = useCallback((world: BuiltWorld) => {
    engineRef.current?.setWorld(world);
  }, []);

  const analysis = useSongAnalysis({
    onWorldReady: handleWorldReady,
    onBufferReady: player.setBuffer,
    decodeAudioFile: player.decodeAudioFile,
  });

  const handleSelectSearchResult = useCallback(
    async (song: SongSearchResult) => {
      if (analysis.generationMode === 'llm-only') {
        await analysis.generateLLMOnlyWorld(song.title, song.artist, song.fullDurationSec);
        return;
      }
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
    const engine = new SoundcraftEngine(
      host,
      () => {
        const frame = player.getLiveFrame();
        return { currentTime: frame.currentTime, duration: frame.duration, playing: frame.playing };
      },
      {
        onFPS: setFps,
        onLabelsProjected: setLabels,
        onAzimuthChange: setAzimuthRad,
        onActiveSectionChange: setActiveSection,
      }
    );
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

  const hasWorld = Boolean(analysis.currentWorld);

  return (
    <div className="app-root" onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
      <div ref={canvasHostRef} className="canvas-host" />

      <MapOverlays
        labels={labels}
        azimuthRad={azimuthRad}
        hasWorld={hasWorld}
        onSeek={(sec) => player.play(sec)}
      />

      {!hasWorld && !analysis.isAnalyzing && (
        <label className="glass-card empty-state-card">
          <Upload size={22} color="#38bdf8" />
          <div style={{ fontSize: 16, fontWeight: 700 }}>Drop an audio file to craft its world</div>
          <div style={{ fontSize: 12, color: '#9aa7b8' }}>
            Or search any song on the left · MP3, WAV, OGG, M4A, AAC, FLAC, WebM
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
        <div className="loading-banner">{analysis.statusMessage || 'Building World Spec...'}</div>
      )}

      <TopBar
        world={analysis.currentWorld}
        viewMode={viewMode}
        resolution={analysis.resolution}
        reducedMotion={reducedMotion}
        fps={fps}
        onViewModeChange={handleViewModeChange}
        onToggleResolution={analysis.toggleResolution}
        onToggleReducedMotion={handleToggleReducedMotion}
        onResetCamera={() => engineRef.current?.resetCamera()}
        onExportPoster={handleExportPoster}
      />

      <Sidebar
        open={showSidebar}
        world={analysis.currentWorld}
        activeSection={activeSection}
        artist={analysis.artist}
        trackTitle={analysis.trackTitle}
        lyrics={analysis.lyrics}
        lyricsStatus={analysis.lyricsStatus}
        geminiConfig={analysis.geminiConfig}
        generationMode={analysis.generationMode}
        isAnalyzing={analysis.isAnalyzing}
        onToggleOpen={setShowSidebar}
        onGenerationModeChange={analysis.setGenerationMode}
        onUploadFile={(file) => void analysis.uploadFile(file)}
        onSelectSearchResult={(song) => void handleSelectSearchResult(song)}
        onSeek={(sec) => player.play(sec)}
        onArtistChange={analysis.setArtist}
        onTrackTitleChange={analysis.setTrackTitle}
        onLyricsChange={analysis.setLyrics}
        onGeminiConfigChange={analysis.setGeminiConfig}
        onFetchLyrics={() => void analysis.fetchLyricsManually()}
        onRegenerateWorld={() => void analysis.regenerateWorld()}
      />

      {hasWorld && (
        <PlayerBar
          trackTitle={analysis.trackTitle}
          isPlaying={player.isPlaying}
          currentTime={player.currentTime}
          duration={player.duration}
          viewMode={viewMode}
          weatherLabel={activeSection ? `Section ${activeSection}` : undefined}
          onTogglePlay={player.togglePlay}
          onSeek={player.seek}
        />
      )}
    </div>
  );
}

export default App;
