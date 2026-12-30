export interface EssentiaRequest {
  id: number;
  samples: Float32Array;
  sampleRate: number;
}

export interface EssentiaFeatures {
  bpm?: number;
  bpmConfidence?: number;
  key?: string;
  mode?: 'major' | 'minor';
  keyStrength?: number;
  danceability?: number;
  dynamicComplexity?: number;
  energy?: number;
  fallback: boolean;
}

interface EssentiaResponse {
  id: number;
  features: EssentiaFeatures;
}

type EssentiaInstance = {
  arrayToVector: (arr: Float32Array) => unknown;
  RhythmExtractor2013: (sig: unknown) => { bpm: number; confidence: number };
  KeyExtractor: (sig: unknown) => { key: string; scale: 'major' | 'minor'; strength: number };
  Danceability: (sig: unknown) => { danceability: number };
  DynamicComplexity: (sig: unknown) => { dynamicComplexity: number };
  Energy: (sig: unknown) => { energy: number };
};

let essentiaPromise: Promise<EssentiaInstance | null> | null = null;

async function getEssentia(): Promise<EssentiaInstance | null> {
  if (!essentiaPromise) {
    essentiaPromise = (async () => {
      try {
        const [{ default: Essentia }, { EssentiaWASM }] = await Promise.all([
          import('essentia.js/dist/essentia.js-core.es.min.js'),
          import('essentia.js/dist/essentia-wasm.es.js'),
        ]);
        const wasmModule =
          typeof EssentiaWASM === 'function' ? await (EssentiaWASM as () => Promise<unknown>)() : EssentiaWASM;
        return new Essentia(wasmModule) as unknown as EssentiaInstance;
      } catch {
        return null;
      }
    })();
  }
  return essentiaPromise;
}

self.onmessage = async (event: MessageEvent<EssentiaRequest>) => {
  const { id, samples } = event.data;
  try {
    const essentia = await getEssentia();
    if (!essentia) {
      self.postMessage({ id, features: { fallback: true } } satisfies EssentiaResponse);
      return;
    }

    const vector = essentia.arrayToVector(samples);
    const features: EssentiaFeatures = { fallback: false };

    try {
      const rhythm = essentia.RhythmExtractor2013(vector);
      if (Number.isFinite(rhythm.bpm) && rhythm.bpm > 40 && rhythm.bpm < 240) {
        features.bpm = Math.round(rhythm.bpm);
        features.bpmConfidence = Math.max(0, Math.min(1, rhythm.confidence / 5));
      }
    } catch {
      // skip if extractor fails on short clip
    }

    try {
      const keyData = essentia.KeyExtractor(vector);
      if (keyData.key && (keyData.scale === 'major' || keyData.scale === 'minor')) {
        features.key = `${keyData.key} ${keyData.scale === 'major' ? 'Major' : 'Minor'}`;
        features.mode = keyData.scale;
        features.keyStrength = Math.max(0, Math.min(1, keyData.strength));
      }
    } catch {
      // skip
    }

    try {
      const dance = essentia.Danceability(vector);
      if (Number.isFinite(dance.danceability)) {
        features.danceability = Math.max(0, Math.min(1, dance.danceability / 2.2));
      }
    } catch {
      // skip
    }

    try {
      const dyn = essentia.DynamicComplexity(vector);
      if (Number.isFinite(dyn.dynamicComplexity)) {
        features.dynamicComplexity = Math.max(0, Math.min(1, dyn.dynamicComplexity / 14));
      }
    } catch {
      // skip
    }

    try {
      const en = essentia.Energy(vector);
      if (Number.isFinite(en.energy)) {
        features.energy = en.energy;
      }
    } catch {
      // skip
    }

    self.postMessage({ id, features } satisfies EssentiaResponse);
  } catch {
    self.postMessage({ id, features: { fallback: true } } satisfies EssentiaResponse);
  }
};
