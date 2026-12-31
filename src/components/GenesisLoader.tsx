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
}: GenesisLoaderProps) {
  // Beat 1 (0.00 -> 0.16): Soundcraft top-left logo fades cleanly out first
  const logoOpacity = draining ? Math.max(0, 1 - drainProgress / 0.16) : 1;

  return (
    <div
      className={`nc-screen ${visible ? '' : 'nc-screen-exit'}`}
      style={{
        pointerEvents: visible && !draining ? 'auto' : 'none',
      }}
    >
      <header className="nc-brand-bar" style={{ opacity: logoOpacity }}>
        <div className="nc-brand">
          <SoundcraftLogo size={20} />
          <span>Soundcraft</span>
        </div>
      </header>
    </div>
  );
}
