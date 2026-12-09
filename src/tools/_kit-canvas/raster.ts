// Canvas helpers for the raster side of the canvas kit: making canvases, pixel patches for undo, encoding and decoding.
import type { Rect } from "./brush";
import type { Command } from "./history";

export type Ctx = CanvasRenderingContext2D;

export function newCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** A 2D context tuned for repeated pixel reads (bucket fill, eyedropper, undo patches). */
export function ctxOf(c: HTMLCanvasElement): Ctx {
  return c.getContext("2d", { willReadFrequently: true })!;
}

export function cloneCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = newCanvas(src.width, src.height);
  ctxOf(c).drawImage(src, 0, 0);
  return c;
}

export function isBlank(c: HTMLCanvasElement): boolean {
  const d = ctxOf(c).getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i]) return false;
  return true;
}

export function canvasToBlob(c: HTMLCanvasElement, type = "image/png", q?: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, q));
}

export async function blobToCanvas(b: Blob, w?: number, h?: number): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(b);
  const c = newCanvas(w ?? bmp.width, h ?? bmp.height);
  ctxOf(c).drawImage(bmp, 0, 0);
  bmp.close?.();
  return c;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("image"));
    img.src = src;
  });
}

/**
 * Undo entry for a pixel edit: call `begin(rect)` before drawing (saves the old pixels of the area), draw, then
 * `end()` returns a Command that swaps the patch back and forth, or null when nothing changed.
 */
export function patchRecorder(canvas: HTMLCanvasElement, onApply?: () => void) {
  let rect: Rect | null = null;
  let before: ImageData | null = null;
  return {
    begin(r: Rect) {
      rect = r;
      before = r.w && r.h ? ctxOf(canvas).getImageData(r.x, r.y, r.w, r.h) : null;
    },
    end(label?: string): Command | null {
      if (!rect || !before) return null;
      const r = rect;
      const after = ctxOf(canvas).getImageData(r.x, r.y, r.w, r.h);
      const a = after.data,
        b = before.data;
      let same = true;
      for (let i = 0; i < a.length; i++)
        if (a[i] !== b[i]) {
          same = false;
          break;
        }
      if (same) return null;
      const old = before;
      return {
        label,
        bytes: old.data.length * 2,
        undo: () => {
          ctxOf(canvas).putImageData(old, r.x, r.y);
          onApply?.();
        },
        redo: () => {
          ctxOf(canvas).putImageData(after, r.x, r.y);
          onApply?.();
        },
      };
    },
  };
}

/** Grow a rect to cover another. */
export function unionRect(a: Rect | null, b: Rect): Rect {
  if (!a) return b;
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/** Draw `img` into a w x h box: "contain" (letterbox), "cover" (crop) or "stretch". */
export function drawFitted(ctx: Ctx, img: CanvasImageSource & { width: number; height: number }, w: number, h: number, fit: "contain" | "cover" | "stretch" = "contain") {
  const iw = (img as HTMLImageElement).naturalWidth || img.width;
  const ih = (img as HTMLImageElement).naturalHeight || img.height;
  if (fit === "stretch" || !iw || !ih) return ctx.drawImage(img, 0, 0, w, h);
  const s = fit === "cover" ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
  const dw = iw * s,
    dh = ih * s;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}
