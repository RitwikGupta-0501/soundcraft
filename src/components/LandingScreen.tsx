import { useEffect, useState } from 'react';
import { ArrowRight, Heart, Music, Search, Upload, X } from 'lucide-react';
import { SongSearchResult, searchSongsITunes } from '../audio/itunes';
import { SoundcraftLogo } from './SoundcraftLogo';

interface LandingScreenProps {
  visible: boolean;
  onSelectSong: (song: SongSearchResult) => void;
  onUploadFile: (file: File) => void;
  onOpenNotes: () => void;
}

export function LandingScreen({
  visible,
  onSelectSong,
  onUploadFile,
  onOpenNotes,
}: LandingScreenProps) {
  const [introPhase, setIntroPhase] = useState<'idle' | 'center' | 'docked'>('idle');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SongSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  // Movie-intro epigraph: center -> smoothly shrink & glide upward
  useEffect(() => {
    if (!visible) return;
    if (introPhase === 'docked') return;
    const t1 = window.setTimeout(() => setIntroPhase('center'), 80);
    const t2 = window.setTimeout(() => setIntroPhase('docked'), 1800);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [visible, introPhase]);

  // Debounced live iTunes search
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const items = await searchSongsITunes(q, 6, controller.signal);
        if (!controller.signal.aborted) setResults(items);
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') setResults([]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 260);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (results.length > 0) {
      const first = results[0];
      setQuery('');
      setResults([]);
      onSelectSong(first);
    }
  };

  return (
    <div className={`nc-screen ${visible ? '' : 'nc-screen-exit'}`} onClick={() => introPhase !== 'docked' && setIntroPhase('docked')}>
      {/* Header Brand Bar */}
      <header className="nc-brand-bar">
        <div className="nc-brand">
          <SoundcraftLogo size={20} />
          <span>Soundcraft</span>
        </div>
        <span className="nc-brand-sub">Interactive 3D Song Dioramas</span>
      </header>

      {/* Movie-Intro Creation Myth Prologue */}
      <div className={`nc-prologue ${introPhase === 'center' ? 'center' : introPhase === 'docked' ? 'docked' : ''}`}>
        “In the oldest creation myths, the world was not built with hands—it was sung into existence.”
      </div>
      <div className={`nc-prologue-rule ${introPhase === 'docked' ? 'visible' : ''}`} />

      {/* Settled Hero Prompt + Live Search + Upload */}
      <main
        className={`nc-landing-main ${introPhase === 'docked' ? 'visible' : ''}`}
        style={{ pointerEvents: visible && introPhase === 'docked' ? 'auto' : 'none' }}
      >
        <div className="nc-landing-inner">
          <h1 className="nc-display-heading">
            If you were to create a world, which song would you sing?
          </h1>

          <div className="nc-controls-cluster">
            <form role="search" className="nc-search-form" onSubmit={handleSubmit}>
              <div className="nc-search-capsule">
                <Search size={17} color="var(--nc-primary)" />
                <input
                  type="search"
                  className="nc-search-input"
                  aria-label="Search for a song or artist"
                  placeholder="Search a song or artist — e.g. Clair de Lune, Nuvole Bianche…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button type="submit" className="nc-search-submit" aria-label="Search songs">
                  <ArrowRight size={17} />
                </button>
              </div>

              {(searching || results.length > 0) && (
                <ul role="listbox" className="nc-suggestions" aria-label="Suggested songs">
                  {searching && results.length === 0 && (
                    <li className="nc-suggestion-item" style={{ opacity: 0.65, cursor: 'default' }}>
                      <span>Searching songs…</span>
                    </li>
                  )}
                  {results.map((song) => (
                    <li key={song.id} role="option">
                      <button
                        type="button"
                        className="nc-suggestion-item"
                        onClick={() => {
                          setQuery('');
                          setResults([]);
                          onSelectSong(song);
                        }}
                      >
                        <div className="nc-suggestion-left">
                          {song.artworkUrl ? (
                            <img
                              src={song.artworkUrl}
                              alt=""
                              width={34}
                              height={34}
                              style={{ borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
                            />
                          ) : (
                            <Music size={15} color="var(--nc-primary)" style={{ flexShrink: 0 }} />
                          )}
                          <span className="nc-suggestion-text">
                            {song.title} — <span style={{ color: 'var(--nc-sand)' }}>{song.artist}</span>
                          </span>
                        </div>
                        <span className="nc-suggestion-meta">0:30 preview</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </form>

            <div className="nc-upload-row">
              <span>or</span>
              <label className="nc-upload-btn">
                <Upload size={15} color="var(--nc-primary)" />
                <span>Upload audio file</span>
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
            </div>
          </div>
        </div>
      </main>

      {/* Quiet Footer Disclaimer */}
      <footer className="nc-footer">
        <p>
          Search returns a 30-second preview; for the best full-song experience, upload your own audio file (processed locally in the browser).
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexShrink: 0, flexWrap: 'wrap' }}>
          <a
            href="https://ritwikgupta.pages.dev"
            target="_blank"
            rel="noreferrer"
            className="nc-link-btn"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              textDecoration: 'none',
              borderBottom: '1px solid currentColor',
              paddingBottom: 1,
            }}
          >
            <span>Made with</span>
            <Heart size={11} fill="var(--nc-primary)" color="var(--nc-primary)" aria-hidden="true" />
            <span>By Ritwik Gupta</span>
          </a>
          <span style={{ opacity: 0.35 }} aria-hidden="true">·</span>
          <button type="button" className="nc-link-btn" onClick={onOpenNotes}>
            Notes &amp; Attribution
          </button>
        </div>
      </footer>
    </div>
  );
}

interface NotesModalProps {
  open: boolean;
  onClose: () => void;
}

export function NotesModal({ open, onClose }: NotesModalProps) {
  if (!open) return null;
  return (
    <div className="nc-modal-backdrop" onClick={onClose}>
      <div className="nc-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="nc-settings-head">
          <h2>Notes &amp; Attribution</h2>
          <button
            type="button"
            className="nc-dock-btn"
            aria-label="Close notes"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>
        <p>• Song search &amp; 30-second audio previews powered by the Apple iTunes Search API.</p>
        <p>• Synchronized lyrics &amp; poetic context retrieved via LRCLIB.</p>
        <p>• Uploaded audio files never leave your device—all acoustic analysis runs locally in your browser.</p>
        <p style={{ fontSize: 12, opacity: 0.72 }}>
          • If you add an optional API key in Settings, only song metadata and lyrics are sent directly from your browser to that provider.
        </p>
        <div style={{ borderTop: '1px solid var(--nc-outline-variant)', paddingTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
          <a
            href="https://ritwikgupta.pages.dev"
            target="_blank"
            rel="noreferrer"
            className="nc-link-btn"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              textDecoration: 'none',
              borderBottom: '1px solid currentColor',
              paddingBottom: 1,
            }}
          >
            <span>Made with</span>
            <Heart size={11} fill="var(--nc-primary)" color="var(--nc-primary)" aria-hidden="true" />
            <span>By Ritwik Gupta</span>
          </a>
        </div>
      </div>
    </div>
  );
}
