// Geometric properties of plane areas and composite sections (any consistent length unit).
// x to the right, y up. Second moments: Ix = ∫y² dA (about a horizontal axis), Iy = ∫x² dA, Ixy = ∫xy dA.

export type Part =
  | { kind: "rect"; x: number; y: number; b: number; h: number; hole?: boolean }
  | { kind: "circle"; cx: number; cy: number; d: number; hole?: boolean }
  | { kind: "tri"; x1: number; y1: number; x2: number; y2: number; x3: number; y3: number; hole?: boolean }
  | { kind: "semi"; cx: number; cy: number; r: number; dir: "up" | "down" | "left" | "right"; hole?: boolean }
  | { kind: "quarter"; cx: number; cy: number; r: number; q: 1 | 2 | 3 | 4; hole?: boolean };

export type PartProps = { A: number; cx: number; cy: number; Ixc: number; Iyc: number; Ixyc: number };

export function polygonProps(pts: [number, number][]): PartProps {
  let A = 0, Sx = 0, Sy = 0, Ix = 0, Iy = 0, Ixy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
    const cr = x0 * y1 - x1 * y0;
    A += cr / 2;
    Sy += ((x0 + x1) * cr) / 6;
    Sx += ((y0 + y1) * cr) / 6;
    Ix += ((y0 * y0 + y0 * y1 + y1 * y1) * cr) / 12;
    Iy += ((x0 * x0 + x0 * x1 + x1 * x1) * cr) / 12;
    Ixy += ((x0 * y1 + 2 * x0 * y0 + 2 * x1 * y1 + x1 * y0) * cr) / 24;
  }
  if (A < 0) {
    A = -A;
    Sx = -Sx;
    Sy = -Sy;
    Ix = -Ix;
    Iy = -Iy;
    Ixy = -Ixy;
  }
  if (A === 0) return { A: 0, cx: 0, cy: 0, Ixc: 0, Iyc: 0, Ixyc: 0 };
  const cx = Sy / A, cy = Sx / A;
  return { A, cx, cy, Ixc: Ix - A * cy * cy, Iyc: Iy - A * cx * cx, Ixyc: Ixy - A * cx * cy };
}

export function partProps(p: Part): PartProps {
  switch (p.kind) {
    case "rect":
      return { A: p.b * p.h, cx: p.x + p.b / 2, cy: p.y + p.h / 2, Ixc: (p.b * p.h ** 3) / 12, Iyc: (p.h * p.b ** 3) / 12, Ixyc: 0 };
    case "circle":
      return { A: (Math.PI * p.d ** 2) / 4, cx: p.cx, cy: p.cy, Ixc: (Math.PI * p.d ** 4) / 64, Iyc: (Math.PI * p.d ** 4) / 64, Ixyc: 0 };
    case "tri":
      return polygonProps([
        [p.x1, p.y1],
        [p.x2, p.y2],
        [p.x3, p.y3],
      ]);
    case "semi": {
      const r = p.r, A = (Math.PI * r * r) / 2, e = (4 * r) / (3 * Math.PI);
      const Ia = (Math.PI / 8 - 8 / (9 * Math.PI)) * r ** 4, Ib = (Math.PI * r ** 4) / 8;
      const vert = p.dir === "up" || p.dir === "down";
      const s = p.dir === "up" || p.dir === "right" ? 1 : -1;
      return { A, cx: p.cx + (vert ? 0 : s * e), cy: p.cy + (vert ? s * e : 0), Ixc: vert ? Ia : Ib, Iyc: vert ? Ib : Ia, Ixyc: 0 };
    }
    case "quarter": {
      const r = p.r, A = (Math.PI * r * r) / 4, e = (4 * r) / (3 * Math.PI);
      const sx = p.q === 1 || p.q === 4 ? 1 : -1, sy = p.q === 1 || p.q === 2 ? 1 : -1;
      const I = (Math.PI / 16 - 4 / (9 * Math.PI)) * r ** 4;
      return { A, cx: p.cx + sx * e, cy: p.cy + sy * e, Ixc: I, Iyc: I, Ixyc: sx * sy * (r ** 4 / 8 - A * e * e) };
    }
  }
}

