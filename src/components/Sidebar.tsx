import { useEffect, useState } from 'react';
import { Code2, Search, Sparkles, Upload, X } from 'lucide-react';
import { SongSearchResult, searchSongsITunes } from '../audio/itunes';
import { GeminiConfig, LyricsLookupStatus } from '../types';
import { SectionType } from '../types/worldSpec';
import { formatSec } from '../utils/format';
import { BuiltWorld } from '../world/buildWorld';
import { StatBox } from './ui/StatBox';
import { TagList } from './ui/TagList';

interface SidebarProps {
  open: boolean;
  world: BuiltWorld | null;
  activeSection: SectionType | null;
  artist: string;
  trackTitle: string;
  lyrics: string;
  lyricsStatus: LyricsLookupStatus;
  geminiConfig: GeminiConfig;
  generationMode: 'hybrid' | 'llm-only';
  isAnalyzing: boolean;
  onToggleOpen: (open: boolean) => void;
  onGenerationModeChange: (mode: 'hybrid' | 'llm-only') => void;
  onUploadFile: (file: File) => void;
  onSelectSearchResult: (song: SongSearchResult) => void;
  onSeek: (timeSec: number) => void;
  onArtistChange: (v: string) => void;
  onTrackTitleChange: (v: string) => void;
  onLyricsChange: (v: string) => void;
  onGeminiConfigChange: (next: GeminiConfig) => void;
  onFetchLyrics: () => void;
  onRegenerateWorld: () => void;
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
  activeSection,
  artist,
  trackTitle,
  lyrics,
  lyricsStatus,
  geminiConfig,
  generationMode,
  isAnalyzing,
  onToggleOpen,
  onGenerationModeChange,
  onUploadFile,
  onSelectSearchResult,
  onSeek,
  onArtistChange,
  onTrackTitleChange,
  onLyricsChange,
  onGeminiConfigChange,
  onFetchLyrics,
  onRegenerateWorld,
}: SidebarProps) {
  const [showSpec, setShowSpec] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SongSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const items = await searchSongsITunes(q, 6, controller.signal);
        if (!controller.signal.aborted) setSearchResults(items);
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') setSearchResults([]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 280);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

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
      {/* World Generation Mode A/B Toggle */}
      <div className="glass-card panel-section">
        <div className="section-label">
          <span>Generator Mode</span>
          <span>{generationMode === 'llm-only' ? 'No DSP' : 'DSP + LLM'}</span>
        </div>
        <div className="seg-group" style={{ width: '100%' }}>
          <button
            type="button"
            className={`seg-btn ${generationMode === 'hybrid' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => onGenerationModeChange('hybrid')}
          >
            Audio + LLM
          </button>
          <button
            type="button"
            className={`seg-btn ${generationMode === 'llm-only' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => onGenerationModeChange('llm-only')}
          >
            LLM Only
          </button>
        </div>
      </div>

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

        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <Search size={12} color="#9aa7b8" style={{ position: 'absolute', left: 9, pointerEvents: 'none' }} />
          <input
            className="text-input"
            style={{ paddingLeft: 28, paddingRight: searchQuery ? 26 : 9 }}
            placeholder="Search any song..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSearchResults([]);
              }}
              style={{ position: 'absolute', right: 7, background: 'none', border: 'none', color: '#9aa7b8', cursor: 'pointer', padding: 2 }}
            >
              <X size={12} />
            </button>
          )}
        </div>

        {searching && <div className="demo-meta" style={{ textAlign: 'center' }}>Searching...</div>}

        {searchResults.length > 0 && (
          <div className="demo-list" style={{ maxHeight: 190, overflowY: 'auto' }}>
            {searchResults.map((song) => (
              <button
                key={song.id}
                type="button"
                className="demo-btn"
                style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px' }}
                onClick={() => {
                  onSelectSearchResult(song);
                  setSearchQuery('');
                  setSearchResults([]);
                }}
              >
                {song.artworkUrl && (
                  <img src={song.artworkUrl} alt="" width={30} height={30} style={{ borderRadius: 6, flexShrink: 0 }} />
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

        <label className="upload-zone">
          <Upload size={13} />
          <span>Upload Full Audio File</span>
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

      {/* World Telemetry & Structure Timeline */}
      {world && (
        <div className="glass-card panel-section">
          <div className="section-label">
            <span>World Spec v1</span>
            <span>{world.spec.global.usedLLM ? `Gemini (${Math.round(world.spec.global.confidence * 100)}%)` : 'Audio-only'}</span>
          </div>
          <div className="stat-grid">
            <StatBox label="Tempo" value={`${world.spec.global.tempo} BPM`} />
            <StatBox label="Key" value={world.spec.global.key} />
            <StatBox label="Biome" value={world.spec.global.biome} style={{ textTransform: 'capitalize' }} />
            <StatBox label="Water q" value={`${Math.round(world.waterQ * 100)}%`} />
            <StatBox label="Particles" value={world.spec.global.particles} style={{ textTransform: 'capitalize' }} />
            <StatBox label="Regions" value={world.regions.length} />
          </div>

          {world.spec.global.emotionalArc.length > 0 && (
            <TagList tags={world.spec.global.emotionalArc} />
          )}

          {/* Song structure section chips (click to seek!) */}
          <div className="tag-row" style={{ gap: 5 }}>
            {world.spec.timeline.map((seg, i) => (
              <button
                key={`${seg.type}-${i}`}
                type="button"
                className="tag-pill"
                onClick={() => onSeek(seg.start)}
                title={`Jump to ${seg.type} (${formatSec(seg.start)})`}
                style={{
                  border: activeSection === seg.type ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.1)',
                  background: activeSection === seg.type ? 'rgba(56,189,248,0.22)' : 'rgba(255,255,255,0.06)',
                  cursor: 'pointer',
                  fontSize: 10,
                }}
              >
                {seg.type} · {formatSec(seg.start)}
              </button>
            ))}
          </div>

          {world.spec.global.llmError && (
            <div className="demo-meta" style={{ color: '#fca5a5', textAlign: 'center' }}>
              {world.spec.global.llmError}
            </div>
          )}

          <button
            type="button"
            className="icon-btn"
            style={{ justifyContent: 'center' }}
            onClick={() => setShowSpec((s) => !s)}
          >
            <Code2 size={12} /> {showSpec ? 'Hide World Spec JSON' : 'View World Spec JSON'}
          </button>
          {showSpec && (
            <pre className="json-preview">
              {JSON.stringify(
                { ...world.spec, beats: `[${world.spec.beats.length} beats]`, loudness: `[${world.spec.loudness.values.length} samples]` },
                null,
                2
              )}
            </pre>
          )}
        </div>
      )}

      {/* Lyrics + Gemini */}
      <div className="glass-card panel-section">
        <div className="section-label">
          <span>Lyrics & Gemini</span>
          <Sparkles size={12} color="#38bdf8" />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <input className="text-input" placeholder="Artist" value={artist} onChange={(e) => onArtistChange(e.target.value)} />
          <input className="text-input" placeholder="Track title" value={trackTitle} onChange={(e) => onTrackTitleChange(e.target.value)} />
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
          <div className="demo-meta" style={{ textAlign: 'center', color: lyricsStatus === 'found' ? '#86efac' : '#9aa7b8' }}>
            {LYRICS_LABEL[lyricsStatus]}
          </div>
        )}
        <textarea
          className="lyrics-input"
          rows={3}
          placeholder="Lyrics guide grounded Gemini section naming..."
          value={lyrics}
          onChange={(e) => onLyricsChange(e.target.value)}
        />
        <input
          className="text-input"
          type="password"
          placeholder="Gemini API key (or .env.local)"
          value={geminiConfig.apiKey}
          onChange={(e) => onGeminiConfigChange({ ...geminiConfig, apiKey: e.target.value })}
        />
        <select
          className="text-input"
          value={geminiConfig.model}
          onChange={(e) => onGeminiConfigChange({ ...geminiConfig, model: e.target.value })}
        >
          <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (default)</option>
          <option value="gemini-2.5-flash">gemini-2.5-flash</option>
          <option value="gemini-2.5-pro">gemini-2.5-pro</option>
        </select>
        <button
          type="button"
          className="icon-btn"
          style={{ justifyContent: 'center', opacity: (generationMode === 'llm-only' ? Boolean(trackTitle.trim()) : Boolean(world)) ? 1 : 0.5 }}
          disabled={(generationMode === 'llm-only' ? !trackTitle.trim() : !world) || isAnalyzing}
          onClick={onRegenerateWorld}
        >
          <Sparkles size={13} /> {generationMode === 'llm-only' ? 'Generate (LLM Only)' : 'Rebuild World Spec'}
        </button>
      </div>
    </aside>
  );
}
