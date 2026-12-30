import { Compass, Download, Layers, Map as MapIcon, RotateCcw } from 'lucide-react';
import { QualityMode, ViewMode, WorldMap } from '../types';
import { SegmentedControl, SegmentedOption } from './ui/SegmentedControl';

interface TopBarProps {
  world: WorldMap | null;
  viewMode: ViewMode;
  quality: QualityMode;
  fps: number;
  onViewModeChange: (mode: ViewMode) => void;
  onToggleQuality: () => void;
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
  quality,
  fps,
  onViewModeChange,
  onToggleQuality,
  onResetCamera,
  onExportPoster,
}: TopBarProps) {
  return (
    <header className="top-bar">
      <div className="glass-card brand-card">
        <div className="brand-row">
          <Compass size={15} color="#38bdf8" />
          <span className="brand-name">Soundcraft</span>
        </div>
        <h1 className="world-title">{world?.worldTitle ?? 'No Track Loaded'}</h1>
        <div className="world-subtitle">
          {world?.worldSubtitle ?? 'Drop an audio file to craft its world'}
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
          onClick={onToggleQuality}
          title="Toggle render quality"
        >
          Q: {quality === 'high' ? 'High' : 'Low'}
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onResetCamera}
          title="Reset camera"
        >
          <RotateCcw size={13} />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onExportPoster}
          title="Export PNG snapshot"
        >
          <Download size={13} />
        </button>

        <div className="fps-pill">{fps} FPS</div>
      </div>
    </header>
  );
}
