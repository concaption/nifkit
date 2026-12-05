// Pure geometry for the SVG editor: 2D affine matrices, the SVG path parser / serialiser (every command, absolute
// and relative, arcs included), arc-to-cubic conversion, path transforms, bounding boxes, the editable node model
// used by the node tool, and shape-to-path helpers. No DOM, no imports: unit-tested with plain node.

// ---------------------------------------------------------------------------------------------------------------
// Matrices: [a, b, c, d, e, f] as in SVG matrix(a b c d e f): x' = a x + c y + e, y' = b x + d y + f.
// ---------------------------------------------------------------------------------------------------------------
export type Mat = [number, number, number, number, number, number];
export type Pt = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };

export const I: Mat = [1, 0, 0, 1, 0, 0];
export const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
export function inv(m: Mat): Mat {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!det) return [...I];
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
}
export const ap = (m: Mat, p: Pt): Pt => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });
export const translate = (x: number, y: number): Mat => [1, 0, 0, 1, x, y];
export const scale = (sx: number, sy = sx): Mat => [sx, 0, 0, sy, 0, 0];
export const rotate = (deg: number): Mat => {
  const r = (deg * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
};
/** M applied about a point: T(p) * M * T(-p). */
export const about = (m: Mat, p: Pt): Mat => mul(translate(p.x, p.y), mul(m, translate(-p.x, -p.y)));
export const isIdentity = (m: Mat, eps = 1e-9) => Math.abs(m[0] - 1) < eps && Math.abs(m[1]) < eps && Math.abs(m[2]) < eps && Math.abs(m[3] - 1) < eps && Math.abs(m[4]) < eps && Math.abs(m[5]) < eps;
export const isTranslate = (m: Mat, eps = 1e-9) => Math.abs(m[0] - 1) < eps && Math.abs(m[1]) < eps && Math.abs(m[2]) < eps && Math.abs(m[3] - 1) < eps;
/** Rotation angle in degrees (of the x axis). */
export const angleOf = (m: Mat) => (Math.atan2(m[1], m[0]) * 180) / Math.PI;
/** A similarity keeps circles circles: uniform scale + rotation (+ optional reflection). */
export function isSimilarity(m: Mat, eps = 1e-7) {
  const sx = Math.hypot(m[0], m[1]),
    sy = Math.hypot(m[2], m[3]);
  return Math.abs(sx - sy) < eps * Math.max(1, sx) && Math.abs(m[0] * m[2] + m[1] * m[3]) < eps * Math.max(1, sx * sy);
}

/** Parse an SVG transform attribute into one matrix. */
export function parseTransform(s: string | null | undefined): Mat {
  let m: Mat = [...I];
  if (!s) return m;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let r: RegExpExecArray | null;
  while ((r = re.exec(s))) {
    const v = (r[2].match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? []).map(Number);
    let n: Mat = [...I];
    switch (r[1]) {
      case "matrix":
        if (v.length === 6) n = v as Mat;
        break;
      case "translate":
        n = translate(v[0] ?? 0, v[1] ?? 0);
        break;
      case "scale":
        n = scale(v[0] ?? 1, v[1] ?? v[0] ?? 1);
        break;
      case "rotate":
        n = v.length >= 3 ? about(rotate(v[0]), { x: v[1], y: v[2] }) : rotate(v[0] ?? 0);
        break;
      case "skewX":
        n = [1, 0, Math.tan(((v[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
        break;
      case "skewY":
        n = [1, Math.tan(((v[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
        break;
    }
    m = mul(m, n);
  }
  return m;
}

/** Format a number: fixed precision, no trailing zeros, no "-0". `lead` drops the leading zero (".5"). */
export function num(n: number, p = 3, lead = false) {
  if (!isFinite(n)) return "0";
  const k = Math.pow(10, p);
  let s = String(Math.round(n * k) / k);
  if (s.includes("e")) s = (Math.round(n * k) / k).toFixed(p).replace(/\.?0+$/, "");
  if (s === "-0") s = "0";
  if (lead) s = s.replace(/^(-?)0\./, "$1.");
  return s;
}

/** Shortest readable transform string for a matrix ("" for identity). */
export function matToString(m: Mat, p = 4) {
  if (isIdentity(m, 1e-9)) return "";
  if (isTranslate(m, 1e-9)) return `translate(${num(m[4], p)}${Math.abs(m[5]) > 1e-9 ? " " + num(m[5], p) : ""})`;
  return `matrix(${m.map((v) => num(v, p + 2)).join(" ")})`;
}

// ---------------------------------------------------------------------------------------------------------------
// Path data
// ---------------------------------------------------------------------------------------------------------------
/** One path command. `c` is the letter as written (case = relative/absolute); `v` its numbers. */
export type Cmd = { c: string; v: number[] };

const ARGC: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

export class PathError extends Error {}

/** Parse path data. Implicit repeats are expanded into one Cmd each (extra M pairs become L). Throws PathError. */
export function parsePath(d: string): Cmd[] {
  const out: Cmd[] = [];
  let i = 0;
  const n = d.length;
  const isWs = (ch: string) => ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f" || ch === ",";
  const skip = () => {
    while (i < n && isWs(d[i])) i++;
  };
  const numRe = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
  const readNum = () => {
    skip();
    numRe.lastIndex = i;
    const m = numRe.exec(d);
    if (!m) throw new PathError(`Expected a number at position ${i}`);
    i = numRe.lastIndex;
    return parseFloat(m[0]);
  };
  const readFlag = () => {
    skip();
    const ch = d[i];
    if (ch !== "0" && ch !== "1") throw new PathError(`Expected an arc flag (0 or 1) at position ${i}`);
    i++;
    return ch === "1" ? 1 : 0;
  };
  const startsNum = () => {
    skip();
    const ch = d[i];
    return ch !== undefined && /[0-9.+-]/.test(ch);
  };
  skip();
  if (i < n && d[i] !== "M" && d[i] !== "m") throw new PathError("Path data must start with M or m");
  while (i < n) {
    skip();
    if (i >= n) break;
    const letter = d[i];
    const lower = letter.toLowerCase();
    if (!(lower in ARGC)) throw new PathError(`Unknown command "${letter}" at position ${i}`);
    i++;
    const argc = ARGC[lower];
    if (argc === 0) {
      out.push({ c: letter, v: [] });
      continue;
    }
    let cur = letter;
    let first = true;
    do {
      const v: number[] = [];
      for (let k = 0; k < argc; k++) v.push(lower === "a" && (k === 3 || k === 4) ? readFlag() : readNum());
      out.push({ c: cur, v });
      if (first && lower === "m") cur = letter === "m" ? "l" : "L";
      first = false;
    } while (startsNum());
  }
  return out;
}

/** Convert to absolute commands (keeps H, V, S, T, A as their absolute forms). */
export function toAbsolute(cmds: Cmd[]): Cmd[] {
  let x = 0,
    y = 0,
    sx = 0,
    sy = 0;
  const out: Cmd[] = [];
  for (const { c, v } of cmds) {
    const rel = c !== c.toUpperCase();
    const C = c.toUpperCase();
    const w = v.slice();
    if (rel) {
      switch (C) {
        case "H":
          w[0] += x;
          break;
        case "V":
          w[0] += y;
          break;
        case "A":
          w[5] += x;
          w[6] += y;
          break;
        default:
          for (let k = 0; k < w.length; k += 2) {
            w[k] += x;
            w[k + 1] += y;
          }
      }
    }
    out.push({ c: C, v: w });
    switch (C) {
      case "Z":
        x = sx;
        y = sy;
        break;
      case "H":
        x = w[0];
        break;
      case "V":
        y = w[0];
        break;
      case "M":
        x = sx = w[0];
        y = sy = w[1];
        break;
      default:
        x = w[w.length - 2];
        y = w[w.length - 1];
    }
  }
  return out;
}

/** Convert to relative commands (the first M stays absolute, as the spec treats it anyway). */
export function toRelative(cmds: Cmd[]): Cmd[] {
  const abs = toAbsolute(cmds);
  let x = 0,
    y = 0,
    sx = 0,
    sy = 0;
  return abs.map(({ c, v }, idx) => {
    const w = v.slice();
    if (c !== "Z" && !(idx === 0 && c === "M")) {
      switch (c) {
        case "H":
          w[0] -= x;
          break;
        case "V":
          w[0] -= y;
          break;
        case "A":
          w[5] -= x;
          w[6] -= y;
          break;
        default:
          for (let k = 0; k < w.length; k += 2) {
            w[k] -= x;
            w[k + 1] -= y;
          }
      }
    }
    switch (c) {
      case "Z":
        x = sx;
        y = sy;
        break;
      case "H":
        x = v[0];
        break;
      case "V":
        y = v[0];
        break;
      case "M":
        x = sx = v[0];
        y = sy = v[1];
        break;
      default:
        x = v[v.length - 2];
        y = v[v.length - 1];
    }
    return { c: idx === 0 && c === "M" ? "M" : c === "Z" ? "z" : c.toLowerCase(), v: w };
  });
}

/** Serialise commands. `minify`: no needless spaces, repeated letters dropped, leading zeros dropped. */
export function serializePath(cmds: Cmd[], opts: { precision?: number; minify?: boolean } = {}) {
  const p = opts.precision ?? 3;
  const min = !!opts.minify;
  let s = "";
  let prev = "";
  let lastTok = "";
  for (const { c, v } of cmds) {
    const lower = c.toLowerCase();
    const nums = v.map((x, k) => (lower === "a" && (k === 3 || k === 4) ? (x ? "1" : "0") : num(x, p, min)));
    if (!min) {
      s += (s ? " " : "") + c + (nums.length ? " " + nums.join(" ") : "");
      continue;
    }
    // A repeated command letter can be dropped, except after M (a repeat there would mean L).
    const repeat = c === prev && lower !== "m" && lower !== "z";
    if (!repeat) {
      s += c;
      lastTok = "";
    }
    nums.forEach((t, k) => {
      const flag = lower === "a" && (k === 3 || k === 4);
      const prevFlag = lower === "a" && (k === 4 || k === 5);
      const joinable = !flag && !prevFlag && (t.startsWith("-") || (t.startsWith(".") && lastTok.includes(".") && !/e/i.test(lastTok)));
      if (lastTok !== "" && !joinable) s += " ";
      s += t;
      lastTok = t;
    });
    prev = c;
  }
  return s;
}

/** Convert an SVG elliptical arc (endpoint form) to cubic beziers. Returns [c1x,c1y,c2x,c2y,x,y] segments. */
export function arcToCubics(x1: number, y1: number, rx: number, ry: number, angle: number, large: number, sweep: number, x2: number, y2: number): number[][] {
  if (x1 === x2 && y1 === y2) return [];
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry) return [[x1, y1, x2, y2, x2, y2]];
  const phi = (angle * Math.PI) / 180;
  const cos = Math.cos(phi),
    sin = Math.sin(phi);
  const dx = (x1 - x2) / 2,
    dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy,
    y1p = -sin * dx + cos * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) {
    const s = Math.sqrt(lam);
    rx *= s;
    ry *= s;
  }
  const rx2 = rx * rx,
    ry2 = ry * ry;
  let co = (rx2 * ry2 - rx2 * y1p * y1p - ry2 * x1p * x1p) / (rx2 * y1p * y1p + ry2 * x1p * x1p);
  co = Math.sqrt(Math.max(0, co)) * (large === sweep ? -1 : 1);
  const cxp = (co * rx * y1p) / ry,
    cyp = (-co * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2,
    cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  else if (sweep && dt < 0) dt += 2 * Math.PI;
  const segs = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9));
  const step = dt / segs;
  const k = (4 / 3) * Math.tan(step / 4);
  const out: number[][] = [];
  let t = t1;
  const pt = (a: number) => {
    const ex = rx * Math.cos(a),
      ey = ry * Math.sin(a);
    return [cos * ex - sin * ey + cx, sin * ex + cos * ey + cy];
  };
  const dv = (a: number) => {
    const ex = -rx * Math.sin(a),
      ey = ry * Math.cos(a);
    return [cos * ex - sin * ey, sin * ex + cos * ey];
  };
  for (let s = 0; s < segs; s++) {
    const a1 = t,
      a2 = t + step;
    const p1 = pt(a1),
      p2 = pt(a2),
      d1 = dv(a1),
      d2 = dv(a2);
    const end = s === segs - 1 ? [x2, y2] : p2;
    out.push([p1[0] + k * d1[0], p1[1] + k * d1[1], p2[0] - k * d2[0], p2[1] - k * d2[1], end[0], end[1]]);
    t = a2;
  }
  return out;
}

/** Normalise to absolute M, L, C and Z only (H/V become L, Q/T/S expand, arcs become cubics). */
export function toCubic(cmds: Cmd[]): Cmd[] {
  const abs = toAbsolute(cmds);
  const out: Cmd[] = [];
  let x = 0,
    y = 0,
    sx = 0,
    sy = 0;
  let pc: [number, number] | null = null; // previous cubic control 2
  let pq: [number, number] | null = null; // previous quadratic control
  for (const { c, v } of abs) {
    let nc: [number, number] | null = null,
      nq: [number, number] | null = null;
    switch (c) {
      case "M":
        out.push({ c: "M", v: [v[0], v[1]] });
        x = sx = v[0];
        y = sy = v[1];
        break;
      case "L":
        out.push({ c: "L", v: [v[0], v[1]] });
        x = v[0];
        y = v[1];
        break;
      case "H":
        out.push({ c: "L", v: [v[0], y] });
        x = v[0];
        break;
      case "V":
        out.push({ c: "L", v: [x, v[0]] });
        y = v[0];
        break;
      case "C":
        out.push({ c: "C", v: v.slice() });
        nc = [v[2], v[3]];
        x = v[4];
        y = v[5];
        break;
      case "S": {
        const c1: [number, number] = pc ? [2 * x - pc[0], 2 * y - pc[1]] : [x, y];
        out.push({ c: "C", v: [c1[0], c1[1], v[0], v[1], v[2], v[3]] });
        nc = [v[0], v[1]];
        x = v[2];
        y = v[3];
        break;
      }
      case "Q":
      case "T": {
        const q: [number, number] = c === "Q" ? [v[0], v[1]] : pq ? [2 * x - pq[0], 2 * y - pq[1]] : [x, y];
        const ex = c === "Q" ? v[2] : v[0],
          ey = c === "Q" ? v[3] : v[1];
        out.push({ c: "C", v: [x + (2 / 3) * (q[0] - x), y + (2 / 3) * (q[1] - y), ex + (2 / 3) * (q[0] - ex), ey + (2 / 3) * (q[1] - ey), ex, ey] });
        nq = q;
        x = ex;
        y = ey;
        break;
      }
      case "A":
        for (const seg of arcToCubics(x, y, v[0], v[1], v[2], v[3], v[4], v[5], v[6])) out.push({ c: "C", v: seg });
        x = v[5];
        y = v[6];
        break;
      case "Z":
        out.push({ c: "Z", v: [] });
        x = sx;
        y = sy;
        break;
    }
    pc = nc;
    pq = nq;
  }
  return out;
}

/** Transform path data by a matrix. Translations keep every command; similarities keep arcs; anything else
 *  (skew, non-uniform scale) turns curves into cubics so the result is exact. Output is absolute. */
export function transformPath(cmds: Cmd[], m: Mat): Cmd[] {
  if (isIdentity(m)) return toAbsolute(cmds);
  const P = (x: number, y: number) => {
    const q = ap(m, { x, y });
    return [q.x, q.y];
  };
  if (isTranslate(m)) {
    return toAbsolute(cmds).map(({ c, v }) => {
      const w = v.slice();
      if (c === "H") w[0] += m[4];
      else if (c === "V") w[0] += m[5];
      else if (c === "A") {
        w[5] += m[4];
        w[6] += m[5];
      } else for (let k = 0; k < w.length; k += 2) (w[k] += m[4]), (w[k + 1] += m[5]);
      return { c, v: w };
    });
  }
  if (isSimilarity(m)) {
    const s = Math.hypot(m[0], m[1]);
    const det = m[0] * m[3] - m[1] * m[2];
    const rot = angleOf(m);
    const axisAligned = Math.abs(m[1]) < 1e-9 && Math.abs(m[2]) < 1e-9;
    let x = 0,
      y = 0,
      sx = 0,
      sy = 0;
    const out: Cmd[] = [];
    for (const { c, v } of toAbsolute(cmds)) {
      let cc = c;
      let w: number[];
      switch (c) {
        case "H":
          w = axisAligned ? [ap(m, { x: v[0], y }).x] : P(v[0], y);
          if (!axisAligned) cc = "L";
          x = v[0];
          break;
        case "V":
          w = axisAligned ? [ap(m, { x, y: v[0] }).y] : P(x, v[0]);
          if (!axisAligned) cc = "L";
          y = v[0];
          break;
        case "A": {
          const e = P(v[5], v[6]);
          const ang = det < 0 ? rot - v[2] : rot + v[2];
          w = [v[0] * s, v[1] * s, ((ang % 360) + 360) % 360, v[3], det < 0 ? 1 - v[4] : v[4], e[0], e[1]];
          x = v[5];
          y = v[6];
          break;
        }
        case "Z":
          w = [];
          x = sx;
          y = sy;
          break;
        default:
          w = [];
          for (let k = 0; k < v.length; k += 2) w.push(...P(v[k], v[k + 1]));
          if (c === "M") (sx = v[0]), (sy = v[1]);
          x = v[v.length - 2];
          y = v[v.length - 1];
      }
      out.push({ c: cc, v: w });
    }
    return out;
  }
  return toCubic(cmds).map(({ c, v }) => {
    const w: number[] = [];
    for (let k = 0; k < v.length; k += 2) w.push(...P(v[k], v[k + 1]));
    return { c, v: w };
  });
}

function cubicExtrema(p0: number, p1: number, p2: number, p3: number): number[] {
  // derivative: 3[(p1-p0)(1-t)^2 + 2(p2-p1)t(1-t) + (p3-p2)t^2]
  const a = -p0 + 3 * p1 - 3 * p2 + p3,
    b = 2 * (p0 - 2 * p1 + p2),
    c = p1 - p0;
  const ts: number[] = [];
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) ts.push(-c / b);
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const r = Math.sqrt(disc);
      ts.push((-b + r) / (2 * a), (-b - r) / (2 * a));
    }
  }
  return ts.filter((t) => t > 0 && t < 1);
}
const bez = (p0: number, p1: number, p2: number, p3: number, t: number) => {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
};

/** Tight bounding box of path data (optionally after a matrix). null for an empty path. */
export function pathBBox(cmds: Cmd[], m?: Mat): Box | null {
  const cub = m ? transformPath(toCubic(cmds), m) : toCubic(cmds);
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const add = (x: number, y: number) => {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  };
  let x = 0,
    y = 0,
    sx = 0,
    sy = 0;
  for (const { c, v } of cub) {
    if (c === "M") {
      x = sx = v[0];
      y = sy = v[1];
      add(x, y);
    } else if (c === "L") {
      x = v[0];
      y = v[1];
      add(x, y);
    } else if (c === "C") {
      add(v[4], v[5]);
      for (const t of cubicExtrema(x, v[0], v[2], v[4])) add(bez(x, v[0], v[2], v[4], t), bez(y, v[1], v[3], v[5], t));
      for (const t of cubicExtrema(y, v[1], v[3], v[5])) add(bez(x, v[0], v[2], v[4], t), bez(y, v[1], v[3], v[5], t));
      x = v[4];
      y = v[5];
    } else if (c === "Z") {
      x = sx;
      y = sy;
    }
  }
  if (x0 === Infinity) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ---------------------------------------------------------------------------------------------------------------
// Editable node model
// ---------------------------------------------------------------------------------------------------------------
export type Node = { x: number; y: number; in: Pt | null; out: Pt | null; smooth: boolean };
export type Sub = { nodes: Node[]; closed: boolean };

const near = (a: Pt, b: Pt, eps = 1e-6) => Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps;

/** Path data to editable subpaths (via cubic normalisation; arcs become curves). */
export function toNodes(cmds: Cmd[]): Sub[] {
  const subs: Sub[] = [];
  let cur: Sub | null = null;
  let sx = 0,
    sy = 0;
  for (const { c, v } of toCubic(cmds)) {
    if (c === "M") {
      cur = { nodes: [{ x: v[0], y: v[1], in: null, out: null, smooth: false }], closed: false };
      subs.push(cur);
      sx = v[0];
      sy = v[1];
    } else if (c === "Z") {
      if (cur) {
        cur.closed = true;
        const ns = cur.nodes;
        if (ns.length > 1 && near(ns[ns.length - 1], ns[0])) {
          const last = ns.pop()!;
          ns[0].in = last.in;
        }
      }
      // A command after Z without M starts a new subpath at the start point.
      cur = null;
    } else {
      if (!cur) {
        cur = { nodes: [{ x: sx, y: sy, in: null, out: null, smooth: false }], closed: false };
        subs.push(cur);
      }
      const prev = cur.nodes[cur.nodes.length - 1];
      if (c === "L") cur.nodes.push({ x: v[0], y: v[1], in: null, out: null, smooth: false });
      else {
        prev.out = near({ x: v[0], y: v[1] }, prev) ? null : { x: v[0], y: v[1] };
        const n: Node = { x: v[4], y: v[5], in: near({ x: v[2], y: v[3] }, { x: v[4], y: v[5] }) ? null : { x: v[2], y: v[3] }, out: null, smooth: false };
        cur.nodes.push(n);
      }
    }
  }
  // An unclosed subpath whose last point is its first behaves like a closed one for editing purposes only if Z.
  for (const s of subs) for (const n of s.nodes) n.smooth = isSmooth(n);
  return subs;
}

/** A node is smooth when both handles exist and are collinear through the anchor. */
export function isSmooth(n: Node) {
  if (!n.in || !n.out) return false;
  const a = { x: n.in.x - n.x, y: n.in.y - n.y },
    b = { x: n.out.x - n.x, y: n.out.y - n.y };
  const la = Math.hypot(a.x, a.y),
    lb = Math.hypot(b.x, b.y);
  if (la < 1e-6 || lb < 1e-6) return false;
  return Math.abs((a.x * b.y - a.y * b.x) / (la * lb)) < 0.02 && a.x * b.x + a.y * b.y < 0;
}

export function fromNodes(subs: Sub[]): Cmd[] {
  const out: Cmd[] = [];
  const seg = (a: Node, b: Node) => {
    if (!a.out && !b.in) out.push({ c: "L", v: [b.x, b.y] });
    else {
      const c1 = a.out ?? a,
        c2 = b.in ?? b;
      out.push({ c: "C", v: [c1.x, c1.y, c2.x, c2.y, b.x, b.y] });
    }
  };
  for (const s of subs) {
    if (!s.nodes.length) continue;
    out.push({ c: "M", v: [s.nodes[0].x, s.nodes[0].y] });
    for (let k = 1; k < s.nodes.length; k++) seg(s.nodes[k - 1], s.nodes[k]);
    if (s.closed) {
      const a = s.nodes[s.nodes.length - 1],
        b = s.nodes[0];
      if ((a.out || b.in) && s.nodes.length > 1) seg(a, b);
      out.push({ c: "Z", v: [] });
    }
  }
  return out;
}

/** Split a cubic at t (de Casteljau). Returns the two halves as 4-point arrays. */
export function splitCubic(p: Pt[], t: number): [Pt[], Pt[]] {
  const L = (a: Pt, b: Pt) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const a = L(p[0], p[1]),
    b = L(p[1], p[2]),
    c = L(p[2], p[3]);
  const d = L(a, b),
    e = L(b, c);
  const f = L(d, e);
  return [
    [p[0], a, d, f],
    [f, e, c, p[3]],
  ];
}

/** Nearest point on a segment between two nodes. Returns t and distance. */
export function nearestOnSeg(a: Node, b: Node, q: Pt) {
  if (!a.out && !b.in) {
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2));
    return { t, d: Math.hypot(a.x + dx * t - q.x, a.y + dy * t - q.y) };
  }
  const p = [a, a.out ?? a, b.in ?? b, b];
  let best = { t: 0, d: Infinity };
  for (let k = 0; k <= 60; k++) {
    const t = k / 60;
    const x = bez(p[0].x, p[1].x, p[2].x, p[3].x, t),
      y = bez(p[0].y, p[1].y, p[2].y, p[3].y, t);
    const dd = Math.hypot(x - q.x, y - q.y);
    if (dd < best.d) best = { t, d: dd };
  }
  // refine
  let lo = Math.max(0, best.t - 1 / 60),
    hi = Math.min(1, best.t + 1 / 60);
  for (let it = 0; it < 20; it++) {
    const m1 = lo + (hi - lo) / 3,
      m2 = hi - (hi - lo) / 3;
    const f = (t: number) => Math.hypot(bez(p[0].x, p[1].x, p[2].x, p[3].x, t) - q.x, bez(p[0].y, p[1].y, p[2].y, p[3].y, t) - q.y);
    if (f(m1) < f(m2)) hi = m2;
    else lo = m1;
  }
  const t = (lo + hi) / 2;
  return { t, d: Math.hypot(bez(p[0].x, p[1].x, p[2].x, p[3].x, t) - q.x, bez(p[0].y, p[1].y, p[2].y, p[3].y, t) - q.y) };
}

/** Insert a node into the segment that starts at node index k of subpath s, at parameter t. */
export function insertNode(sub: Sub, k: number, t: number) {
  const ns = sub.nodes;
  const a = ns[k],
    b = ns[(k + 1) % ns.length];
  if (!a.out && !b.in) {
    ns.splice(k + 1, 0, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, in: null, out: null, smooth: false });
    return k + 1;
  }
  const [h1, h2] = splitCubic([a, a.out ?? a, b.in ?? b, b], t);
  a.out = { ...h1[1] };
  b.in = { ...h2[2] };
  ns.splice(k + 1, 0, { x: h1[3].x, y: h1[3].y, in: { ...h1[2] }, out: { ...h2[1] }, smooth: true });
  return k + 1;
}

/** Make a node smooth: handles collinear, length a third of the distance to its neighbours. */
export function smoothNode(sub: Sub, k: number) {
  const ns = sub.nodes;
  const n = ns[k];
  const prev = ns[k - 1] ?? (sub.closed ? ns[ns.length - 1] : null);
  const next = ns[k + 1] ?? (sub.closed ? ns[0] : null);
  const P = prev ?? { x: n.x - 1, y: n.y },
    N = next ?? { x: n.x + 1, y: n.y };
  let dx = N.x - P.x,
    dy = N.y - P.y;
  const l = Math.hypot(dx, dy) || 1;
  dx /= l;
  dy /= l;
  const lp = prev ? Math.hypot(n.x - prev.x, n.y - prev.y) / 3 : 0;
  const ln = next ? Math.hypot(next.x - n.x, next.y - n.y) / 3 : 0;
  n.in = prev ? { x: n.x - dx * lp, y: n.y - dy * lp } : null;
  n.out = next ? { x: n.x + dx * ln, y: n.y + dy * ln } : null;
  n.smooth = true;
}

// ---------------------------------------------------------------------------------------------------------------
// Freehand smoothing (pencil)
// ---------------------------------------------------------------------------------------------------------------
/** Ramer-Douglas-Peucker simplification. */
export function simplify(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    const a = pts[s],
      b = pts[e];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    let md = -1,
      mi = -1;
    for (let k = s + 1; k < e; k++) {
      const d = Math.abs(dy * pts[k].x - dx * pts[k].y + b.x * a.y - b.y * a.x) / len;
      if (d > md) (md = d), (mi = k);
    }
    if (md > tol && mi > 0) {
      keep[mi] = 1;
      stack.push([s, mi], [mi, e]);
    }
  }
  return pts.filter((_, k) => keep[k]);
}

/** Smooth curve through points (Catmull-Rom converted to cubic beziers). `tension` 0..1. */
export function smoothThrough(pts: Pt[], closed = false, tension = 1): Cmd[] {
  if (!pts.length) return [];
  const out: Cmd[] = [{ c: "M", v: [pts[0].x, pts[0].y] }];
  if (pts.length === 1) return out;
  if (pts.length === 2) return [...out, { c: "L", v: [pts[1].x, pts[1].y] }];
  const n = pts.length;
  const get = (k: number) => (closed ? pts[(k + n) % n] : pts[Math.max(0, Math.min(n - 1, k))]);
  const last = closed ? n : n - 1;
  const f = tension / 6;
  for (let k = 0; k < last; k++) {
    const p0 = get(k - 1),
      p1 = get(k),
      p2 = get(k + 1),
      p3 = get(k + 2);
    out.push({ c: "C", v: [p1.x + (p2.x - p0.x) * f, p1.y + (p2.y - p0.y) * f, p2.x - (p3.x - p1.x) * f, p2.y - (p3.y - p1.y) * f, p2.x, p2.y] });
  }
  if (closed) out.push({ c: "Z", v: [] });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Shapes to path data
// ---------------------------------------------------------------------------------------------------------------
export function rectD(x: number, y: number, w: number, h: number, rx = 0, ry = 0): Cmd[] {
  if (!rx && ry) rx = ry;
  if (!ry && rx) ry = rx;
  rx = Math.min(Math.abs(rx), w / 2);
  ry = Math.min(Math.abs(ry), h / 2);
  if (!rx || !ry)
    return [
      { c: "M", v: [x, y] },
      { c: "H", v: [x + w] },
      { c: "V", v: [y + h] },
      { c: "H", v: [x] },
      { c: "Z", v: [] },
    ];
  return [
    { c: "M", v: [x + rx, y] },
    { c: "H", v: [x + w - rx] },
    { c: "A", v: [rx, ry, 0, 0, 1, x + w, y + ry] },
    { c: "V", v: [y + h - ry] },
    { c: "A", v: [rx, ry, 0, 0, 1, x + w - rx, y + h] },
    { c: "H", v: [x + rx] },
    { c: "A", v: [rx, ry, 0, 0, 1, x, y + h - ry] },
    { c: "V", v: [y + ry] },
    { c: "A", v: [rx, ry, 0, 0, 1, x + rx, y] },
    { c: "Z", v: [] },
  ];
}
export function ellipseD(cx: number, cy: number, rx: number, ry: number): Cmd[] {
  return [
    { c: "M", v: [cx - rx, cy] },
    { c: "A", v: [rx, ry, 0, 1, 0, cx + rx, cy] },
    { c: "A", v: [rx, ry, 0, 1, 0, cx - rx, cy] },
    { c: "Z", v: [] },
  ];
}
export function parsePoints(s: string | null | undefined): Pt[] {
  const v = (s ?? "").match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g)?.map(Number) ?? [];
  const pts: Pt[] = [];
  for (let k = 0; k + 1 < v.length; k += 2) pts.push({ x: v[k], y: v[k + 1] });
  return pts;
}
export function polyD(pts: Pt[], closed: boolean): Cmd[] {
  if (!pts.length) return [];
  const out: Cmd[] = pts.map((p, k) => ({ c: k ? "L" : "M", v: [p.x, p.y] }));
  if (closed) out.push({ c: "Z", v: [] });
  return out;
}
/** Regular polygon or star points around (cx, cy), first point straight up. */
export function polygonPoints(cx: number, cy: number, r: number, sides: number, star = false, inner = 0.5, rot = 0): Pt[] {
  const pts: Pt[] = [];
  const n = Math.max(3, Math.round(sides));
  const count = star ? n * 2 : n;
  for (let k = 0; k < count; k++) {
    const a = ((rot - 90) * Math.PI) / 180 + (k * 2 * Math.PI) / count;
    const rr = star && k % 2 ? r * inner : r;
    pts.push({ x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a) });
  }
  return pts;
}

// ---------------------------------------------------------------------------------------------------------------
// Boxes
// ---------------------------------------------------------------------------------------------------------------
export function boxOfPoints(pts: Pt[]): Box | null {
  if (!pts.length) return null;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
export function unionBox(boxes: (Box | null)[]): Box | null {
  const pts: Pt[] = [];
  for (const b of boxes) if (b) pts.push({ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h });
  return boxOfPoints(pts);
}
export const boxCorners = (b: Box): Pt[] => [
  { x: b.x, y: b.y },
  { x: b.x + b.w, y: b.y },
  { x: b.x + b.w, y: b.y + b.h },
  { x: b.x, y: b.y + b.h },
];
export const transformBox = (b: Box, m: Mat) => boxOfPoints(boxCorners(b).map((p) => ap(m, p)))!;
export const intersects = (a: Box, b: Box) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
