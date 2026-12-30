import { Pause, Play } from 'lucide-react';
import { ViewMode } from '../types';
import { formatSec } from '../utils/format';

interface PlayerBarProps {
  trackTitle: string;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  viewMode: ViewMode;
  weatherLabel?: string;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
}

export function PlayerBar({
  trackTitle,
  isPlaying,
  currentTime,
  duration,
  viewMode,
  weatherLabel,
  onTogglePlay,
  onSeek,
}: PlayerBarProps) {
  return (
    <footer className="glass-card player-bar">
      <button
        type="button"
        className="play-btn"
        onClick={onTogglePlay}
        title={isPlaying ? 'Pause' : 'Play'}
      >
        {isPlaying ? <Pause size={17} /> : <Play size={17} style={{ marginLeft: 2 }} />}
      </button>

      <div className="timeline-wrap">
        <div className="timeline-top">
          <span style={{ fontWeight: 600 }}>{trackTitle}</span>
          <span style={{ color: '#9aa7b8', fontVariantNumeric: 'tabular-nums' }}>
            {formatSec(currentTime)} / {formatSec(duration)}
          </span>
        </div>
        <input
          type="range"
          className="scrubber"
          min={0}
          max={Math.max(1, duration)}
          step={0.1}
          value={currentTime}
          onChange={(e) => onSeek(parseFloat(e.target.value))}
        />
      </div>

      <div className="bar-meta">
        <span>
          {weatherLabel
            ? weatherLabel
            : viewMode === '2d'
            ? 'Drag to pan · Scroll to zoom'
            : 'Drag to orbit · Shift+drag pan'}
        </span>
      </div>
    </footer>
  );
}
