/// <reference lib="webworker" />
// Segment Anything off the main thread with transformers.js: WebGPU when the browser has it, WebAssembly otherwise.
// The image encoder runs once per photo and its embeddings stay here; each click only runs the small prompt decoder
// and sends back the low-resolution candidate masks as logits (the page scales them to the photo). Weights download
// resumably into OPFS through the same loader as the open language models, so they work offline afterwards.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { TF_URL } from "../../_open-model/models";
import { install } from "../../_open-model/resumable";
import { errKind, markReady } from "../local";
import { SEG_MODELS, variantTag, type SegIn, type SegOut, type Variant } from "./model";

const post = (m: SegOut, tr: Transferable[] = []) => (self as unknown as Worker).postMessage(m, tr);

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

type Loaded = { key: string; sam2: boolean; model: any; processor: any; device: Variant["device"] };
let cur: { key: string; p: Promise<Loaded> } | null = null;
let img: { w: number; h: number; emb: Record<string, any>; rw: number; rh: number; pad: number } | null = null;

function load(id: number, modelId: keyof typeof SEG_MODELS, v: Variant) {
  const m = SEG_MODELS[modelId];
  const key = `${m.repo}|${m.rev}|${variantTag(v)}`;
  progressId = id;
  if (cur?.key === key) return cur.p;
  const prev = cur;
  img = null;
  cur = {
    key,
    p: (async () => {
      if (prev) await prev.p.then((x) => x.model.dispose?.()).catch(() => {});
      const T = await runtime();
      files.clear();
      if (dl.signal.aborted) dl = new AbortController();
      const opts = { revision: m.rev };
      const processor = await T.AutoProcessor.from_pretrained(m.repo, opts);
      const Cls = m.sam2 ? T.Sam2Model : T.SamModel;
      const model = await Cls.from_pretrained(m.repo, { ...opts, device: v.device, dtype: v.dtype });
      post({ id, type: "loading" });
      await markReady(m.repo, m.rev, variantTag(v));
      return { key, sam2: m.sam2, model, processor, device: v.device };
    })(),
  };
  const mine = cur;
  mine.p.catch(() => {
    if (cur === mine) cur = null;
  });
  return mine.p;
}

/** Tensor data as float32 (fp16 models on WebGPU return half floats). */
function f32(t: any): Float32Array {
  if (t.type === "float32") return t.data instanceof Float32Array ? t.data : Float32Array.from(t.data);
  const d = t.data as ArrayLike<number>;
  if (!(d instanceof Uint16Array)) return Float32Array.from(d);
  const out = new Float32Array(d.length);
  for (let i = 0; i < d.length; i++) {
    const h = d[i];
    const s = h & 0x8000 ? -1 : 1;
    const e = (h >> 10) & 0x1f;
    const f = h & 0x3ff;
    out[i] = e === 0 ? s * 2 ** -14 * (f / 1024) : e === 31 ? (f ? NaN : s * Infinity) : s * 2 ** (e - 15) * (1 + f / 1024);
  }
  return out;
}

self.onmessage = async (ev: MessageEvent<SegIn>) => {
  const m = ev.data;
  if (m.type === "pause") {
    dl.abort(new DOMException("paused", "AbortError"));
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
    if (m.type === "encode") {
      const t0 = performance.now();
      img = null;
      const raw = new T.RawImage(new Uint8ClampedArray(m.rgba), m.w, m.h, 4);
      const inputs = await x.processor(raw);
      const emb = await x.model.get_image_embeddings({ pixel_values: inputs.pixel_values });
      const pd = inputs.pixel_values.dims as number[];
      const r = inputs.reshaped_input_sizes?.[0] as number[] | undefined;
      img = { w: m.w, h: m.h, emb, rh: r ? r[0] : pd[2], rw: r ? r[1] : pd[3], pad: pd[3] };
      post({ id: m.id, type: "encoded", ms: Math.round(performance.now() - t0) });
      return;
    }
    if (m.type === "decode") {
      if (!img) throw new Error("no image");
      // Model input coordinates: SAM scales the longest side to 1024 (then pads); SAM 2 stretches to 1024 x 1024.
      const kx = x.sam2 ? img.pad / img.w : img.rw / img.w;
      const ky = x.sam2 ? img.pad / img.h : img.rh / img.h;
      let pts = m.points;
      if (!x.sam2 && !pts.length && m.box) pts = [[(m.box[0] + m.box[2]) / 2, (m.box[1] + m.box[3]) / 2, 1]];
      const feed: Record<string, any> = { ...img.emb };
      if (pts.length) {
        feed.input_points = new T.Tensor("float32", Float32Array.from(pts.flatMap((p) => [p[0] * kx, p[1] * ky])), [1, 1, pts.length, 2]);
        feed.input_labels = new T.Tensor("int64", BigInt64Array.from(pts.map((p) => BigInt(p[2]))), [1, 1, pts.length]);
      }
      if (x.sam2 && m.box) feed.input_boxes = new T.Tensor("float32", Float32Array.from([m.box[0] * kx, m.box[1] * ky, m.box[2] * kx, m.box[3] * ky]), [1, 1, 4]);
      const out = await x.model(feed);
      const dims = out.pred_masks.dims as number[];
      const lh = dims[dims.length - 2],
        lw = dims[dims.length - 1];
      const count = dims[dims.length - 3] ?? 1;
      const logits = f32(out.pred_masks).slice(0, count * lw * lh);
      const scores = Array.from(f32(out.iou_scores)).slice(0, count);
      const vw = x.sam2 ? 1 : img.rw / img.pad;
      const vh = x.sam2 ? 1 : img.rh / img.pad;
      post({ id: m.id, type: "decoded", logits, count, lw, lh, vw, vh, scores }, [logits.buffer]);
    }
  } catch (e) {
    const aborted = dl.signal.aborted;
    post({ id: m.id, type: "error", kind: errKind(e, aborted), message: String((e as Error)?.message ?? e).slice(0, 300) });
  }
};
