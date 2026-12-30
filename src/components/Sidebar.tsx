import { Search, Sparkles, Upload, X } from 'lucide-react';
import { AnalysisLevel, AudioDNA, L3Config, LyricsLookupStatus, WorldMap } from '../types';
import { StatBox } from './ui/StatBox';
import { TagList } from './ui/TagList';

interface SidebarProps {
  open: boolean;
  level: AnalysisLevel;
  activeDNA: AudioDNA | null;
  currentWorld: WorldMap | null;
  l3Config: L3Config;
  lyricsStatus: LyricsLookupStatus;
  hasAudio: boolean;
  onToggleOpen: (open: boolean) => void;
  onUploadFile: (file: File) => void;
  onL3ConfigChange: (next: L3Config) => void;
  onFetchLyrics: () => void;
  onRefreshL3: () => void;
}

const LYRICS_STATUS_LABEL: Record<LyricsLookupStatus, string> = {
  idle: '',
  searching: 'Searching LRCLIB...',
  found: 'Synced/plain lyrics loaded',
  'not-found': 'No match on LRCLIB — paste manually',
  error: 'LRCLIB request failed',
};

export function Sidebar({
  open,
  level,
  activeDNA,
  currentWorld,
  l3Config,
  lyricsStatus,
  hasAudio,
  onToggleOpen,
  onUploadFile,
  onL3ConfigChange,
  onFetchLyrics,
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
          <span>Upload Audio File</span>
          <input
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.webm"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadFile(f);
            }}
          />
        </label>
        <div className="demo-meta" style={{ textAlign: 'center' }}>
          MP3 · WAV · OGG · M4A · AAC · FLAC · WebM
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
            <StatBox
              label="Centerpiece"
              value={currentWorld?.hero.name ?? '—'}
              style={{ fontSize: 11.5 }}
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

      {/* L3 Lyrics (LRCLIB) & Optional LLM */}
      <div className="glass-card panel-section">
        <div className="section-label">
          <span>L3 Lyrics (LRCLIB)</span>
          <Sparkles size={12} color="#38bdf8" />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <input
            className="text-input"
            placeholder="Artist"
            value={l3Config.artist}
            onChange={(e) => onL3ConfigChange({ ...l3Config, artist: e.target.value })}
          />
          <input
            className="text-input"
            placeholder="Track title"
            value={l3Config.track}
            onChange={(e) => onL3ConfigChange({ ...l3Config, track: e.target.value })}
          />
        </div>

        <button
          type="button"
          className="icon-btn"
          style={{ justifyContent: 'center' }}
          disabled={lyricsStatus === 'searching' || !l3Config.track.trim()}
          onClick={onFetchLyrics}
        >
          <Search size={12} /> {lyricsStatus === 'searching' ? 'Fetching...' : 'Fetch Lyrics (LRCLIB)'}
        </button>

        {lyricsStatus !== 'idle' && (
          <div
            className="demo-meta"
            style={{
              textAlign: 'center',
              color: lyricsStatus === 'found' ? '#86efac' : lyricsStatus === 'error' ? '#fca5a5' : '#9aa7b8',
            }}
          >
            {LYRICS_STATUS_LABEL[lyricsStatus]}
          </div>
        )}

        <textarea
          className="lyrics-input"
          rows={4}
          placeholder="Paste or fetch lyrics to shape names, themes & lore..."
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
          style={{ justifyContent: 'center', opacity: hasAudio ? 1 : 0.5 }}
          disabled={!hasAudio}
          onClick={onRefreshL3}
        >
          <Sparkles size={13} /> Regenerate L3 Lore
        </button>
      </div>
    </aside>
  );
}
