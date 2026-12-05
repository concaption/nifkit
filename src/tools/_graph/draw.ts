// Canvas renderer for the graphing calculator: grid, axes, curves of every kind, shaded inequalities,
// points of interest (roots, extrema, intercepts, intersections) and hit-test data for tracing.
import { fmtNum, type Kind, type Rel } from "./math";

export type View = { cx: number; cy: number; s: number }; // centre in math units, pixels per unit
export type Style = "solid" | "dash" | "dot";
export type Item = { id: number; kind: Kind; color: string; style: Style; tmin: number; tmax: number; selected: boolean };
export type Opts = { grid: boolean; minor: boolean; numbers: boolean; width: number; labels: boolean; piX: boolean; deg: boolean; text: string; muted: string; bg: string };
export type Poi = { x: number; y: number; type: "root" | "min" | "max" | "yint" | "xint" | "cross"; id: number; color: string };
/** Polylines in pixel space per item, for tracing. */
export type Hits = Map<number, Float32Array[]>;

export const toPx = (v: View, w: number, h: number) => ({ X: (x: number) => (x - v.cx) * v.s + w / 2, Y: (y: number) => h / 2 - (y - v.cy) * v.s });
export const toMath = (v: View, w: number, h: number) => ({ x: (X: number) => (X - w / 2) / v.s + v.cx, y: (Y: number) => (h / 2 - Y) / v.s + v.cy });
export const bounds = (v: View, w: number, h: number) => ({ x0: v.cx - w / 2 / v.s, x1: v.cx + w / 2 / v.s, y0: v.cy - h / 2 / v.s, y1: v.cy + h / 2 / v.s });

/** 1, 2, 5 x 10^k step so labels sit about `px` pixels apart. */
export function niceStep(s: number, px = 90) {
  const raw = px / s;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
const PI_STEPS = [1 / 12, 1 / 6, 1 / 4, 1 / 3, 1 / 2, 1, 2, 3, 5, 10, 20, 50, 100];
function piStep(s: number, px = 90) {
  const raw = px / s / Math.PI;
  return (PI_STEPS.find((k) => k >= raw) ?? Math.ceil(raw / 100) * 100) * Math.PI;
}
const gcdI = (a: number, b: number): number => (b ? gcdI(b, a % b) : a);
function piLabel(v: number) {
  const q = v / Math.PI;
  for (const d of [1, 2, 3, 4, 6, 12]) {
    const n = Math.round(q * d);
    if (Math.abs(n / d - q) < 1e-9) {
      if (n === 0) return "0";
      const g = gcdI(Math.abs(n), d);
      const nn = n / g,
        dd = d / g;
      const num = nn === 1 ? "π" : nn === -1 ? "-π" : `${nn}π`;
      return dd === 1 ? num : `${num}/${dd}`;
    }
  }
  return fmtNum(v, 4);
}
function tickLabel(v: number, step: number) {
  if (Math.abs(v) < step * 1e-6) return "0";
  const a = Math.abs(v);
  if (a >= 1e6 || step < 1e-4) return fmtNum(v, 3);
  const dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  return v.toFixed(dec);
}

function dash(ctx: CanvasRenderingContext2D, st: Style, w: number) {
  ctx.setLineDash(st === "dash" ? [w * 4, w * 3] : st === "dot" ? [0.1, w * 2.6] : []);
}

// --------------------------------------------------------------- sampling

type Seg = { xs: number[]; ys: number[] }; // math x, math y (or swapped for fy)

/** Sample f over [a,b], splitting at asymptotes and undefined stretches; refine domain edges. */
function sampleFn(f: (u: number) => number, a: number, b: number, n: number, span: number): Seg[] {
  const segs: Seg[] = [];
  let cur: Seg | null = null;
  const du = (b - a) / n;
  let pu = NaN,
    pv = NaN;
  const edge = (good: number, bad: number) => {
    // bisect toward the edge of the domain so sqrt(x) starts at 0
    for (let i = 0; i < 18; i++) {
      const m = (good + bad) / 2;
      if (Number.isFinite(f(m))) good = m;
      else bad = m;
    }
    return good;
  };
  for (let i = 0; i <= n; i++) {
    const u = a + i * du;
    const v = f(u);
    const ok = Number.isFinite(v);
    if (ok) {
      if (!cur) {
        cur = { xs: [], ys: [] };
        segs.push(cur);
        if (i > 0 && !Number.isFinite(pv)) {
          const e = edge(u, pu);
          const ev = f(e);
          if (Number.isFinite(ev)) {
            cur.xs.push(e);
            cur.ys.push(ev);
          }
        }
      } else if (Math.abs(v - pv) > span) {
        // big jump: asymptote if the midpoint is not between the two values
        const mid = f((u + pu) / 2);
        const lo = Math.min(v, pv),
          hi = Math.max(v, pv);
        if (!Number.isFinite(mid) || mid < lo - span * 0.1 || mid > hi + span * 0.1 || Math.sign(v) !== Math.sign(pv)) {
          if (!Number.isFinite(mid) || Math.abs(mid) > Math.abs(v) + Math.abs(pv)) {
            cur = { xs: [], ys: [] };
            segs.push(cur);
          }
        }
      }
      cur.xs.push(u);
      cur.ys.push(v);
    } else if (cur) {
      const e = edge(pu, u);
      const ev = f(e);
      if (Number.isFinite(ev) && e > pu) {
        cur.xs.push(e);
        cur.ys.push(ev);
      }
      cur = null;
    }
    pu = u;
    pv = v;
  }
  return segs;
}

function sampleCurve(fx: (t: number) => number, fy: (t: number) => number, t0: number, t1: number, n: number, jump: number): Seg[] {
  const segs: Seg[] = [];
  let cur: Seg | null = null;
  let px = NaN,
    py = NaN;
  for (let i = 0; i <= n; i++) {
    const t = t0 + ((t1 - t0) * i) / n;
    const x = fx(t),
      y = fy(t);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      cur = null;
      continue;
    }
    if (!cur || Math.hypot(x - px, y - py) > jump) {
      cur = { xs: [], ys: [] };
      segs.push(cur);
    }
    cur.xs.push(x);
    cur.ys.push(y);
    px = x;
    py = y;
  }
  return segs;
}

