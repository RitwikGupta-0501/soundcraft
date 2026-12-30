import { ProjectedLandmark } from '../render/SoundcraftEngine';
import { formatSec } from '../utils/format';

interface LandmarkPinsProps {
  items: ProjectedLandmark[];
  currentTime: number;
  duration: number;
  onJump: (timeSec: number) => void;
}

export function LandmarkPins({ items, currentTime, duration, onJump }: LandmarkPinsProps) {
  return (
    <div className="landmark-layer">
      {items.map(({ landmark, x, y, visible }) => {
        if (!visible) return null;
        const active = duration > 0 && Math.abs(currentTime - landmark.time) < 2.2;
        return (
          <button
            key={landmark.id}
            type="button"
            className={`landmark-pin ${active ? 'active' : ''}`}
            style={{ left: x, top: y }}
            onClick={() => onJump(landmark.time)}
            title={`Jump to ${formatSec(landmark.time)}`}
          >
            <span className="landmark-dot" />
            <span>{landmark.name}</span>
            <span className="landmark-time">{formatSec(landmark.time)}</span>
          </button>
        );
      })}
    </div>
  );
}
