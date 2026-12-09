// Shared 3D kit: pure mesh maths (no DOM, no three.js). Runs on the main thread, in workers and in Node tests.
import type { MeshCheck, MeshPart, ModelData, ModelStats, Unit, Vec3 } from "./types";

/** Millimetres per unit. */
export const MM_PER: Record<Unit, number> = { mm: 1, cm: 10, m: 1000, in: 25.4 };

export function convertLength(v: number, from: Unit, to: Unit) {
  return (v * MM_PER[from]) / MM_PER[to];
}

export function triangleCount(p: MeshPart) {
  return p.index ? Math.floor(p.index.length / 3) : Math.floor(p.position.length / 9);
}

export function modelTriangles(m: ModelData) {
  let n = 0;
  for (const p of m.parts) n += triangleCount(p);
  return n;
}

/** Calls fn(a, b, c) with the three vertex indices of every triangle of a part. */
export function forEachTriangle(p: MeshPart, fn: (a: number, b: number, c: number, t: number) => void) {
  const n = triangleCount(p);
  const ix = p.index;
  if (ix) for (let t = 0; t < n; t++) fn(ix[3 * t], ix[3 * t + 1], ix[3 * t + 2], t);
  else for (let t = 0; t < n; t++) fn(3 * t, 3 * t + 1, 3 * t + 2, t);
}

export function bounds(m: ModelData): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of m.parts) {
    const a = p.position;
    for (let i = 0; i < a.length; i += 3) {
      const x = a[i], y = a[i + 1], z = a[i + 2];
      if (x < min[0]) min[0] = x;
      if (y < min[1]) min[1] = y;
      if (z < min[2]) min[2] = z;
      if (x > max[0]) max[0] = x;
      if (y > max[1]) max[1] = y;
      if (z > max[2]) max[2] = z;
    }
  }
  if (!Number.isFinite(min[0])) return { min: [0, 0, 0], max: [0, 0, 0] };
  return { min, max };
}

/** Signed volume (unit^3) and area (unit^2) of one part. Signed volume is positive for outward-facing closed meshes. */
export function partVolumeArea(p: MeshPart): { volume: number; area: number } {
  const a = p.position;
  let vol = 0;
  let area = 0;
  forEachTriangle(p, (i, j, k) => {
    const ax = a[3 * i], ay = a[3 * i + 1], az = a[3 * i + 2];
    const bx = a[3 * j], by = a[3 * j + 1], bz = a[3 * j + 2];
    const cx = a[3 * k], cy = a[3 * k + 1], cz = a[3 * k + 2];
    // Signed tetrahedron with the origin: a . (b x c) / 6
    vol += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    area += Math.sqrt(nx * nx + ny * ny + nz * nz);
  });
  return { volume: vol / 6, area: area / 2 };
}

/**
 * Welds coincident vertices of a part: returns, per vertex, the id of its weld group (0..count-1).
 * Tolerance is relative to the model size (default 1e-6 of the bounding box diagonal, at least 1e-9).
 */
export function weld(position: Float32Array, eps?: number): { ids: Uint32Array; count: number } {
  const n = position.length / 3;
  let e = eps;
  if (e === undefined) {
    let mnx = Infinity, mny = Infinity, mnz = Infinity, mxx = -Infinity, mxy = -Infinity, mxz = -Infinity;
    for (let i = 0; i < position.length; i += 3) {
      const x = position[i], y = position[i + 1], z = position[i + 2];
      if (x < mnx) mnx = x;
      if (y < mny) mny = y;
      if (z < mnz) mnz = z;
      if (x > mxx) mxx = x;
      if (y > mxy) mxy = y;
      if (z > mxz) mxz = z;
    }
    const d = Math.hypot(mxx - mnx, mxy - mny, mxz - mnz);
    e = Math.max(d * 1e-6, 1e-9);
  }
  const inv = 1 / e;
  // Open-addressing hash on quantized integer coordinates.
  let size = 1;
  while (size < n * 2) size <<= 1;
  const mask = size - 1;
  const table = new Int32Array(size).fill(-1);
  const qx = new Int32Array(n), qy = new Int32Array(n), qz = new Int32Array(n);
  const ids = new Uint32Array(n);
  const reps: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = Math.round(position[3 * i] * inv), y = Math.round(position[3 * i + 1] * inv), z = Math.round(position[3 * i + 2] * inv);
    qx[i] = x;
    qy[i] = y;
    qz[i] = z;
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & mask;
    for (;;) {
      const r = table[h];
      if (r === -1) {
        table[h] = i;
        ids[i] = reps.length;
        reps.push(i);
        break;
      }
      if (qx[r] === x && qy[r] === y && qz[r] === z) {
        ids[i] = ids[r];
        break;
      }
      h = (h + 1) & mask;
    }
  }
  return { ids, count: reps.length };
}