const CLAMP = 1e5;
const cl = (v: number) => (v > CLAMP ? CLAMP : v < -CLAMP ? -CLAMP : v);

// --------------------------------------------------------------- implicit (marching squares)

function implicitGrid(F: (x: number, y: number) => number, v: View, w: number, h: number, cell: number) {
  const m = toMath(v, w, h);
  const nx = Math.ceil(w / cell) + 1,
    ny = Math.ceil(h / cell) + 1;
  const g = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const y = m.y(j * cell);
    for (let i = 0; i < nx; i++) g[j * nx + i] = F(m.x(i * cell), y);
  }
  return { g, nx, ny };
}
function contour(F: (x: number, y: number) => number, grid: { g: Float64Array; nx: number; ny: number }, v: View, w: number, h: number, cell: number): Float32Array[] {
  const { g, nx, ny } = grid;
  const m = toMath(v, w, h);
  const segs: number[] = [];
  const lerp = (a: number, b: number) => a / (a - b);
  // keep an edge crossing only if F is small there (filters tan-like jumps)
  const real = (X: number, Y: number, fa: number, fb: number) => {
    const fm = F(m.x(X), m.y(Y));
    return Number.isFinite(fm) && Math.abs(fm) <= Math.max(Math.abs(fa), Math.abs(fb)) * 0.75 + 1e-12;
  };
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = g[j * nx + i],
        b = g[j * nx + i + 1],
        c = g[(j + 1) * nx + i + 1],
        d = g[(j + 1) * nx + i];
      if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && Number.isFinite(d))) continue;
      const pts: number[] = [];
      const X = i * cell,
        Y = j * cell;
      if (a > 0 !== b > 0) {
        const px = X + cell * lerp(a, b);
        if (real(px, Y, a, b)) pts.push(px, Y);
      }
      if (b > 0 !== c > 0) {
        const py = Y + cell * lerp(b, c);
        if (real(X + cell, py, b, c)) pts.push(X + cell, py);
      }
      if (d > 0 !== c > 0) {
        const px = X + cell * lerp(d, c);
        if (real(px, Y + cell, d, c)) pts.push(px, Y + cell);
      }
      if (a > 0 !== d > 0) {
        const py = Y + cell * lerp(a, d);
        if (real(X, py, a, d)) pts.push(X, py);
      }
      if (pts.length === 4) segs.push(...pts);
      else if (pts.length === 8) {
        // saddle: decide by the centre value
        const centre = F(m.x(X + cell / 2), m.y(Y + cell / 2));
        if (centre > 0 === a > 0) segs.push(pts[0], pts[1], pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]);
        else segs.push(pts[0], pts[1], pts[6], pts[7], pts[2], pts[3], pts[4], pts[5]);
      }
    }
  }
  return [new Float32Array(segs)];
}
const holds = (v: number, r: Rel) => (r === "<" ? v < 0 : r === "<=" ? v <= 0 : r === ">" ? v > 0 : r === ">=" ? v >= 0 : false);

