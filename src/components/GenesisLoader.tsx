import { AudioLines } from 'lucide-react';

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

const STAGE_LABEL: Record<PipelineStage, string> = {
  idle: 'Preparing…',
  listening: 'Listening to the song…',
  reading: 'Reading lyrics & mood…',
  sculpting: 'Sculpting the terrain…',
  done: 'Opening your world…',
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
  const label = statusMessage || STAGE_LABEL[stage];
  const fadeOut = draining ? Math.max(0, 1 - drainProgress * 1.45) : 1;

  return (
    <div
      className={`nc-screen ${visible ? '' : 'nc-screen-exit'}`}
      style={{
        pointerEvents: visible && !draining ? 'auto' : 'none',
        opacity: visible ? fadeOut : 0,
      }}
    >
      <header className="nc-brand-bar">
        <div className="nc-brand">
          <AudioLines size={16} color="var(--nc-primary)" />
          <span>Soundcraft</span>
        </div>
      </header>

      {/* Quiet, timeless editorial centerpiece over the mountain horizon */}
      <main className={`nc-genesis-center ${visible && !draining ? 'nc-fade-lift' : ''}`}>
        <h2 className="nc-genesis-title">{trackTitle || 'Untitled Track'}</h2>
        {artist && <p className="nc-genesis-artist">{artist}</p>}
        <div className="nc-genesis-rule" />
      </main>

      {/* Minimal loading pill: animated amber ball + live generation text */}
      {visible && (
        <div className="nc-player-wrap">
          <div className="nc-player-bar loading nc-morph-from-center nc-loading-pill">
            <span className="nc-loading-orb" aria-hidden="true" />
            <span className="nc-loading-text">{label}</span>
          </div>
        </div>
      )}
    </div>
  );
}