/** Outline of a part as a polygon (circles sampled) for drawing. */
export function partOutline(p: Part, n = 64): [number, number][] {
  switch (p.kind) {
    case "rect":
      return [
        [p.x, p.y],
        [p.x + p.b, p.y],
        [p.x + p.b, p.y + p.h],
        [p.x, p.y + p.h],
      ];
    case "circle":
      return Array.from({ length: n }, (_, i) => [p.cx + (p.d / 2) * Math.cos((2 * Math.PI * i) / n), p.cy + (p.d / 2) * Math.sin((2 * Math.PI * i) / n)]);
    case "tri":
      return [
        [p.x1, p.y1],
        [p.x2, p.y2],
        [p.x3, p.y3],
      ];
    case "semi": {
      const a0 = { up: 0, left: Math.PI / 2, down: Math.PI, right: -Math.PI / 2 }[p.dir];
      return Array.from({ length: n + 1 }, (_, i) => [p.cx + p.r * Math.cos(a0 + (Math.PI * i) / n), p.cy + p.r * Math.sin(a0 + (Math.PI * i) / n)] as [number, number]);
    }
    case "quarter": {
      const a0 = ((p.q - 1) * Math.PI) / 2;
      return [[p.cx, p.cy] as [number, number], ...Array.from({ length: n / 2 + 1 }, (_, i) => [p.cx + p.r * Math.cos(a0 + (Math.PI / 2) * (i / (n / 2))), p.cy + p.r * Math.sin(a0 + (Math.PI / 2) * (i / (n / 2)))] as [number, number])];
    }
  }
}

export type Composite = {
  A: number;
  cx: number;
  cy: number;
  Ix: number;
  Iy: number;
  Ixy: number;
  I1: number;
  I2: number;
  thetaP: number;
  parts: (PartProps & { s: number; dx: number; dy: number })[];
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
};

export function composite(parts: Part[]): Composite | null {
  const pp = parts.map((p) => ({ ...partProps(p), s: p.hole ? -1 : 1 }));
  const A = pp.reduce((s, p) => s + p.s * p.A, 0);
  if (!(A > 0)) return null;
  const cx = pp.reduce((s, p) => s + p.s * p.A * p.cx, 0) / A;
  const cy = pp.reduce((s, p) => s + p.s * p.A * p.cy, 0) / A;
  let Ix = 0, Iy = 0, Ixy = 0;
  const out = pp.map((p) => {
    const dx = p.cx - cx, dy = p.cy - cy;
    Ix += p.s * (p.Ixc + p.A * dy * dy);
    Iy += p.s * (p.Iyc + p.A * dx * dx);
    Ixy += p.s * (p.Ixyc + p.A * dx * dy);
    return { ...p, dx, dy };
  });
  const avg = (Ix + Iy) / 2, R = Math.hypot((Ix - Iy) / 2, Ixy);
  const solid = parts.filter((p) => !p.hole).flatMap((p) => partOutline(p));
  const xs = solid.map((q) => q[0]), ys = solid.map((q) => q[1]);
  return {
    A,
    cx,
    cy,
    Ix,
    Iy,
    Ixy,
    I1: avg + R,
    I2: avg - R,
    thetaP: 0.5 * Math.atan2(-2 * Ixy, Ix - Iy),
    parts: out,
    xmin: Math.min(...xs),
    xmax: Math.max(...xs),
    ymin: Math.min(...ys),
    ymax: Math.max(...ys),
  };
}

/** Plastic section modulus about the horizontal (axis "x") or vertical axis for a set of signed rectangles. */
export function plasticModulusRects(rects: { x: number; y: number; b: number; h: number; s: number }[], axis: "x" | "y") {
  const seg = rects.map((r) => (axis === "x" ? { lo: r.y, hi: r.y + r.h, w: r.b, s: r.s } : { lo: r.x, hi: r.x + r.b, w: r.h, s: r.s }));
  const A = seg.reduce((s, r) => s + r.s * r.w * (r.hi - r.lo), 0);
  const below = (c: number) => seg.reduce((s, r) => s + r.s * r.w * Math.max(0, Math.min(c, r.hi) - r.lo), 0);
  let lo = Math.min(...seg.map((r) => r.lo)), hi = Math.max(...seg.map((r) => r.hi));
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (below(mid) < A / 2) lo = mid;
    else hi = mid;
  }
  const c = (lo + hi) / 2;
  const Z = seg.reduce((s, r) => {
    let v: number;
    if (c <= r.lo) v = r.w * (r.hi - r.lo) * ((r.lo + r.hi) / 2 - c);
    else if (c >= r.hi) v = r.w * (r.hi - r.lo) * (c - (r.lo + r.hi) / 2);
    else v = r.w * ((r.hi - c) ** 2 / 2 + (c - r.lo) ** 2 / 2);
    return s + r.s * v;
  }, 0);
  return { Z, pna: c };
}
