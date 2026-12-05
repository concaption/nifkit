/// <reference lib="webworker" />
// Image upscaling off the main thread.
//  - "lanczos": Lanczos-3 resampling (premultiplied alpha) plus an optional light unsharp mask. Instant-ish, no download.
//  - "ai": Swin2SR super-resolution (x2 classical / x4 real-world, trained with BSRGAN degradations) through
//    transformers.js + ONNX Runtime Web, both loaded from jsDelivr / Hugging Face the first time. Runs on small
//    overlapping tiles so memory stays flat and progress is visible.
/* eslint-disable @typescript-eslint/no-explicit-any */

const TF_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";

export type UpscaleIn = {
  id: number;
  mode: "lanczos" | "ai";
  scale: 2 | 4;
  model: string;
  device: "webgpu" | "wasm";
  w: number;
  h: number;
  rgba: ArrayBuffer;
  sharpen: number; // 0..1, lanczos only
};
export type UpscaleOut =
  | { id: number; type: "progress"; phase: "download" | "run"; value: number }
  | { id: number; type: "done"; w: number; h: number; rgba: ArrayBuffer }
  | { id: number; type: "error"; message: string };

const post = (m: UpscaleOut, transfer?: Transferable[]) => (self as unknown as Worker).postMessage(m, transfer ?? []);

/* ---------- Lanczos ---------- */

function lanczos(x: number, a = 3) {
  if (x === 0) return 1;
  if (x <= -a || x >= a) return 0;
  const px = Math.PI * x;
  return (a * Math.sin(px) * Math.sin(px / a)) / (px * px);
}

/** Per output index: first source index and normalised weights. */
function weights(src: number, dst: number) {
  const scale = dst / src;
  const support = 3 * Math.max(1, 1 / scale);
  const out: { start: number; w: Float32Array }[] = [];
  for (let i = 0; i < dst; i++) {
    const center = (i + 0.5) / scale - 0.5;
    const start = Math.max(0, Math.floor(center - support + 1));
    const end = Math.min(src - 1, Math.ceil(center + support - 1));
    const w = new Float32Array(end - start + 1);
    let sum = 0;
    for (let j = start; j <= end; j++) {
      const v = lanczos((j - center) * Math.min(1, scale));
      w[j - start] = v;
      sum += v;
    }
    for (let k = 0; k < w.length; k++) w[k] /= sum || 1;
    out.push({ start, w });
  }
  return out;
}

function resizeLanczos(src: Uint8ClampedArray, w: number, h: number, W: number, H: number, onProgress: (f: number) => void) {
  // Premultiply so transparent pixels do not bleed their colour into edges.
  const pm = new Float32Array(w * h * 4);
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3] / 255;
    pm[i] = src[i] * a;
    pm[i + 1] = src[i + 1] * a;
    pm[i + 2] = src[i + 2] * a;
    pm[i + 3] = src[i + 3];
  }
  const wx = weights(w, W);
  const tmp = new Float32Array(W * h * 4);
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < W; x++) {
      const { start, w: ws } = wx[x];
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let k = 0; k < ws.length; k++) {
        const o = row + (start + k) * 4;
        const f = ws[k];
        r += pm[o] * f;
        g += pm[o + 1] * f;
        b += pm[o + 2] * f;
        a += pm[o + 3] * f;
      }
      const o = (y * W + x) * 4;
      tmp[o] = r;
      tmp[o + 1] = g;
      tmp[o + 2] = b;
      tmp[o + 3] = a;
    }
    if (y % 64 === 0) onProgress(0.5 * (y / h));
  }
  const wy = weights(h, H);
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const { start, w: ws } = wy[y];
    for (let x = 0; x < W; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let k = 0; k < ws.length; k++) {
        const o = ((start + k) * W + x) * 4;
        const f = ws[k];
        r += tmp[o] * f;
        g += tmp[o + 1] * f;
        b += tmp[o + 2] * f;
        a += tmp[o + 3] * f;
      }
      const o = (y * W + x) * 4;
      const al = a > 0 ? 255 / a : 0;
      out[o] = r * al;
      out[o + 1] = g * al;
      out[o + 2] = b * al;
      out[o + 3] = a;
    }
    if (y % 64 === 0) onProgress(0.5 + 0.45 * (y / H));
  }
  return out;
}

/** 3x3 unsharp mask on RGB, in place. */
function unsharp(d: Uint8ClampedArray, w: number, h: number, amount: number) {
  if (amount <= 0) return;
  const src = new Uint8ClampedArray(d);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += src[o + (dy * w + dx) * 4 + c];
        const v = src[o + c];
        d[o + c] = v + amount * (v - s / 9);
      }
    }
}

/* ---------- Swin2SR via transformers.js ---------- */

let tf: Promise<any> | null = null;
const pipes = new Map<string, Promise<any>>();

