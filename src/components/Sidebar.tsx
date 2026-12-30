import { Sparkles, Upload, X } from 'lucide-react';
import { DEMO_TRACKS } from '../audio/demos';
import { AnalysisLevel, AudioDNA, L3Config, WorldMap } from '../types';
import { StatBox } from './ui/StatBox';
import { TagList } from './ui/TagList';

interface SidebarProps {
  open: boolean;
  selectedDemoId: string;
  level: AnalysisLevel;
  activeDNA: AudioDNA | null;
  currentWorld: WorldMap | null;
  l3Config: L3Config;
  onToggleOpen: (open: boolean) => void;
  onSelectDemo: (id: string) => void;
  onUploadFile: (file: File) => void;
  onL3ConfigChange: (next: L3Config) => void;
  onRefreshL3: () => void;
}

export function Sidebar({
  open,
  selectedDemoId,
  level,
  activeDNA,
  currentWorld,
  l3Config,
  onToggleOpen,
  onSelectDemo,
  onUploadFile,
  onL3ConfigChange,
  onRefreshL3,
}: SidebarProps) {
  if (!open) {
    return (
      <button
        type="button"
        className="icon-btn"
        style={{ position: 'absolute', top: 112, left: 14, zIndex: 9 }}
        onClick={() => onToggleOpen(true)}
      >
        Show Inspector
      </button>
    );
  }

  return (
    <aside className="side-panel">
      {/* Audio Source */}
      <div className="glass-card panel-section">
        <div className="section-label">
          <span>Audio Source</span>
          <button
            type="button"
            onClick={() => onToggleOpen(false)}
            style={{ background: 'none', border: 'none', color: '#9aa7b8', cursor: 'pointer', padding: 0 }}
            title="Hide panel"
          >
            <X size={13} />
          </button>
        </div>
        <label className="upload-zone">
          <Upload size={13} />
          <span>Upload MP3 / WAV / OGG</span>
          <input
            type="file"
            accept="audio/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadFile(f);
            }}
          />
        </label>

        <div className="demo-list">
          {DEMO_TRACKS.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`demo-btn ${selectedDemoId === d.id ? 'active' : ''}`}
              onClick={() => onSelectDemo(d.id)}
            >
              <div className="demo-title">
                <span>{d.title}</span>
                <span style={{ color: '#9aa7b8', fontSize: 10 }}>{d.bpm} BPM</span>
              </div>
              <div className="demo-meta">{d.description}</div>
            </button>
          ))}
        </div>
      </div>

      {/* AudioDNA Readout */}
      {activeDNA && (
        <div className="glass-card panel-section">
          <div className="section-label">
            <span>AudioDNA · L{level}</span>
            <span>{activeDNA.analysisMs} ms</span>
          </div>
          <div className="stat-grid">
            <StatBox label="Tempo" value={`${activeDNA.bpm} BPM`} />
            <StatBox label="Key" value={activeDNA.key} />
            <StatBox label="Valence" value={`${Math.round(activeDNA.valence * 100)}%`} />
            <StatBox label="Arousal" value={`${Math.round(activeDNA.arousal * 100)}%`} />
            <StatBox
              label="Biome"
              value={currentWorld?.dominantBiome ?? '—'}
              style={{ fontSize: 11.5 }}
            />
            <StatBox
              label="Weather"
              value={currentWorld?.weather ?? 'clear'}
              style={{ textTransform: 'capitalize' }}
            />
          </div>

          <TagList tags={activeDNA.tags} />

          <ul className="insight-list">
            {activeDNA.insights.map((ins, i) => (
              <li key={i}>{ins}</li>
            ))}
          </ul>
        </div>
      )}

      {/* L3 Lyrics & Optional LLM */}
      <div className="glass-card panel-section">
        <div className="section-label">
          <span>L3 Lyrics & Optional LLM</span>
          <Sparkles size={12} color="#38bdf8" />
        </div>
        <textarea
          className="lyrics-input"
          rows={4}
          placeholder="Paste lyrics to shape names, themes & lore..."
          value={l3Config.lyrics}
          onChange={(e) => onL3ConfigChange({ ...l3Config, lyrics: e.target.value })}
        />
        <input
          className="text-input"
          placeholder="Optional OpenAI-compat URL (e.g. Ollama)"
          value={l3Config.llmEndpoint}
          onChange={(e) => onL3ConfigChange({ ...l3Config, llmEndpoint: e.target.value })}
        />
        {l3Config.llmEndpoint.trim() && (
          <>
            <input
              className="text-input"
              type="password"
              placeholder="API Key (blank for local Ollama)"
              value={l3Config.llmApiKey}
              onChange={(e) => onL3ConfigChange({ ...l3Config, llmApiKey: e.target.value })}
            />
            <input
              className="text-input"
              placeholder="Model (e.g. gpt-4o-mini / llama3.1)"
              value={l3Config.llmModel}
              onChange={(e) => onL3ConfigChange({ ...l3Config, llmModel: e.target.value })}
            />
          </>
        )}
        <button
          type="button"
          className="icon-btn"
          style={{ justifyContent: 'center' }}
          onClick={onRefreshL3}
        >
          <Sparkles size={13} /> Regenerate L3 Lore
        </button>
      </div>
    </aside>
  );
}
