import React, { useCallback, useEffect, useRef, useState } from 'react';
import { fetchPreviewAudioBuffer, SongSearchResult } from './audio/itunes';
import { GenesisLoader } from './components/GenesisLoader';
import { LandingScreen, NotesModal } from './components/LandingScreen';
import { WorldChrome } from './components/WorldChrome';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { useSongAnalysis } from './hooks/useSongAnalysis';
import { SoundcraftEngine, ViewMode } from './render/SoundcraftEngine';
import { BuiltWorld } from './world/buildWorld';

export function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SoundcraftEngine | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('2.5d');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [drainProgress, setDrainProgress] = useState(0);
  const [draining, setDraining] = useState(false);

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
        onActiveSectionChange: () => {},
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

  const handleExportPoster = async () => {
    const rawDataUrl = engineRef.current?.capturePosterPNG();
    const spec = analysis.currentWorld?.spec;
    if (!rawDataUrl || !spec) return;

    try {
      const img = new Image();
      img.src = rawDataUrl;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to load snapshot'));
      });

      // Compose classic archival Polaroid frame around the exact current camera view
      const photoW = 1080;
      const photoH = 1080;
      const sidePad = 64;
      const topPad = 64;
      const bottomPad = 230;
      const cw = photoW + sidePad * 2;
      const ch = topPad + photoH + bottomPad;

      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Subtle warm Polaroid paper stock
      const paper = ctx.createLinearGradient(0, 0, cw, ch);
      paper.addColorStop(0, '#faf6ef');
      paper.addColorStop(1, '#efe8dc');
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, cw, ch);

      // Center-crop current camera snapshot cleanly to square photo window
      const srcAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
      if (srcAspect > 1) {
        sw = sh;
        sx = (img.naturalWidth - sw) / 2;
      } else {
        sh = sw;
        sy = (img.naturalHeight - sh) / 2;
      }

      ctx.save();
      ctx.fillStyle = '#120d07';
      ctx.fillRect(sidePad, topPad, photoW, photoH);
      ctx.drawImage(img, sx, sy, sw, sh, sidePad, topPad, photoW, photoH);
      // Thin inner photo recess border
      ctx.strokeStyle = 'rgba(18, 13, 7, 0.14)';
      ctx.lineWidth = 3;
      ctx.strokeRect(sidePad, topPad, photoW, photoH);
      ctx.restore();

      // Song caption in Playfair Display serif
      const titleText = spec.title || 'Untitled Track';
      const artistText = spec.artist || '';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#201b13';
      ctx.font = 'italic 500 54px "Playfair Display", Georgia, serif';
      const maxTextW = photoW - 40;
      ctx.fillText(titleText, cw / 2, topPad + photoH + 108, maxTextW);

      if (artistText) {
        ctx.fillStyle = '#6c5c48';
        ctx.font = '400 28px "Raleway", -apple-system, sans-serif';
        ctx.fillText(artistText, cw / 2, topPad + photoH + 156, maxTextW);
      }

      // Subtle Eclipse Horizon logo + archival stamp at bottom-right corner
      const stampX = cw - sidePad;
      const stampY = ch - 28;
      ctx.save();
      ctx.fillStyle = '#c9963a';
      ctx.beginPath();
      ctx.arc(stampX - 134, stampY - 6, 7.5, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(108, 92, 72, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(stampX - 143, stampY - 3.5);
      ctx.lineTo(stampX - 125, stampY - 3.5);
      ctx.moveTo(stampX - 140, stampY - 0.5);
      ctx.lineTo(stampX - 128, stampY - 0.5);
      ctx.stroke();
      ctx.restore();

      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(108, 92, 72, 0.62)';
      ctx.font = '400 16px "Red Hat Mono", monospace';
      ctx.fillText('SOUNDCRAFT', stampX, stampY);

      const polaroidUrl = canvas.toDataURL('image/png');
      const slug = titleText.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'world';
      const a = document.createElement('a');
      a.href = polaroidUrl;
      a.download = `soundcraft-${slug}-polaroid.png`;
      a.click();
    } catch {
      // Fallback to raw snapshot if canvas compositing fails
      const slug = (spec.title || 'world').toLowerCase().replace(/\s+/g, '-');
      const a = document.createElement('a');
      a.href = rawDataUrl;
      a.download = `soundcraft-${slug}.png`;
      a.click();
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f) void analysis.uploadFile(f);
  };

  // Track synchronously which world has completed its reveal so Frame 1 NEVER flashes before useEffect fires
  const [revealedWorld, setRevealedWorld] = useState<BuiltWorld | null>(null);
  const needsReveal =
    !reducedMotion &&
    analysis.pipelineStage === 'done' &&
    Boolean(analysis.currentWorld) &&
    revealedWorld !== analysis.currentWorld;
  const isRevealing = draining || needsReveal;

  const showLanding = !analysis.isAnalyzing && !isRevealing && (analysis.pipelineStage === 'idle' || !analysis.currentWorld);
  const showGenesis = analysis.isAnalyzing || isRevealing;
  const showWorld = !analysis.isAnalyzing && !isRevealing && analysis.pipelineStage === 'done' && Boolean(analysis.currentWorld);
  const showBackdrop = showLanding || showGenesis;

  // Trigger smooth crossfade reveal whenever a newly generated world finishes
  const prevStageRef = useRef(analysis.pipelineStage);
  useEffect(() => {
    const prev = prevStageRef.current;
    prevStageRef.current = analysis.pipelineStage;
    if (prev !== 'done' && analysis.pipelineStage === 'done' && analysis.currentWorld) {
      const targetWorld = analysis.currentWorld;
      if (reducedMotion) {
        setDraining(false);
        setDrainProgress(1);
        setRevealedWorld(targetWorld);
        return;
      }
      setDraining(true);
      setDrainProgress(0);
      const start = performance.now();
      // 3.2s unhurried 5-beat choreography so every step is unmistakably readable
      const dur = 3200;
      let raf = 0;
      const step = (now: number) => {
        const p = Math.min(1, (now - start) / dur);
        setDrainProgress(p);
        if (p < 1) {
          raf = requestAnimationFrame(step);
        } else {
          setRevealedWorld(targetWorld);
          setDraining(false);
        }
      };
      raf = requestAnimationFrame(step);
      return () => cancelAnimationFrame(raf);
    }
    if (analysis.pipelineStage === 'idle') {
      setDraining(false);
      setDrainProgress(0);
      setRevealedWorld(null);
    }
  }, [analysis.pipelineStage, analysis.currentWorld, reducedMotion]);

  // Exact sequenced Act 2 -> Act 3 choreography:
  //   Beat 1 (0.00 -> 0.16): Soundcraft logo fades out (handled in GenesisLoader)
  //   Beat 2 (0.16 -> 0.42): Center song title & artist glide to top-left
  //   Beat 3 (0.42 -> 0.68): Top-right controls, bottom-right hint, playerbar morph & sky bg change together
  //   Beat 4 (0.68 -> 1.00): 3D diorama world fades in last
  const titleMoved = showWorld || (isRevealing && drainProgress >= 0.16);
  const chromeIn = showWorld || (isRevealing && drainProgress >= 0.42);
  const barMorphed = showWorld || (isRevealing && drainProgress >= 0.42);
  const bgFade = showWorld ? 0 : isRevealing ? Math.max(0, 1 - Math.max(0, (drainProgress - 0.42) / 0.26)) : 1;
  const worldFade = showWorld ? 1 : isRevealing ? Math.max(0, Math.min(1, (drainProgress - 0.68) / 0.32)) : 0;
  const worldEase = 1 - Math.pow(1 - worldFade, 2.2);
  const showWorldUI = showWorld || isRevealing;
  const loadingPillLabel =
    analysis.statusMessage ||
    (analysis.pipelineStage === 'listening'
      ? 'Listening to the song…'
      : analysis.pipelineStage === 'reading'
      ? 'Reading lyrics & mood…'
      : analysis.pipelineStage === 'sculpting'
      ? 'Sculpting the terrain…'
      : 'Preparing…');

  return (
    <div
      className="nc-app"
      style={{
        background: analysis.currentWorld && (isRevealing || showWorld)
          ? analysis.currentWorld.palette.sky
          : undefined,
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      {/* Live Full-Bleed Three.js Diorama Canvas — Beat 5 (LAST to fade in!) */}
      <div
        ref={canvasHostRef}
        className="nc-canvas-host"
        style={{ opacity: showLanding ? 0 : worldEase }}
      />

      {/* Single persistent backdrop shared by Act I & Act II — Beat 3 fades it into song sky */}
      <div
        className={`nc-shared-backdrop ${showBackdrop ? '' : 'hidden'} ${showGenesis ? 'dimmed' : ''}`}
        style={isRevealing ? { opacity: bgFade } : undefined}
      >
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

      {/* Act II — Editorial Genesis Loader */}
      <GenesisLoader
        visible={showGenesis}
        draining={isRevealing}
        drainProgress={drainProgress}
        trackTitle={analysis.trackTitle}
        artist={analysis.artist}
        stage={analysis.pipelineStage}
        statusMessage={analysis.statusMessage}
      />

      {/* Persistent Song Title + Artist — Beat 3 fades in cleanly, then Act 2->3 glides center -> top-left */}
      {(analysis.isAnalyzing || isRevealing || showWorld) && (
        <div
          className={analysis.isAnalyzing ? 'nc-genesis-title-enter' : undefined}
          style={{
            position: 'fixed',
            zIndex: 14,
            pointerEvents: 'none',
            left: !titleMoved ? '50%' : '44px',
            top: !titleMoved ? '48%' : '28px',
            transform: !titleMoved ? 'translate(-50%, -50%)' : 'translate(0, 0)',
            textAlign: !titleMoved ? 'center' : 'left',
            transition:
              'left 820ms cubic-bezier(0.22, 1, 0.36, 1), top 820ms cubic-bezier(0.22, 1, 0.36, 1), transform 820ms cubic-bezier(0.22, 1, 0.36, 1)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: !titleMoved ? 'center' : 'flex-start',
            gap: !titleMoved ? 10 : 4,
            textShadow: '0 8px 34px rgba(0, 0, 0, 0.72)',
          }}
        >
          <h1
            style={{
              margin: 0,
              fontFamily: 'var(--font-display)',
              fontWeight: 400,
              fontStyle: !titleMoved ? 'italic' : 'normal',
              fontSize: !titleMoved ? 'clamp(30px, 4vw, 48px)' : 'clamp(26px, 2.8vw, 36px)',
              lineHeight: 1.15,
              color: 'var(--nc-cream)',
              transition: 'font-size 820ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {analysis.currentWorld?.spec.title || analysis.trackTitle || 'Untitled Track'}
          </h1>
          {(analysis.currentWorld?.spec.artist || analysis.artist) && (
            <p
              style={{
                margin: 0,
                fontSize: !titleMoved ? 15 : 14,
                letterSpacing: !titleMoved ? '0.06em' : '0.01em',
                color: 'var(--nc-sand)',
                opacity: !titleMoved ? 0.82 : 0.92,
                transition: 'font-size 820ms ease, opacity 820ms ease',
              }}
            >
              {analysis.currentWorld?.spec.artist || analysis.artist}
            </p>
          )}
          <div
            className="nc-genesis-rule"
            style={{
              opacity: !titleMoved ? 0.65 : 0,
              transition: 'opacity 360ms ease',
            }}
          />
        </div>
      )}

      {/* Single Persistent Bottom Pill during Act II (handed off seamlessly at Beat 4!) */}
      {analysis.isAnalyzing && (
        <div className="nc-player-wrap">
          <div className="nc-player-bar loading nc-loading-pill nc-search-glide-pill">
            <span className="nc-loading-text">{loadingPillLabel}</span>
          </div>
        </div>
      )}

      {/* Act III — Beat 3 controls fade in, Beat 4 pill morphs to player bar */}
      {showWorldUI && analysis.currentWorld && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 12, pointerEvents: 'none' }}>
          <WorldChrome
            world={analysis.currentWorld}
            viewMode={viewMode}
            resolution={analysis.resolution}
            reducedMotion={reducedMotion}
            isPlaying={player.isPlaying}
            currentTime={player.currentTime}
            duration={player.duration}
            geminiConfig={analysis.geminiConfig}
            loading={!barMorphed}
            loadingText={loadingPillLabel}
            showChrome={chromeIn}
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
        </div>
      )}

      {/* Notes & Attribution Modal */}
      <NotesModal open={notesOpen} onClose={() => setNotesOpen(false)} />
    </div>
  );
}

export default App;
