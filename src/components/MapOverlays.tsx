import { ProjectedLabel } from '../render/SoundcraftEngine';

interface MapOverlaysProps {
  labels: ProjectedLabel[];
  azimuthRad: number;
  hasWorld: boolean;
  onSeek: (timeSec: number) => void;
}

export function MapOverlays({ azimuthRad, hasWorld }: MapOverlaysProps) {
  if (!hasWorld) return null;
  const deg = (azimuthRad * 180) / Math.PI;

  return (
    <>
      <div className="carto-corner">
        <div className="compass-rose" title="Camera Heading">
          <svg
            width="44"
            height="44"
            viewBox="0 0 44 44"
            style={{ transform: `rotate(${deg}deg)`, transition: 'transform 0.08s linear' }}
          >
            <circle cx="22" cy="22" r="19" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
            <polygon points="22,5 25.5,22 22,19 18.5,22" fill="#38bdf8" />
            <polygon points="22,39 25.5,22 22,25 18.5,22" fill="rgba(255,255,255,0.38)" />
            <text x="22" y="13.5" textAnchor="middle" fill="#e0f2fe" fontSize="6" fontWeight="700">
              N
            </text>
          </svg>
        </div>
        <div className="scale-bar">
          <div className="scale-line" />
          <div className="scale-text">SLAB 2×2</div>
        </div>
      </div>
    </>
  );
}
