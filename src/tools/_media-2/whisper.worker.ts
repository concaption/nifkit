/// <reference lib="webworker" />
// Speech recognition off the main thread: OpenAI Whisper (tiny or base, MIT) through transformers.js and ONNX
// Runtime Web, loaded from jsDelivr the first time (about 0.9 MB of script plus a 21.6 MB runtime). Model weights
// come from Hugging Face and are cached by the browser. WebGPU when available, WebAssembly otherwise.
// The audio is cut into windows of up to 30 seconds at quiet moments, so long recordings work and partial
// results stream back. Nothing leaves the device apart from those downloads.
/* eslint-disable @typescript-eslint/no-explicit-any */

const TF_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
const RATE = 16000;

export type Segment = { start: number; end: number; text: string };
export type WhisperIn =
  | { type: "run"; id: number; model: string; device: "webgpu" | "wasm"; audio: Float32Array; language: string; task: "transcribe" | "translate" }
  | { type: "cancel"; id: number };
export type WhisperOut =
  | { id: number; type: "download"; value: number }
  | { id: number; type: "progress"; value: number; segments: Segment[] }
  | { id: number; type: "done"; segments: Segment[] }
  | { id: number; type: "error"; message: string };

const post = (m: WhisperOut) => (self as unknown as Worker).postMessage(m);
let cancelled = -1;
const cache = new Map<string, Promise<any>>();

function load(id: number, model: string, device: "webgpu" | "wasm") {
  const key = `${model}|${device}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const T: any = await import(/* webpackIgnore: true */ TF_URL as string);
      const files = new Map<string, { loaded: number; total: number }>();
      return T.pipeline("automatic-speech-recognition", model, {
        device,
        dtype: device === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : { encoder_model: "q8", decoder_model_merged: "q8" },
        progress_callback: (e: any) => {
          if (e.status === "progress" && e.total) {
            files.set(e.file, { loaded: e.loaded, total: e.total });
            let a = 0,
              b = 0;
            for (const v of files.values()) {
              a += v.loaded;
              b += v.total;
            }
            post({ id, type: "download", value: b ? a / b : 0 });
          }
        },
      });
    })();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

/** Window boundaries (in samples): up to 30 s each, cut at the quietest 100 ms between 20 s and 29.5 s. */
function windows(x: Float32Array): [number, number][] {
  const out: [number, number][] = [];
  const hop = RATE / 10;
  let s = 0;
  while (s < x.length) {
    if (x.length - s <= RATE * 30) {
      out.push([s, x.length]);
      break;
    }
    let best = s + RATE * 29.5,
      min = Infinity;
    for (let a = s + RATE * 20; a + hop <= s + RATE * 29.5; a += hop) {
      let e = 0;
      for (let i = a; i < a + hop; i++) e += x[i] * x[i];
      if (e < min) {
        min = e;
        best = a + hop / 2;
      }
    }
    best = Math.round(best);
    out.push([s, best]);
    s = best;
  }
  return out;
}

self.onmessage = async (e: MessageEvent<WhisperIn>) => {
  const m = e.data;
  if (m.type === "cancel") {
    cancelled = m.id;
    return;
  }
  const { id } = m;
  try {
    const asr = await load(id, m.model, m.device);
    const segs: Segment[] = [];
    const wins = windows(m.audio);
    post({ id, type: "progress", value: 0, segments: [] });
    for (const [a, b] of wins) {
      if (cancelled === id) break;
      const off = a / RATE,
        end = b / RATE;
      // Skip windows that are digital silence: Whisper tends to invent text for them.
      let pk = 0;
      for (let i = a; i < b; i++) pk = Math.max(pk, Math.abs(m.audio[i]));
      if (pk > 0.003) {
        const r = await asr(m.audio.subarray(a, b), { language: m.language, task: m.task, return_timestamps: true });
        for (const c of r.chunks ?? [{ timestamp: [0, end - off], text: r.text }]) {
          const text = String(c.text ?? "").trim();
          if (!text) continue;
          const s0 = off + (c.timestamp?.[0] ?? 0);
          const s1 = Math.min(end, off + (c.timestamp?.[1] ?? end - off));
          segs.push({ start: s0, end: Math.max(s0 + 0.2, s1), text });
        }
      }
      post({ id, type: "progress", value: end / (m.audio.length / RATE), segments: segs.slice() });
    }
    post({ id, type: "done", segments: segs });
  } catch (err) {
    post({ id, type: "error", message: String((err as Error)?.message ?? err) });
  }
};