// --------------------------------------------------------------- points of interest

function bisect(f: (x: number) => number, a: number, b: number) {
  let fa = f(a);
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2;
    const fm = f(m);
    if (fm === 0) return m;
    if (fa > 0 === fm > 0) {
      a = m;
      fa = fm;
    } else b = m;
  }
  return (a + b) / 2;
}
function golden(f: (x: number) => number, a: number, b: number, max: boolean) {
  const g = (Math.sqrt(5) - 1) / 2;
  const s = max ? -1 : 1;
  let c = b - g * (b - a),
    d = a + g * (b - a);
  for (let i = 0; i < 60; i++) {
    if (s * f(c) < s * f(d)) b = d;
    else a = c;
    c = b - g * (b - a);
    d = a + g * (b - a);
  }
  return (a + b) / 2;
}

export function findPois(items: Item[], v: View, w: number, h: number): Poi[] {
  const { x0, x1, y0, y1 } = bounds(v, w, h);
  const fns = items.filter((it) => (it.kind.kind === "fx" && it.kind.rel === "=") || (it.kind.kind === "fndef" && it.kind.f));
  const fOf = (it: Item) => (it.kind as { f: (x: number) => number }).f;
  const out: Poi[] = [];
  const n = Math.min(1600, Math.max(200, Math.round(w)));
  const dx = (x1 - x0) / n;
  const tol = (y1 - y0) * 1e-3;
  const span = (y1 - y0) * 2;
  const smooth = (f: (x: number) => number, a: number, b: number) => {
    const fa = f(a),
      fb = f(b),
      fm = f((a + b) / 2);
    return Number.isFinite(fa) && Number.isFinite(fb) && Number.isFinite(fm) && Math.abs(fa - fb) < span;
  };
  for (const it of fns) {
    if (!it.selected) continue;
    const f = fOf(it);
    const ys = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) ys[i] = f(x0 + i * dx);
    for (let i = 1; i <= n; i++) {
      const a = x0 + (i - 1) * dx,
        b = a + dx;
      const ya = ys[i - 1],
        yb = ys[i];
      if (!Number.isFinite(ya) || !Number.isFinite(yb)) continue;
      // roots
      if ((ya > 0 && yb < 0) || (ya < 0 && yb > 0) || ya === 0) {
        if (smooth(f, a, b)) {
          const r = ya === 0 ? a : bisect(f, a, b);
          if (Math.abs(f(r)) < tol) out.push({ x: r, y: 0, type: "root", id: it.id, color: it.color });
        }
      }
      // extrema
      if (i < n) {
        const yc = ys[i + 1];
        if (Number.isFinite(yc)) {
          const d1 = yb - ya,
            d2 = yc - yb;
          if ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) {
            const max = d1 > 0;
            const xm = golden(f, a, b + dx, max);
            const ym = f(xm);
            if (Number.isFinite(ym) && smooth(f, a, b + dx)) out.push({ x: xm, y: ym, type: max ? "max" : "min", id: it.id, color: it.color });
          }
        }
      }
    }
    const y0v = f(0);
    if (Number.isFinite(y0v) && x0 <= 0 && x1 >= 0) out.push({ x: 0, y: y0v, type: "yint", id: it.id, color: it.color });
    // intersections with every other visible function
    for (const o of fns) {
      if (o === it) continue;
      const g = fOf(o);
      const d = (x: number) => f(x) - g(x);
      let pd = d(x0);
      for (let i = 1; i <= n; i++) {
        const xb = x0 + i * dx;
        const db = d(xb);
        if (Number.isFinite(pd) && Number.isFinite(db) && ((pd > 0 && db < 0) || (pd < 0 && db > 0) || pd === 0)) {
          const a = xb - dx;
          if (smooth(f, a, xb) && smooth(g, a, xb)) {
            const r = pd === 0 ? a : bisect(d, a, xb);
            if (Math.abs(d(r)) < tol) out.push({ x: r, y: f(r), type: "cross", id: it.id, color: it.color });
          }
        }
        pd = db;
      }
    }
  }
  // de-duplicate points closer than 2 px
  const res: Poi[] = [];
  for (const p of out) if (!res.some((q) => Math.abs(q.x - p.x) * v.s < 2 && Math.abs(q.y - p.y) * v.s < 2)) res.push(p);
  return res.slice(0, 300);
}

