/// <reference lib="webworker" />
// Off-main-thread music analysis for the audio kit (tempo, beats, key, waveform peaks). Input is mono audio already
// mixed down to about 11 kHz on the main thread, so the transfer stays small.
import { analyzeTrack, type TrackAnalysis } from "./tempo";

export type AnalyzeIn = { id: number; x: Float32Array; rate: number; min?: number; max?: number };
export type AnalyzeOut = { id: number; result?: TrackAnalysis; error?: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
ctx.onmessage = (e: MessageEvent<AnalyzeIn>) => {
  const { id, x, rate, min, max } = e.data;
  try {
    const result = analyzeTrack(x, rate, { min, max });
    ctx.postMessage({ id, result } satisfies AnalyzeOut, [result.peaks.buffer]);
  } catch (err) {
    ctx.postMessage({ id, error: String(err) } satisfies AnalyzeOut);
  }
};
