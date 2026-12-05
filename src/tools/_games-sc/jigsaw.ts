// Jigsaw geometry: grid size from a piece count, random tab directions and the curved outline of a piece.

/** Columns x rows close to `count` pieces with roughly square pieces for the given aspect (w / h). */
export function gridFor(count: number, aspect: number): { cols: number; rows: number } {
  let best = { cols: 1, rows: 1, err: Infinity };
  for (let cols = 2; cols <= 30; cols++) {
    const rows = Math.max(2, Math.round(cols / aspect));
    const pieceAspect = aspect * (rows / cols); // piece w / h
    const err = Math.abs(cols * rows - count) / count + Math.abs(Math.log(pieceAspect)) * 0.6;
    if (err < best.err) best = { cols, rows, err };
  }
  return { cols: best.cols, rows: best.rows };
}

/** Tab signs: h[r][c] is the edge below piece (r, c); v[r][c] the edge right of it. +1 bulges down/right. */
export function tabs(cols: number, rows: number, rnd: (n: number) => number) {
  const h = Array.from({ length: rows - 1 }, () => Array.from({ length: cols }, () => (rnd(2) ? 1 : -1)));
  const v = Array.from({ length: rows }, () => Array.from({ length: cols - 1 }, () => (rnd(2) ? 1 : -1)));
  return { h, v };
}

export type Edges = { top: number; right: number; bottom: number; left: number }; // 0 flat, +1 out, -1 in

export function edgesOf(r: number, c: number, cols: number, rows: number, t: ReturnType<typeof tabs>): Edges {
  return {
    top: r === 0 ? 0 : -t.h[r - 1][c],
    bottom: r === rows - 1 ? 0 : t.h[r][c],
    left: c === 0 ? 0 : -t.v[r][c - 1],
    right: c === cols - 1 ? 0 : t.v[r][c],
  };
}

/**
 * Trace the piece outline into a canvas path. (ox, oy) is the piece's top-left corner, w x h its cell size.
 * Each edge goes start -> end; the tab is a neck and round head built from cubic curves.
 */
export function tracePiece(ctx: CanvasRenderingContext2D | Path2D, ox: number, oy: number, w: number, h: number, e: Edges) {
  const edge = (x0: number, y0: number, x1: number, y1: number, sign: number) => {
    // Unit vectors along the edge (u) and outward normal (n).
    const len = Math.hypot(x1 - x0, y1 - y0);
    const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
    const nx = uy, ny = -ux; // outward for a clockwise outline
    const s = Math.min(w, h) * 0.22 * sign;
    const P = (a: number, b: number): [number, number] => [x0 + ux * len * a + nx * s * b, y0 + uy * len * a + ny * s * b];
    if (!sign) return ctx.lineTo(x1, y1);
    ctx.lineTo(...P(0.36, 0));
    ctx.bezierCurveTo(...P(0.4, 0), ...P(0.42, 0.25), ...P(0.38, 0.55));
    ctx.bezierCurveTo(...P(0.33, 1.05), ...P(0.67, 1.05), ...P(0.62, 0.55));
    ctx.bezierCurveTo(...P(0.58, 0.25), ...P(0.6, 0), ...P(0.64, 0));
    ctx.lineTo(x1, y1);
  };
  ctx.moveTo(ox, oy);
  edge(ox, oy, ox + w, oy, e.top);
  edge(ox + w, oy, ox + w, oy + h, e.right);
  edge(ox + w, oy + h, ox, oy + h, e.bottom);
  edge(ox, oy + h, ox, oy, e.left);
  ctx.closePath();
}
