// Pure viewport math (no three.js, no DOM): camera rig, standard views, picking helpers, grid steps, colours.
// Imported by CadViewport and by the Node tests (scripts/test/cad-render-*.test.mjs), so keep it import-free.

export type V3 = [number, number, number];
/** Quaternion [x, y, z, w]. */
export type Q = [number, number, number, number];

/* ------------------------------------------------------------------ vectors */

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export function norm(a: V3): V3 {
  const l = len(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
}
export const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/* ------------------------------------------------------------------ quaternions */

export function qMul(a: Q, b: Q): Q {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}
export function qAxisAngle(axis: V3, angle: number): Q {
  const n = norm(axis), s = Math.sin(angle / 2);
  return [n[0] * s, n[1] * s, n[2] * s, Math.cos(angle / 2)];
}
export function qNormalize(q: Q): Q {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
export function qRotate(q: Q, v: V3): V3 {
  const [x, y, z, w] = q;
  const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}
export const qConj = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]];

/** Quaternion whose rotation maps the unit axes to the orthonormal basis (x, y, z). */
export function qFromBasis(x: V3, y: V3, z: V3): Q {
  const m00 = x[0], m01 = y[0], m02 = z[0], m10 = x[1], m11 = y[1], m12 = z[1], m20 = x[2], m21 = y[2], m22 = z[2];
  const tr = m00 + m11 + m22;
  let q: Q;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s];
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  return qNormalize(q);
}

export function qSlerp(a: Q, b: Q, t: number): Q {
  let [bx, by, bz, bw] = b;
  let c = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (c < 0) {
    c = -c;
    bx = -bx; by = -by; bz = -bz; bw = -bw;
  }
  if (c > 0.9995) return qNormalize([a[0] + (bx - a[0]) * t, a[1] + (by - a[1]) * t, a[2] + (bz - a[2]) * t, a[3] + (bw - a[3]) * t]);
  const th = Math.acos(Math.min(1, c)), s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  return [a[0] * wa + bx * wb, a[1] * wa + by * wb, a[2] * wa + bz * wb, a[3] * wa + bw * wb];
}

/* ------------------------------------------------------------------ camera rig */

/**
 * Camera state shared by the orthographic (default) and perspective cameras. The camera sits at
 * target + back * distance, where back = rotate(quat, +Z) and looks along -back. `height` is the world height
 * visible through the target plane; it is the master zoom for both projections.
 */
export type Rig = { target: V3; quat: Q; height: number };
export const FOV = 35;

export const rigBack = (r: Rig) => qRotate(r.quat, [0, 0, 1]);
export const rigUp = (r: Rig) => qRotate(r.quat, [0, 1, 0]);
export const rigRight = (r: Rig) => qRotate(r.quat, [1, 0, 0]);
/** Perspective distance that shows `height` at the target plane. */
export const perspDistance = (height: number, fovDeg = FOV) => height / 2 / Math.tan((fovDeg * Math.PI) / 360);
export const rigEye = (r: Rig, fovDeg = FOV) => add(r.target, scale(rigBack(r), perspDistance(r.height, fovDeg)));

/** World units per CSS pixel at the target plane. */
export const worldPerPixel = (r: Rig, viewportHeightPx: number) => r.height / Math.max(1, viewportHeightPx);

/**
 * Turntable orbit: yaw around world +Z, then pitch around the camera's right axis, both about `pivot`.
 * The pivot (a picked point, or the target) stays fixed on screen.
 */
export function orbit(r: Rig, yaw: number, pitch: number, pivot: V3 = r.target): Rig {
  const qy = qAxisAngle([0, 0, 1], yaw);
  const right = qRotate(qy, rigRight(r));
  const qp = qAxisAngle(right, pitch);
  const q = qMul(qp, qy);
  const t = add(pivot, qRotate(q, sub(r.target, pivot)));
  return { target: t, quat: qNormalize(qMul(q, r.quat)), height: r.height };
}

/** Pan by a screen delta in CSS pixels (drag right moves the scene right). */
export function pan(r: Rig, dxPx: number, dyPx: number, viewportHeightPx: number): Rig {
  const k = worldPerPixel(r, viewportHeightPx);
  const d = add(scale(rigRight(r), -dxPx * k), scale(rigUp(r), dyPx * k));
  return { ...r, target: add(r.target, d) };
}

/** Zoom by factor f (< 1 zooms in) keeping `anchor` (a world point on the target plane) under the cursor. */
export function zoomAt(r: Rig, f: number, anchor?: V3, min = 1e-4, max = 1e7): Rig {
  const h = Math.min(max, Math.max(min, r.height * f));
  const k = h / r.height;
  const t = anchor ? add(anchor, scale(sub(r.target, anchor), k)) : r.target;
  return { target: t, quat: r.quat, height: h };
}

