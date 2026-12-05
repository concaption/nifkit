// Detexify-style symbol recognition, fully in the browser. Both the user's drawing and every candidate glyph go
// through the same pipeline: rasterise into a square, crop + scale the ink to fit (keeping aspect ratio), thin it to a
// one-pixel skeleton, then compare skeletons with a symmetric chamfer distance plus an aspect-ratio penalty.
// Glyph templates are rendered from MathJax's own font outlines, so no training data is needed.
import { texToSvg } from "./mathjax";
import { SYMBOLS } from "./symbols";

export const N = 48; // working grid
const FIT = 40; // ink is scaled to fit this box
type Shape = { pts: Uint16Array; dt: Float32Array; aspect: number };
export type Template = Shape & { ch: string; cmds: string[] };
export type Stroke = { x: number; y: number }[];

/** Grayscale alpha (0..255) of an N x N canvas into a binary mask. */
function maskFrom(data: Uint8ClampedArray, size: number, thr = 100) {
  const m = new Uint8Array(size * size);
  for (let i = 0; i < size * size; i++) m[i] = data[i * 4 + 3] > thr ? 1 : 0;
  return m;
}

/** Zhang-Suen thinning, in place. */
export function thin(m: Uint8Array, w: number, h: number) {
  const idx = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x]);
  let changed = true;
  const del: number[] = [];
  while (changed) {
    changed = false;
    for (let step = 0; step < 2; step++) {
      del.length = 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          if (!m[y * w + x]) continue;
          const p2 = idx(x, y - 1), p3 = idx(x + 1, y - 1), p4 = idx(x + 1, y), p5 = idx(x + 1, y + 1), p6 = idx(x, y + 1), p7 = idx(x - 1, y + 1), p8 = idx(x - 1, y), p9 = idx(x - 1, y - 1);
          const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (b < 2 || b > 6) continue;
          const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
          let a = 0;
          for (let i = 0; i < 8; i++) if (!seq[i] && seq[i + 1]) a++;
          if (a !== 1) continue;
          if (step === 0 ? p2 * p4 * p6 || p4 * p6 * p8 : p2 * p4 * p8 || p2 * p6 * p8) continue;
          del.push(y * w + x);
        }
      if (del.length) changed = true;
      for (const i of del) m[i] = 0;
    }
  }
  return m;
}

/** Two-pass chamfer distance transform (3-4 metric) to the nearest set pixel. */
export function distance(m: Uint8Array, w: number, h: number) {
  const INF = 1e6;
  const d = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = m[i] ? 0 : INF;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let v = d[i];
      if (x > 0) v = Math.min(v, d[i - 1] + 3);
      if (y > 0) {
        v = Math.min(v, d[i - w] + 3);
        if (x > 0) v = Math.min(v, d[i - w - 1] + 4);
        if (x < w - 1) v = Math.min(v, d[i - w + 1] + 4);
      }
      d[i] = v;
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      let v = d[i];
      if (x < w - 1) v = Math.min(v, d[i + 1] + 3);
      if (y < h - 1) {
        v = Math.min(v, d[i + w] + 3);
        if (x < w - 1) v = Math.min(v, d[i + w + 1] + 4);
        if (x > 0) v = Math.min(v, d[i + w - 1] + 4);
      }
      d[i] = v;
    }
  for (let i = 0; i < w * h; i++) d[i] /= 3;
  return d;
}

