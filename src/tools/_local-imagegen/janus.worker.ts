/// <reference lib="webworker" />
// Janus-Pro 1B (DeepSeek; MIT code, DeepSeek model licence) through transformers.js (Apache-2.0): text in,
// 576 image tokens sampled one by one, then decoded to a 384 x 384 picture. Weights come from the shared
// resumable OPFS downloader, pinned to one revision. The page terminates this worker after each batch so the
// GPU memory is released (see stage.worker.ts).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { TF_URL } from "../_open-model/models";
import { install } from "../_open-model/resumable";
import { JANUS, JANUS_REV } from "./models";

export type JanusIn = { type: "load" } | { type: "generate"; prompts: string[] } | { type: "abort" };
export type JanusOut =
  | { type: "progress"; loaded: number; total: number; bps: number }
  | { type: "loading" }
  | { type: "ready" }
  | { type: "token"; image: number; done: number; total: number }
  | { type: "image"; image: number; rgba: Uint8ClampedArray; w: number; h: number }
  | { type: "finished" }
  | { type: "error"; kind: "network" | "memory" | "space" | "gpu" | "aborted" | "other"; message: string };

const post = (m: JanusOut, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);
let dl = new AbortController();
let loaded: Promise<{ processor: any; model: any; T: any }> | null = null;
const files = new Map<string, { l: number; t: number }>();
let last = 0;

function onProgress(file: string, l: number, t: number) {
  files.set(file, { l, t });
  const now = performance.now();
  if (now - last < 200) return;
  last = now;
  let a = 0,
    b = 0;
  for (const v of files.values()) {
    a += v.l;
    b += v.t;
  }
  post({ type: "progress", loaded: a, total: b, bps: 0 });
}

function load() {
  if (!loaded)
    loaded = (async () => {
      const T = await import(/* webpackIgnore: true */ TF_URL as string);
      T.env.allowLocalModels = false;
      install(T, () => dl.signal, onProgress);
      const opts = { revision: JANUS_REV };
      const processor = await T.AutoProcessor.from_pretrained(JANUS, opts);
      post({ type: "loading" });
      const model = await T.MultiModalityCausalLM.from_pretrained(JANUS, {
        ...opts,
        device: "webgpu",
        dtype: { prepare_inputs_embeds: "q4f16", language_model: "q4f16", lm_head: "q4f16", gen_head: "q4f16", gen_img_embeds: "q4f16", image_decode: "fp16" },
      });
      return { processor, model, T };
    })();
  loaded.catch(() => (loaded = null));
  return loaded;
}

function kindOf(e: any): Extract<JanusOut, { type: "error" }>["kind"] {
  if (e?.name === "AbortError") return "aborted";
  const m = String(e?.message ?? e);
  if (/quota/i.test(m)) return "space";
  if (/memory|allocation|RangeError|OOM/i.test(m)) return "memory";
  if (/webgpu|device (was )?lost|GPUDevice|shader/i.test(m)) return "gpu";
  if (/fetch|network|HTTP|Failed to/i.test(m)) return "network";
  return "other";
}

self.onmessage = async (ev: MessageEvent<JanusIn>) => {
  const m = ev.data;
  try {
    if (m.type === "abort") {
      dl.abort();
      dl = new AbortController();
    } else if (m.type === "load") {
      await load();
      post({ type: "ready" });
    } else if (m.type === "generate") {
      const { processor, model, T } = await load();
      post({ type: "ready" });
      for (let i = 0; i < m.prompts.length; i++) {
        const inputs = await processor([{ role: "<|User|>", content: m.prompts[i] }], { chat_template: "text_to_image" });
        const total: number = processor.num_image_tokens;
        let done = 0;
        let tick = 0;
        const streamer = new (class extends T.BaseStreamer {
          put() {
            done++;
            const now = performance.now();
            if (now - tick > 120 || done >= total) {
              tick = now;
              post({ type: "token", image: i, done: Math.min(done, total), total });
            }
          }
          end() {}
        })();
        const out = await model.generate_images({ ...inputs, min_new_tokens: total, max_new_tokens: total, do_sample: true, streamer });
        const img = out[0].rgba();
        const rgba = new Uint8ClampedArray(img.data);
        post({ type: "image", image: i, rgba, w: img.width, h: img.height }, [rgba.buffer]);
      }
      post({ type: "finished" });
    }
  } catch (e: any) {
    post({ type: "error", kind: kindOf(e), message: String(e?.message ?? e) });
  }
};
