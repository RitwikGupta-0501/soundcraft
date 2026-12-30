import { X } from 'lucide-react';
import { AnalysisLevel, AudioDNA } from '../types';
import { TagList } from './ui/TagList';

interface CompareDrawerProps {
  trackTitle: string;
  activeLevel: AnalysisLevel;
  dnaByLevel: Partial<Record<AnalysisLevel, AudioDNA>>;
  onSelectLevel: (level: AnalysisLevel) => void;
  onClose: () => void;
}

const LEVEL_NAMES: Record<AnalysisLevel, string> = {
  1: 'DSP',
  2: 'Essentia MIR',
  3: 'Gemini Blueprint',
};

export function CompareDrawer({
  trackTitle,
  activeLevel,
  dnaByLevel,
  onSelectLevel,
  onClose,
}: CompareDrawerProps) {
  return (
    <aside className="glass-card compare-drawer">
      <div className="section-label">
        <span>Compare Levels · {trackTitle}</span>
        <button
          type="button"
          onClick={onClose}
          style={{ background: 'none', border: 'none', color: '#9aa7b8', cursor: 'pointer', padding: 0 }}
        >
          <X size={14} />
        </button>
      </div>

      {([1, 2, 3] as AnalysisLevel[]).map((lvl) => {
        const d = dnaByLevel[lvl];
        if (!d) return null;
        return (
          <div
            key={lvl}
            className={`compare-card ${activeLevel === lvl ? 'active' : ''}`}
            onClick={() => onSelectLevel(lvl)}
          >
            <div className="compare-head">
              <span className="compare-badge">
                Level {lvl} · {LEVEL_NAMES[lvl]}
              </span>
              <span className="compare-ms">{d.analysisMs} ms</span>
            </div>
            {lvl === 2 && d.l2Backend && (
              <div
                style={{
                  fontSize: 10,
                  marginBottom: 4,
                  color: d.l2Backend === 'essentia-wasm' ? '#86efac' : '#fde68a',
                }}
              >
                Backend: {d.l2Backend}
              </div>
            )}
            <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 3 }}>{d.worldTitle}</div>
            <div style={{ fontSize: 11, color: '#9aa7b8', marginBottom: 6 }}>
              {d.mood} · {d.bpm} BPM · {d.key}
            </div>
            <div style={{ fontSize: 10.5, color: '#cbd5e1', marginBottom: 5 }}>
              <strong>Valence:</strong> {Math.round(d.valence * 100)}% &nbsp;|&nbsp;
              <strong>Arousal:</strong> {Math.round(d.arousal * 100)}% &nbsp;|&nbsp;
              <strong>Groove:</strong> {Math.round(d.danceability * 100)}%
            </div>
            <div style={{ fontSize: 10.5, color: '#cbd5e1', marginBottom: 6 }}>
              <strong>Landmarks:</strong> {d.landmarkNames.slice(0, 3).join(', ')}
            </div>
            <TagList tags={d.tags} />
          </div>
        );
      })}
    </aside>
  );
}