/**
 * Manifold check of a part: welds vertices, then counts how each undirected edge is used.
 * Each edge of a closed, consistently wound mesh is used exactly twice, once in each direction.
 */
export function checkPart(p: MeshPart): MeshCheck {
  const { ids, count } = weld(p.position);
  // Edge key -> packed use: count in the low bits, net direction in the high bits.
  const uses = new Map<number, number>();
  const parent = new Int32Array(count);
  for (let i = 0; i < count; i++) parent[i] = i;
  const find = (x: number) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const unite = (a: number, b: number) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  let degenerate = 0;
  const used = new Uint8Array(count);
  const DIR = 1 << 20; // direction counter offset; edge use counts stay far below this
  const add = (a: number, b: number) => {
    const lo = a < b ? a : b, hi = a < b ? b : a;
    const key = lo * count + hi;
    const prev = uses.get(key) ?? 0;
    // low 20 bits: uses; above: forward minus backward (offset)
    uses.set(key, prev + 1 + (a < b ? DIR : -DIR));
  };
  forEachTriangle(p, (i, j, k) => {
    const a = ids[i], b = ids[j], c = ids[k];
    if (a === b || b === c || a === c) {
      degenerate++;
      return;
    }
    used[a] = used[b] = used[c] = 1;
    add(a, b);
    add(b, c);
    add(c, a);
    unite(a, b);
    unite(b, c);
  });
  let open = 0, nonManifold = 0, flipped = 0;
  for (const v of uses.values()) {
    const n = ((v % DIR) + DIR) % DIR;
    const dir = Math.round((v - n) / DIR);
    if (n === 1) open++;
    else if (n > 2) nonManifold++;
    else if (n === 2 && dir !== 0) flipped++;
  }
  let shells = 0;
  for (let i = 0; i < count; i++) if (used[i] && find(i) === i) shells++;
  return { openEdges: open, nonManifoldEdges: nonManifold, flippedEdges: flipped, degenerate, shells, watertight: open === 0 && nonManifold === 0 && flipped === 0 };
}

export function computeStats(m: ModelData, { check = true }: { check?: boolean } = {}): ModelStats {
  const { min, max } = bounds(m);
  let volume = 0, area = 0, triangles = 0, vertices = 0;
  let agg: MeshCheck | undefined;
  for (const p of m.parts) {
    const va = partVolumeArea(p);
    volume += Math.abs(va.volume);
    area += va.area;
    triangles += triangleCount(p);
    vertices += p.position.length / 3;
    if (check) {
      const c = checkPart(p);
      agg = agg
        ? {
            openEdges: agg.openEdges + c.openEdges,
            nonManifoldEdges: agg.nonManifoldEdges + c.nonManifoldEdges,
            flippedEdges: agg.flippedEdges + c.flippedEdges,
            degenerate: agg.degenerate + c.degenerate,
            shells: agg.shells + c.shells,
            watertight: agg.watertight && c.watertight,
          }
        : c;
    }
  }
  return { triangles, vertices, parts: m.parts.length, min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]], volume, area, check: agg };
}

/** Rotates a model from Y-up (glTF, most OBJ) to Z-up in place: (x, y, z) -> (x, -z, y). */
export function yUpToZUp(m: ModelData) {
  for (const p of m.parts) {
    for (const arr of [p.position, p.normal]) {
      if (!arr) continue;
      for (let i = 0; i < arr.length; i += 3) {
        const y = arr[i + 1], z = arr[i + 2];
        arr[i + 1] = -z;
        arr[i + 2] = y;
      }
    }
  }
  return m;
}

