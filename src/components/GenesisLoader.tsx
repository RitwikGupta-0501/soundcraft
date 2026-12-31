import { AudioLines, Music } from 'lucide-react';

export type PipelineStage = 'idle' | 'listening' | 'reading' | 'sculpting' | 'done';

interface GenesisLoaderProps {
  visible: boolean;
  trackTitle: string;
  artist: string;
  stage: PipelineStage;
  statusMessage?: string;
}

const STAGE_PROGRESS: Record<PipelineStage, { pct: number; label: string; step: string }> = {
  idle: { pct: 6, label: 'Preparing…', step: '01 / 03' },
  listening: { pct: 34, label: 'Listening to the song…', step: '01 / 03' },
  reading: { pct: 68, label: 'Reading lyrics & mood…', step: '02 / 03' },
  sculpting: { pct: 94, label: 'Sculpting the terrain…', step: '03 / 03' },
  done: { pct: 100, label: 'World ready', step: '03 / 03' },
};

export function GenesisLoader({
  visible,
  trackTitle,
  artist,
  stage,
  statusMessage,
}: GenesisLoaderProps) {
  const info = STAGE_PROGRESS[stage];

  return (
    <div className={`nc-screen ${visible ? '' : 'nc-screen-exit'}`}>
      <header className="nc-brand-bar">
        <div className="nc-brand">
          <AudioLines size={16} color="var(--nc-primary)" />
          <span>Soundcraft</span>
        </div>
        <span className="nc-brand-sub" style={{ fontFamily: 'var(--font-mono)' }}>
          {info.step}
        </span>
      </header>

      {/* Quiet, confident editorial centerpiece */}
      <main className="nc-genesis-center">
        <span className="nc-genesis-eyebrow">{info.label}</span>
        <h2 className="nc-genesis-title">{trackTitle || 'Untitled Track'}</h2>
        {artist && <p className="nc-genesis-artist">{artist}</p>}
      </main>

      {/* Bottom capsule glides down from the search bar position & morphs into the player bar! */}
      {visible && (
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