function loadPipe(model: string, device: "webgpu" | "wasm", onDownload: (f: number) => void) {
  const key = `${model}|${device}`;
  if (!pipes.has(key)) {
    const p = (async () => {
      tf ??= import(/* webpackIgnore: true */ TF_URL as string);
      const T = await tf;
      T.env.allowLocalModels = false;
      const files = new Map<string, { loaded: number; total: number }>();
      return T.pipeline("image-to-image", model, {
        device,
        dtype: device === "webgpu" ? "fp32" : "q8",
        progress_callback: (e: any) => {
          if (e.status === "progress" && e.total) {
            files.set(e.file, { loaded: e.loaded, total: e.total });
            let a = 0,
              b = 0;
            for (const v of files.values()) {
              a += v.loaded;
              b += v.total;
            }
            onDownload(b ? a / b : 0);
          }
        },
      });
    })();
    p.catch(() => pipes.delete(key));
    pipes.set(key, p);
  }
  return pipes.get(key)!;
}

async function upscaleAi(msg: UpscaleIn, onProgress: (phase: "download" | "run", f: number) => void) {
  const { w, h, scale } = msg;
  const src = new Uint8ClampedArray(msg.rgba);
  const pipe = await loadPipe(msg.model, msg.device, (f) => onProgress("download", f));
  const T = await tf!;
  const W = w * scale,
    H = h * scale;
  const out = new Uint8ClampedArray(W * H * 4);
  // Tiles of TILE px with PAD px of context on each side (cropped away after the model) to hide seams.
  const TILE = msg.device === "webgpu" ? 192 : 128;
  const PAD = 12;
  const tilesX = Math.ceil(w / TILE),
    tilesY = Math.ceil(h / TILE);
  const total = tilesX * tilesY;
  let done = 0;
  onProgress("run", 0);
  for (let ty = 0; ty < tilesY; ty++)
    for (let tx = 0; tx < tilesX; tx++) {
      const x0 = tx * TILE,
        y0 = ty * TILE;
      const x1 = Math.min(w, x0 + TILE),
        y1 = Math.min(h, y0 + TILE);
      const ex0 = Math.max(0, x0 - PAD),
        ey0 = Math.max(0, y0 - PAD);
      const ex1 = Math.min(w, x1 + PAD),
        ey1 = Math.min(h, y1 + PAD);
      const ew = ex1 - ex0,
        eh = ey1 - ey0;
      const rgb = new Uint8ClampedArray(ew * eh * 3);
      for (let y = 0; y < eh; y++)
        for (let x = 0; x < ew; x++) {
          const s = ((ey0 + y) * w + ex0 + x) * 4;
          const d = (y * ew + x) * 3;
          rgb[d] = src[s];
          rgb[d + 1] = src[s + 1];
          rgb[d + 2] = src[s + 2];
        }
      const res = await pipe(new T.RawImage(rgb, ew, eh, 3));
      const img = Array.isArray(res) ? res[0] : res;
      const rw = img.width as number;
      const ch = img.channels as number;
      const data = img.data as Uint8Array | Uint8ClampedArray;
      // The model pads input to a multiple of its window; the padding sits on the right/bottom.
      const ox = (x0 - ex0) * scale,
        oy = (y0 - ey0) * scale;
      for (let y = 0; y < (y1 - y0) * scale; y++)
        for (let x = 0; x < (x1 - x0) * scale; x++) {
          const s = ((oy + y) * rw + ox + x) * ch;
          const d = ((y0 * scale + y) * W + x0 * scale + x) * 4;
          out[d] = data[s];
          out[d + 1] = data[s + 1];
          out[d + 2] = data[s + 2];
          out[d + 3] = 255;
        }
      done++;
      onProgress("run", done / total);
    }
  // Alpha: Lanczos-upscale the original alpha channel separately.
  let hasAlpha = false;
  for (let i = 3; i < src.length; i += 4)
    if (src[i] < 255) {
      hasAlpha = true;
      break;
    }
  if (hasAlpha) {
    const a = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < src.length; i += 4) a[i] = a[i + 1] = a[i + 2] = a[i + 3] = src[i + 3];
    const big = resizeLanczos(a, w, h, W, H, () => undefined);
    for (let i = 3; i < out.length; i += 4) out[i] = big[i];
  }
  return { W, H, out };
}

self.onmessage = async (e: MessageEvent<UpscaleIn>) => {
  const msg = e.data;
  const id = msg.id;
  try {
    if (msg.mode === "lanczos") {
      const W = msg.w * msg.scale,
        H = msg.h * msg.scale;
      const out = resizeLanczos(new Uint8ClampedArray(msg.rgba), msg.w, msg.h, W, H, (f) => post({ id, type: "progress", phase: "run", value: f }));
      unsharp(out, W, H, msg.sharpen);
      post({ id, type: "done", w: W, h: H, rgba: out.buffer }, [out.buffer]);
    } else {
      const { W, H, out } = await upscaleAi(msg, (phase, value) => post({ id, type: "progress", phase, value }));
      post({ id, type: "done", w: W, h: H, rgba: out.buffer }, [out.buffer]);
    }
  } catch (err) {
    post({ id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
