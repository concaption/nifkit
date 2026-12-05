// Image helpers shared by the "image" pack.
import { loadImage, canvasToBlob, EXT } from "../image-batch";
import { baseName } from "../kit";
import { runSteps, type Step } from "./effects";

export { loadImage, canvasToBlob, EXT };

const isSafari = () => typeof navigator !== "undefined" && /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);

/** Largest canvas area we draw to. Safari (incl. every iOS browser) caps canvases at 16.7 MP. */
export function maxPixels() {
  return isSafari() || /iP(hone|ad|od)/.test(typeof navigator !== "undefined" ? navigator.userAgent : "") ? 16_777_216 : 100_000_000;
}

/** Size that fits both the browser limit and an optional long-side cap. */
export function fitSize(w: number, h: number, maxSide = 0) {
  let s = 1;
  if (maxSide && Math.max(w, h) > maxSide) s = maxSide / Math.max(w, h);
  const lim = maxPixels();
  if (w * h * s * s > lim) s = Math.sqrt(lim / (w * h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)), s };
}

/** Decode an image file; the temporary object URL is revoked once decoded. */
export async function openImage(file: Blob): Promise<HTMLImageElement> {
  const img = await loadImage(file);
  URL.revokeObjectURL(img.src);
  return img;
}

export function makeCanvas(w: number, h: number) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  return cv;
}

export function ctx2d(cv: HTMLCanvasElement) {
  return cv.getContext("2d", { willReadFrequently: true })!;
}

/** Draw an image at (w,h) and read its pixels. */
export function readPixels(img: CanvasImageSource, w: number, h: number): ImageData {
  const cv = makeCanvas(w, h);
  const c = ctx2d(cv);
  c.imageSmoothingQuality = "high";
  c.drawImage(img, 0, 0, w, h);
  return c.getImageData(0, 0, w, h);
}

export function pixelsToCanvas(d: ImageData) {
  const cv = makeCanvas(d.width, d.height);
  cv.getContext("2d")!.putImageData(d, 0, 0);
  return cv;
}

/** Encode a canvas, flattening onto white for JPEG. */
export async function encode(cv: HTMLCanvasElement, type: string, quality = 0.92, bg = "#ffffff"): Promise<Blob> {
  let src = cv;
  if (type === "image/jpeg") {
    src = makeCanvas(cv.width, cv.height);
    const c = src.getContext("2d")!;
    c.fillStyle = bg;
    c.fillRect(0, 0, cv.width, cv.height);
    c.drawImage(cv, 0, 0);
  }
  const blob = await canvasToBlob(src, type, quality);
  // Browsers that cannot encode a type fall back to PNG silently.
  if (blob.type && blob.type !== type) throw new Error("unsupported");
  return blob;
}

/** Output type that matches the input where the browser can encode it. */
export function sameType(f: File | Blob) {
  return f.type === "image/jpeg" || f.type === "image/webp" || f.type === "image/png" ? f.type : "image/png";
}

export function outName(f: File, type: string, suffix: string) {
  return `${baseName(f.name)}${suffix}.${EXT[type] ?? "png"}`;
}

export const yieldUI = () => new Promise<void>((r) => setTimeout(r, 0));

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { res: (d: ImageData) => void; rej: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./fx.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<{ id: number; w: number; h: number; buf?: ArrayBuffer; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.error || !e.data.buf) p.rej(new Error(e.data.error ?? "worker"));
      else p.res(new ImageData(new Uint8ClampedArray(e.data.buf), e.data.w, e.data.h));
    };
    worker.onerror = () => {
      pending.forEach((p) => p.rej(new Error("worker")));
      pending.clear();
      worker = null;
    };
  } catch {
    worker = null;
  }
  return worker;
}

/** Run effect steps on full-size pixels in a worker (falls back to the main thread). */
export async function runStepsAsync(d: ImageData, steps: Step[], s = 1): Promise<ImageData> {
  if (!steps.length) return d;
  const w = getWorker();
  if (w) {
    try {
      const copy = new Uint8ClampedArray(d.data);
      return await new Promise<ImageData>((res, rej) => {
        const id = ++seq;
        pending.set(id, { res, rej });
        w.postMessage({ id, w: d.width, h: d.height, buf: copy.buffer, steps, s }, [copy.buffer]);
      });
    } catch {
      /* fall through */
    }
  }
  await yieldUI();
  return runSteps(d, steps, s);
}

/** Zip named blobs (jszip loaded on demand). */
export async function zipBlobs(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const used = new Set<string>();
  for (const f of files) {
    let n = f.name,
      k = 1;
    while (used.has(n)) n = f.name.replace(/(\.[^.]+)?$/, `-${++k}$1`);
    used.add(n);
    zip.file(n, f.blob);
  }
  return zip.generateAsync({ type: "blob" });
}

/** Reduce w:h to its simplest ratio, e.g. 1920x1080 -> 16:9. */
export function ratio(w: number, h: number) {
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a);
  const d = g(w, h) || 1;
  return `${w / d}:${h / d}`;
}

export function imageFiles(files: File[]) {
  return files.filter((f) => f.type.startsWith("image/") || /\.(heic|heif|avif|jxl)$/i.test(f.name));
}

/** Draw an image into a W x H canvas. stretch, cover (crop to fill) or contain (pad with bg). */
export function drawFit(img: CanvasImageSource, sw: number, sh: number, W: number, H: number, fit: "stretch" | "cover" | "contain" = "stretch", bg = "") {
  const cv = makeCanvas(W, H);
  const g = cv.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
  }
  if (fit === "stretch") g.drawImage(img, 0, 0, W, H);
  else {
    const k = fit === "cover" ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh);
    const dw = sw * k,
      dh = sh * k;
    g.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }
  return cv;
}
