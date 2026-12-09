// Shared 3D kit: images to closed solids. A grey grid (0..1), filters for it, and `sheetSolid`, a watertight mesher
// for any "sheet with thickness" laid on a (u, v) grid: flat plates, arcs, cylinders, lamp shades and star-shaped
// outlines (circle, heart) with a pole. Used by image-to-stl and lithophane-maker, and reusable for terrain and
// surface plots. Pure: no DOM, no three.js.
import { partVolumeArea } from "./math";
import type { MeshPart, Vec3 } from "./types";

/** Greyscale image, row-major from the top-left, values 0 (black) .. 1 (white). */
export type Gray = { w: number; h: number; data: Float32Array };

/** Bilinear sample at u, v in 0..1 (v = 0 is the top row). Outside the image clamps to the edge. */
export function sample(g: Gray, u: number, v: number) {
  const x = Math.min(g.w - 1, Math.max(0, u * (g.w - 1)));
  const y = Math.min(g.h - 1, Math.max(0, v * (g.h - 1)));
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const x1 = Math.min(g.w - 1, x0 + 1), y1 = Math.min(g.h - 1, y0 + 1);
  const fx = x - x0, fy = y - y0;
  const d = g.data;
  const a = d[y0 * g.w + x0] * (1 - fx) + d[y0 * g.w + x1] * fx;
  const b = d[y1 * g.w + x0] * (1 - fx) + d[y1 * g.w + x1] * fx;
  return a * (1 - fy) + b * fy;
}

/** Luminance (Rec. 709) from RGBA bytes. Transparent pixels count as `transparentAs` (default white). */
export function grayFromRgba(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, transparentAs = 1): Gray {
  const data = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = rgba[4 * i] / 255, g = rgba[4 * i + 1] / 255, b = rgba[4 * i + 2] / 255, a = rgba[4 * i + 3] / 255;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    data[i] = lum * a + transparentAs * (1 - a);
  }
  return { w, h, data };
}

/** Box blur of `radius` pixels, repeated `passes` times (3 passes approximate a Gaussian). */
export function blur(g: Gray, radius: number, passes = 2): Gray {
  const r = Math.round(radius);
  if (r < 1) return g;
  let src = g.data.slice();
  let tmp = new Float32Array(src.length);
  const { w, h } = g;
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += src[y * w + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        tmp[y * w + x] = acc / (2 * r + 1);
        acc += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        src[y * w + x] = acc / (2 * r + 1);
        acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
  }
  return { w, h, data: src };
}

/**
 * Tone controls: brightness (-1..1), contrast (-1..1), gamma (> 0, 1 = none), invert, and posterize to `levels`
 * steps (0 = smooth).
 */
export function adjust(g: Gray, o: { brightness?: number; contrast?: number; gamma?: number; invert?: boolean; levels?: number }): Gray {
  const out = new Float32Array(g.data.length);
  const br = o.brightness ?? 0;
  const k = Math.tan(((Math.min(0.99, Math.max(-0.99, o.contrast ?? 0)) + 1) * Math.PI) / 4); // 1 at 0
  const gm = o.gamma && o.gamma > 0 ? o.gamma : 1;
  const lv = Math.max(0, Math.round(o.levels ?? 0));
  for (let i = 0; i < out.length; i++) {
    let v = g.data[i] + br;
    v = (v - 0.5) * k + 0.5;
    v = Math.min(1, Math.max(0, v));
    v = Math.pow(v, 1 / gm);
    if (o.invert) v = 1 - v;
    if (lv >= 2) v = Math.round(v * (lv - 1)) / (lv - 1);
    out[i] = v;
  }
  return { w: g.w, h: g.h, data: out };
}

/* ---------------------------------------------------------------- sheet mesher */

export type SheetSpec = {
  /** Grid size: vertices along u and v (at least 2 each). */
  nu: number;
  nv: number;
  /** u wraps around (cylinders, rings, polar outlines). */
  wrapU?: boolean;
  /** Row v = 0 is a single point (polar outlines: the centre). */
  poleV0?: boolean;
  /** Front surface position of grid vertex (i, j). For a pole, j = 0 is called once with i = 0. */
  top: (i: number, j: number) => Vec3;
  /** Back surface position. Ignored when `flatBack` is set. */
  bottom?: (i: number, j: number) => Vec3;
  /**
   * Flat, star-shaped back: only the outline is repeated at this z and closed with a fan from `backCenter`
   * (halves the triangles of flat plates).
   */
  flatBack?: { z: number; center: [number, number] };
  name?: string;
};

