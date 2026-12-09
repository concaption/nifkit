"use client";
// Main-thread side of the analysis worker: decode a file, mix down, and get tempo, beats, key and waveform peaks
// without blocking the page. Falls back to running in the page if workers are unavailable.
import { analyzeTrack, toAnalysisRate, type TrackAnalysis } from "./tempo";
import type { AnalyzeIn, AnalyzeOut } from "./analyze.worker";

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, { ok: (r: TrackAnalysis) => void; fail: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker) return worker;
  if (typeof Worker !== "function") return null;
  try {
    worker = new Worker(new URL("./analyze.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<AnalyzeOut>) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.result) w.ok(e.data.result);
      else w.fail(new Error(e.data.error ?? "analysis failed"));
    };
    worker.onerror = () => {
      for (const w of waiting.values()) w.fail(new Error("worker"));
      waiting.clear();
      worker?.terminate();
      worker = null;
    };
  } catch {
    worker = null;
  }
  return worker;
}

/** Analyse mono audio at the analysis rate (the array is transferred: do not use it afterwards). */
export function analyzeMono(x: Float32Array, rate: number, range: { min?: number; max?: number } = {}): Promise<TrackAnalysis> {
  const w = getWorker();
  if (!w) return Promise.resolve(analyzeTrack(x, rate, range));
  const id = ++seq;
  return new Promise((ok, fail) => {
    waiting.set(id, { ok, fail });
    w.postMessage({ id, x, rate, ...range } satisfies AnalyzeIn, [x.buffer]);
  });
}

export class UnreadableAudio extends Error {}

/** Decode any audio (or a video's soundtrack) the browser can read. */
export async function decodeFile(file: Blob, sampleRate = 44100): Promise<AudioBuffer> {
  const data = await file.arrayBuffer();
  const ctx = new OfflineAudioContext(1, 1, sampleRate);
  try {
    return await ctx.decodeAudioData(data);
  } catch {
    throw new UnreadableAudio("decode");
  }
}

/** Decode and analyse a file. Returns the analysis and the decoded buffer (for playback). */
export async function analyzeFile(file: Blob, range: { min?: number; max?: number } = {}): Promise<{ analysis: TrackAnalysis; buffer: AudioBuffer }> {
  const buffer = await decodeFile(file);
  const chans = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const { x, rate } = toAnalysisRate(chans, buffer.sampleRate);
  const analysis = await analyzeMono(x, rate, range);
  return { analysis, buffer };
}
