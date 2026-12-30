import { runDSPAnalysis, DSPAnalysisPayload, DSPResult } from './dspCore';

interface WorkerMessage {
  id: number;
  payload: DSPAnalysisPayload;
}

interface WorkerResponse {
  id: number;
  result?: DSPResult;
  error?: string;
}

self.onmessage = (event: MessageEvent<WorkerMessage>) => {
  const { id, payload } = event.data;
  try {
    const result = runDSPAnalysis(payload);
    const response: WorkerResponse = { id, result };
    self.postMessage(response);
  } catch (err) {
    const response: WorkerResponse = {
      id,
      error: err instanceof Error ? err.message : 'DSP Worker failed',
    };
    self.postMessage(response);
  }
};
