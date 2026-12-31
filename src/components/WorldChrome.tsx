import { useState } from 'react';
import {
  Camera,
  Github,
  Menu,
  Pause,
  Play,
  Plus,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ViewMode } from '../render/SoundcraftEngine';
import { GeminiConfig } from '../types';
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
  geminiConfig: GeminiConfig;
  loading?: boolean;
  loadingText?: string;
  showChrome?: boolean;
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
  geminiConfig,
  loading = false,
  loadingText = 'Preparing…',
  showChrome = true,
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const safeDur = Math.max(1, duration || world.spec.duration || 1);
  const pct = Math.max(0, Math.min(100, (currentTime / safeDur) * 100));

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    onSeek(frac * safeDur);
  };

  return (
    <>
      <div className="nc-scrim-top" />
      <div className="nc-scrim-bottom" />

      {/* Top Floating Overlay: Quiet Icon Actions on desktop, clean Hamburger Menu on mobile */}
      <div style={{ opacity: showChrome ? 1 : 0, transition: 'opacity 520ms cubic-bezier(0.22, 1, 0.36, 1)', pointerEvents: 'none' }}>
        <header className="nc-world-header" style={{ justifyContent: 'flex-end' }}>
          {/* Desktop 5-button dock */}
          <nav className="nc-icon-dock nc-desktop-dock" aria-label="World controls">
            <button type="button" className="nc-dock-btn" data-tooltip="New Song" aria-label="New Song" onClick={onNewSong}>
              <Plus size={18} />
            </button>
            <button
              type="button"
              className="nc-dock-btn"
              data-tooltip={viewMode === '2.5d' ? 'Switch to 2D' : 'Switch to 3D'}
              aria-label="Toggle 2D or 3D view"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 12,
                fontWeight: 500,
                letterSpacing: '0.03em',
              }}
              onClick={onToggleViewMode}
            >
              {viewMode === '2d' ? '2D' : '3D'}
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
            <a
              href="https://github.com/RitwikGupta-0501/soundcraft"
              target="_blank"
              rel="noreferrer"
              className="nc-dock-btn"
              data-tooltip="GitHub"
              aria-label="View source on GitHub"
            >
              <Github size={17} />
            </a>
          </nav>

          {/* Mobile compact hamburger trigger */}
          <button
            type="button"
            className="nc-icon-dock nc-mobile-menu-btn"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => {
              setMobileMenuOpen((o) => !o);
              setSettingsOpen(false);
            }}
          >
            <span className="nc-dock-btn">
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </span>
          </button>
        </header>
      </div>

      {/* Mobile Hamburger Controls Sheet */}
      {mobileMenuOpen && (
        <nav className="nc-mobile-menu" aria-label="Mobile world controls">
          <button
            type="button"
            className="nc-mobile-menu-item"
            onClick={() => {
              setMobileMenuOpen(false);
              onNewSong();
            }}
          >
            <Plus size={16} />
            <span>New Song</span>
          </button>
          <button
            type="button"
            className="nc-mobile-menu-item"
            onClick={() => {
              setMobileMenuOpen(false);
              onToggleViewMode();
            }}
          >
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, width: 16, textAlign: 'center' }}>
              {viewMode === '2d' ? '2D' : '3D'}
            </span>
            <span>{viewMode === '2.5d' ? 'Switch to 2D' : 'Switch to 3D'}</span>
          </button>
          <button
            type="button"
            className="nc-mobile-menu-item"
            onClick={() => {
              setMobileMenuOpen(false);
              onExportPoster();
            }}
          >
            <Camera size={16} />
            <span>Save Polaroid</span>
          </button>
          <button
            type="button"
            className="nc-mobile-menu-item"
            onClick={() => {
              setMobileMenuOpen(false);
              setSettingsOpen(true);
            }}
          >
            <SlidersHorizontal size={16} />
            <span>Settings</span>
          </button>
          <a
            href="https://github.com/RitwikGupta-0501/soundcraft"
            target="_blank"
            rel="noreferrer"
            className="nc-mobile-menu-item"
            onClick={() => setMobileMenuOpen(false)}
          >
            <Github size={16} />
            <span>GitHub</span>
          </a>
        </nav>
      )}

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

      {/* Single Persistent Bottom Capsule: seamlessly morphs from loading text -> player bar */}
      <footer className="nc-player-wrap">
        <div
          className={`nc-player-bar ${loading ? 'loading nc-loading-pill' : ''}`}
          style={{
            transition: 'max-width 560ms cubic-bezier(0.22, 1, 0.36, 1), padding 460ms ease, border-color 320ms ease',
            maxWidth: loading ? 420 : 760,
          }}
        >
          {loading ? (
            <span className="nc-loading-text">{loadingText}</span>
          ) : (
            <>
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
                </div>
              </div>

              <span className="nc-timestamp">
                {formatSec(currentTime)} / {formatSec(safeDur)}
              </span>
            </>
          )}
        </div>
      </footer>

      {/* Quiet bottom-right camera control hint */}
      <div
        className="nc-controls-hint"
        aria-hidden="true"
        style={{ opacity: showChrome ? 0.48 : 0, transition: 'opacity 520ms ease' }}
      >
        Drag to orbit · Scroll to zoom · Shift+Drag to pan
      </div>
    </>
  );
}
