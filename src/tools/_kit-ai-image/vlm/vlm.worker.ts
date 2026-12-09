/// <reference lib="webworker" />
// Chat about images with a small open vision-language model (SmolVLM) off the main thread: transformers.js on
// WebGPU, or WebAssembly on the CPU. The whole conversation is replayed for each answer (the model is small and the
// chats are short); decoded images are kept here by id so they are not read again every turn. Streamed text goes
// back at most every 60 ms. Weights download resumably into OPFS and then work offline.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { TF_URL } from "../../_open-model/models";
import { install } from "../../_open-model/resumable";
import { errKind, markReady } from "../local";
import { VLM_MODELS, type VlmId, type VlmIn, type VlmOut, type VlmVariant } from "./model";

const post = (m: VlmOut) => (self as unknown as Worker).postMessage(m);

let T: any = null;
let dl = new AbortController();
let progressId = 0;
const files = new Map<string, { loaded: number; total: number }>();
let lastProgress = 0;
function onProgress(file: string, loaded: number, total: number) {
  files.set(file, { loaded, total });
  let a = 0,
    b = 0;
  for (const v of files.values()) {
    a += v.loaded;
    b += v.total;
  }
  const now = performance.now();
  if (now - lastProgress > 150 || a === b) {
    lastProgress = now;
    post({ id: progressId, type: "download", loaded: a, total: b });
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

type Loaded = { processor: any; model: any; device: VlmVariant["device"]; context: number };
let cur: { key: string; p: Promise<Loaded> } | null = null;
const images = new Map<string, any>();
let stopper: any = null;

function load(id: number, modelId: VlmId, v: VlmVariant) {
  const m = VLM_MODELS[modelId];
  const key = `${m.repo}|${m.rev}|${v.tag}`;
  progressId = id;
  if (cur?.key === key) return cur.p;
  const prev = cur;
  cur = {
    key,
    p: (async () => {
      if (prev) await prev.p.then((x) => x.model.dispose?.()).catch(() => {});
      const T = await runtime();
      files.clear();
      if (dl.signal.aborted) dl = new AbortController();
      const opts = { revision: m.rev };
      const processor = await T.AutoProcessor.from_pretrained(m.repo, opts);
      const model = await T.AutoModelForVision2Seq.from_pretrained(m.repo, { ...opts, device: v.device, dtype: v.dtype });
      post({ id, type: "loading" });
      await markReady(m.repo, m.rev, v.tag);
      return { processor, model, device: v.device, context: m.context };
    })(),
  };
  const mine = cur;
  mine.p.catch(() => {
    if (cur === mine) cur = null;
  });
  return mine.p;
}

let lastText = 0;
self.onmessage = async (ev: MessageEvent<VlmIn>) => {
  const m = ev.data;
  if (m.type === "stop") return stopper?.interrupt();
  if (m.type === "pause") {
    dl.abort(new DOMException("paused", "AbortError"));
    return;
  }
  if (m.type === "forget") {
    for (const i of m.images) images.delete(i);
    return;
  }
  try {
    if (m.type === "load") {
      if (dl.signal.aborted) dl = new AbortController();
      const x = await load(m.id, m.model, m.variant);
      post({ id: m.id, type: "ready", device: x.device });
      return;
    }
    if (!cur) throw new Error("model not loaded");
    const x = await cur.p;
    const t0 = performance.now();
    for (const im of m.images) if (!images.has(im.id)) images.set(im.id, await T.RawImage.fromBlob(im.blob));
    const order: any[] = [];
    const messages = m.turns.map((t) => {
      for (const i of t.images) order.push(images.get(i));
      return {
        role: t.role,
        content: [...t.images.map(() => ({ type: "image" })), { type: "text", text: t.text }],
      };
    });
    if (order.some((i) => !i)) throw new Error("missing image");
    const prompt = x.processor.apply_chat_template(messages, { add_generation_prompt: true });
    const inputs = await x.processor(prompt, order.length ? order : null, { do_image_splitting: m.detail });
    const n = inputs.input_ids.dims.at(-1) as number;
    if (n + 64 > x.context) return post({ id: m.id, type: "error", kind: "tooLong", message: String(n) });
    let text = "";
    let tokens = 0;
    const streamer = new T.TextStreamer(x.processor.tokenizer, {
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
      token_callback_function: () => {
        tokens++;
      },
    });
    stopper = new T.InterruptableStoppingCriteria();
    await x.model.generate({
      ...inputs,
      max_new_tokens: Math.min(m.maxNew, x.context - n),
      do_sample: false,
      repetition_penalty: 1.1,
      streamer,
      stopping_criteria: stopper,
    });
    stopper = null;
    post({ id: m.id, type: "done", text: text.trim(), tokens, ms: Math.round(performance.now() - t0) });
  } catch (e) {
    stopper = null;
    post({ id: m.id, type: "error", kind: errKind(e, dl.signal.aborted), message: String((e as Error)?.message ?? e).slice(0, 300) });
  }
};
