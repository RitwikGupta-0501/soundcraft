# Soundcraft

Turn any song into a living, explorable **2D atlas** or **2.5D Three.js island**—with **3 pluggable analysis levels** you can compare side by side.

## Run Locally
```bash
npm install
npm run dev
```

## Build
```bash
npm run build
```

## Architecture
- **`src/audio/demos.ts`** — Procedural Web Audio demo synths rendered into real `AudioBuffer`s so playback and analysis work immediately with zero files.
- **`src/audio/dspCore.ts` + `src/audio/analyzerWorker.ts`** — Pure TypeScript radix-2 FFT, frequency bands, spectral centroid/rolloff, grit/flatness, onset autocorrelation BPM, Krumhansl-Schmuckler key/mode detection, and deterministic seeding running inside a Web Worker.
- **`src/audio/providers.ts`** — Unified `analyzeAudio()` pipeline:
  - **Level 1 (`DSP`):** Raw FFT acoustics & peak detection.
  - **Level 2 (`ML / MIR`):** Refined valence×arousal quadrant modeling, harmonic/percussive ratio, groove/danceability, and genre/mood tagging (structured for an optional `essentia.js` WASM backend).
  - **Level 3 (`Lore`):** Combines Level 2 with lyric semantic extraction or an optional OpenAI-compatible LLM endpoint (e.g., local Ollama) to name worlds, regions, and landmarks.
- **`src/world/`** — Seeded domain-warped fBm noise, mood palettes, weather selection, timeline-shaped island heightmap, river tracing, landmark placement, and biome prop scattering.
- **`src/render/SoundcraftEngine.ts`** — Performance-focused Three.js renderer:
  - Single terrain `BufferGeometry` with vertex colors & topographic contours
  - `InstancedMesh` props (trees, pines, rocks, crystals)
  - Custom GPU water `ShaderMaterial` driven by live beat uniforms
  - Single `OrthographicCamera` smoothly interpolating between **2D** and **2.5D**
  - Shadows baked once per generated world, DPR capped at 2, zero per-frame GC allocations, full resource disposal on switch, and poster PNG export
