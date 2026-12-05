// Browser-side decode/encode for the image-4 pack. Reads ICO, TIFF, HEIC, GIF, animated WebP and
// anything the browser decodes; writes PNG, JPG, WebP (canvas), BMP (codecs.ts) and GIF (gif.ts).
import { fileBitmap } from "../kit-image";
import { ctx2d, newCanvas } from "../_image-2/canvas";
import { decodeDib, encodeBmp, isIco, parseIco } from "./codecs";
import { encodeGif, type GifFrame } from "./gif";

export type Target = "png" | "jpg" | "webp" | "bmp" | "gif";
export const MIME: Record<Target, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", bmp: "image/bmp", gif: "image/gif" };

/** One decoded picture. ICOs give one per size, TIFFs one per page. */
export type Page = { cv: HTMLCanvasElement; tag?: string };

export type Kind = "ico" | "tiff" | "heic" | "gif" | "webp" | "other";

export async function sniff(file: Blob): Promise<Kind> {
  const b = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const s = String.fromCharCode(...b);
  if (isIco(b)) return "ico";
  if (s.startsWith("II*\0") || s.startsWith("MM\0*")) return "tiff";
  if (s.slice(4, 8) === "ftyp" && /^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(s.slice(8, 12))) return "heic";
  if (s.startsWith("GIF8")) return "gif";
  if (s.startsWith("RIFF") && s.slice(8, 12) === "WEBP") return "webp";
  return "other";
}

function fromRgba(data: Uint8ClampedArray | Uint8Array, w: number, h: number) {
  const cv = newCanvas(w, h);
  const px = new Uint8ClampedArray(w * h * 4);
  px.set(data.subarray(0, w * h * 4));
  ctx2d(cv).putImageData(new ImageData(px, w, h), 0, 0);
  return cv;
}

function fromBitmap(b: ImageBitmap) {
  const cv = newCanvas(b.width, b.height);
  ctx2d(cv).drawImage(b, 0, 0);
  b.close();
  return cv;
}

/**
 * Decode a file into one or more pages. `all` = every ICO size / TIFF page / HEIC image; otherwise only the
 * largest icon or the first page. GIFs give their first frame (use decodeGif for every frame).
 */
export async function decodePages(file: Blob, all: boolean): Promise<Page[]> {
  const kind = await sniff(file);
  if (kind === "ico") {
    const entries = parseIco(await file.arrayBuffer());
    if (!entries.length) throw new Error("ico");
    const pages: Page[] = [];
    for (const e of all ? entries : entries.slice(0, 1)) {
      const cv =
        e.kind === "png"
          ? fromBitmap(await createImageBitmap(new Blob([e.bytes as BlobPart], { type: "image/png" })))
          : (() => {
              const d = decodeDib(e.bytes);
              return fromRgba(d.data, d.w, d.h);
            })();
      pages.push({ cv, tag: `${cv.width}x${cv.height}${e.bpp ? `-${e.bpp}bit` : ""}` });
    }
    // Two entries of the same size and depth would collide on file names.
    return pages.filter((p, i) => pages.findIndex((q) => q.tag === p.tag) === i);
  }
  if (kind === "tiff") {
    const UTIF = await import("utif2");
    const buf = await file.arrayBuffer();
    // Keep only real images (sub-IFDs such as EXIF have no width).
    const ifds = UTIF.decode(buf).filter((d) => d.t256 && d.t257);
    if (!ifds.length) throw new Error("tiff");
    const pages: Page[] = [];
    for (const [i, ifd] of (all ? ifds : ifds.slice(0, 1)).entries()) {
      UTIF.decodeImage(buf, ifd);
      const w = ifd.width as number,
        h = ifd.height as number;
      pages.push({ cv: fromRgba(UTIF.toRGBA8(ifd), w, h), tag: ifds.length > 1 ? `page-${i + 1}` : undefined });
      await new Promise((r) => setTimeout(r, 0));
    }
    return pages;
  }
  if (kind === "heic") {
    try {
      const b = await createImageBitmap(file, { imageOrientation: "from-image" });
      if (b.width) return [{ cv: fromBitmap(b) }];
    } catch {
      /* the browser cannot read HEIC: use libheif */
    }
    const { default: heic2any } = await import("heic2any");
    const out = await heic2any({ blob: file, toType: "image/png", ...(all ? { multiple: true as const } : {}) });
    const list = Array.isArray(out) ? out : [out];
    const pages: Page[] = [];
    for (const [i, png] of list.entries()) pages.push({ cv: fromBitmap(await createImageBitmap(png)), tag: list.length > 1 ? `${i + 1}` : undefined });
    return pages;
  }
  return [{ cv: fromBitmap(await fileBitmap(file)) }];
}

/**
 * Every frame of an animated WebP (or GIF) through WebCodecs ImageDecoder. Returns null when the browser has
 * no ImageDecoder or the image has a single frame.
 */
