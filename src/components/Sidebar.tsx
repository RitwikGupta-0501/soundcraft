import { useState } from 'react';
import { Code2, Radio, Search, Sparkles, Square, Upload, X } from 'lucide-react';
import { SongSearchResult, searchSongsITunes } from '../audio/itunes';
import { CaptureState } from '../hooks/useTabCapture';
import { GeminiConfig, GeminiStatus, LyricsLookupStatus, WorldMap } from '../types';
import { StatBox } from './ui/StatBox';
import { TagList } from './ui/TagList';

interface SidebarProps {
  open: boolean;
  world: WorldMap | null;
  artist: string;
  trackTitle: string;
  lyrics: string;
  lyricsStatus: LyricsLookupStatus;
  geminiConfig: GeminiConfig;
  geminiStatus: GeminiStatus;
  geminiError: string;
  captureState: CaptureState;
  captureElapsed: number;
  captureMax: number;
  captureError: string;
  onToggleOpen: (open: boolean) => void;
  onUploadFile: (file: File) => void;
  onSelectSearchResult: (song: SongSearchResult) => void;
  onStartCapture: () => void;
  onStopCapture: () => void;
  onArtistChange: (v: string) => void;
  onTrackTitleChange: (v: string) => void;
  onLyricsChange: (v: string) => void;
  onGeminiConfigChange: (next: GeminiConfig) => void;
  onFetchLyrics: () => void;
  onRegenerateOverlay: () => void;
}

const LYRICS_LABEL: Record<LyricsLookupStatus, string> = {
  idle: '',
  searching: 'Searching LRCLIB...',
  found: 'Lyrics loaded from LRCLIB',
  'not-found': 'No match on LRCLIB — paste manually',
  error: 'LRCLIB lookup failed',
};

