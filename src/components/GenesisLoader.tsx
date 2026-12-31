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

export function GenesisLoader({
  visible,
  draining,
  drainProgress,
  trackTitle,
  artist,
}: GenesisLoaderProps) {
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

      {/* Quiet, timeless editorial centerpiece — stays centered and fades smoothly out */}
      <main
        className={`nc-genesis-center ${visible && !draining ? 'nc-fade-lift' : ''}`}
        style={{
          opacity: draining ? fadeOut : undefined,
        }}
      >
        <h2 className="nc-genesis-title">{trackTitle || 'Untitled Track'}</h2>
        {artist && <p className="nc-genesis-artist">{artist}</p>}
        <div className="nc-genesis-rule" />
      </main>
    </div>
  );
}