export async function decodeAnimated(file: Blob, type: string): Promise<{ w: number; h: number; frames: GifFrame[] } | null> {
  if (typeof ImageDecoder === "undefined" || !(await ImageDecoder.isTypeSupported(type))) return null;
  const dec = new ImageDecoder({ data: await file.arrayBuffer(), type });
  try {
    await dec.tracks.ready;
    const track = dec.tracks.selectedTrack;
    if (!track || track.frameCount < 2) return null;
    let w = 0,
      h = 0;
    const frames: GifFrame[] = [];
    const cv = newCanvas(1, 1);
    for (let i = 0; i < track.frameCount; i++) {
      const { image } = await dec.decode({ frameIndex: i });
      if (!w) {
        w = image.displayWidth;
        h = image.displayHeight;
        cv.width = w;
        cv.height = h;
      }
      const x = ctx2d(cv);
      x.clearRect(0, 0, w, h);
      x.drawImage(image, 0, 0, w, h);
      frames.push({ data: x.getImageData(0, 0, w, h).data, delay: Math.max(20, Math.round((image.duration ?? 100_000) / 1000)) });
      image.close();
    }
    return { w, h, frames };
  } finally {
    dec.close();
  }
}

export type EncodeOptions = {
  quality: number; // 0-1, JPG/WebP
  bg: string; // fill for formats or modes without alpha
  bmpBits: 24 | 32;
  gifColors: number;
  dither: boolean;
  keepAlpha: boolean; // GIF and 32-bit BMP: keep transparency instead of filling with bg
};

export const DEFAULTS: EncodeOptions = { quality: 0.9, bg: "#ffffff", bmpBits: 24, gifColors: 256, dither: true, keepAlpha: true };

export function filled(cv: HTMLCanvasElement, bg: string) {
  const out = newCanvas(cv.width, cv.height);
  const x = ctx2d(out);
  x.fillStyle = bg;
  x.fillRect(0, 0, out.width, out.height);
  x.drawImage(cv, 0, 0);
  return out;
}

const pixels = (cv: HTMLCanvasElement) => ctx2d(cv).getImageData(0, 0, cv.width, cv.height).data;

export class EncodeError extends Error {}

/** Encode one canvas in the target format. */
export async function encodeTo(cv: HTMLCanvasElement, to: Target, o: EncodeOptions): Promise<Blob> {
  if (to === "bmp") {
    const src = o.bmpBits === 32 && o.keepAlpha ? cv : filled(cv, o.bg);
    return new Blob([encodeBmp({ w: cv.width, h: cv.height, data: pixels(src) }, o.bmpBits) as BlobPart], { type: "image/bmp" });
  }
  if (to === "gif") {
    const src = o.keepAlpha ? cv : filled(cv, o.bg);
    const bytes = await encodeGif([{ data: pixels(src), delay: 0 }], cv.width, cv.height, { colors: o.gifColors, dither: o.dither, keepAlpha: o.keepAlpha });
    return new Blob([bytes as BlobPart], { type: "image/gif" });
  }
  const type = MIME[to];
  const src = to === "jpg" ? filled(cv, o.bg) : cv;
  const blob = await new Promise<Blob | null>((r) => src.toBlob(r, type, o.quality));
  if (!blob || (blob.type && blob.type !== type)) throw new EncodeError(type);
  return blob;
}

/** Animated GIF from frames, flattening onto `bg` first when transparency is not kept. */
export async function encodeAnimatedGif(a: { w: number; h: number; frames: GifFrame[] }, o: EncodeOptions & { reuse?: number; onProgress?: (p: number) => void }) {
  let frames = a.frames;
  if (!o.keepAlpha) {
    const cv = newCanvas(a.w, a.h),
      x = ctx2d(cv);
    frames = a.frames.map((f) => {
      x.clearRect(0, 0, a.w, a.h);
      x.putImageData(new ImageData(new Uint8ClampedArray(f.data), a.w, a.h), 0, 0);
      return { data: pixels(filled(cv, o.bg)), delay: f.delay };
    });
  }
  const bytes = await encodeGif(frames, a.w, a.h, { colors: o.gifColors, dither: o.dither, keepAlpha: o.keepAlpha, reuse: o.reuse ?? 0, onProgress: o.onProgress });
  return new Blob([bytes as BlobPart], { type: "image/gif" });
}

export function canEncode(type: string) {
  if (typeof document === "undefined") return true;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  return cv.toDataURL(type).startsWith(`data:${type}`);
}

/** "photo.tiff" + "png" + "page-2" -> "photo-page-2.png" */
export function outName(name: string, to: Target | string, tag?: string) {
  const base = name.replace(/\.[^.]+$/, "") || "image";
  return `${base}${tag ? `-${tag}` : ""}.${to}`;
}
