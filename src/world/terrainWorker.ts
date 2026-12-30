import { WorldSpec } from '../types/worldSpec';
import { buildWorldFromSpec, BuiltWorld } from './buildWorld';

interface TerrainRequest {
  id: number;
  spec: WorldSpec;
  resolution: number;
}

interface TerrainResponse {
  id: number;
  world?: BuiltWorld;
  error?: string;
}

self.onmessage = (event: MessageEvent<TerrainRequest>) => {
  const { id, spec, resolution } = event.data;
  try {
    const world = buildWorldFromSpec(spec, resolution);
    const response: TerrainResponse = { id, world };
    self.postMessage(response);
  } catch (err) {
    self.postMessage({
      id,
      error: err instanceof Error ? err.message : 'Terrain worker failed',
    } satisfies TerrainResponse);
  }
};