/** Watertight, outward-wound solid from a SheetSpec. */
export function sheetSolid(s: SheetSpec): MeshPart {
  const { nu, nv } = s;
  const wrap = !!s.wrapU, pole = !!s.poleV0;
  const pos: number[] = [];
  // Front vertex ids.
  const tid = new Int32Array(nu * nv).fill(-1);
  let poleId = -1;
  if (pole) {
    poleId = pos.length / 3;
    pos.push(...s.top(0, 0));
  }
  for (let i = 0; i < nu; i++)
    for (let j = pole ? 1 : 0; j < nv; j++) {
      tid[i * nv + j] = pos.length / 3;
      pos.push(...s.top(i, j));
    }
  const T = (i: number, j: number) => (pole && j === 0 ? poleId : tid[(((i % nu) + nu) % nu) * nv + j]);
  const idx: number[] = [];
  const iMax = wrap ? nu : nu - 1;
  const tri = (a: number, b: number, c: number) => {
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  };
  // Front faces: quad (i,j) (i+1,j) (i+1,j+1) (i,j+1) -> (00,10,11) (00,11,01).
  for (let i = 0; i < iMax; i++)
    for (let j = 0; j < nv - 1; j++) {
      const a = T(i, j), b = T(i + 1, j), c = T(i + 1, j + 1), d = T(i, j + 1);
      tri(a, b, c);
      tri(a, c, d);
    }
  // Directed front boundary edges, in the direction they appear in the front triangles.
  const edges: [number, number][] = [];
  const bi: [number, number][] = []; // (i, j) of each edge start, for the back lookup
  const push = (i0: number, j0: number, i1: number, j1: number) => {
    edges.push([T(i0, j0), T(i1, j1)]);
    bi.push([i0, j0], [i1, j1]);
  };
  if (!pole) for (let i = 0; i < iMax; i++) push(i, 0, i + 1, 0); // v = 0 row
  for (let i = 0; i < iMax; i++) push(i + 1, nv - 1, i, nv - 1); // v = 1 row
  if (!wrap) {
    for (let j = 0; j < nv - 1; j++) push(nu - 1, j, nu - 1, j + 1); // u = 1 column
    for (let j = 0; j < nv - 1; j++) push(0, j + 1, 0, j); // u = 0 column
  }
  if (s.flatBack) {
    // Back copies of outline vertices + a centre fan.
    const back = new Map<number, number>();
    const bOf = (front: number) => {
      let b = back.get(front);
      if (b === undefined) {
        b = pos.length / 3;
        back.set(front, b);
        pos.push(pos[3 * front], pos[3 * front + 1], s.flatBack!.z);
      }
      return b;
    };
    const center = pos.length / 3;
    pos.push(s.flatBack.center[0], s.flatBack.center[1], s.flatBack.z);
    for (const [a, b] of edges) {
      const A = bOf(a), B = bOf(b);
      tri(b, a, A);
      tri(b, A, B);
      tri(B, A, center);
    }
  } else {
    const bottom = s.bottom!;
    const bid = new Int32Array(nu * nv).fill(-1);
    let bpole = -1;
    if (pole) {
      bpole = pos.length / 3;
      pos.push(...bottom(0, 0));
    }
    for (let i = 0; i < nu; i++)
      for (let j = pole ? 1 : 0; j < nv; j++) {
        bid[i * nv + j] = pos.length / 3;
        pos.push(...bottom(i, j));
      }
    const Bk = (i: number, j: number) => (pole && j === 0 ? bpole : bid[(((i % nu) + nu) % nu) * nv + j]);
    for (let i = 0; i < iMax; i++)
      for (let j = 0; j < nv - 1; j++) {
        const a = Bk(i, j), b = Bk(i + 1, j), c = Bk(i + 1, j + 1), d = Bk(i, j + 1);
        tri(a, c, b);
        tri(a, d, c);
      }
    for (let e = 0; e < edges.length; e++) {
      const [a, b] = edges[e];
      const [ia, ja] = bi[2 * e], [ib, jb] = bi[2 * e + 1];
      const A = Bk(ia, ja), B = Bk(ib, jb);
      tri(b, a, A);
      tri(b, A, B);
    }
  }
  const part: MeshPart = { name: s.name ?? "relief", position: Float32Array.from(pos), index: Uint32Array.from(idx) };
  if (partVolumeArea(part).volume < 0) {
    const ix = part.index!;
    for (let t = 0; t < ix.length; t += 3) [ix[t + 1], ix[t + 2]] = [ix[t + 2], ix[t + 1]];
  }
  return part;
}

