// Pressure brush engine for raster canvas tools (animation, paint, mandala...). Strokes are outlined with
// perfect-freehand (MIT) and filled as one polygon, so a stroke has a smooth, pressure-shaped edge and no visible
// dabs. A stylus gives real pressure; a mouse simulates it from speed. Pure apart from the Path2D/ctx drawing.
import { getStroke } from "perfect-freehand";

/** One sampled input point: x, y in canvas pixels, pressure 0-1. */
export type StrokePoint = [number, number, number];

export type BrushStyle = {
  /** Diameter in canvas pixels at full pressure. */
  size: number;
  /** How much pressure thins the line, -1 to 1 (0 = constant width). */
  thinning: number;
  /** Corner smoothing, 0-1. */
  smoothing: number;
  /** Input lag smoothing (steadier lines), 0-1. */
  streamline: number;
  /** Simulate pressure from speed (mouse). Off for pens that report pressure. */
  simulatePressure: boolean;
  /** Round caps at both ends (taper 0) or tapered ends in pixels. */
  taperStart?: number;
  taperEnd?: number;
};

export const DEFAULT_BRUSH: BrushStyle = { size: 8, thinning: 0.55, smoothing: 0.5, streamline: 0.45, simulatePressure: true };

/** The stroke outline polygon (closed). `last` = the stroke has ended (final cap). */
export function strokeOutline(points: readonly StrokePoint[], b: BrushStyle, last = false): number[][] {
  if (!points.length) return [];
  return getStroke(points as unknown as number[][], {
    size: b.size,
    thinning: b.thinning,
    smoothing: b.smoothing,
    streamline: b.streamline,
    simulatePressure: b.simulatePressure,
    last,
    start: { taper: b.taperStart ?? 0, cap: true },
    end: { taper: b.taperEnd ?? 0, cap: true },
  });
}

/** SVG path data of an outline polygon, with quadratic smoothing between points. */
export function outlineToSvgPath(poly: readonly number[][]): string {
  if (poly.length < 2) return "";
  const avg = (a: number, b: number) => (a + b) / 2;
  let d = `M${poly[0][0].toFixed(2)},${poly[0][1].toFixed(2)}Q`;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    d += `${x0.toFixed(2)},${y0.toFixed(2)} ${avg(x0, x1).toFixed(2)},${avg(y0, y1).toFixed(2)} `;
  }
  return d + "Z";
}

/** Fill a stroke on a 2D context. `erase` cuts it out of what is there (destination-out). */
export function paintStroke(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, points: readonly StrokePoint[], b: BrushStyle, color: string, opts: { erase?: boolean; alpha?: number; last?: boolean } = {}) {
  const poly = strokeOutline(points, b, opts.last);
  if (poly.length < 3) {
    // A single tap: a dot.
    if (!points.length) return;
    const [x, y, p] = points[0];
    const r = Math.max(0.5, (b.size / 2) * (b.simulatePressure ? 1 : 0.4 + 0.6 * p));
    ctx.save();
    ctx.globalAlpha = opts.alpha ?? 1;
    ctx.globalCompositeOperation = opts.erase ? "destination-out" : "source-over";
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  ctx.globalCompositeOperation = opts.erase ? "destination-out" : "source-over";
  ctx.fillStyle = color;
  ctx.fill(new Path2D(outlineToSvgPath(poly)));
  ctx.restore();
}

/** Bounding box of a stroke's points grown by the brush radius, clamped to the canvas. */
export function strokeBounds(points: readonly StrokePoint[], size: number, w: number, h: number) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  const pad = size + 4;
  return clampRect(x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2, w, h);
}

export type Rect = { x: number; y: number; w: number; h: number };

export function clampRect(x: number, y: number, w: number, h: number, W: number, H: number): Rect {
  const ax = Math.max(0, Math.floor(x));
  const ay = Math.max(0, Math.floor(y));
  const bx = Math.min(W, Math.ceil(x + w));
  const by = Math.min(H, Math.ceil(y + h));
  return { x: ax, y: ay, w: Math.max(0, bx - ax), h: Math.max(0, by - ay) };
}

/** Pointer event -> stroke points (with coalesced events for smooth fast strokes), in canvas pixels. */
export function eventPoints(e: PointerEvent, toCanvas: (clientX: number, clientY: number) => [number, number]): StrokePoint[] {
  const list = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
  const src = list.length ? list : [e];
  return src.map((ev) => {
    const [x, y] = toCanvas(ev.clientX, ev.clientY);
    const p = ev.pointerType === "pen" ? (ev.pressure > 0 ? ev.pressure : 0.5) : 0.5;
    return [x, y, p] as StrokePoint;
  });
}