/** Inverse of yUpToZUp: (x, y, z) -> (x, z, -y). Returns new arrays. */
export function zUpToYUp(position: Float32Array) {
  const out = new Float32Array(position.length);
  for (let i = 0; i < position.length; i += 3) {
    out[i] = position[i];
    out[i + 1] = position[i + 2];
    out[i + 2] = -position[i + 1];
  }
  return out;
}

/** Copy of a model scaled by `s` (normals kept). */
export function scaleModel(m: ModelData, s: number): ModelData {
  return {
    ...m,
    parts: m.parts.map((p) => {
      const pos = new Float32Array(p.position.length);
      for (let i = 0; i < pos.length; i++) pos[i] = p.position[i] * s;
      return { ...p, position: pos };
    }),
  };
}

/** Flips the winding of every triangle (fixes inside-out meshes). Returns a new part. */
export function flipPart(p: MeshPart): MeshPart {
  if (p.index) {
    const ix = p.index.slice();
    for (let i = 0; i < ix.length; i += 3) {
      const t = ix[i + 1];
      ix[i + 1] = ix[i + 2];
      ix[i + 2] = t;
    }
    return { ...p, index: ix, normal: undefined };
  }
  const pos = p.position.slice();
  const swap = (arr: Float32Array, stride: number) => {
    for (let t = 0; t < arr.length; t += 3 * stride) {
      for (let k = 0; k < stride; k++) {
        const tmp = arr[t + stride + k];
        arr[t + stride + k] = arr[t + 2 * stride + k];
        arr[t + 2 * stride + k] = tmp;
      }
    }
  };
  swap(pos, 3);
  const color = p.color?.slice();
  if (color) swap(color, 3);
  const uv = p.uv?.slice();
  if (uv) swap(uv, 2);
  return { ...p, position: pos, color, uv, normal: undefined };
}

/** Indexed, welded copy of a part (for writers that want shared vertices: 3MF, OBJ). */
export function indexedWelded(p: MeshPart): { position: Float32Array; index: Uint32Array } {
  const { ids, count } = weld(p.position);
  const pos = new Float32Array(count * 3);
  const n = p.position.length / 3;
  for (let i = 0; i < n; i++) {
    const g = ids[i];
    pos[3 * g] = p.position[3 * i];
    pos[3 * g + 1] = p.position[3 * i + 1];
    pos[3 * g + 2] = p.position[3 * i + 2];
  }
  const tris: number[] = [];
  forEachTriangle(p, (a, b, c) => {
    const x = ids[a], y = ids[b], z = ids[c];
    if (x !== y && y !== z && x !== z) tris.push(x, y, z);
  });
  return { position: pos, index: Uint32Array.from(tris) };
}

/** Number to a short display string with up to `d` decimals (trailing zeros dropped). */
export function num(v: number, d = 2) {
  if (!Number.isFinite(v)) return "-";
  const f = Number(v.toFixed(d));
  return f.toLocaleString(undefined, { maximumFractionDigits: d });
}

/** Rotates a model by quarter turns about an axis through the origin (in place on copies). */
export function rotateQuarter(m: ModelData, axis: "x" | "y" | "z", turns = 1): ModelData {
  const k = ((turns % 4) + 4) % 4;
  if (!k) return m;
  const rot = (arr: Float32Array) => {
    const out = arr.slice();
    for (let i = 0; i < out.length; i += 3) {
      let x = out[i], y = out[i + 1], z = out[i + 2];
      for (let r = 0; r < k; r++) {
        if (axis === "x") [y, z] = [-z, y];
        else if (axis === "y") [x, z] = [z, -x];
        else [x, y] = [-y, x];
      }
      out[i] = x;
      out[i + 1] = y;
      out[i + 2] = z;
    }
    return out;
  };
  return { ...m, parts: m.parts.map((p) => ({ ...p, position: rot(p.position), normal: p.normal ? rot(p.normal) : undefined })) };
}
