import { AudioLines, Music } from 'lucide-react';
import { PrismCubeLoader } from './PrismCubeLoader';

export type PipelineStage = 'idle' | 'listening' | 'reading' | 'sculpting' | 'done';

interface GenesisLoaderProps {
  visible: boolean;
  draining: boolean;
  drainProgress: number;
  trackTitle: string;
  artist: string;
  stage: PipelineStage;
  statusMessage?: string;
}

const STAGE_PROGRESS: Record<PipelineStage, { pct: number; label: string; step: string }> = {
  idle: { pct: 6, label: 'Preparing…', step: '01 / 03' },
  listening: { pct: 34, label: 'Listening to the song…', step: '01 / 03' },
  reading: { pct: 68, label: 'Morphing the world…', step: '02 / 03' },
  sculpting: { pct: 92, label: 'Sculpting the terrain…', step: '03 / 03' },
  done: { pct: 100, label: 'Draining prism glass…', step: '03 / 03' },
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

  return (
    <div
      className={`nc-screen ${visible ? '' : 'nc-screen-exit'}`}
      style={{
        pointerEvents: visible && !draining ? 'auto' : 'none',
        opacity: visible ? 1 - drainProgress * 0.92 : 0,
      }}
    >
      <header className="nc-brand-bar">
        <div className="nc-brand">
          <AudioLines size={16} color="var(--nc-primary)" />
          <span>Soundcraft</span>
        </div>
        <span className="nc-brand-sub" style={{ fontFamily: 'var(--font-mono)' }}>
          {info.step}
        </span>
      </header>

      {/* RGB Halftone Glass Cube -> morphs top into terrain -> drains away like liquid */}
      <main className="nc-genesis-center" style={{ gap: 10 }}>
        <PrismCubeLoader stage={stage} drainProgress={drainProgress} size={270} />
        <span className="nc-genesis-eyebrow">{info.label}</span>
        <h2 className="nc-genesis-title" style={{ fontSize: 'clamp(24px, 3vw, 34px)' }}>
          {trackTitle || 'Untitled Track'}
        </h2>
        {artist && <p className="nc-genesis-artist">{artist}</p>}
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
