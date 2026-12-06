// GIF editor core: decode with gifuct-js (MIT), edit frame by frame on canvases, encode with gifenc (MIT).
// Both libraries are already dependencies and are imported only when a GIF is opened or saved.

export type Frame = { cv: HTMLCanvasElement; delay: number };
export type Gif = { frames: Frame[]; w: number; h: number; alpha: boolean };
export type Rect = { x: number; y: number; w: number; h: number };
export type Edit = {
  start: number;
  end: number;
  skip: number[];
  speed: number;
  reverse: boolean;
  boomerang: boolean;
  crop: Rect | null;
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  width: number | null; // output width in px after crop/rotate; null = keep
  caption: string;
  capPos: "top" | "bottom";
  capSize: number; // % of output height
  capColor: string;
};

/** Pixel budget for decoded frames (each frame is a full RGBA canvas). */
export const MAX_PIXELS = 200_000_000;

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

export class TooBig extends Error {}

/** Decode every frame into a full-size canvas, applying GIF disposal so each frame looks as it plays. */
export async function decodeGif(buf: ArrayBuffer, onProgress?: (f: number) => void): Promise<Gif> {
  const { parseGIF, decompressFrames } = await import("gifuct-js");
  const gif = parseGIF(buf);
  const raw = decompressFrames(gif, true);
  const w = gif.lsd.width,
    h = gif.lsd.height;
  if (!raw.length) throw new Error("empty");
  if (w * h * raw.length > MAX_PIXELS) throw new TooBig();
  const main = canvas(w, h);
  const mx = main.getContext("2d", { willReadFrequently: true })!;
  const patch = canvas(1, 1);
  const frames: Frame[] = [];
  let alpha = false;
  for (let i = 0; i < raw.length; i++) {
    const f = raw[i];
    const { width, height, top, left } = f.dims;
    const before = f.disposalType === 3 ? mx.getImageData(0, 0, w, h) : null;
    if (patch.width !== width || patch.height !== height) {
      patch.width = width;
      patch.height = height;
    }
    patch.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(f.patch), width, height), 0, 0);
    mx.drawImage(patch, left, top);
    const snap = canvas(w, h);
    snap.getContext("2d")!.drawImage(main, 0, 0);
    if (i === 0) {
      const d = mx.getImageData(0, 0, w, h).data;
      for (let k = 3; k < d.length; k += 4)
        if (d[k] < 255) {
          alpha = true;
          break;
        }
    }
    frames.push({ cv: snap, delay: f.delay || 100 });
    if (f.disposalType === 2) mx.clearRect(left, top, width, height);
    else if (before) mx.putImageData(before, 0, 0);
    if (i % 10 === 9) {
      onProgress?.((i + 1) / raw.length);
      await tick();
    }
  }
  return { frames, w, h, alpha };
}

/** Frame order after trim, skipped frames, reverse and boomerang. */
export function sequence(n: number, e: Pick<Edit, "start" | "end" | "skip" | "reverse" | "boomerang">): number[] {
  const skip = new Set(e.skip);
  let seq: number[] = [];
  for (let i = Math.max(0, e.start); i <= Math.min(n - 1, e.end); i++) if (!skip.has(i)) seq.push(i);
  if (e.reverse) seq.reverse();
  if (e.boomerang && seq.length > 2) seq = [...seq, ...seq.slice(1, -1).reverse()];
  return seq;
}

/**
 * Apply a speed factor to frame delays. GIF delays are in 10 ms steps and browsers slow anything under 20 ms
 * down to 100 ms, so frames that would be shorter than 20 ms are merged: the frame is shown and the next ones
 * are dropped until their time adds up. Returns [frame index, delay ms] pairs.
 */
export function retime(seq: number[], delays: number[], speed: number): [number, number][] {
  const out: [number, number][] = [];
  let carry = 0;
  let held: number | null = null;
  for (const i of seq) {
    const d = (delays[i] || 100) / speed;
    if (held == null) held = i;
    carry += d;
    if (carry >= 20) {
      out.push([held, Math.max(20, Math.round(carry / 10) * 10)]);
      carry = 0;
      held = null;
    }
  }
  if (held != null) out.length ? (out[out.length - 1][1] += Math.round(carry / 10) * 10) : out.push([held, 20]);
  return out;
}

