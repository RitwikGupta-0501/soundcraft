import { useState } from 'react';
import {
  Box,
  Camera,
  Library,
  Pause,
  Play,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ViewMode } from '../render/SoundcraftEngine';
import { GeminiConfig } from '../types';
import { SectionType } from '../types/worldSpec';
import { formatSec } from '../utils/format';
import { BuiltWorld } from '../world/buildWorld';

interface WorldChromeProps {
  world: BuiltWorld;
  viewMode: ViewMode;
  resolution: 161 | 257;
  reducedMotion: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  activeSection: SectionType | null;
  geminiConfig: GeminiConfig;
  onNewSong: () => void;
  onToggleViewMode: () => void;
  onExportPoster: () => void;
  onToggleResolution: () => void;
  onToggleReducedMotion: () => void;
  onGeminiConfigChange: (next: GeminiConfig) => void;
  onOpenNotes: () => void;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
}

export function WorldChrome({
  world,
  viewMode,
  resolution,
  reducedMotion,
  isPlaying,
  currentTime,
  duration,
  activeSection,
  geminiConfig,
  onNewSong,
  onToggleViewMode,
  onExportPoster,
  onToggleResolution,
  onToggleReducedMotion,
  onGeminiConfigChange,
  onOpenNotes,
  onTogglePlay,
  onSeek,
}: WorldChromeProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [errorDismissed, setErrorDismissed] = useState(false);
  const llmError = world.spec.global.llmError;

  const safeDur = Math.max(1, duration || world.spec.duration || 1);
  const pct = Math.max(0, Math.min(100, (currentTime / safeDur) * 100));

  const timeline = world.spec.timeline.slice(0, 5);
  const regionNameByType = new Map(world.regions.map((r) => [r.type, r.name]));

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    onSeek(frac * safeDur);
  };

  return (
    <>
      <div className="nc-scrim-top" />
      <div className="nc-scrim-bottom" />

      {/* Subtle Gemini fallback toast when an error occurs */}
      {llmError && !errorDismissed && (
        <div
          role="alert"
          style={{
            position: 'fixed',
            top: 28,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 24,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            maxWidth: 'min(520px, 86vw)',
            padding: '8px 14px',
            borderRadius: 999,
            background: 'rgba(36, 31, 23, 0.92)',
            border: '1px solid rgba(255, 180, 171, 0.42)',
            color: '#ece1d4',
            fontSize: 12,
            backdropFilter: 'blur(16px)',
            boxShadow: '0 14px 40px rgba(0, 0, 0, 0.5)',
          }}
        >
          <span style={{ color: '#ffb4ab', fontWeight: 500, flexShrink: 0 }}>Gemini fallback</span>
          <span style={{ color: '#d4c4b0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {llmError}
          </span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setErrorDismissed(true)}
            style={{ background: 'none', border: 0, color: '#d4c4b0', cursor: 'pointer', padding: 2, display: 'flex' }}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Top Floating Overlay: Minimal Song Title + Artist & Quiet Icon Actions */}
      <header className="nc-world-header">
        <div className="nc-world-title-block">
          <h1 className="nc-world-title">{world.spec.title}</h1>
          {world.spec.artist && <p className="nc-world-artist">{world.spec.artist}</p>}
        </div>

        <nav className="nc-icon-dock" aria-label="World controls">
          <button type="button" className="nc-dock-btn" data-tooltip="New Song" aria-label="New Song" onClick={onNewSong}>
            <Library size={17} />
          </button>
          <button
            type="button"
            className="nc-dock-btn"
            data-tooltip={viewMode === '2.5d' ? '2D Top-Down' : '3D Diorama'}
            aria-label="Toggle 2D or 3D view"
            onClick={onToggleViewMode}
          >
            <Box size={17} />
          </button>
          <button type="button" className="nc-dock-btn" data-tooltip="Save Polaroid" aria-label="Save Polaroid" onClick={onExportPoster}>
            <Camera size={17} />
          </button>
          <button
            type="button"
            className="nc-dock-btn"
            data-tooltip="Settings"
            aria-label="Settings"
            onClick={() => setSettingsOpen((o) => !o)}
          >
            <SlidersHorizontal size={17} />
          </button>
        </nav>
      </header>

      {/* Clean Optional Settings Popover */}
      {settingsOpen && (
        <div className="nc-settings-popover">
          <div className="nc-settings-head">
            <span>World Settings</span>
            <button type="button" className="nc-dock-btn" aria-label="Close settings" onClick={() => setSettingsOpen(false)}>
              <X size={16} />
            </button>
          </div>

          <div className="nc-field">
            <label htmlFor="nc-llm-provider">AI Provider (BYOK)</label>
            <select
              id="nc-llm-provider"
              className="nc-input"
              value={geminiConfig.provider ?? 'gemini'}
              onChange={(e) => {
                const provider = e.target.value as 'gemini' | 'openai' | 'openrouter';
                const defaultModel =
                  provider === 'openai'
                    ? 'gpt-4o-mini'
                    : provider === 'openrouter'
                    ? 'anthropic/claude-3.5-sonnet'
                    : 'gemini-3.5-flash-lite';
                onGeminiConfigChange({ ...geminiConfig, provider, model: defaultModel });
              }}
            >
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI</option>
              <option value="openrouter">OpenRouter (Claude, Llama, DeepSeek…)</option>
            </select>
          </div>

          <div className="nc-field">
            <label htmlFor="nc-gemini-key">Optional API Key</label>
            <input
              id="nc-gemini-key"
              type="password"
              className="nc-input"
              placeholder={
                geminiConfig.provider === 'openai'
                  ? 'sk-…'
                  : geminiConfig.provider === 'openrouter'
                  ? 'sk-or-…'
                  : 'AIzaSy…'
              }
              value={geminiConfig.apiKey}
              onChange={(e) => onGeminiConfigChange({ ...geminiConfig, apiKey: e.target.value })}
            />
            <span className="nc-hint">Stored locally in your browser.</span>
            {llmError && (
              <span style={{ fontSize: 11, color: '#ffb4ab', lineHeight: 1.4 }}>
                Last error: {llmError}
              </span>
            )}
          </div>

          <div className="nc-field">
            <label htmlFor="nc-llm-model">Model</label>
            <input
              id="nc-llm-model"
              type="text"
              className="nc-input"
              value={geminiConfig.model}
              onChange={(e) => onGeminiConfigChange({ ...geminiConfig, model: e.target.value })}
            />
          </div>

          <div className="nc-toggle-row">
            <span>High Detail Mesh ({resolution}×{resolution})</span>
            <button type="button" className="nc-link-btn" onClick={onToggleResolution}>
              {resolution === 257 ? 'Switch Standard' : 'Switch High'}
            </button>
          </div>

          <div className="nc-toggle-row">
            <label htmlFor="nc-reduced-motion">Reduced Motion</label>
            <input
              id="nc-reduced-motion"
              type="checkbox"
              checked={reducedMotion}
              onChange={onToggleReducedMotion}
              style={{ accentColor: 'var(--nc-primary)', cursor: 'pointer' }}
            />
          </div>

          <button
            type="button"
            className="nc-link-btn"
            style={{ textAlign: 'left', marginTop: 2 }}
            onClick={() => {
              setSettingsOpen(false);
              onOpenNotes();
            }}
          >
            Notes &amp; Attribution
          </button>
        </div>
      )}

      {/* Sleek Bottom Player Bar — morphs in cleanly from Act II loading pill */}
      <footer className="nc-player-wrap">
        <div className="nc-player-bar nc-player-reveal">
          <button
            type="button"
            className="nc-play-btn"
            aria-label={isPlaying ? 'Pause' : 'Play'}
            onClick={onTogglePlay}
          >
            {isPlaying ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" style={{ marginLeft: 2 }} />}
          </button>

          <div className="nc-timeline-col">
            <div className="nc-timeline-track" onClick={handleTrackClick}>
              <div className="nc-timeline-fill" style={{ width: `${pct}%` }} />
              {timeline.map((seg, idx) => {
                const pos = Math.max(0, Math.min(100, (seg.start / safeDur) * 100));
                const isAct = activeSection === seg.type;
                return (
                  <span
                    key={`${seg.type}-${idx}`}
                    className={`nc-section-dot ${isAct ? 'active' : ''}`}
                    style={{ left: `${pos}%` }}
                    data-tooltip={regionNameByType.get(seg.type) ?? `Section ${seg.type}`}
                    data-tooltip-pos="top"
                  />
                );
              })}
            </div>

            {timeline.length > 0 && (
              <div className="nc-section-labels">
                {timeline.map((seg, idx) => {
                  const isAct = activeSection === seg.type;
                  return (
                    <button
                      key={`lbl-${seg.type}-${idx}`}
                      type="button"
                      className={`nc-section-label-btn ${isAct ? 'active' : ''}`}
                      onClick={() => onSeek(seg.start)}
                    >
                      {regionNameByType.get(seg.type) ?? `Section ${seg.type}`}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <span className="nc-timestamp">
            {formatSec(currentTime)} / {formatSec(safeDur)}
          </span>
        </div>
      </footer>
    </>
  );
}
