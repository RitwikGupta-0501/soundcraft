import { Compass, Download, Layers, Map as MapIcon, RotateCcw } from 'lucide-react';
import { ViewMode } from '../render/SoundcraftEngine';
import { BuiltWorld } from '../world/buildWorld';
import { SegmentedControl, SegmentedOption } from './ui/SegmentedControl';

interface TopBarProps {
  world: BuiltWorld | null;
  viewMode: ViewMode;
  resolution: 161 | 257;
  reducedMotion: boolean;
  fps: number;
  onViewModeChange: (mode: ViewMode) => void;
  onToggleResolution: () => void;
  onToggleReducedMotion: () => void;
  onResetCamera: () => void;
  onExportPoster: () => void;
}

const VIEW_OPTIONS: Array<SegmentedOption<ViewMode>> = [
  {
    value: '2d',
    label: (
      <>
        <MapIcon size={13} /> 2D
      </>
    ),
  },
  {
    value: '2.5d',
    label: (
      <>
        <Layers size={13} /> 2.5D
      </>
    ),
  },
];

export function TopBar({
  world,
  viewMode,
  resolution,
  reducedMotion,
  fps,
  onViewModeChange,
  onToggleResolution,
  onToggleReducedMotion,
  onResetCamera,
  onExportPoster,
}: TopBarProps) {
  return (
    <header className="top-bar">
      <div className="glass-card brand-card">
        <div className="brand-row">
          <Compass size={15} color="#38bdf8" />
          <span className="brand-name">Soundcraft</span>
          {world?.spec.isPreview && (
            <span
              style={{
                fontSize: 9.5,
                fontWeight: 700,
                padding: '1px 6px',
                borderRadius: 999,
                background: 'rgba(251, 191, 36, 0.2)',
                color: '#fde68a',
                border: '1px solid rgba(251, 191, 36, 0.45)',
                letterSpacing: '0.06em',
              }}
            >
              PREVIEW
            </span>
          )}
        </div>
        <h1 className="world-title">{world?.spec.title ?? 'No Track Loaded'}</h1>
        <div className="world-subtitle">
          {world ? world.spec.global.theme : 'Search or drop an audio file to craft its world'}
        </div>
      </div>

      <div className="top-controls">
        <SegmentedControl
          ariaLabel="View Mode"
          options={VIEW_OPTIONS}
          value={viewMode}
          onChange={onViewModeChange}
        />

        <button
          type="button"
          className="icon-btn"
          onClick={onToggleResolution}
          title="Toggle terrain mesh resolution"
        >
          {resolution}×{resolution}
        </button>

        <button
          type="button"
          className={`icon-btn ${reducedMotion ? 'active' : ''}`}
          onClick={onToggleReducedMotion}
          title="Toggle reduced motion"
        >
          {reducedMotion ? 'Motion: Off' : 'Motion: On'}
        </button>

        <button type="button" className="icon-btn" onClick={onResetCamera} title="Reset camera">
          <RotateCcw size={13} />
        </button>

        <button type="button" className="icon-btn" onClick={onExportPoster} title="Export PNG snapshot">
          <Download size={13} />
        </button>

        <div className="fps-pill">{fps} FPS</div>
      </div>
    </header>
  );
}
