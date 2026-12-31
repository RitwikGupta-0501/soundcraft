import { SoundcraftLogo } from './SoundcraftLogo';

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
      <header className="nc-brand-bar" style={{ opacity: draining ? fadeOut : 1 }}>
        <div className="nc-brand">
          <SoundcraftLogo size={20} />
          <span>Soundcraft</span>
        </div>
      </header>

      {/* Quiet, timeless editorial centerpiece — simply fades out when ready */}
      <main
        className={`nc-genesis-center ${visible && !draining ? 'nc-fade-lift' : ''}`}
        style={{
          opacity: draining ? fadeOut : undefined,
          transform: draining ? `translateY(${(-10 * drainProgress).toFixed(1)}px)` : undefined,
        }}
      >
        <h2 className="nc-genesis-title">{trackTitle || 'Untitled Track'}</h2>
        {artist && <p className="nc-genesis-artist">{artist}</p>}
        <div className="nc-genesis-rule" />
      </main>

      {/* Search bar glides smoothly down from center into the bottom loading pill */}
      {visible && !draining && (
        <div className="nc-player-wrap">
          <div className="nc-player-bar loading nc-loading-pill nc-search-glide-pill">
            <span className="nc-loading-text">{label}</span>
          </div>
        </div>
      )}
    </div>
  );
}