/** Joins several parts into one (several shells in one mesh: a plate and its ring). */
export function joinParts(parts: MeshPart[], name = "model"): MeshPart {
  let nv = 0, ni = 0;
  for (const p of parts) {
    nv += p.position.length;
    ni += p.index!.length;
  }
  const position = new Float32Array(nv);
  const index = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const p of parts) {
    position.set(p.position, ov);
    const base = ov / 3;
    for (let k = 0; k < p.index!.length; k++) index[oi + k] = p.index![k] + base;
    ov += p.position.length;
    oi += p.index!.length;
  }
  return { name, position, index };
}

/** Flat ring (washer) at (cx, cy): a hanger loop or keyring hole. */
export function ring(cx: number, cy: number, rIn: number, rOut: number, z0: number, z1: number, seg = 48): MeshPart {
  return sheetSolid({
    nu: seg,
    nv: 2,
    wrapU: true,
    top: (i, j) => {
      const a = (i / seg) * Math.PI * 2, r = j ? rOut : rIn;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a), z1];
    },
    bottom: (i, j) => {
      const a = (i / seg) * Math.PI * 2, r = j ? rOut : rIn;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a), z0];
    },
    name: "ring",
  });
}

/* ---------------------------------------------------------------- outlines */

/** Outline points (counter-clockwise, star-shaped around `center`) for polar meshing. */
export type Outline = { points: [number, number][]; center: [number, number] };

export function circleOutline(r: number, seg: number): Outline {
  const points: [number, number][] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    points.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return { points, center: [0, 0] };
}

/** Heart fitted to width w (height about 0.92 w), centred on its star centre. */
export function heartOutline(w: number, seg: number): Outline {
  // Dense samples of the classic heart curve, then even spacing by arc length (the curve's own parameter bunches
  // points at the top dip, which makes slivers).
  const dense: [number, number][] = [];
  const N = Math.max(seg * 8, 800);
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    dense.push([-x, y]);
  }
  const cum = [0];
  for (let i = 1; i <= N; i++) {
    const a = dense[i - 1], b = dense[i % N];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[N];
  const s = w / 32;
  const points: [number, number][] = [];
  let k = 0;
  for (let i = 0; i < seg; i++) {
    const target = (i / seg) * total;
    while (cum[k + 1] < target) k++;
    const f = (target - cum[k]) / (cum[k + 1] - cum[k] || 1);
    const a = dense[k], b = dense[(k + 1) % N];
    points.push([(a[0] + (b[0] - a[0]) * f) * s, (a[1] + (b[1] - a[1]) * f) * s]);
  }
  return { points, center: [0, 0] };
}

/** Polar sheet over an outline: rings from the centre (pole) to the outline. */
export function outlineSheet(o: Outline, rings: number, height: (x: number, y: number) => number, base: number, name = "relief"): MeshPart {
  const n = o.points.length;
  const at = (i: number, j: number): [number, number] => {
    const f = j / (rings - 1);
    const p = o.points[i % n];
    return [o.center[0] + (p[0] - o.center[0]) * f, o.center[1] + (p[1] - o.center[1]) * f];
  };
  return sheetSolid({
    nu: n,
    nv: rings,
    wrapU: true,
    poleV0: true,
    top: (i, j) => {
      const [x, y] = at(i, j);
      return [x, y, base + height(x, y)];
    },
    flatBack: { z: 0, center: o.center },
    name,
  });
}