/** Rig that frames a bounding sphere. */
export function fitRig(r: Rig, center: V3, radius: number, aspect: number, margin = 1.15): Rig {
  const rad = Math.max(radius, 1e-6) * margin;
  const h = aspect >= 1 ? 2 * rad : (2 * rad) / Math.max(aspect, 1e-3);
  return { target: center, quat: r.quat, height: h };
}

export function rigLerp(a: Rig, b: Rig, t: number): Rig {
  const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  return { target: lerp3(a.target, b.target, e), quat: qSlerp(a.quat, b.quat, e), height: a.height * Math.pow(b.height / a.height, e) };
}

/* ------------------------------------------------------------------ standard views (Z up) */

export type StdViewName = "front" | "back" | "left" | "right" | "top" | "bottom" | "iso";

/** Direction from the target to the camera for each standard view. Front looks at the XZ plane from -Y. */
export const STD_DIRS: Record<StdViewName, V3> = {
  front: [0, -1, 0],
  back: [0, 1, 0],
  left: [-1, 0, 0],
  right: [1, 0, 0],
  top: [0, 0, 1],
  bottom: [0, 0, -1],
  iso: norm([1, -1, 1]),
};

/** Camera orientation looking at the target from `dir` (target to eye), Z up (or +Y for straight top/bottom). */
export function quatFromDir(dir: V3, up?: V3): Q {
  const back = norm(dir);
  let u: V3 = up ?? [0, 0, 1];
  if (Math.abs(dot(norm(u), back)) > 0.999) u = back[2] > 0 ? [0, 1, 0] : [0, 1, 0];
  const right = norm(cross(u, back));
  const upv = cross(back, right);
  return qFromBasis(right, upv, back);
}

/** Camera orientation that looks straight at a sketch plane: screen x = frame.x, screen y = frame.y. */
export function quatFromFrame(x: V3, _y: V3, normal: V3): Q {
  // Frames are right-handed (x × y = normal), so y follows from normal × x; the camera looks along -normal.
  const n = norm(normal);
  const xx = norm(sub(x, scale(n, dot(x, n))));
  return qFromBasis(xx, cross(n, xx), n);
}

/** View-cube regions: summing the normals of the touched cube faces gives the view direction. */
export function cubeRegionDir(faces: V3[]): V3 {
  return norm(faces.reduce((s, f) => add(s, f), [0, 0, 0] as V3));
}

/* ------------------------------------------------------------------ grid */

/** 1, 2, 5 × 10^n step at or above x. */
export function niceStep(x: number) {
  if (!(x > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(x)));
  const f = x / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}
/** Minor grid spacing for a view `height` so roughly `lines` minor lines cross the screen. */
export const gridStep = (height: number, lines = 24) => niceStep(height / lines);

/* ------------------------------------------------------------------ picking */

/** Face index owning triangle `tri`, by binary search over faceRanges ([triStart, triCount] pairs). -1 if none. */
export function faceOfTriangle(faceRanges: ArrayLike<number>, tri: number): number {
  let lo = 0, hi = faceRanges.length / 2 - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, s = faceRanges[2 * mid], c = faceRanges[2 * mid + 1];
    if (tri < s) hi = mid - 1;
    else if (tri >= s + c) lo = mid + 1;
    else return mid;
  }
  return -1;
}

/** Edge index owning segment `seg` ([segStart, segCount] pairs). -1 if none. */
export const edgeOfSegment = faceOfTriangle;

/** Squared distance from point p to segment ab in 2D, and the parameter t of the closest point. */
export function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): { d2: number; t: number } {
  const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
  let t = l2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = ax + vx * t - px, dy = ay + vy * t - py;
  return { d2: dx * dx + dy * dy, t };
}

export type PickCand = { kind: "face" | "edge" | "vertex"; d2: number; depth: number };
/**
 * Choose among candidates: vertex beats edge beats face when within the pick radius; among the same kind the
 * nearest on screen wins, then the nearest in depth. Candidates hidden behind the front face (depth larger than
 * `frontDepth` + `depthTol`) are dropped.
 */
export function choosePick<T extends PickCand>(cands: T[], radiusPx: number, frontDepth: number, depthTol: number): T | null {
  const r2 = radiusPx * radiusPx;
  const rank = { vertex: 0, edge: 1, face: 2 } as const;
  let best: T | null = null;
  for (const c of cands) {
    if (c.kind !== "face" && (c.d2 > r2 || c.depth > frontDepth + depthTol)) continue;
    if (!best) {
      best = c;
      continue;
    }
    const a = rank[c.kind], b = rank[best.kind];
    if (a < b || (a === b && (c.d2 < best.d2 - 1e-9 || (Math.abs(c.d2 - best.d2) <= 1e-9 && c.depth < best.depth)))) best = c;
  }
  return best;
}

