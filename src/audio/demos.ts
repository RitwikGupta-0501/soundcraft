import { DemoTrackSpec } from '../types';

export const DEMO_TRACKS: DemoTrackSpec[] = [
  {
    id: 'lofi',
    title: 'Velvet Harbor',
    artist: 'Soundcraft Synth',
    description: 'Warm, hazy lo-fi chords drifting over a quiet tide.',
    bpm: 78,
    key: 'F',
    mode: 'major',
    duration: 24,
    style: 'lofi',
    sampleLyrics: `Lanterns sway above the wooden pier
Salt air humming softly in my ear
Drift through amber fog until the dawn
Quiet harbors where the tide has gone
Coffee cooling by the harbor bell
Every ripple has a tale to tell`,
  },
  {
    id: 'synthwave',
    title: 'Neon Overdrive',
    artist: 'Soundcraft Synth',
    description: 'Pulsing analog basslines racing through twilight skylines.',
    bpm: 118,
    key: 'A',
    mode: 'minor',
    duration: 24,
    style: 'synthwave',
    sampleLyrics: `Chrome horizons glowing violet red
Midnight highways racing through my head
Towers humming beneath electric rain
Neon signals calling out my name
Chase the skyline till the engines roar
Glass reflections on the coastal shore`,
  },
  {
    id: 'storm',
    title: 'Obsidian Squall',
    artist: 'Soundcraft Synth',
    description: 'Heavy sub-bass tremors, sharp percussion, volcanic drops.',
    bpm: 142,
    key: 'D',
    mode: 'minor',
    duration: 24,
    style: 'storm',
    sampleLyrics: `Thunder splits the blackened iron sky
Ashes swirling where the embers fly
Volcanic ridges roar beneath our feet
Shattered basalt rising to the beat
Lightning carves a scar into the stone
Standing fearless on the storm-swept throne`,
  },
  {
    id: 'alpine',
    title: 'Sunbreak Ridge',
    artist: 'Soundcraft Synth',
    description: 'Crisp acoustic chimes, bright air, soaring mountain sunrise.',
    bpm: 96,
    key: 'G',
    mode: 'major',
    duration: 24,
    style: 'alpine',
    sampleLyrics: `Golden sunlight spills across the snow
Pine trees swaying in the valley glow
Silver rivers winding toward the sea
Open summits calling out to me
Crystal winds sing softly past the spire
Morning frost lit up with amber fire`,
  },
];

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Generates a real, musical stereo AudioBuffer offline so playback AND
 * all three analysis pipelines run on genuine waveform data.
 */
