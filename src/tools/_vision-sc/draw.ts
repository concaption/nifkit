// Small canvas drawing helpers for landmark and box overlays.
export type Lm = { x: number; y: number; z?: number };
export type Conn = { start: number; end: number };

export function lines(ctx: CanvasRenderingContext2D, pts: Lm[], conns: Conn[], w: number, h: number, color: string, width: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const { start, end } of conns) {
    const a = pts[start];
    const b = pts[end];
    if (!a || !b) continue;
    ctx.moveTo(a.x * w, a.y * h);
    ctx.lineTo(b.x * w, b.y * h);
  }
  ctx.stroke();
}

export function dots(ctx: CanvasRenderingContext2D, pts: Lm[], w: number, h: number, color: string, r: number) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const p of pts) {
    ctx.moveTo(p.x * w + r, p.y * h);
    ctx.arc(p.x * w, p.y * h, r, 0, Math.PI * 2);
  }
  ctx.fill();
}

/** Label with a filled background, kept inside the canvas. */
export function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, size: number) {
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  const tw = ctx.measureText(text).width + size * 0.8;
  const th = size * 1.5;
  const lx = Math.max(0, Math.min(ctx.canvas.width - tw, x));
  const ly = y - th < 0 ? y : y - th;
  ctx.fillStyle = color;
  ctx.fillRect(lx, ly, tw, th);
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(text, lx + size * 0.4, ly + th / 2);
}

export const BOX_COLORS = ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#06b6d4", "#ec4899", "#84cc16"];

/** Draw the source frame into the output canvas, resizing it to the source. */
export function base(out: HTMLCanvasElement, src: CanvasImageSource, w: number, h: number) {
  if (out.width !== w || out.height !== h) {
    out.width = w;
    out.height = h;
  }
  const ctx = out.getContext("2d")!;
  ctx.drawImage(src, 0, 0, w, h);
  return ctx;
}
