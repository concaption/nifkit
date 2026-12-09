/// <reference lib="webworker" />
// Live captions off the main thread. 16 kHz audio arrives in small blocks; Silero VAD (MIT, 2 MB, always on the
// processor) scores every 32 ms frame, the segmenter cuts utterances at pauses, and each utterance is transcribed
// by Moonshine (English, MIT) or Whisper (about 100 languages, Apache-2.0) through transformers.js. While someone
// is still talking, the unfinished utterance is re-read about once a second for an interim caption, but only when
// nothing else is waiting. Model files download once (pinned revisions) and stay in the browser's cache; the audio
// never leaves the device. Same runtime and weights layout as the speech-to-text worker (../_media-2).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { FRAME, RATE, Segmenter, VAD, captionModel, cleanCaption, type CaptionModelId } from "./captions";

const TF_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";

export type CapIn =
  | { type: "load"; model: CaptionModelId; device: "webgpu" | "wasm" }
  | { type: "audio"; data: Float32Array }
  | { type: "language"; language: string | null }
  | { type: "flush" }
  | { type: "reset" };
export type CapOut =
  | { type: "download"; loaded: number; total: number }
  | { type: "ready" }
  | { type: "speech"; on: boolean }
  | { type: "interim"; start: number; text: string }
  | { type: "final"; start: number; end: number; text: string }
  | { type: "error"; kind: "network" | "memory" | "other"; message: string };

const post = (m: CapOut) => (self as unknown as Worker).postMessage(m);

let T: any = null;
let asr: any = null;
let vadModel: any = null;
let vadState: any = null;
let srTensor: any = null;
let modelId: CaptionModelId = "moonshine-base";
let language: string | null = null;
let seg = new Segmenter();
let pending = new Float32Array(0);
let pumping = false;
let jobs: { start: number; end: number; audio: Float32Array }[] = [];
let asrBusy = false;
let lastInterim = 0;
let gen = 0; // bumped on reset, so late results from before are dropped

const files = new Map<string, { loaded: number; total: number }>();
function progress(e: any) {
  if (e.status !== "progress" || !e.total) return;
  files.set(e.file, { loaded: e.loaded, total: e.total });
  let a = 0,
    b = 0;
  for (const v of files.values()) {
    a += v.loaded;
    b += v.total;
  }
  post({ type: "download", loaded: a, total: b });
}

function kindOf(e: unknown): "network" | "memory" | "other" {
  const m = String((e as Error)?.message ?? e);
  if (/out of memory|allocation|device (was )?lost|createBuffer|std::bad_alloc/i.test(m)) return "memory";
  if (/fetch|network|Failed to load|HTTP \d|ERR_/i.test(m)) return "network";
  return "other";
}

async function load(id: CaptionModelId, device: "webgpu" | "wasm") {
  const m = captionModel(id)!;
  T ??= await import(/* webpackIgnore: true */ TF_URL as string);
  T.env.allowLocalModels = false;
  files.clear();
  if (!vadModel) {
    vadModel = await T.AutoModel.from_pretrained(VAD.repo, { revision: VAD.rev, config: { model_type: "custom" }, dtype: "fp32", device: "wasm", progress_callback: progress });
    srTensor = new T.Tensor("int64", BigInt64Array.from([BigInt(RATE)]), []);
  }
  if (asr && modelId === id) return;
  await asr?.dispose?.();
  asr = null;
  asr = await T.pipeline("automatic-speech-recognition", m.repo, {
    revision: m.rev,
    device,
    dtype: device === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : { encoder_model: "q8", decoder_model_merged: "q8" },
    progress_callback: progress,
  });
  modelId = id;
  // Compile shaders now so the first caption is not late.
  await asr(new Float32Array(RATE), m.multilingual ? { language: "en", task: "transcribe" } : {});
}

function resetVad() {
  vadState = new T.Tensor("float32", new Float32Array(2 * 128), [2, 1, 128]);
}

async function speechProb(frame: Float32Array): Promise<number> {
  if (!vadState) resetVad();
  const { output, stateN } = await vadModel({ input: new T.Tensor("float32", frame, [1, frame.length]), sr: srTensor, state: vadState });
  vadState = stateN;
  return output.data[0] as number;
}

async function transcribe(audio: Float32Array): Promise<string> {
  const m = captionModel(modelId)!;
  const opts = m.multilingual ? { task: "transcribe", ...(language ? { language } : {}) } : {};
  const r = await asr(audio, opts);
  return String((Array.isArray(r) ? r[0]?.text : r?.text) ?? "");
}

/** Finished utterances first, in order; an interim read only when none are waiting. */
async function runJobs() {
  if (asrBusy) return;
  asrBusy = true;
  const g = gen;
  try {
    while (jobs.length && g === gen) {
      const j = jobs.shift()!;
      const text = cleanCaption(await transcribe(j.audio), j.end - j.start);
      if (g === gen) post({ type: "final", start: j.start, end: j.end, text });
    }
    const cur = seg.current();
    const now = performance.now();
    if (g === gen && cur && cur.audio.length > RATE * 0.8 && now - lastInterim > 900) {
      lastInterim = now;
      const text = cleanCaption(await transcribe(cur.audio), cur.audio.length / RATE);
      if (g === gen && seg.speaking) post({ type: "interim", start: cur.start, text });
    }
  } catch (e) {
    post({ type: "error", kind: kindOf(e), message: String((e as Error)?.message ?? e).slice(0, 300) });
  } finally {
    asrBusy = false;
  }
  if (jobs.length && g === gen) void runJobs();
}

async function pump() {
  if (pumping || !asr || !vadModel) return;
  pumping = true;
  const g = gen;
  try {
    while (pending.length >= FRAME && g === gen) {
      const frame = pending.slice(0, FRAME);
      pending = pending.subarray(FRAME);
      const was = seg.speaking;
      for (const e of seg.push(frame, await speechProb(frame))) if (e.kind === "end") jobs.push(e);
      if (seg.speaking !== was) post({ type: "speech", on: seg.speaking });
    }
    void runJobs();
  } catch (e) {
    post({ type: "error", kind: kindOf(e), message: String((e as Error)?.message ?? e).slice(0, 300) });
  } finally {
    pumping = false;
  }
}

self.onmessage = async (ev: MessageEvent<CapIn>) => {
  const m = ev.data;
  if (m.type === "load") {
    try {
      await load(m.model, m.device);
      seg = new Segmenter({ maxSpeech: captionModel(m.model)!.maxSec });
      resetVad();
      post({ type: "ready" });
    } catch (e) {
      post({ type: "error", kind: kindOf(e), message: String((e as Error)?.message ?? e).slice(0, 300) });
    }
  } else if (m.type === "language") language = m.language;
  else if (m.type === "audio") {
    const next = new Float32Array(pending.length + m.data.length);
    next.set(pending);
    next.set(m.data, pending.length);
    pending = next;
    void pump();
  } else if (m.type === "flush") {
    // Pause or stop: finish what was said so far.
    const e = seg.flush();
    pending = new Float32Array(0);
    if (vadModel) resetVad();
    post({ type: "speech", on: false });
    if (e && e.kind === "end") {
      jobs.push(e);
      void runJobs();
    }
  } else if (m.type === "reset") {
    gen++;
    jobs = [];
    pending = new Float32Array(0);
    seg = new Segmenter({ maxSpeech: captionModel(modelId)?.maxSec ?? 15 });
    if (vadModel) resetVad();
  }
};