export function Sidebar({
  open,
  world,
  artist,
  trackTitle,
  lyrics,
  lyricsStatus,
  geminiConfig,
  geminiStatus,
  geminiError,
  captureState,
  captureElapsed,
  captureMax,
  captureError,
  onToggleOpen,
  onUploadFile,
  onSelectSearchResult,
  onStartCapture,
  onStopCapture,
  onArtistChange,
  onTrackTitleChange,
  onLyricsChange,
  onGeminiConfigChange,
  onFetchLyrics,
  onRegenerateOverlay,
}: SidebarProps) {
  const [showBlueprint, setShowBlueprint] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SongSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  const runSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const items = await searchSongsITunes(searchQuery);
      setSearchResults(items);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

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

  const dna = world?.dna;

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

        {/* Instant Song Search (iTunes 30s preview + full LRCLIB lyrics) */}
        <div style={{ display: 'flex', gap: 5 }}>
          <input
            className="text-input"
            placeholder="Search song (30s preview)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void runSearch();
            }}
          />
          <button
            type="button"
            className="icon-btn"
            style={{ padding: '0 10px' }}
            disabled={searching}
            onClick={() => void runSearch()}
            title="Search iTunes"
          >
            <Search size={12} />
          </button>
        </div>

        {searchResults.length > 0 && (
          <div className="demo-list" style={{ maxHeight: 168, overflowY: 'auto' }}>
            {searchResults.map((song) => (
              <button
                key={song.id}
                type="button"
                className="demo-btn"
                style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px' }}
                onClick={() => {
                  onSelectSearchResult(song);
                  setSearchResults([]);
                }}
              >
                {song.artworkUrl && (
                  <img
                    src={song.artworkUrl}
                    alt=""
                    width={30}
                    height={30}
                    style={{ borderRadius: 6, flexShrink: 0 }}
                  />
                )}
                <div style={{ minWidth: 0 }}>
                  <div className="demo-title" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {song.title}
                  </div>
                  <div className="demo-meta" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {song.artist}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Live Tab Audio Capture (YouTube/Spotify/etc. in another tab) */}
        {captureState === 'recording' ? (
          <button
            type="button"
            className="icon-btn active"
            style={{ justifyContent: 'center', borderColor: '#f43f5e', color: '#fecdd3' }}
            onClick={onStopCapture}
          >
            <Square size={11} /> Stop &amp; Build ({captureElapsed}s / {captureMax}s)
          </button>
        ) : (
          <button
            type="button"
            className="icon-btn"
            style={{ justifyContent: 'center' }}
            disabled={captureState === 'decoding'}
            onClick={onStartCapture}
          >
            <Radio size={12} /> {captureState === 'decoding' ? 'Decoding tab audio...' : 'Listen to Browser Tab'}
          </button>
        )}
        {captureError && (
          <div className="demo-meta" style={{ color: '#fca5a5', textAlign: 'center' }}>
            {captureError}
          </div>
        )}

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

      {/* World Summary */}
      {world && dna && (
        <div className="glass-card panel-section">
          <div className="section-label">
            <span>World Telemetry</span>
            <span>{world.usedGemini ? 'Gemini' : dna.mirBackend}</span>
          </div>
          <div className="stat-grid">
            <StatBox label="Tempo" value={`${dna.bpm} BPM`} />
            <StatBox label="Key" value={dna.key} />
            <StatBox label="Land" value={`${Math.round(world.summary.landRatio * 100)}%`} />
            <StatBox label="Landmarks" value={world.landmarks.length} />
            <StatBox label="Biome" value={world.dominantBiome} style={{ fontSize: 11.5 }} />
            <StatBox
              label="Weather"
              value={world.weather}
              style={{ textTransform: 'capitalize' }}
            />
            <StatBox
              label="Centerpiece"
              value={world.hero?.name ?? 'Natural'}
              style={{ fontSize: 11.5 }}
            />
            <StatBox
              label="Valence / Arousal"
              value={`${Math.round(dna.valence * 100)} / ${Math.round(dna.arousal * 100)}`}
              style={{ fontSize: 11.5 }}
            />
          </div>
          <TagList tags={world.themes} />
          <div className="demo-meta" style={{ textAlign: 'center', marginTop: 2 }}>
            Palette: <strong>{world.palette.name}</strong>
          </div>
          {world.blueprint && (
            <>
              <button
                type="button"
                className="icon-btn"
                style={{ justifyContent: 'center', marginTop: 4 }}
                onClick={() => setShowBlueprint((s) => !s)}
              >
                <Code2 size={12} /> {showBlueprint ? 'Hide Gemini Output' : 'View Gemini Output'}
              </button>
              {showBlueprint && (
                <pre className="json-preview">
                  {JSON.stringify(world.blueprint, null, 2)}
                </pre>
              )}
            </>
          )}
        </div>
      )}

      {/* Lyrics (LRCLIB) + Gemini Overlay */}
      <div className="glass-card panel-section">
        <div className="section-label">
          <span>Overlay · Lyrics & Gemini</span>
          <Sparkles size={12} color="#38bdf8" />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <input
            className="text-input"
            placeholder="Artist"
            value={artist}
            onChange={(e) => onArtistChange(e.target.value)}
          />
          <input
            className="text-input"
            placeholder="Track title"
            value={trackTitle}
            onChange={(e) => onTrackTitleChange(e.target.value)}
          />
        </div>

        <button
          type="button"
          className="icon-btn"
          style={{ justifyContent: 'center' }}
          disabled={lyricsStatus === 'searching' || !trackTitle.trim()}
          onClick={onFetchLyrics}
        >
          <Search size={12} /> {lyricsStatus === 'searching' ? 'Searching...' : 'Fetch Lyrics (LRCLIB)'}
        </button>

        {lyricsStatus !== 'idle' && (
          <div
            className="demo-meta"
            style={{
              textAlign: 'center',
              color: lyricsStatus === 'found' ? '#86efac' : lyricsStatus === 'error' ? '#fca5a5' : '#9aa7b8',
            }}
          >
            {LYRICS_LABEL[lyricsStatus]}
          </div>
        )}

        <textarea
          className="lyrics-input"
          rows={4}
          placeholder="Fetched or pasted lyrics guide Gemini's world overlay..."
          value={lyrics}
          onChange={(e) => onLyricsChange(e.target.value)}
        />

        <div className="section-label" style={{ marginTop: 4 }}>
          <span>Gemini API Key</span>
          <span style={{ fontSize: 9.5, color: geminiConfig.apiKey.trim() ? '#86efac' : '#9aa7b8' }}>
            {geminiConfig.apiKey.trim() ? 'Ready' : 'Paste below or .env.local'}
          </span>
        </div>
        <input
          className="text-input"
          type="password"
          placeholder="AIza... (saved locally in browser)"
          value={geminiConfig.apiKey}
          onChange={(e) => onGeminiConfigChange({ ...geminiConfig, apiKey: e.target.value })}
        />
        <select
          className="text-input"
          value={geminiConfig.model}
          onChange={(e) => onGeminiConfigChange({ ...geminiConfig, model: e.target.value })}
        >
          <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (default)</option>
          <option value="gemini-2.5-flash">gemini-2.5-flash (fast)</option>
          <option value="gemini-2.5-pro">gemini-2.5-pro (richer)</option>
          <option value="gemini-2.0-flash">gemini-2.0-flash</option>
        </select>

        {geminiStatus === 'error' && geminiError && (
          <div className="demo-meta" style={{ color: '#fca5a5', textAlign: 'center' }}>
            {geminiError}
          </div>
        )}

        <button
          type="button"
          className="icon-btn"
          style={{ justifyContent: 'center', opacity: world ? 1 : 0.5 }}
          disabled={!world || geminiStatus === 'generating'}
          onClick={onRegenerateOverlay}
        >
          <Sparkles size={13} />{' '}
          {geminiStatus === 'generating'
            ? 'Directing World...'
            : geminiConfig.apiKey.trim()
            ? 'Re-dress World with Gemini'
            : 'Refresh Overlay'}
        </button>
      </div>
    </aside>
  );
}
