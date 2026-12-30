# Soundcraft

Turn any audio file into a living, explorable **2D atlas** or **2.5D Three.js island**—with **3 analysis levels** you can compare side by side.

## Run Locally
```bash
npm install
npm run dev
```

## Build
```bash
npm run build
```

## Supported Audio Formats
Decoded natively in the browser via `AudioContext.decodeAudioData()`:
- Typically supported: **MP3, WAV, OGG, M4A / AAC, FLAC, WebM**
- Unsupported: DRM-protected streams (Spotify/Apple Music), WMA, MIDI

## Architecture
- **`src/audio/dspCore.ts` + `src/audio/analyzerWorker.ts`** — Pure TypeScript radix-2 FFT, frequency bands, spectral centroid/rolloff, grit/flatness, onset autocorrelation BPM, Krumhansl-Schmuckler key/mode detection, and deterministic seeding running inside a Web Worker.
- **`src/audio/providers.ts`** — Unified `analyzeAudio()` pipeline:
  - **Level 1 (`DSP`):** Raw FFT acoustics & peak detection.
  - **Level 2 (`MIR`):** Extended MIR heuristics (harmonic/noise ratio, spectral rolloff, dynamic range, refined valence×arousal and groove index).
  - **Level 3 (`Lore`):** Combines Level 2 with local lyric theme extraction or an optional OpenAI-compatible LLM endpoint (e.g., local Ollama) to name worlds and landmarks.
- **`src/world/`** — Seeded domain-warped fBm noise, mood palettes, weather selection, timeline-shaped island heightmap, river tracing, landmark placement, and biome prop scattering.
- **`src/render/SoundcraftEngine.ts` + `src/render/shaders/water.ts`** — Performance-focused Three.js renderer (single terrain mesh with vertex colors & contours, `InstancedMesh` props, GPU water shader, 2D/2.5D orthographic camera, baked shadows, DPR capped at 2, and PNG export).