/** Crop the ink of a big mask, scale it into the N grid (aspect kept), thin, and build the shape descriptor. */
function shapeFromCanvas(src: HTMLCanvasElement, lineWidth: number | null): Shape | null {
  const ctx = src.getContext("2d", { willReadFrequently: true })!;
  const { width: W, height: H } = src;
  const m = maskFrom(ctx.getImageData(0, 0, W, H).data, W === H ? W : Math.max(W, H));
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (m[y * W + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const s = FIT / Math.max(bw, bh);
  const cv = document.createElement("canvas");
  cv.width = cv.height = N;
  const c2 = cv.getContext("2d", { willReadFrequently: true })!;
  c2.imageSmoothingEnabled = true;
  const dw = bw * s, dh = bh * s;
  c2.drawImage(src, x0, y0, bw, bh, (N - dw) / 2, (N - dh) / 2, dw, dh);
  void lineWidth;
  const small = maskFrom(c2.getImageData(0, 0, N, N).data, N, 60);
  thin(small, N, N);
  const pts: number[] = [];
  for (let i = 0; i < N * N; i++) if (small[i]) pts.push(i);
  if (!pts.length) return null;
  return { pts: Uint16Array.from(pts), dt: distance(small, N, N), aspect: Math.log(Math.max(bw, 2) / Math.max(bh, 2)) };
}

/** Render strokes (in any coordinate space) to a canvas with a stroke width relative to their size. */
export function shapeFromStrokes(strokes: Stroke[]): Shape | null {
  const all = strokes.flat();
  if (!all.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of all) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  const S = 192;
  const span = Math.max(x1 - x0, y1 - y0, 1);
  const k = (S - 24) / span;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const ctx = cv.getContext("2d")!;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.lineWidth = 10;
  ctx.strokeStyle = "#000";
  const ox = (S - (x1 - x0) * k) / 2, oy = (S - (y1 - y0) * k) / 2;
  for (const st of strokes) {
    ctx.beginPath();
    st.forEach((p, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, ox + (p.x - x0) * k, oy + (p.y - y0) * k));
    if (st.length === 1) ctx.lineTo(ox + (st[0].x - x0) * k + 0.5, oy + (st[0].y - y0) * k);
    ctx.stroke();
  }
  return shapeFromCanvas(cv, 10);
}

/** Lower is better. */
export function score(a: Shape, b: Shape) {
  let ab = 0, ba = 0;
  for (const p of a.pts) ab += b.dt[p];
  for (const p of b.pts) ba += a.dt[p];
  ab /= a.pts.length;
  ba /= b.pts.length;
  return (ab + ba) / 2 + Math.max(ab, ba) * 0.25 + Math.abs(a.aspect - b.aspect) * 1.6;
}

let templatesP: Promise<Template[]> | null = null;

/** Build (once) a template for every distinct math symbol glyph. `onProgress` gets 0..1. */
export function loadTemplates(onProgress?: (f: number) => void): Promise<Template[]> {
  if (templatesP) return templatesP;
  templatesP = (async () => {
    const byCh = new Map<string, string[]>();
    for (const s of SYMBOLS) {
      if (s.mode === "text" || s.cmd.length === 1) continue;
      const list = byCh.get(s.ch) ?? [];
      if (!list.includes(s.cmd)) list.push(s.cmd);
      byCh.set(s.ch, list);
    }
    // Plain letters and digits help when the drawing is a Latin letter, so they are not mistaken for Greek.
    for (const ch of "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+-=<>()[]/") if (!byCh.has(ch)) byCh.set(ch, [ch === "-" ? "-" : ch]);
    const entries = [...byCh.entries()];
    const out: Template[] = [];
    const S = 160;
    for (let i = 0; i < entries.length; i++) {
      const [ch, cmds] = entries[i];
      try {
        const tex = cmds[0].startsWith("\\mathbb") || cmds[0].startsWith("\\mathcal") || cmds[0].startsWith("\\mathfrak") ? cmds[0] : cmds[0];
        const { svg, width, height } = await texToSvg(tex, { display: false, color: "#000000" });
        const img = await loadImg(svg);
        const cv = document.createElement("canvas");
        cv.width = cv.height = S;
        const ctx = cv.getContext("2d", { willReadFrequently: true })!;
        const k = (S - 16) / Math.max(width, height, 1);
        ctx.drawImage(img, (S - width * k) / 2, (S - height * k) / 2, width * k, height * k);
        // Thicken filled glyph outlines a little so thin strokes survive scaling, like a pen line would.
        const sh = shapeFromCanvas(cv, null);
        if (sh) out.push({ ...sh, ch, cmds });
      } catch {
        // skip glyphs MathJax cannot draw
      }
      if (i % 12 === 0) {
        onProgress?.(i / entries.length);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    onProgress?.(1);
    return out;
  })();
  templatesP.catch(() => (templatesP = null));
  return templatesP;
}

function loadImg(svg: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("img"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}

export function classify(strokes: Stroke[], templates: Template[], top = 12) {
  const u = shapeFromStrokes(strokes);
  if (!u) return [];
  return templates
    .map((t) => ({ t, s: score(u, t) }))
    .sort((a, b) => a.s - b.s)
    .slice(0, top);
}
