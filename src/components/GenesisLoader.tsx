import { AudioLines } from 'lucide-react';
import { HalftoneGlassSquircle } from './HalftoneGlassSquircle';

export type PipelineStage = 'idle' | 'listening' | 'reading' | 'sculpting' | 'done';

interface GenesisLoaderProps {
  visible: boolean;
  draining: boolean;
  /** 0..1 two-beat reveal: 0..0.58 morphs glass to viewport & zooms through, 0.56..1 fades the world in */
  drainProgress: number;
  trackTitle: string;
  artist: string;
  stage: PipelineStage;
  statusMessage?: string;
}

const STAGE_PROGRESS: Record<PipelineStage, { pct: number; label: string; step: string }> = {
  idle: { pct: 6, label: 'Preparing…', step: '01 / 03' },
  listening: { pct: 34, label: 'Listening to the song…', step: '01 / 03' },
  reading: { pct: 68, label: 'Reading lyrics & mood…', step: '02 / 03' },
  sculpting: { pct: 92, label: 'Sculpting the terrain…', step: '03 / 03' },
  done: { pct: 100, label: 'Entering world…', step: '03 / 03' },
};

export function GenesisLoader({
  visible,
  draining,
  drainProgress,
  trackTitle,
  artist,
  stage,
  statusMessage,
}: GenesisLoaderProps) {
  const info = STAGE_PROGRESS[stage];

  // Phase 1 (0 -> 0.58): squircle smoothly morphs to viewport aspect/bounds and zooms past camera
  const passP = draining ? Math.min(1, drainProgress / 0.58) : 0;
  const expandEase = 1 - Math.pow(1 - passP, 2.6);
  const glassZoom = 1 + Math.pow(passP, 1.8) * 0.48;
  const squircleOpacity = Math.max(0, 1 - Math.pow(Math.max(0, (passP - 0.35) / 0.65), 1.4));
  const textOpacity = Math.max(0, 1 - passP * 2.8);

  return (
    <div
      className={`nc-screen ${visible ? '' : 'nc-screen-exit'}`}
      style={{
        pointerEvents: visible && !draining ? 'auto' : 'none',
      }}
    >
      {/* Full-viewport WebGL glass squircle -> soft bloom entrance, then morphs to window dimensions */}
      {visible && (
        <div
          className={!draining ? 'nc-glass-enter' : undefined}
          style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 4 }}
        >
          <HalftoneGlassSquircle
            size={248}
            expand={expandEase}
            style={{
              transform: `scale(${glassZoom.toFixed(3)})`,
              opacity: squircleOpacity,
            }}
          />
        </div>
      )}

      <header className="nc-brand-bar" style={{ opacity: textOpacity, zIndex: 12 }}>
        <div className="nc-brand">
          <AudioLines size={16} color="var(--nc-primary)" />
          <span>Soundcraft</span>
        </div>
        <span className="nc-brand-sub" style={{ fontFamily: 'var(--font-mono)' }}>
          {info.step}
        </span>
      </header>

      {/* Positioned cleanly below the centered squircle */}
      <main
        className={`nc-genesis-center ${visible && !draining ? 'nc-fade-lift' : ''}`}
        style={{
          justifyContent: 'flex-end',
          paddingBottom: 112,
          gap: 6,
          opacity: draining ? textOpacity : undefined,
          zIndex: 12,
        }}
      >
        <h2 className="nc-genesis-title" style={{ fontSize: 'clamp(22px, 2.6vw, 30px)' }}>
          {trackTitle || 'Untitled Track'}
        </h2>
        {artist && <p className="nc-genesis-artist">{artist}</p>}
      </main>

      {/* Minimal loading pill — ONLY loading text & progress line (no play button / % yet!) */}
      {visible && !draining && (
        <div className="nc-player-wrap" style={{ zIndex: 16 }}>
          <div
            className="nc-player-bar loading nc-morph-from-center"
            style={{
              padding: '14px 28px',
              justifyContent: 'center',
              flexDirection: 'column',
              gap: 10,
              maxWidth: 520,
            }}
          >
            <span
              style={{
                fontSize: 13,
                color: 'var(--nc-cream)',
                letterSpacing: '0.03em',
                textAlign: 'center',
              }}
            >
              {statusMessage || info.label}
            </span>
            <div className="nc-timeline-track nc-loading-shimmer" style={{ height: 3 }}>
              <div className="nc-timeline-fill" style={{ width: `${info.pct}%` }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
