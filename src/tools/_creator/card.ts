// Text fitting and decoration helpers for poster-like cards (talk cards, thumbnails, overlays).
import { SANS, wrap } from "./draw";

/** Find the largest font size (step 2) at which `text` wraps into at most maxLines and fits maxH. */
export function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxH: number, maxSize: number, minSize: number, weight = 800, lhRatio = 1.12, maxLines = 6, family = SANS) {
  let size = maxSize;
  let lines: string[] = [];
  for (; size >= minSize; size -= 2) {
    ctx.font = `${weight} ${size}px ${family}`;
    lines = wrap(ctx, text, maxW);
    if (lines.length <= maxLines && lines.length * size * lhRatio <= maxH) break;
  }
  size = Math.max(size, minSize);
  ctx.font = `${weight} ${size}px ${family}`;
  lines = wrap(ctx, text, maxW).slice(0, maxLines);
  return { size, lines, lh: size * lhRatio, height: lines.length * size * lhRatio };
}

/** Draw lines top-down with the given alignment. */
export function drawLines(ctx: CanvasRenderingContext2D, lines: string[], x: number, y: number, lh: number, size: number, align: CanvasTextAlign = "left") {
  ctx.textAlign = align;
  ctx.textBaseline = "top";
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * lh + (lh - size) / 2 + size * 0.04));
  ctx.textAlign = "left";
}

export type Pattern = "dots" | "rings" | "grid" | "none";

/** Subtle decoration in a corner of the card. */
export function decorate(ctx: CanvasRenderingContext2D, W: number, H: number, kind: Pattern, color: string) {
  const u = Math.min(W, H);
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  if (kind === "dots") {
    const step = u * 0.035;
    for (let x = W - step * 9; x < W; x += step) for (let y = step; y < step * 8; y += step) {
      ctx.beginPath();
      ctx.arc(x, y, step * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === "rings") {
    ctx.lineWidth = u * 0.006;
    for (let r = u * 0.12; r < u * 0.7; r += u * 0.07) {
      ctx.beginPath();
      ctx.arc(W, H, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (kind === "grid") {
    ctx.globalAlpha = 0.07;
    ctx.lineWidth = 1;
    const step = u * 0.06;
    for (let x = 0; x <= W; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y <= H; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Draw a rounded "pill" label and return its width. */
export function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, bg: string, fg: string, align: "left" | "center" = "left") {
  ctx.font = `700 ${size}px ${SANS}`;
  const tw = ctx.measureText(text).width;
  const w = tw + size * 1.6, h = size * 2;
  const x0 = align === "center" ? x - w / 2 : x;
  ctx.beginPath();
  ctx.roundRect(x0, y, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(text, x0 + size * 0.8, y + h / 2 + 1);
  return w;
}
