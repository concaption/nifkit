// Draw the privacy effect over each chosen face box. Works the same on the preview and the full-size image:
// boxes are in image pixels and `k` scales them to the canvas being drawn.
import type { Box } from "./faces";

export type Effect = "blur" | "pixelate" | "solid";
export type Shape = "ellipse" | "rect";
export type RedactOpts = { effect: Effect; shape: Shape; strength: number; pad: number; color: string };

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

/** Box grown by `pad` percent on each side (faces are boxed tightly; hair and ears sit outside). Hand-drawn boxes stay as drawn. */
export function grow(b: { x: number; y: number; w: number; h: number; manual?: boolean }, pad: number) {
  if (b.manual) return { x: b.x, y: b.y, w: b.w, h: b.h };
  const dx = (b.w * pad) / 100,
    dy = (b.h * pad) / 100;
  return { x: b.x - dx, y: b.y - dy * 1.2, w: b.w + 2 * dx, h: b.h + dy * 2.2 };
}

/**
 * Returns a new canvas: `src` with every enabled box hidden. Blur is a heavy downscale/upscale (the same look in
 * every browser, and too coarse to undo); pixelate uses hard blocks; solid fills the shape.
 */
export function redact(src: HTMLCanvasElement, boxes: Box[], o: RedactOpts, k = 1): HTMLCanvasElement {
  const out = canvas(src.width, src.height);
  const x = out.getContext("2d")!;
  x.drawImage(src, 0, 0);
  for (const b0 of boxes) {
    if (!b0.on) continue;
    const g = grow(b0, o.pad);
    const b = { x: g.x * k, y: g.y * k, w: g.w * k, h: g.h * k };
    if (b.w < 1 || b.h < 1) continue;
    x.save();
    x.beginPath();
    if (o.shape === "ellipse") x.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
    else x.rect(b.x, b.y, b.w, b.h);
    x.clip();
    if (o.effect === "solid") {
      x.fillStyle = o.color;
      x.fillRect(b.x, b.y, b.w, b.h);
    } else {
      // Sample a margin around the box so the edges of the effect are not darkened by empty pixels.
      const m = Math.max(b.w, b.h) * 0.2;
      const sx = Math.max(0, b.x - m),
        sy = Math.max(0, b.y - m);
      const sw = Math.min(src.width, b.x + b.w + m) - sx,
        sh = Math.min(src.height, b.y + b.h + m) - sy;
      if (sw >= 1 && sh >= 1) {
        // strength 0..100 -> cells across the face: 14 (light) .. 3 (very heavy).
        const cells = Math.max(3, Math.round(14 - (o.strength / 100) * 11));
        const scale = cells / Math.max(b.w, b.h);
        const small = canvas(sw * scale, sh * scale);
        const sx2 = small.getContext("2d")!;
        sx2.imageSmoothingEnabled = true;
        sx2.imageSmoothingQuality = "high";
        sx2.drawImage(src, sx, sy, sw, sh, 0, 0, small.width, small.height);
        if (o.effect === "pixelate") {
          x.imageSmoothingEnabled = false;
          x.drawImage(small, 0, 0, small.width, small.height, sx, sy, sw, sh);
        } else {
          // Two smooth upscale steps read as a soft blur rather than blocky smears.
          const mid = canvas(small.width * 4, small.height * 4);
          const mx = mid.getContext("2d")!;
          mx.imageSmoothingEnabled = true;
          mx.imageSmoothingQuality = "high";
          mx.drawImage(small, 0, 0, mid.width, mid.height);
          x.imageSmoothingEnabled = true;
          x.imageSmoothingQuality = "high";
          x.drawImage(mid, 0, 0, mid.width, mid.height, sx, sy, sw, sh);
        }
      }
    }
    x.restore();
  }
  return out;
}
