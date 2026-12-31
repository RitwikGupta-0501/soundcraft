# Soundcraft

> *“In the oldest creation myths, the world was not built with hands—it was sung into existence.”*

**Soundcraft** turns any song into an interactive, cutaway 3D diorama world — directly in the browser.

**Live demo:** https://soundcraft-6cq.pages.dev  
**Built by:** [Ritwik Gupta](https://ritwikgupta.pages.dev)

---

## Features

- **3-Act Nocturnal Cinema Experience**
  - **Act I:** Cinematic creation-myth prologue, live song search with album art (`iTunes Search API`), and local full-audio upload (`MP3`, `WAV`, `OGG`, `M4A`, `AAC`, `FLAC`, `WebM`).
  - **Act II:** Seamless sequenced transition and minimal editorial loading state while analyzing audio, fetching lyrics, and directing the world.
  - **Act III:** Full-bleed interactive Three.js diorama with orbit/zoom/pan controls, `2D` / `3D` view toggle, minimal player bar, and **Polaroid PNG export** from your current camera angle.
- **Audio DSP + Perceptual Constellation Seed**
  - Web Worker audio analysis (`bpm`, beats, key/mode, loudness curve, spectral brightness/flatness/percussiveness, valence/arousal).
  - Compact Shazam-style spectrogram peak-pair fingerprint seed for encoding/volume-resilient world geometry.
- **Hybrid Minecraft Multi-Noise + `WorldSpec` Terrain**
  - Domain-warped `continentalness`, `erosion`, and `peaks & valleys` splines shaped by musical energy, ruggedness, and biome.
  - OKLCH song-reactive palettes across terrain, water, decor, cutaway geological strata walls, and subtle mood lighting.
- **Grounded Multi-Provider AI Direction (Optional BYOK or Worker Proxy)**
  - Supports **Google Gemini** (via Cloudflare Worker proxy or BYOK), **OpenAI**, and **OpenRouter** (Claude, Llama, DeepSeek, Mistral, etc.).
  - Zero owner API keys bundled into the frontend.

---

## Local Development

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env.local` if you want to point to your own Worker proxy:

```env
VITE_GEMINI_PROXY_URL=https://songscape-backend.<your-subdomain>.workers.dev/api/direct
```

For production builds:

```bash
npm run build
```

---

## Cloudflare Worker Proxy (`worker/`)

Keeps Gemini API keys strictly server-side with CORS allowlisting (`https://*.pages.dev`), payload size capping, per-IP rate limiting, and failover routing across backup keys:

```bash
cd worker
npx wrangler login
npx wrangler secret put GEMINI_API_KEYS   # comma-separated keys
npx wrangler deploy --name songscape-backend
```

---

## Privacy & Attribution

- **Song search & 30s previews:** Apple iTunes Search API.
- **Lyrics:** [LRCLIB](https://lrclib.net).
- **Local audio files:** Decoded strictly in your browser via Web Audio API and never uploaded to any server.
- **BYOK keys:** Stored locally in `localStorage` and sent directly from your browser to the chosen provider.

## License

[MIT](./LICENSE) © Ritwik Gupta