/** Size after crop and rotation, before resize. */
export function baseSize(g: { w: number; h: number }, e: Pick<Edit, "crop" | "rotate">) {
  const cw = e.crop ? e.crop.w : g.w,
    ch = e.crop ? e.crop.h : g.h;
  return e.rotate === 90 || e.rotate === 270 ? { w: ch, h: cw } : { w: cw, h: ch };
}

export function outSize(g: { w: number; h: number }, e: Edit) {
  const b = baseSize(g, e);
  if (!e.width || e.width === b.w) return { w: Math.round(b.w), h: Math.round(b.h) };
  const w = Math.max(1, Math.round(e.width));
  return { w, h: Math.max(1, Math.round((b.h * w) / b.w)) };
}

function wrap(x: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (x.measureText(tryLine).width > maxW && line) {
        lines.push(line);
        line = word;
      } else line = tryLine;
    }
    lines.push(line);
  }
  return lines;
}

/** One edited frame. `bg` flattens transparency (null keeps it). */
export function renderFrame(src: HTMLCanvasElement, g: { w: number; h: number }, e: Edit, bg: string | null = null): HTMLCanvasElement {
  const c = e.crop ?? { x: 0, y: 0, w: g.w, h: g.h };
  const b = baseSize(g, e);
  const o = outSize(g, e);
  const out = canvas(o.w, o.h);
  const x = out.getContext("2d")!;
  if (bg) {
    x.fillStyle = bg;
    x.fillRect(0, 0, o.w, o.h);
  }
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = "high";
  const k = o.w / b.w;
  x.save();
  x.translate(o.w / 2, o.h / 2);
  x.rotate((e.rotate * Math.PI) / 180);
  x.scale(e.flipH ? -1 : 1, e.flipV ? -1 : 1);
  x.drawImage(src, c.x, c.y, c.w, c.h, (-c.w * k) / 2, (-c.h * k) / 2, c.w * k, c.h * k);
  x.restore();
  const text = e.caption.trim();
  if (text) {
    const size = Math.max(10, Math.round((o.h * e.capSize) / 100));
    x.font = `900 ${size}px Impact, "Arial Black", "Helvetica Neue", sans-serif`;
    x.textAlign = "center";
    x.textBaseline = "top";
    x.lineJoin = "round";
    const lines = wrap(x, text, o.w * 0.92);
    const lh = size * 1.1;
    const y0 = e.capPos === "top" ? size * 0.3 : o.h - size * 0.3 - lh * lines.length;
    x.lineWidth = Math.max(2, size / 7);
    x.strokeStyle = e.capColor.toLowerCase() === "#000000" ? "#ffffff" : "#000000";
    x.fillStyle = e.capColor;
    lines.forEach((l, i) => {
      x.strokeText(l, o.w / 2, y0 + i * lh);
      x.fillText(l, o.w / 2, y0 + i * lh);
    });
  }
  return out;
}

/** Encode the edited animation. */
export async function encodeGif(g: Gif, e: Edit, opts: { colors: number; loop: boolean }, onProgress: (f: number) => void, cancelled: () => boolean): Promise<Blob> {
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const plan = retime(
    sequence(g.frames.length, e),
    g.frames.map((f) => f.delay),
    e.speed,
  );
  if (!plan.length) throw new Error("no-frames");
  const enc = GIFEncoder();
  for (let i = 0; i < plan.length; i++) {
    if (cancelled()) throw new Error("cancelled");
    const [idx, delay] = plan[i];
    const cv = renderFrame(g.frames[idx].cv, g, e);
    const data = cv.getContext("2d")!.getImageData(0, 0, cv.width, cv.height).data;
    const first = i === 0 ? { repeat: opts.loop ? 0 : -1 } : {};
    if (g.alpha) {
      const palette = quantize(data, opts.colors, { format: "rgba4444", oneBitAlpha: true });
      const index = applyPalette(data, palette, "rgba4444");
      const ti = palette.findIndex((p: number[]) => p[3] === 0);
      enc.writeFrame(index, cv.width, cv.height, { palette, delay, transparent: ti >= 0, transparentIndex: Math.max(0, ti), dispose: 2, ...first });
    } else {
      const palette = quantize(data, opts.colors);
      enc.writeFrame(applyPalette(data, palette), cv.width, cv.height, { palette, delay, ...first });
    }
    onProgress((i + 1) / plan.length);
    if (i % 2 === 1) await tick();
  }
  enc.finish();
  return new Blob([enc.bytes() as BlobPart], { type: "image/gif" });
}
