// Canvas helpers shared by the image-2 pack. Pure browser code, no dependencies.
import type { CSSProperties } from "react";

export type OutType = "image/png" | "image/jpeg" | "image/webp";
export const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/x-icon": "ico" };

export function newCanvas(w: number, h: number) {
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w));
  cv.height = Math.max(1, Math.round(h));
  return cv;
}

export function ctx2d(cv: HTMLCanvasElement) {
  return cv.getContext("2d", { willReadFrequently: true })!;
}

/** Decode any browser-readable image file (JPG, PNG, WebP, AVIF, GIF, BMP, SVG). */
export async function loadImg(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  try {
    await img.decode();
  } finally {
    // Keep the element usable after revoking: decoded data stays attached.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  // SVGs without intrinsic size report 0; give them a sensible default.
  if (!img.naturalWidth || !img.naturalHeight) {
    img.width = 512;
    img.height = 512;
  }
  return img;
}

export const dims = (img: HTMLImageElement | HTMLCanvasElement) =>
  img instanceof HTMLImageElement ? { w: img.naturalWidth || img.width, h: img.naturalHeight || img.height } : { w: img.width, h: img.height };

/** Copy an image to a canvas, optionally scaled so the longer side is at most `max`. */
export function toCanvas(img: HTMLImageElement | HTMLCanvasElement, max = 0) {
  const { w, h } = dims(img);
  const s = max && Math.max(w, h) > max ? max / Math.max(w, h) : 1;
  const cv = newCanvas(w * s, h * s);
  const x = ctx2d(cv);
  x.imageSmoothingQuality = "high";
  x.drawImage(img, 0, 0, cv.width, cv.height);
  return cv;
}

export class EncodeError extends Error {}

/** Encode a canvas. Throws EncodeError when the browser silently falls back to another format (Safari and WebP). */
export function encode(cv: HTMLCanvasElement, type: string, quality = 0.92): Promise<Blob> {
  return new Promise((res, rej) =>
    cv.toBlob(
      (b) => {
        if (!b) return rej(new EncodeError(type));
        if (b.type && b.type !== type) return rej(new EncodeError(type));
        res(b);
      },
      type,
      quality,
    ),
  );
}

/** Fill transparent areas with a colour (needed before JPG, which has no alpha). */
export function flatten(cv: HTMLCanvasElement, color: string) {
  const out = newCanvas(cv.width, cv.height);
  const x = ctx2d(out);
  x.fillStyle = color;
  x.fillRect(0, 0, out.width, out.height);
  x.drawImage(cv, 0, 0);
  return out;
}

export function roundRect(x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, r: number | [number, number, number, number]) {
  const [a, b, c, d] = (typeof r === "number" ? [r, r, r, r] : r).map((v) => Math.max(0, Math.min(v, w / 2, h / 2)));
  x.beginPath();
  x.moveTo(l + a, t);
  x.lineTo(l + w - b, t);
  x.arcTo(l + w, t, l + w, t + b, b);
  x.lineTo(l + w, t + h - c);
  x.arcTo(l + w, t + h, l + w - c, t + h, c);
  x.lineTo(l + d, t + h);
  x.arcTo(l, t + h, l, t + h - d, d);
  x.lineTo(l, t + a);
  x.arcTo(l, t, l + a, t, a);
  x.closePath();
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const rgbToHex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

/** Word-wrap text to a max width, keeping explicit line breaks. */
export function wrapText(x: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/(\s+)/).filter((w) => w !== "");
    let line = "";
    for (const w of words) {
      const next = line + w;
      if (line && x.measureText(next.trimEnd()).width > maxW && w.trim()) {
        out.push(line.trimEnd());
        line = w.trimStart();
      } else line = next;
    }
    out.push(line.trimEnd());
  }
  return out;
}

export const FONTS = [
  { value: "Impact, 'Anton', 'Arial Black', sans-serif", label: "Impact" },
  { value: "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", label: "Sans" },
  { value: "Georgia, 'Times New Roman', serif", label: "Serif" },
  { value: "'Arial Black', 'Helvetica Neue', Arial, sans-serif", label: "Arial Black" },
  { value: "'Courier New', ui-monospace, monospace", label: "Mono" },
  { value: "'Comic Sans MS', 'Comic Neue', cursive", label: "Comic" },
  { value: "'Brush Script MT', 'Segoe Script', cursive", label: "Script" },
];

/** Yield to the browser so long loops do not freeze the tab. */
export const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** Checkerboard CSS for transparent previews (theme-agnostic, inside user content). */
export const CHECKER: CSSProperties = {
  backgroundColor: "#fff",
  backgroundImage: "linear-gradient(45deg,#e5e5e5 25%,transparent 25%),linear-gradient(-45deg,#e5e5e5 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e5e5e5 75%),linear-gradient(-45deg,transparent 75%,#e5e5e5 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0,0 8px,8px -8px,-8px 0",
};

/** Largest canvas side every mainstream browser accepts (Safari caps area too). */
export const MAX_SIDE = 16384;
export const MAX_AREA = 268_000_000;
