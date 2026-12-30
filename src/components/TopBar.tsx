import {
  Compass,
  Download,
  GitCompare,
  Layers,
  Map as MapIcon,
  RotateCcw,
} from 'lucide-react';
import { AnalysisLevel, AudioDNA, QualityMode, ViewMode } from '../types';
import { SegmentedControl, SegmentedOption } from './ui/SegmentedControl';

interface TopBarProps {
  activeDNA: AudioDNA | null;
  level: AnalysisLevel;
  viewMode: ViewMode;
  quality: QualityMode;
  fps: number;
  showCompare: boolean;
  onLevelChange: (level: AnalysisLevel) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onToggleCompare: () => void;
  onToggleQuality: () => void;
  onResetCamera: () => void;
  onExportPoster: () => void;
}

const LEVEL_OPTIONS: Array<SegmentedOption<AnalysisLevel>> = [
  { value: 1, label: 'L1 DSP', title: 'Level 1: Pure DSP (Web Worker FFT)' },
  { value: 2, label: 'L2 ML', title: 'Level 2: Acoustic MIR Model (Essentia-Ready)' },
  { value: 3, label: 'L3 Lore', title: 'Level 3: Lyrics + LLM Worldsmith' },
];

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
  activeDNA,
  level,
  viewMode,
  quality,
  fps,
  showCompare,
  onLevelChange,
  onViewModeChange,
  onToggleCompare,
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
        <h1 className="world-title">{activeDNA?.worldTitle ?? 'Loading World...'}</h1>
        <div className="world-subtitle">
          {activeDNA?.worldSubtitle ?? 'Drop an audio file or pick a demo synth'}
        </div>
      </div>

      <div className="top-controls">
        <SegmentedControl
          ariaLabel="Analysis Level"
          options={LEVEL_OPTIONS}
          value={level}
          onChange={onLevelChange}
        />

        <SegmentedControl
          ariaLabel="View Mode"
          options={VIEW_OPTIONS}
          value={viewMode}
          onChange={onViewModeChange}
        />

        <button
          type="button"
          className={`icon-btn ${showCompare ? 'active' : ''}`}
          onClick={onToggleCompare}
        >
          <GitCompare size={13} /> Compare
        </button>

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
