import { AudioLines, CheckCircle2, Layers, Mountain, Music, Sparkles } from 'lucide-react';

export type PipelineStage = 'idle' | 'listening' | 'reading' | 'sculpting' | 'done';

interface GenesisLoaderProps {
  visible: boolean;
  trackTitle: string;
  artist: string;
  stage: PipelineStage;
  statusMessage?: string;
}

export function GenesisLoader({
  visible,
  trackTitle,
  artist,
  stage,
  statusMessage,
}: GenesisLoaderProps) {
  const s1Done = stage === 'reading' || stage === 'sculpting' || stage === 'done';
  const s1Active = stage === 'listening';
  const s2Done = stage === 'sculpting' || stage === 'done';
  const s2Active = stage === 'reading';
  const s3Active = stage === 'sculpting';

  const songDisplay = [trackTitle || 'Untitled Track', artist].filter(Boolean).join(' — ');

  return (
    <div className={`nc-screen ${visible ? '' : 'nc-screen-exit'}`}>
      <img
        src="/exploration_a_backdrop.jpg"
        alt=""
        aria-hidden="true"
        className="nc-backdrop-img"
        style={{ opacity: 0.28 }}
      />
      <div className="nc-backdrop" />
      <div className="nc-grain" />

      {/* Top Header */}
      <header className="nc-brand-bar">
        <div className="nc-brand">
          <AudioLines size={16} color="var(--nc-primary)" />
          <span>Soundcraft</span>
        </div>
        <div className="nc-song-pill">
          <Music size={13} color="var(--nc-primary)" />
          <span>{songDisplay}</span>
        </div>
      </header>

      {/* Centerpiece Concentric Harmonic-to-Terrain Sculpture */}
      <main className="nc-genesis-main">
        <div className="nc-sculpture" aria-hidden="true">
          <svg viewBox="0 0 320 320">
            <g className="nc-sculpture-spin">
              <circle cx="160" cy="160" r="144" fill="none" stroke="#504535" strokeWidth="1" strokeDasharray="4 6" />
              <circle cx="160" cy="160" r="116" fill="none" stroke="#9D8F7C" strokeWidth="1" opacity="0.6" />
            </g>
            <path className="nc-wave-a" d="M56 160 Q 108 112, 160 156 T 264 160" fill="none" stroke="#FFC665" strokeWidth="1.6" />
            <path className="nc-wave-b" d="M68 176 Q 118 134, 160 172 T 252 176" fill="none" stroke="#E3C18E" strokeWidth="1.25" />
            <path className="nc-wave-c" d="M84 192 Q 124 156, 160 188 T 236 192" fill="none" stroke="#AFD2FF" strokeWidth="1" />
            <circle cx="160" cy="160" r="44" fill="#241F17" stroke="#FFC665" strokeWidth="1.5" />
          </svg>
          <div className="nc-sculpture-center">
            <Mountain size={28} strokeWidth={1.6} />
          </div>
        </div>

        {/* Synced Pipeline Stages */}
        <div className="nc-stage-list">
          <div className={`nc-stage-card ${s1Done ? 'done' : s1Active ? 'active' : ''}`}>
            <div className="nc-stage-left">
              <CheckCircle2 size={18} color={s1Done || s1Active ? 'var(--nc-primary)' : 'var(--nc-outline)'} />
              <span>Listening to the song…</span>
            </div>
            <span className="nc-stage-meta">{s1Done ? 'ANALYZED' : s1Active ? 'ACTIVE' : 'QUEUED'}</span>
          </div>

          <div className={`nc-stage-card ${s2Done ? 'done' : s2Active ? 'active' : ''}`}>
            <div className="nc-stage-left">
              <Sparkles size={18} color={s2Done || s2Active ? 'var(--nc-primary)' : 'var(--nc-outline)'} />
              <span>Reading lyrics &amp; mood…</span>
            </div>
            <span className="nc-stage-meta">{s2Done ? 'DIRECTED' : s2Active ? 'ACTIVE' : 'QUEUED'}</span>
          </div>

          <div className={`nc-stage-card ${s3Active ? 'active' : ''}`}>
            <div className="nc-stage-left">
              <Layers size={18} color={s3Active ? 'var(--nc-primary)' : 'var(--nc-outline)'} />
              <span>Sculpting the terrain…</span>
            </div>
            <span className="nc-stage-meta">{s3Active ? 'BUILDING' : 'QUEUED'}</span>
          </div>
        </div>
      </main>

      {/* Quiet Footnote */}
      <footer className="nc-footer" style={{ justifyContent: 'center' }}>
        <p>{statusMessage || 'Translating harmonic resonance and lyrical imagery into a three-dimensional world.'}</p>
      </footer>
    </div>
  );
}
