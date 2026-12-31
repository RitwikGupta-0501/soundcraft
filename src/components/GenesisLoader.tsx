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
        transition: draining ? 'opacity 520ms cubic-bezier(0.22, 1, 0.36, 1)' : undefined,
      }}
    >
      <header className="nc-brand-bar" style={{ opacity: draining ? 0 : 1, transition: 'opacity 320ms ease' }}>
        <div className="nc-brand">
          <AudioLines size={16} color="var(--nc-primary)" />
          <span>Soundcraft</span>
        </div>
      </header>

      {/* Quiet, timeless editorial centerpiece — simply fades out when ready */}
      <main
        className={`nc-genesis-center ${visible && !draining ? 'nc-fade-lift' : ''}`}
        style={{
          opacity: draining ? 0 : undefined,
          transition: 'opacity 380ms ease, transform 480ms ease',
          transform: draining ? 'translateY(-8px)' : undefined,
        }}
      >
        <h2 className="nc-genesis-title">{trackTitle || 'Untitled Track'}</h2>
        {artist && <p className="nc-genesis-artist">{artist}</p>}
        <div className="nc-genesis-rule" />
      </main>

      {/* Anchored bottom pill (no jumping!) — hides smoothly as Act III player bar fades in */}
      {visible && !draining && (
        <div className="nc-player-wrap">
          <div className="nc-player-bar loading nc-loading-pill">
            <span className="nc-loading-orb" aria-hidden="true" />
            <span className="nc-loading-text">{label}</span>
          </div>
        </div>
      )}
    </div>
  );
}