export async function renderDemoTrack(spec: DemoTrackSpec): Promise<AudioBuffer> {
  const sampleRate = 44100;
  const totalSamples = Math.floor(spec.duration * sampleRate);
  const ctx = new OfflineAudioContext(2, totalSamples, sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.42;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value =
    spec.style === 'lofi' ? 1900 : spec.style === 'storm' ? 4200 : spec.style === 'alpine' ? 6800 : 5200;
  filter.Q.value = spec.style === 'synthwave' ? 1.4 : 0.7;

  master.connect(filter);
  filter.connect(ctx.destination);

  const beatDur = 60 / spec.bpm;
  const totalBeats = Math.floor(spec.duration / beatDur);
  const rand = createSeededRandom(
    spec.id.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17)
  );

  const scheduleTone = (
    freq: number,
    start: number,
    dur: number,
    type: OscillatorType,
    gainPeak: number,
    pan = 0,
    detune = 0
  ) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const panner = ctx.createStereoPanner();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    osc.detune.setValueAtTime(detune, start);
    panner.pan.value = pan;

    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainPeak), start + Math.min(0.04, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(g);
    g.connect(panner);
    panner.connect(master);

    osc.start(start);
    osc.stop(start + dur + 0.02);
  };

  const scheduleKick = (start: number, strength: number, heavy = false) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 130 : 105, start);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 32 : 42, start + 0.16);
    g.gain.setValueAtTime(strength, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
    osc.connect(g);
    g.connect(master);
    osc.start(start);
    osc.stop(start + 0.28);
  };

  const noiseBuffer = ctx.createBuffer(1, Math.floor(sampleRate * 0.4), sampleRate);
  const nd = noiseBuffer.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = rand() * 2 - 1;

  const scheduleHat = (start: number, gainPeak: number, dur = 0.07, hpFreq = 5200) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = hpFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainPeak, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(master);
    src.start(start);
    src.stop(start + dur + 0.01);
  };

  if (spec.style === 'lofi') {
    const chords = [
      [53, 57, 60, 64], // Fmaj7
      [50, 53, 57, 60], // Dm7
      [48, 52, 55, 59], // Cmaj7
      [46, 50, 53, 57], // Bbmaj7
    ];
    for (let b = 0; b < totalBeats; b++) {
      const t = b * beatDur;
      const bar = Math.floor(b / 4);
      const sectionGain = b < 4 ? 0.65 : b >= totalBeats - 4 ? 0.55 : b >= 8 && b < 16 ? 1.05 : 0.85;
      if (b % 4 === 0) {
        const ch = chords[bar % chords.length];
        ch.forEach((m, idx) =>
          scheduleTone(midiToHz(m), t, beatDur * 3.8, 'triangle', 0.11 * sectionGain, (idx - 1.5) * 0.25, (rand() - 0.5) * 8)
        );
        scheduleTone(midiToHz(ch[0] - 12), t, beatDur * 3.6, 'sine', 0.24 * sectionGain);
      }
      if (b % 2 === 0) scheduleKick(t, 0.34 * sectionGain);
      if (b % 4 === 1 || b % 4 === 3) scheduleHat(t, 0.11 * sectionGain, 0.12, 1800);
      scheduleHat(t + beatDur * 0.52, 0.045 * sectionGain, 0.05, 4200);
    }
  } else if (spec.style === 'synthwave') {
    const roots = [33, 29, 36, 31]; // A, F, C, G
    const arp = [0, 3, 7, 10, 12, 10, 7, 3];
    for (let b = 0; b < totalBeats; b++) {
      const t = b * beatDur;
      const bar = Math.floor(b / 4);
      const root = roots[bar % roots.length];
      const section = b < 8 ? 0.72 : b >= totalBeats - 8 ? 0.65 : 1.08;
      scheduleKick(t, 0.52 * section);
      if (b % 2 === 1) scheduleHat(t, 0.16 * section, 0.11, 2400);
      for (let s = 0; s < 4; s++) {
        const st = t + s * (beatDur / 4);
        scheduleTone(midiToHz(root + (s === 2 ? 12 : 0)), st, beatDur * 0.23, 'sawtooth', 0.13 * section, (s % 2 === 0 ? -1 : 1) * 0.2);
      }
      for (let s = 0; s < 2; s++) {
        const note = root + 24 + arp[(b * 2 + s) % arp.length];
        scheduleTone(midiToHz(note), t + s * (beatDur / 2), beatDur * 0.42, 'sawtooth', 0.08 * section, Math.sin(b + s) * 0.5, 6);
      }
    }
  } else if (spec.style === 'storm') {
    const riffs = [38, 38, 41, 36, 38, 43, 35, 34]; // D minor dark
    for (let b = 0; b < totalBeats; b++) {
      const t = b * beatDur;
      const isDrop = (b >= 12 && b < 24) || (b >= 36 && b < 48);
      const section = isDrop ? 1.25 : b < 8 ? 0.55 : 0.85;
      const note = riffs[b % riffs.length];
      if (b % 2 === 0 || isDrop) scheduleKick(t, 0.62 * section, true);
      scheduleTone(midiToHz(note), t, beatDur * 0.88, 'sawtooth', 0.16 * section, 0, isDrop ? 14 : 4);
      if (isDrop) {
        scheduleTone(midiToHz(note - 12), t, beatDur * 0.9, 'square', 0.12 * section, -0.3);
        scheduleHat(t + beatDur * 0.5, 0.22 * section, 0.14, 1500);
      }
      scheduleHat(t, 0.14 * section, 0.05, 3800);
      if (b % 4 === 3) scheduleHat(t + beatDur * 0.75, 0.2 * section, 0.12, 2200);
    }
  } else {
    // alpine
    const chords = [
      [55, 59, 62, 66], // Gmaj7
      [52, 55, 59, 62], // Em7
      [48, 52, 55, 59], // Cmaj7
      [50, 54, 57, 62], // D
    ];
    for (let b = 0; b < totalBeats; b++) {
      const t = b * beatDur;
      const bar = Math.floor(b / 4);
      const ch = chords[bar % chords.length];
      const section = b < 4 ? 0.65 : b >= totalBeats - 4 ? 0.7 : 1.05;
      if (b % 4 === 0) {
        ch.forEach((m, i) => scheduleTone(midiToHz(m), t, beatDur * 3.9, 'sine', 0.12 * section, (i - 1.5) * 0.35));
      }
      const chime = ch[b % ch.length] + 12 + (b % 8 >= 4 ? 12 : 0);
      scheduleTone(midiToHz(chime), t, beatDur * 0.95, 'triangle', 0.14 * section, Math.cos(b) * 0.45);
      scheduleTone(midiToHz(ch[0] - 12), t + beatDur * 0.5, beatDur * 0.6, 'sine', 0.14 * section);
      if (b % 2 === 1) scheduleHat(t, 0.06 * section, 0.09, 6200);
    }
  }

  return await ctx.startRendering();
}
