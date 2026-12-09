/// <reference lib="webworker" />
// Runs one open language model off the main thread with transformers.js: WebGPU when the browser has it,
// WebAssembly on the CPU otherwise. The page never blocks: downloads, loading, shader warm-up and generation all
// happen here, and streamed text is sent at most every 60 ms. One model is kept in memory at a time.
// Weights download resumably into OPFS (resumable.ts), so a pause, a dropped connection or a closed tab continues
// later instead of starting over. Nothing leaves the device apart from those one-time downloads.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { ROOT, TF_URL } from "./models";
import { install } from "./resumable";

export type Msg = { role: "system" | "user" | "assistant"; content: string };
export type Target = { repo: string; rev: string; device: "webgpu" | "wasm"; dtype: "q4f16" | "q4" };
export type LlmIn =
  | ({ type: "load"; id: number } & Target)
  | ({ type: "generate"; id: number; messages: Msg[]; maxNew: number; context: number; temperature: number; noThink: boolean } & Target)
  | { type: "stop" }
  | { type: "pause" }
  | { type: "unload" };
export type LlmOut =
  | { id: number; type: "download"; loaded: number; total: number; bps: number }
  | { id: number; type: "loading"; step: "memory" | "warmup" }
  | { id: number; type: "ready" }
  | { id: number; type: "text"; text: string }
  | { id: number; type: "done"; text: string }
  | { id: number; type: "error"; kind: "tooLong" | "memory" | "network" | "paused" | "space" | "other"; message: string };

const post = (m: LlmOut) => (self as unknown as Worker).postMessage(m);

let T: any = null;
let cur: { key: string; p: Promise<{ tok: any; model: any }> } | null = null;
let stopper: any = null;
let dl = new AbortController();
let progressId = 0;
const files = new Map<string, { loaded: number; total: number }>();
let speed = { t: 0, bytes: 0, bps: 0, last: 0 };

function onProgress(file: string, loaded: number, total: number) {
  files.set(file, { loaded, total });
  let a = 0,
    b = 0;
  for (const v of files.values()) {
    a += v.loaded;
    b += v.total;
  }
  const now = performance.now();
  if (!speed.t) speed = { t: now, bytes: a, bps: 0, last: 0 };
  else if (now - speed.t > 1000) {
    const bps = ((a - speed.bytes) * 1000) / (now - speed.t);
    speed = { t: now, bytes: a, bps: speed.bps ? speed.bps * 0.6 + bps * 0.4 : bps, last: speed.last };
  }
  if (now - speed.last > 200 || a === b) {
    speed.last = now;
    post({ id: progressId, type: "download", loaded: a, total: b, bps: speed.bps });
  }
}

async function runtime() {
  if (!T) {
    T = await import(/* webpackIgnore: true */ TF_URL as string);
    T.env.allowLocalModels = false;
    install(T, () => dl.signal, onProgress);
  }
  return T;
}

function load(id: number, t: Target) {
  const key = `${t.repo}|${t.rev}|${t.device}|${t.dtype}`;
  progressId = id;
  if (cur?.key === key) return cur.p;
  const prev = cur;
  cur = {
    key,
    p: (async () => {
      if (prev) await prev.p.then((m) => m.model.dispose?.()).catch(() => {});
      const T = await runtime();
      files.clear();
      speed = { t: 0, bytes: 0, bps: 0, last: 0 };
      if (dl.signal.aborted) dl = new AbortController();
      const opts = { revision: t.rev };
      const tok = await T.AutoTokenizer.from_pretrained(t.repo, opts);
      const model = await T.AutoModelForCausalLM.from_pretrained(t.repo, { ...opts, device: t.device, dtype: t.dtype });
      post({ id, type: "loading", step: "warmup" });
      // Compile the GPU shaders now, so the first real answer starts at full speed.
      const w = tok.apply_chat_template([{ role: "user", content: "Hi" }], { add_generation_prompt: true, return_dict: true });
      await model.generate({ ...w, max_new_tokens: 1, do_sample: false });
      // Mark the model as fully downloaded for this device type (read by the page to skip the download button).
      const root = await navigator.storage.getDirectory();
      const dir = await (await root.getDirectoryHandle(ROOT, { create: true })).getDirectoryHandle(t.repo.replace(/[^\w.-]+/g, "__"), { create: true });
      const h = await (await dir.getFileHandle(`ready-${t.rev.slice(0, 12)}-${t.dtype}`, { create: true })).createSyncAccessHandle();
      h.close();
      return { tok, model };
    })(),
  };
  const mine = cur;
  mine.p.catch(() => {
    if (cur === mine) cur = null;
  });
  return mine.p;
}

function errKind(e: unknown): Extract<LlmOut, { type: "error" }>["kind"] {
  const m = String((e as Error)?.message ?? e);
  if (dl.signal.aborted && /abort/i.test(m + String((e as Error)?.name))) return "paused";
  if (/QuotaExceeded|quota|no space/i.test(m + String((e as Error)?.name))) return "space";
  if (/out of memory|allocation|Array buffer|OOM|device (was )?lost|createBuffer|std::bad_alloc/i.test(m)) return "memory";
  if (/fetch|network|Failed to load|HTTP \d|ERR_/i.test(m)) return "network";
  return "other";
}

let lastText = 0;
self.onmessage = async (ev: MessageEvent<LlmIn>) => {
  const m = ev.data;
  if (m.type === "stop") return stopper?.interrupt();
  if (m.type === "pause") {
    dl.abort(new DOMException("paused", "AbortError"));
    return;
  }
  if (m.type === "unload") {
    const c = cur;
    cur = null;
    await c?.p.then((x) => x.model.dispose?.()).catch(() => {});
    return;
  }
  try {
    if (dl.signal.aborted) dl = new AbortController();
    const { tok, model } = await load(m.id, m);
    post({ id: m.id, type: "ready" });
    if (m.type === "load") return;
    const inputs = tok.apply_chat_template(m.messages, { add_generation_prompt: true, return_dict: true, ...(m.noThink ? { enable_thinking: false } : {}) });
    const n = inputs.input_ids.dims.at(-1) as number;
    if (n + Math.min(m.maxNew, 256) > m.context) return post({ id: m.id, type: "error", kind: "tooLong", message: String(n) });
    let text = "";
    const streamer = new T.TextStreamer(tok, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function: (s: string) => {
        text += s;
        const now = performance.now();
        if (now - lastText > 60) {
          lastText = now;
          post({ id: m.id, type: "text", text });
        }
      },
    });
    stopper = new T.InterruptableStoppingCriteria();
    const sample = m.temperature > 0.05;
    await model.generate({
      ...inputs,
      max_new_tokens: Math.min(m.maxNew, m.context - n),
      do_sample: sample,
      ...(sample ? { temperature: m.temperature, top_p: 0.9 } : {}),
      repetition_penalty: 1.05,
      streamer,
      stopping_criteria: stopper,
    });
    stopper = null;
    post({ id: m.id, type: "done", text });
  } catch (e) {
    stopper = null;
    post({ id: m.id, type: "error", kind: errKind(e), message: String((e as Error)?.message ?? e).slice(0, 300) });
  }
};