// --------------------------------------------------------------- draw

export function draw(ctx: CanvasRenderingContext2D, w: number, h: number, v: View, items: Item[], o: Opts, pois: Poi[]): Hits {
  const { X, Y } = toPx(v, w, h);
  const { x0, x1, y0, y1 } = bounds(v, w, h);
  const hits: Hits = new Map();
  ctx.save();
  ctx.fillStyle = o.bg;
  ctx.fillRect(0, 0, w, h);
  const ink = (a: number) => `rgb(${o.text} / ${a})`;

  // grid
  const sx = o.piX ? piStep(v.s) : niceStep(v.s);
  const sy = niceStep(v.s);
  const line = (x: number, yA: number, x2: number, yB: number) => {
    ctx.moveTo(x, yA);
    ctx.lineTo(x2, yB);
  };
  if (o.grid) {
    if (o.minor) {
      ctx.beginPath();
      ctx.strokeStyle = ink(0.05);
      ctx.lineWidth = 1;
      const mx = o.piX ? sx / 4 : sx / (String(sx / Math.pow(10, Math.floor(Math.log10(sx)))).startsWith("2") ? 4 : 5);
      const my = sy / (String(sy / Math.pow(10, Math.floor(Math.log10(sy)))).startsWith("2") ? 4 : 5);
      for (let x = Math.ceil(x0 / mx) * mx; x <= x1; x += mx) line(Math.round(X(x)) + 0.5, 0, Math.round(X(x)) + 0.5, h);
      for (let y = Math.ceil(y0 / my) * my; y <= y1; y += my) line(0, Math.round(Y(y)) + 0.5, w, Math.round(Y(y)) + 0.5);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.strokeStyle = ink(0.13);
    ctx.lineWidth = 1;
    for (let x = Math.ceil(x0 / sx) * sx; x <= x1; x += sx) line(Math.round(X(x)) + 0.5, 0, Math.round(X(x)) + 0.5, h);
    for (let y = Math.ceil(y0 / sy) * sy; y <= y1; y += sy) line(0, Math.round(Y(y)) + 0.5, w, Math.round(Y(y)) + 0.5);
    ctx.stroke();
  }
  // axes
  ctx.beginPath();
  ctx.strokeStyle = ink(0.75);
  ctx.lineWidth = 1.25;
  const ax = Math.round(X(0)) + 0.5,
    ay = Math.round(Y(0)) + 0.5;
  if (ax >= 0 && ax <= w) line(ax, 0, ax, h);
  if (ay >= 0 && ay <= h) line(0, ay, w, ay);
  ctx.stroke();

  // shaded regions first, then curves on top
  const lw = o.width;
  for (const it of items) {
    const k = it.kind;
    if (k.kind === "implicit" && k.rel !== "=") {
      const cell = 3;
      const grid = implicitGrid(k.F, v, w, h, cell);
      const off = document.createElement("canvas");
      off.width = grid.nx;
      off.height = grid.ny;
      const oc = off.getContext("2d")!;
      const img = oc.createImageData(grid.nx, grid.ny);
      const [r, g, b] = hexRgb(it.color);
      for (let i = 0; i < grid.g.length; i++) {
        if (holds(grid.g[i], k.rel)) {
          img.data[i * 4] = r;
          img.data[i * 4 + 1] = g;
          img.data[i * 4 + 2] = b;
          img.data[i * 4 + 3] = 56;
        }
      }
      oc.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(off, 0, 0, grid.nx * cell, grid.ny * cell);
      const lines = contour(k.F, grid, v, w, h, cell);
      strokeSegs(ctx, lines, it.color, lw, k.rel === "<" || k.rel === ">" ? "dash" : it.style);
      hits.set(it.id, pairsToPolys(lines));
    }
    if ((k.kind === "fx" || k.kind === "fy") && k.rel !== "=") {
      const isX = k.kind === "fx";
      const segs = isX ? sampleFn(k.f, x0, x1, Math.round(w * 1.5), (y1 - y0) * 2) : sampleFn(k.f, y0, y1, Math.round(h * 1.5), (x1 - x0) * 2);
      const above = k.rel === ">" || k.rel === ">=";
      ctx.fillStyle = withAlpha(it.color, 0.22);
      for (const s of segs) {
        if (s.xs.length < 2) continue;
        ctx.beginPath();
        if (isX) {
          const edge = above ? 0 : h;
          ctx.moveTo(X(s.xs[0]), edge);
          for (let i = 0; i < s.xs.length; i++) ctx.lineTo(X(s.xs[i]), cl(Y(s.ys[i])));
          ctx.lineTo(X(s.xs[s.xs.length - 1]), edge);
        } else {
          const edge = above ? w : 0;
          ctx.moveTo(edge, Y(s.xs[0]));
          for (let i = 0; i < s.xs.length; i++) ctx.lineTo(cl(X(s.ys[i])), Y(s.xs[i]));
          ctx.lineTo(edge, Y(s.xs[s.xs.length - 1]));
        }
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  for (const it of items) {
    const k = it.kind;
    const w2 = it.selected ? lw + 0.75 : lw;
    let polys: Float32Array[] = [];
    if (k.kind === "fx" || (k.kind === "fndef" && k.f)) {
      const f = (k as { f: (x: number) => number }).f;
      const segs = sampleFn(f, x0, x1, Math.round(w * 2), (y1 - y0) * 2);
      polys = segs.map((s) => {
        const a = new Float32Array(s.xs.length * 2);
        for (let i = 0; i < s.xs.length; i++) {
          a[i * 2] = X(s.xs[i]);
          a[i * 2 + 1] = cl(Y(s.ys[i]));
        }
        return a;
      });
      strokePolys(ctx, polys, it.color, w2, k.kind === "fx" && (k.rel === "<" || k.rel === ">") ? "dash" : it.style);
    } else if (k.kind === "fy") {
      const segs = sampleFn(k.f, y0, y1, Math.round(h * 2), (x1 - x0) * 2);
      polys = segs.map((s) => {
        const a = new Float32Array(s.xs.length * 2);
        for (let i = 0; i < s.xs.length; i++) {
          a[i * 2] = cl(X(s.ys[i]));
          a[i * 2 + 1] = Y(s.xs[i]);
        }
        return a;
      });
      strokePolys(ctx, polys, it.color, w2, k.rel === "<" || k.rel === ">" ? "dash" : it.style);
    } else if (k.kind === "polar" || k.kind === "param") {
      const scale = o.deg && k.kind === "polar" ? 180 / Math.PI : 1;
      const fx = k.kind === "polar" ? (t: number) => k.f(t * scale) * Math.cos(t) : k.fx;
      const fy = k.kind === "polar" ? (t: number) => k.f(t * scale) * Math.sin(t) : k.fy;
      const segs = sampleCurve(fx, fy, it.tmin, it.tmax, 4000, Math.max(x1 - x0, y1 - y0) / 3);
      polys = segs.map((s) => {
        const a = new Float32Array(s.xs.length * 2);
        for (let i = 0; i < s.xs.length; i++) {
          a[i * 2] = cl(X(s.xs[i]));
          a[i * 2 + 1] = cl(Y(s.ys[i]));
        }
        return a;
      });
      strokePolys(ctx, polys, it.color, w2, it.style);
    } else if (k.kind === "implicit" && k.rel === "=") {
      const cell = 4;
      const grid = implicitGrid(k.F, v, w, h, cell);
      const lines = contour(k.F, grid, v, w, h, cell);
      strokeSegs(ctx, lines, it.color, w2, it.style);
      polys = pairsToPolys(lines);
    } else if (k.kind === "point") {
      const px = X(k.x),
        py = Y(k.y);
      ctx.beginPath();
      ctx.fillStyle = it.color;
      ctx.arc(px, py, it.selected ? 6 : 5, 0, Math.PI * 2);
      ctx.fill();
      if (o.labels) {
        ctx.font = "13px ui-sans-serif, system-ui, sans-serif";
        ctx.fillStyle = ink(0.85);
        ctx.fillText(`(${fmtNum(k.x, 4)}, ${fmtNum(k.y, 4)})`, px + 8, py - 8);
      }
      polys = [new Float32Array([px, py])];
    }
    if (polys.length && !hits.has(it.id)) hits.set(it.id, polys);
  }

  // points of interest
  for (const p of pois) {
    ctx.beginPath();
    ctx.arc(X(p.x), Y(p.y), 4, 0, Math.PI * 2);
    ctx.fillStyle = o.bg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.setLineDash([]);
    ctx.strokeStyle = ink(0.55);
    ctx.stroke();
  }

  // axis numbers (on top, with a halo)
  if (o.numbers) {
    ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
    ctx.lineWidth = 3;
    ctx.strokeStyle = o.bg;
    ctx.fillStyle = `rgb(${o.muted})`;
    ctx.setLineDash([]);
    const ly = Math.min(Math.max(ay + 4, 2), h - 16);
    ctx.textBaseline = "top";
    ctx.textAlign = "center";
    for (let x = Math.ceil(x0 / sx) * sx; x <= x1; x += sx) {
      if (Math.abs(x) < sx * 1e-6) continue;
      const s = o.piX ? piLabel(x) : tickLabel(x, sx);
      const px = X(x);
      if (px < 12 || px > w - 12) continue;
      ctx.strokeText(s, px, ly);
      ctx.fillText(s, px, ly);
    }
    ctx.textBaseline = "middle";
    const right = ax - 6 < 30;
    ctx.textAlign = right ? "left" : "right";
    const lx = right ? Math.max(ax + 6, 4) : Math.min(ax - 6, w - 4);
    for (let y = Math.ceil(y0 / sy) * sy; y <= y1; y += sy) {
      if (Math.abs(y) < sy * 1e-6) continue;
      const py = Y(y);
      if (py < 10 || py > h - 10) continue;
      const s = tickLabel(y, sy);
      ctx.strokeText(s, lx, py);
      ctx.fillText(s, lx, py);
    }
    if (ax >= 0 && ax <= w && ay >= 0 && ay <= h) {
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      ctx.strokeText("0", ax - 5, ay + 4);
      ctx.fillText("0", ax - 5, ay + 4);
    }
  }
  ctx.restore();
  return hits;
}

function strokePolys(ctx: CanvasRenderingContext2D, polys: Float32Array[], color: string, lw: number, st: Style) {
  ctx.beginPath();
  for (const p of polys) {
    if (p.length < 2) continue;
    ctx.moveTo(p[0], p[1]);
    if (p.length === 2) ctx.lineTo(p[0] + 0.01, p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  dash(ctx, st, lw);
  ctx.stroke();
  ctx.setLineDash([]);
}
function strokeSegs(ctx: CanvasRenderingContext2D, lines: Float32Array[], color: string, lw: number, st: Style) {
  ctx.beginPath();
  for (const s of lines) for (let i = 0; i + 3 < s.length; i += 4) {
    ctx.moveTo(s[i], s[i + 1]);
    ctx.lineTo(s[i + 2], s[i + 3]);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  dash(ctx, st, lw);
  ctx.stroke();
  ctx.setLineDash([]);
}
const pairsToPolys = (lines: Float32Array[]) => lines;
function hexRgb(c: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(c);
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const withAlpha = (c: string, a: number) => {
  const [r, g, b] = hexRgb(c);
  return `rgba(${r},${g},${b},${a})`;
};

/** Nearest traced point within `max` px: polyline vertices (implicit segment lists hold pairs too). */
export function nearest(hits: Hits, X: number, Y: number, max: number, prefer?: number): { id: number; X: number; Y: number } | null {
  let best: { id: number; X: number; Y: number; d: number } | null = null;
  for (const [id, polys] of hits) {
    for (const p of polys) {
      for (let i = 0; i + 1 < p.length; i += 2) {
        const d = Math.hypot(p[i] - X, p[i + 1] - Y) - (id === prefer ? 4 : 0);
        if (d < max && (!best || d < best.d)) best = { id, X: p[i], Y: p[i + 1], d };
      }
    }
  }
  return best;
}