/** Whether a point is kept by all clip planes (three.js keeps the side where dot(n, p) + constant >= 0). */
export function keptByPlanes(p: V3, planes: { origin: V3; normal: V3 }[]) {
  for (const pl of planes) if (dot(sub(p, pl.origin), scale(pl.normal, -1)) < -1e-9) return false;
  return true;
}

/* ------------------------------------------------------------------ face colours */

/**
 * Fill the colour of every vertex used by face `face` (rgb floats). Faces own disjoint vertex sets after
 * `unshareFaceVertices`, so a face recolour never bleeds into its neighbours.
 */
export function paintFace(colors: Float32Array, index: ArrayLike<number>, faceRanges: ArrayLike<number>, face: number, rgb: V3): [number, number] {
  const s = faceRanges[2 * face], c = faceRanges[2 * face + 1];
  let lo = Infinity, hi = -1;
  for (let i = s * 3; i < (s + c) * 3; i++) {
    const v = index[i];
    colors[3 * v] = rgb[0];
    colors[3 * v + 1] = rgb[1];
    colors[3 * v + 2] = rgb[2];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return hi < 0 ? [0, 0] : [lo, hi - lo + 1];
}

/**
 * Duplicate vertices that are shared by several faces, so per-face colours stay crisp. Returns the original
 * arrays untouched when nothing is shared (the usual case for OCCT tessellation, which meshes face by face).
 */
export function unshareFaceVertices(positions: Float32Array, normals: Float32Array, index: Uint32Array, faceRanges: ArrayLike<number>) {
  const nv = positions.length / 3;
  const owner = new Int32Array(nv).fill(-1);
  let shared = 0;
  const nf = faceRanges.length / 2;
  for (let f = 0; f < nf; f++) {
    const s = faceRanges[2 * f], c = faceRanges[2 * f + 1];
    for (let i = s * 3; i < (s + c) * 3; i++) {
      const v = index[i];
      if (owner[v] === -1) owner[v] = f;
      else if (owner[v] !== f) shared++;
    }
  }
  if (!shared) return { positions, normals, index };
  const pos: number[] = Array.from(positions), nor: number[] = Array.from(normals);
  const idx = new Uint32Array(index);
  const remap = new Map<number, number>();
  for (let f = 0; f < nf; f++) {
    remap.clear();
    const s = faceRanges[2 * f], c = faceRanges[2 * f + 1];
    for (let i = s * 3; i < (s + c) * 3; i++) {
      const v = index[i];
      if (owner[v] === f) continue;
      let nvx = remap.get(v);
      if (nvx === undefined) {
        nvx = pos.length / 3;
        pos.push(positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]);
        nor.push(normals[3 * v] ?? 0, normals[3 * v + 1] ?? 0, normals[3 * v + 2] ?? 1);
        remap.set(v, nvx);
      }
      idx[i] = nvx;
    }
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nor), index: idx };
}

/* ------------------------------------------------------------------ colours */

/** Parse a CSS colour token: "r g b" triplet (the site's --fx-* tokens), "#rrggbb", "rgb(r, g, b)". */
export function parseColor(s: string | null | undefined, fallback: V3 = [0.5, 0.5, 0.5]): V3 {
  const t = (s ?? "").trim();
  if (!t) return fallback;
  let m = t.match(/^#([0-9a-f]{6})$/i);
  if (m) {
    const n = parseInt(m[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  m = t.match(/^#([0-9a-f]{3})$/i);
  if (m) return [0, 1, 2].map((i) => parseInt(m![1][i] + m![1][i], 16) / 255) as V3;
  const nums = t.replace(/rgba?\(|\)/g, "").split(/[\s,/]+/).filter(Boolean).map(Number);
  if (nums.length >= 3 && nums.slice(0, 3).every((x) => Number.isFinite(x))) return [nums[0] / 255, nums[1] / 255, nums[2] / 255];
  return fallback;
}
export const mix = (a: V3, b: V3, t: number): V3 => lerp3(a, b, t);
export const luminance = (c: V3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export const toHex = (c: V3) => "#" + c.map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, "0")).join("");

/** sRGB (theme tokens) to linear (three.js vertex colours and the working colour space). */
export const toLinear = (c: V3): V3 => c.map((x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4))) as V3;
