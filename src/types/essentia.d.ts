declare module 'essentia.js/dist/essentia.js-core.es.min.js' {
  export default class Essentia {
    constructor(wasmModule: unknown);
    arrayToVector(arr: Float32Array | number[]): unknown;
    RhythmExtractor2013(signal: unknown): {
      bpm: number;
      confidence: number;
      ticks: unknown;
      estimates: unknown;
      bpmIntervals: unknown;
    };
    KeyExtractor(signal: unknown): {
      key: string;
      scale: 'major' | 'minor';
      strength: number;
    };
    Danceability(signal: unknown): {
      danceability: number;
      dfa: unknown;
    };
    DynamicComplexity(signal: unknown): {
      dynamicComplexity: number;
      loudness: number;
    };
    Energy(signal: unknown): {
      energy: number;
    };
  }
}

declare module 'essentia.js/dist/essentia-wasm.es.js' {
  export const EssentiaWASM: unknown;
}
