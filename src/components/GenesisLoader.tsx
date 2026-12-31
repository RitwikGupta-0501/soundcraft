import { AudioLines, Music } from 'lucide-react';
import { HalftoneGlassSquircle } from './HalftoneGlassSquircle';

export type PipelineStage = 'idle' | 'listening' | 'reading' | 'sculpting' | 'done';

interface GenesisLoaderProps {
  visible: boolean;
  draining: boolean;
  /** 0..1 two-beat reveal: 0..0.58 rushes through the glass aperture, 0.56..1 fades the world in */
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

  // Phase 1 (0 -> 0.58): camera rushes through the expanding HalftoneGlassSquircle aperture
  const passP = draining ? Math.min(1, drainProgress / 0.58) : 0;
  const passEase = 1 - Math.pow(1 - passP, 2.8);
  const squircleScale = 1 + passEase * 3.1;
  const squircleOpacity = Math.max(0, 1 - Math.pow(passP, 1.5) * 1.12);
  const textOpacity = Math.max(0, 1 - passP * 2.8);

  return (
    <div
      className={`nc-screen ${visible ? '' : 'nc-screen-exit'}`}
      style={{
        pointerEvents: visible && !draining ? 'auto' : 'none',
      }}
    >
      <header className="nc-brand-bar" style={{ opacity: textOpacity }}>
        <div className="nc-brand">
          <AudioLines size={16} color="var(--nc-primary)" />
          <span>Soundcraft</span>
        </div>
        <span className="nc-brand-sub" style={{ fontFamily: 'var(--font-mono)' }}>
          {info.step}
        </span>
      </header>

      {/* Exact original WebGL HalftoneGlassSquircle opening like a camera aperture */}
      <main className="nc-genesis-center" style={{ gap: 14 }}>
        <HalftoneGlassSquircle
          size={248}
          style={{
            transform: `scale(${squircleScale.toFixed(3)})`,
            opacity: squircleOpacity,
          }}
        />
        <div style={{ opacity: textOpacity, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
          <span className="nc-genesis-eyebrow">{info.label}</span>
          <h2 className="nc-genesis-title" style={{ fontSize: 'clamp(24px, 3vw, 34px)' }}>
            {trackTitle || 'Untitled Track'}
          </h2>
          {artist && <p className="nc-genesis-artist">{artist}</p>}
        </div>
      </main>

      {/* Morphed bottom capsule synced to pipeline progress */}
      {visible && !draining && (
        <div className="nc-player-wrap">
          <div className="nc-player-bar loading nc-morph-from-center">
            <div className="nc-play-btn" style={{ cursor: 'default', opacity: 0.92 }}>
              <Music size={17} />
            </div>
            <div className="nc-timeline-col">
              <div className="nc-timeline-track nc-loading-shimmer">
                <div className="nc-timeline-fill" style={{ width: `${info.pct}%` }} />
              </div>
              <div className="nc-section-labels">
                <span style={{ color: 'var(--nc-cream)' }}>{statusMessage || info.label}</span>
              </div>
            </div>
            <span className="nc-timestamp">{info.pct}%</span>
          </div>
        </div>
      )}
    </div>
  );
}
