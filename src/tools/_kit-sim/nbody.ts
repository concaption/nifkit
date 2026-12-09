// N-body gravity: a CPU world (structure of arrays, leapfrog kick-drift-kick, direct sum for small N and a
// Barnes-Hut quadtree for large N, merging on collision with a spatial hash, energy and momentum) plus a
// WebGPU all-pairs engine for big collisionless runs. Pure maths, no DOM, so it runs in node tests.
import { BUF, Readback, bindGroup, computePipeline, makeBuffer, type GpuInfo } from "./backend";

export const DIRECT_MAX = 256;
export const GPU_MIN = 600;

export type BodyInit = { x: number; y: number; vx: number; vy: number; m: number; r?: number; hue?: number };

/** Default radius for a mass: grows with the cube root so area tracks volume. */
export const radiusFor = (m: number) => Math.max(0.6, 1.6 * Math.cbrt(Math.max(m, 0)));

export class World {
  n = 0;
  cap: number;
  x!: Float64Array;
  y!: Float64Array;
  vx!: Float64Array;
  vy!: Float64Array;
  ax!: Float64Array;
  ay!: Float64Array;
  m!: Float64Array;
  r!: Float64Array;
  hue!: Float32Array;
  id!: Uint32Array;
  G = 1;
  eps = 1;
  theta = 0.6;
  merge = true;
  t = 0;
  merges = 0;
  /** Energy carried off by inelastic merges (approximate, pair-local), so the readout can show true drift. */
  lost = 0;
  private nextId = 1;
  private accOk = false;
  private tree: QuadTree | null = null;

  constructor(cap = 64) {
    this.cap = 0;
    this.grow(Math.max(8, cap));
  }

  private grow(cap: number) {
    const old = this.n ? { x: this.x, y: this.y, vx: this.vx, vy: this.vy, ax: this.ax, ay: this.ay, m: this.m, r: this.r, hue: this.hue, id: this.id } : null;
    this.cap = cap;
    this.x = new Float64Array(cap);
    this.y = new Float64Array(cap);
    this.vx = new Float64Array(cap);
    this.vy = new Float64Array(cap);
    this.ax = new Float64Array(cap);
    this.ay = new Float64Array(cap);
    this.m = new Float64Array(cap);
    this.r = new Float64Array(cap);
    this.hue = new Float32Array(cap);
    this.id = new Uint32Array(cap);
    if (old) for (const k of Object.keys(old) as (keyof typeof old)[]) (this[k] as Float64Array).set(old[k] as Float64Array);
  }

  add(b: BodyInit): number {
    if (this.n >= this.cap) this.grow(this.cap * 2);
    const i = this.n++;
    this.x[i] = b.x;
    this.y[i] = b.y;
    this.vx[i] = b.vx;
    this.vy[i] = b.vy;
    this.m[i] = Math.max(0, b.m);
    this.r[i] = b.r ?? radiusFor(b.m);
    this.hue[i] = b.hue ?? 0.1;
    this.id[i] = this.nextId++;
    this.accOk = false;
    return i;
  }

  /** Remove body i by moving the last body into its slot. */
  remove(i: number) {
    const j = --this.n;
    if (i !== j) this.copy(j, i);
    this.accOk = false;
  }

  private copy(from: number, to: number) {
    this.x[to] = this.x[from];
    this.y[to] = this.y[from];
    this.vx[to] = this.vx[from];
    this.vy[to] = this.vy[from];
    this.ax[to] = this.ax[from];
    this.ay[to] = this.ay[from];
    this.m[to] = this.m[from];
    this.r[to] = this.r[from];
    this.hue[to] = this.hue[from];
    this.id[to] = this.id[from];
  }

  clear() {
    this.n = 0;
    this.t = 0;
    this.merges = 0;
    this.lost = 0;
    this.accOk = false;
  }

  /** Positions or velocities changed from outside (GPU download, edits). */
  touched() {
    this.accOk = false;
  }

  method(): "direct" | "tree" {
    return this.n <= DIRECT_MAX ? "direct" : "tree";
  }

  /** Fill ax/ay from current positions. */
  accel() {
    const { n, x, y, m, ax, ay, G } = this;
    const e2 = this.eps * this.eps;
    ax.fill(0, 0, n);
    ay.fill(0, 0, n);
    if (n <= DIRECT_MAX) {
      for (let i = 0; i < n; i++) {
        const xi = x[i],
          yi = y[i],
          mi = m[i];
        let sx = ax[i],
          sy = ay[i];
        for (let j = i + 1; j < n; j++) {
          const dx = x[j] - xi,
            dy = y[j] - yi;
          const d2 = dx * dx + dy * dy + e2;
          const inv = G / (d2 * Math.sqrt(d2));
          sx += dx * inv * m[j];
          sy += dy * inv * m[j];
          ax[j] -= dx * inv * mi;
          ay[j] -= dy * inv * mi;
        }
        ax[i] = sx;
        ay[i] = sy;
      }
    } else {
      const tr = (this.tree ??= new QuadTree());
      tr.build(this);
      for (let i = 0; i < n; i++) tr.force(this, i, e2);
    }
    this.accOk = true;
  }

  /** One leapfrog (kick-drift-kick) step of size h. Symplectic: energy error stays bounded instead of growing. */
  step(h: number) {
    if (!this.n) {
      this.t += h;
      return;
    }
    if (!this.accOk) this.accel();
    const { n, x, y, vx, vy, ax, ay } = this;
    const hh = h / 2;
    for (let i = 0; i < n; i++) {
      vx[i] += ax[i] * hh;
      vy[i] += ay[i] * hh;
      x[i] += vx[i] * h;
      y[i] += vy[i] * h;
    }
    this.accel();
    for (let i = 0; i < n; i++) {
      vx[i] += ax[i] * hh;
      vy[i] += ay[i] * hh;
    }
    this.t += h;
    if (this.merge) this.collide();
  }

  /** Merge overlapping bodies (momentum and mass conserved, radius from summed volume). Returns merges done. */
  collide(): number {
    const { n, x, y, r } = this;
    if (n < 2) return 0;
    let maxR = 0;
    for (let i = 0; i < n; i++) if (r[i] > maxR) maxR = r[i];
    const cell = Math.max(1e-6, maxR * 2);
    let size = 1;
    while (size < n * 2) size <<= 1;
    const head = new Int32Array(size).fill(-1);
    const next = new Int32Array(n);
    const key = (cx: number, cy: number) => ((Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) >>> 0) & (size - 1);
    for (let i = 0; i < n; i++) {
      const k = key(Math.floor(x[i] / cell), Math.floor(y[i] / cell));
      next[i] = head[k];
      head[k] = i;
    }
    const dead = new Uint8Array(n);
    let done = 0;
    for (let i = 0; i < n; i++) {
      if (dead[i]) continue;
      const cx = Math.floor(x[i] / cell),
        cy = Math.floor(y[i] / cell);
      for (let oy = -1; oy <= 1; oy++)
        for (let ox = -1; ox <= 1; ox++) {
          for (let j = head[key(cx + ox, cy + oy)]; j >= 0; j = next[j]) {
            if (j <= i || dead[j] || dead[i]) continue;
            const dx = x[j] - x[i],
              dy = y[j] - y[i],
              rr = r[i] + r[j];
            if (dx * dx + dy * dy < rr * rr) {
              const [a, b] = this.m[i] >= this.m[j] ? [i, j] : [j, i];
              this.absorb(a, b);
              dead[b] = 1;
              done++;
            }
          }
        }
    }
    if (done) {
      let w = 0;
      for (let i = 0; i < n; i++) if (!dead[i]) (i !== w && this.copy(i, w), w++);
      this.n = w;
      this.merges += done;
      this.accOk = false;
    }
    return done;
  }

  private absorb(a: number, b: number) {
    const { x, y, vx, vy, m, r } = this;
    const ma = m[a],
      mb = m[b],
      M = ma + mb;
    const dx = x[b] - x[a],
      dy = y[b] - y[a];
    const keBefore = 0.5 * (ma * (vx[a] ** 2 + vy[a] ** 2) + mb * (vx[b] ** 2 + vy[b] ** 2));
    const peBefore = -this.G * ma * mb / Math.sqrt(dx * dx + dy * dy + this.eps * this.eps);
    if (M > 0) {
      x[a] = (x[a] * ma + x[b] * mb) / M;
      y[a] = (y[a] * ma + y[b] * mb) / M;
      vx[a] = (vx[a] * ma + vx[b] * mb) / M;
      vy[a] = (vy[a] * ma + vy[b] * mb) / M;
    }
    m[a] = M;
    r[a] = Math.cbrt(r[a] ** 3 + r[b] ** 3);
    const keAfter = 0.5 * M * (vx[a] ** 2 + vy[a] ** 2);
    this.lost += keBefore + peBefore - keAfter;
  }

  /** Kinetic and potential energy (exact pair sum up to 2000 bodies, tree estimate above). */
  energy(): { ke: number; pe: number; total: number } {
    const { n, x, y, vx, vy, m, G } = this;
    const e2 = this.eps * this.eps;
    let ke = 0,
      pe = 0;
    for (let i = 0; i < n; i++) ke += 0.5 * m[i] * (vx[i] * vx[i] + vy[i] * vy[i]);
    if (n <= 2000) {
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          const dx = x[j] - x[i],
            dy = y[j] - y[i];
          pe -= (G * m[i] * m[j]) / Math.sqrt(dx * dx + dy * dy + e2);
        }
    } else {
      const tr = (this.tree ??= new QuadTree());
      tr.build(this);
      for (let i = 0; i < n; i++) pe += 0.5 * m[i] * tr.potential(this, i, e2);
    }
    return { ke, pe, total: ke + pe };
  }

  momentum(): [number, number] {
    let px = 0,
      py = 0;
    for (let i = 0; i < this.n; i++) {
      px += this.m[i] * this.vx[i];
      py += this.m[i] * this.vy[i];
    }
    return [px, py];
  }

  centreOfMass(): [number, number, number] {
    let M = 0,
      sx = 0,
      sy = 0;
    for (let i = 0; i < this.n; i++) {
      M += this.m[i];
      sx += this.m[i] * this.x[i];
      sy += this.m[i] * this.y[i];
    }
    return M > 0 ? [sx / M, sy / M, M] : [0, 0, 0];
  }

  /** Shift every velocity so total momentum is zero (keeps a scene from drifting off screen). */
  zeroMomentum() {
    const [px, py] = this.momentum();
    let M = 0;
    for (let i = 0; i < this.n; i++) M += this.m[i];
    if (M <= 0) return;
    for (let i = 0; i < this.n; i++) {
      this.vx[i] -= px / M;
      this.vy[i] -= py / M;
    }
  }

  /** Acceleration at an arbitrary point from the k heaviest bodies (for launch previews). */
  fieldAt(px: number, py: number, idx: number[]): [number, number] {
    const e2 = this.eps * this.eps;
    let gx = 0,
      gy = 0;
    for (const j of idx) {
      const dx = this.x[j] - px,
        dy = this.y[j] - py;
      const d2 = dx * dx + dy * dy + e2;
      const inv = (this.G * this.m[j]) / (d2 * Math.sqrt(d2));
      gx += dx * inv;
      gy += dy * inv;
    }
    return [gx, gy];
  }

  heaviest(k: number): number[] {
    const idx = Array.from({ length: this.n }, (_, i) => i);
    if (this.n <= k) return idx;
    return idx.sort((a, b) => this.m[b] - this.m[a]).slice(0, k);
  }

  /** Trace a massless test particle (launch preview). Returns flat [x0,y0,x1,y1,...]. */
  predict(px: number, py: number, vx: number, vy: number, h: number, steps: number): number[] {
    const idx = this.heaviest(48);
    const out = [px, py];
    let [gx, gy] = this.fieldAt(px, py, idx);
    for (let s = 0; s < steps; s++) {
      vx += gx * h * 0.5;
      vy += gy * h * 0.5;
      px += vx * h;
      py += vy * h;
      [gx, gy] = this.fieldAt(px, py, idx);
      vx += gx * h * 0.5;
      vy += gy * h * 0.5;
      out.push(px, py);
      let hit = false;
      for (const j of idx) if ((this.x[j] - px) ** 2 + (this.y[j] - py) ** 2 < this.r[j] ** 2) hit = true;
      if (hit) break;
    }
    return out;
  }

  /** Index of the body whose pull dominates at (px, py), or -1. */
  dominant(px: number, py: number): number {
    let best = -1,
      bv = 0;
    for (let i = 0; i < this.n; i++) {
      const d2 = (this.x[i] - px) ** 2 + (this.y[i] - py) ** 2 + this.eps * this.eps;
      const g = this.m[i] / d2;
      if (g > bv) {
        bv = g;
        best = i;
      }
    }
    return best;
  }

  /** Velocity for a circular orbit at (px, py) around body c (counter-clockwise on screen when dir = 1). */
  orbitVelocity(px: number, py: number, c: number, dir = 1): [number, number] {
    if (c < 0) return [0, 0];
    const dx = px - this.x[c],
      dy = py - this.y[c];
    const d = Math.hypot(dx, dy) || 1;
    const v = Math.sqrt((this.G * this.m[c]) / d);
    return [this.vx[c] + (-dy / d) * v * dir, this.vy[c] + (dx / d) * v * dir];
  }

  bounds(): [number, number, number, number] {
    if (!this.n) return [-200, -200, 200, 200];
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let i = 0; i < this.n; i++) {
      x0 = Math.min(x0, this.x[i] - this.r[i]);
      y0 = Math.min(y0, this.y[i] - this.r[i]);
      x1 = Math.max(x1, this.x[i] + this.r[i]);
      y1 = Math.max(y1, this.y[i] + this.r[i]);
    }
    return [x0, y0, x1, y1];
  }

  /** Bounds of the central 95% of bodies (ignores escapers when fitting the view). */
  coreBounds(): [number, number, number, number] {
    if (this.n < 20) return this.bounds();
    const xs = Array.from(this.x.subarray(0, this.n)).sort((a, b) => a - b);
    const ys = Array.from(this.y.subarray(0, this.n)).sort((a, b) => a - b);
    const lo = Math.floor(this.n * 0.025),
      hi = Math.ceil(this.n * 0.975) - 1;
    return [xs[lo], ys[lo], xs[hi], ys[hi]];
  }
}

/* ---------------------------------------------------------------- Barnes-Hut quadtree */

class QuadTree {
  private cap = 0;
  private child = new Int32Array(0);
  private body = new Int32Array(0);
  private nm = new Float64Array(0);
  private mx = new Float64Array(0);
  private my = new Float64Array(0);
  private x0 = new Float64Array(0);
  private y0 = new Float64Array(0);
  private sz = new Float64Array(0);
  private count = 0;
  private stack = new Int32Array(256);
  theta2 = 0.36;

  private alloc(cap: number) {
    this.cap = cap;
    this.child = new Int32Array(cap * 4);
    this.body = new Int32Array(cap);
    this.nm = new Float64Array(cap);
    this.mx = new Float64Array(cap);
    this.my = new Float64Array(cap);
    this.x0 = new Float64Array(cap);
    this.y0 = new Float64Array(cap);
    this.sz = new Float64Array(cap);
  }

  private node(x0: number, y0: number, s: number): number {
    if (this.count >= this.cap) {
      const o = this;
      const keep = { child: o.child, body: o.body, nm: o.nm, mx: o.mx, my: o.my, x0: o.x0, y0: o.y0, sz: o.sz };
      this.alloc(this.cap * 2);
      this.child.set(keep.child);
      this.body.set(keep.body);
      this.nm.set(keep.nm);
      this.mx.set(keep.mx);
      this.my.set(keep.my);
      this.x0.set(keep.x0);
      this.y0.set(keep.y0);
      this.sz.set(keep.sz);
    }
    const k = this.count++;
    this.child.fill(-1, k * 4, k * 4 + 4);
    this.body[k] = -1;
    this.nm[k] = 0;
    this.mx[k] = 0;
    this.my[k] = 0;
    this.x0[k] = x0;
    this.y0[k] = y0;
    this.sz[k] = s;
    return k;
  }

  build(w: World) {
    const n = w.n;
    if (this.cap < n * 4 + 16) this.alloc(n * 4 + 16);
    this.theta2 = w.theta * w.theta;
    this.count = 0;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      x0 = Math.min(x0, w.x[i]);
      y0 = Math.min(y0, w.y[i]);
      x1 = Math.max(x1, w.x[i]);
      y1 = Math.max(y1, w.y[i]);
    }
    const s = Math.max(x1 - x0, y1 - y0, 1e-6) * 1.0001;
    this.node(x0, y0, s);
    for (let i = 0; i < n; i++) this.insert(w, i);
    // turn mass-weighted sums into centres of mass
    for (let k = 0; k < this.count; k++)
      if (this.nm[k] > 0) {
        this.mx[k] /= this.nm[k];
        this.my[k] /= this.nm[k];
      } else {
        this.mx[k] = this.x0[k] + this.sz[k] / 2;
        this.my[k] = this.y0[k] + this.sz[k] / 2;
      }
  }

  private quad(k: number, px: number, py: number): number {
    const h = this.sz[k] / 2;
    return (px >= this.x0[k] + h ? 1 : 0) + (py >= this.y0[k] + h ? 2 : 0);
  }

  private childFor(k: number, q: number): number {
    let c = this.child[k * 4 + q];
    if (c < 0) {
      const h = this.sz[k] / 2;
      c = this.node(this.x0[k] + (q & 1 ? h : 0), this.y0[k] + (q & 2 ? h : 0), h);
      this.child[k * 4 + q] = c;
    }
    return c;
  }

  private insert(w: World, i: number) {
    const px = w.x[i],
      py = w.y[i],
      m = w.m[i];
    let k = 0;
    for (let depth = 0; ; depth++) {
      const internal = this.body[k] === -2;
      const empty = this.body[k] === -1 && this.nm[k] === 0 && !internal;
      if (empty) {
        this.body[k] = i;
        this.nm[k] = m;
        this.mx[k] = px * m;
        this.my[k] = py * m;
        if (m === 0) this.nm[k] = 0;
        return;
      }
      if (!internal && depth > 48) {
        // coincident points: keep as an aggregate leaf
        this.nm[k] += m;
        this.mx[k] += px * m;
        this.my[k] += py * m;
        return;
      }
      if (!internal) {
        // split the leaf: push its body down one level
        const b = this.body[k];
        this.body[k] = -2;
        if (b >= 0) {
          const c = this.childFor(k, this.quad(k, w.x[b], w.y[b]));
          this.body[c] = b;
          this.nm[c] = w.m[b];
          this.mx[c] = w.x[b] * w.m[b];
          this.my[c] = w.y[b] * w.m[b];
        }
      }
      this.nm[k] += m;
      this.mx[k] += px * m;
      this.my[k] += py * m;
      k = this.childFor(k, this.quad(k, px, py));
    }
  }

  private walk(w: World, i: number, e2: number, visit: (m: number, dx: number, dy: number, d2: number) => void) {
    const px = w.x[i],
      py = w.y[i];
    let sp = 0;
    this.stack[sp++] = 0;
    while (sp) {
      const k = this.stack[--sp];
      const m = this.nm[k];
      if (m <= 0) continue;
      const dx = this.mx[k] - px,
        dy = this.my[k] - py;
      const d2 = dx * dx + dy * dy;
      const b = this.body[k];
      if (b >= 0) {
        if (b !== i) visit(m, dx, dy, d2 + e2);
        continue;
      }
      if (b === -2 && this.sz[k] * this.sz[k] >= this.theta2 * d2) {
        if (sp + 4 > this.stack.length) {
          const s = new Int32Array(this.stack.length * 2);
          s.set(this.stack);
          this.stack = s;
        }
        for (let q = 0; q < 4; q++) {
          const c = this.child[k * 4 + q];
          if (c >= 0) this.stack[sp++] = c;
        }
        continue;
      }
      visit(m, dx, dy, d2 + e2);
    }
  }

  force(w: World, i: number, e2: number) {
    let sx = 0,
      sy = 0;
    const G = w.G;
    this.walk(w, i, e2, (m, dx, dy, d2) => {
      const inv = (G * m) / (d2 * Math.sqrt(d2));
      sx += dx * inv;
      sy += dy * inv;
    });
    w.ax[i] = sx;
    w.ay[i] = sy;
  }

  potential(w: World, i: number, e2: number): number {
    let p = 0;
    const G = w.G;
    this.walk(w, i, e2, (m, _dx, _dy, d2) => {
      p -= (G * m) / Math.sqrt(d2);
    });
    return p;
  }
}

/* ---------------------------------------------------------------- WebGPU all-pairs */

const WGSL = /* wgsl */ `
struct U { n: u32, mode: u32, h: f32, G: f32, e2: f32, p0: f32, p1: f32, p2: f32 };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> src: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> dst: array<vec4f>;
@group(0) @binding(3) var<storage, read> mass: array<f32>;
var<workgroup> tile: array<vec3f, 256>;

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3u, @builtin(local_invocation_index) li: u32) {
  let i = gid.x;
  let live = i < u.n;
  var me = vec4f(0.0);
  if (live) { me = src[i]; }
  // mode 0: half drift in place copy (dst = src with x += v h/2)
  // mode 1: kick from all pairs at src positions, then half drift into dst
  if (u.mode == 0u) {
    if (live) { dst[i] = vec4f(me.xy + me.zw * (u.h * 0.5), me.zw); }
    return;
  }
  var acc = vec2f(0.0);
  let tiles = (u.n + 255u) / 256u;
  for (var t = 0u; t < tiles; t++) {
    let j = t * 256u + li;
    if (j < u.n) { tile[li] = vec3f(src[j].xy, mass[j]); } else { tile[li] = vec3f(0.0); }
    workgroupBarrier();
    for (var k = 0u; k < 256u; k++) {
      let o = tile[k];
      let d = o.xy - me.xy;
      let d2 = dot(d, d) + u.e2;
      let inv = inverseSqrt(d2);
      acc += d * (o.z * inv * inv * inv);
    }
    workgroupBarrier();
  }
  if (live) {
    let v = me.zw + acc * (u.G * u.h);
    dst[i] = vec4f(me.xy + v * (u.h * 0.5), v);
  }
}
`;

/**
 * All-pairs gravity on the GPU in float32 (drift-kick-drift leapfrog). No merging inside the shader; the caller
 * reads positions back each frame (one or two frames late) and mirrors them into a World for drawing and energy.
 */
export class GpuNBody {
  readonly kind = "webgpu" as const;
  private d: any;
  private bufs: any[];
  private massBuf: any;
  private unis: any[];
  private pipe: any;
  private bgs: any[][];
  private cur = 0;
  private rb: Readback;
  latest: Float32Array | null = null;
  /** Bumped by upload(); a readback older than this is stale and ignored. */
  private gen = 0;
  constructor(
    gpu: GpuInfo,
    readonly n: number,
  ) {
    const d = (this.d = gpu.device);
    this.bufs = [0, 1].map(() => makeBuffer(d, Math.max(16, n * 16), BUF.STORAGE | BUF.COPY_DST | BUF.COPY_SRC));
    this.massBuf = makeBuffer(d, Math.max(16, n * 4), BUF.STORAGE | BUF.COPY_DST);
    this.unis = [0, 1].map(() => makeBuffer(d, 32, BUF.UNIFORM | BUF.COPY_DST));
    this.pipe = computePipeline(d, WGSL);
    // bgs[cur][mode]: read bufs[cur], write bufs[cur ^ 1]
    this.bgs = [0, 1].map((c) => this.unis.map((u) => bindGroup(d, this.pipe, [u, this.bufs[c], this.bufs[c ^ 1], this.massBuf])));
    this.rb = new Readback(d, Math.max(16, n * 16));
  }
  upload(w: World) {
    const a = new Float32Array(this.n * 4),
      m = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) {
      a[i * 4] = w.x[i];
      a[i * 4 + 1] = w.y[i];
      a[i * 4 + 2] = w.vx[i];
      a[i * 4 + 3] = w.vy[i];
      m[i] = w.m[i];
    }
    this.cur = 0;
    this.d.queue.writeBuffer(this.bufs[0], 0, a);
    this.d.queue.writeBuffer(this.massBuf, 0, m);
    this.latest = a;
    this.gen++;
  }
  step(h: number, G: number, eps: number, steps: number) {
    const d = this.d;
    for (const mode of [0, 1]) {
      const dv = new DataView(new ArrayBuffer(32));
      dv.setUint32(0, this.n, true);
      dv.setUint32(4, mode, true);
      dv.setFloat32(8, h, true);
      dv.setFloat32(12, G, true);
      dv.setFloat32(16, eps * eps, true);
      d.queue.writeBuffer(this.unis[mode], 0, dv.buffer);
    }
    const enc = d.createCommandEncoder();
    const groups = Math.ceil(this.n / 256);
    for (let s = 0; s < steps; s++)
      for (const mode of [0, 1]) {
        const pass = enc.beginComputePass();
        pass.setPipeline(this.pipe);
        pass.setBindGroup(0, this.bgs[this.cur][mode]);
        pass.dispatchWorkgroups(groups);
        pass.end();
        this.cur ^= 1;
      }
    const gen = this.gen;
    this.rb.request(enc, this.bufs[this.cur], 0, this.n * 16);
    d.queue.submit([enc.finish()]);
    this.rb.collect((buf) => {
      if (gen === this.gen) this.latest = new Float32Array(buf);
    });
  }
  /** Copy the latest readback into the world (positions and velocities). */
  download(w: World): boolean {
    const a = this.latest;
    if (!a || w.n !== this.n) return false;
    for (let i = 0; i < this.n; i++) {
      w.x[i] = a[i * 4];
      w.y[i] = a[i * 4 + 1];
      w.vx[i] = a[i * 4 + 2];
      w.vy[i] = a[i * 4 + 3];
    }
    w.touched();
    return true;
  }
  destroy() {
    this.rb.destroy();
    for (const b of [...this.bufs, this.massBuf, ...this.unis])
      try {
        b.destroy();
      } catch {}
  }
}

/* ---------------------------------------------------------------- presets */

export type PresetId = "solar" | "binary" | "figure8" | "galaxies" | "cluster" | "empty";
export type PresetSetup = { h: number; eps: number; merge: boolean; trails: boolean };

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fill `w` with a preset scene and return the integrator settings that suit it. `stars` sizes the galaxy run. */
export function loadPreset(w: World, id: PresetId, seed = 1, stars = 2000): PresetSetup {
  w.clear();
  const R = rng(seed);
  const circ = (M: number, r: number) => Math.sqrt((w.G * M) / r);
  if (id === "solar") {
    const M = 4000;
    w.eps = 0.1;
    w.add({ x: 0, y: 0, vx: 0, vy: 0, m: M, r: 14, hue: 0.12 });
    const planets: [number, number, number][] = [
      [50, 0.3, 0.05],
      [85, 1.5, 0.1],
      [125, 6, 0.58],
      [175, 0.6, 0.02],
      [270, 6, 0.08],
      [420, 4, 0.14],
    ];
    planets.forEach(([r, m, hue], k) => {
      const a = R() * Math.PI * 2;
      const v = circ(M, r);
      const i = w.add({ x: Math.cos(a) * r, y: Math.sin(a) * r, vx: -Math.sin(a) * v, vy: Math.cos(a) * v, m, hue, r: k === 2 ? 1.4 : undefined });
      // a moon around the third planet
      if (k === 2) {
        const rm = 3,
          vm = circ(m, rm);
        w.add({ x: w.x[i] + Math.cos(a) * rm, y: w.y[i] + Math.sin(a) * rm, vx: w.vx[i] - Math.sin(a) * vm, vy: w.vy[i] + Math.cos(a) * vm, m: 0.005, r: 0.5, hue: 0.6 });
      }
    });
    w.zeroMomentum();
    return { h: 0.1, eps: 0.1, merge: true, trails: true };
  }
  if (id === "binary") {
    const m = 1500,
      d = 120;
    w.eps = 0.5;
    const v = Math.sqrt((w.G * m) / (2 * d));
    w.add({ x: -d / 2, y: 0, vx: 0, vy: -v, m, r: 10, hue: 0.08 });
    w.add({ x: d / 2, y: 0, vx: 0, vy: v, m, r: 10, hue: 0.58 });
    for (const [r, pm, hue] of [
      [320, 1, 0.33],
      [430, 2, 0.75],
    ] as const) {
      const a = R() * Math.PI * 2,
        vv = circ(2 * m, r);
      w.add({ x: Math.cos(a) * r, y: Math.sin(a) * r, vx: -Math.sin(a) * vv, vy: Math.cos(a) * vv, m: pm, hue });
    }
    w.zeroMomentum();
    return { h: 0.2, eps: 0.5, merge: true, trails: true };
  }
  if (id === "figure8") {
    // Chenciner and Montgomery (2000) choreography, scaled: lengths by L, masses by M, velocities by sqrt(G M / L)
    const L = 150,
      M = 2000;
    const s = Math.sqrt((w.G * M) / L);
    w.eps = 0.01;
    const x1 = 0.97000436,
      y1 = -0.24308753,
      vx3 = -0.93240737,
      vy3 = -0.86473146;
    w.add({ x: x1 * L, y: y1 * L, vx: (-vx3 / 2) * s, vy: (-vy3 / 2) * s, m: M, r: 6, hue: 0.0 });
    w.add({ x: -x1 * L, y: -y1 * L, vx: (-vx3 / 2) * s, vy: (-vy3 / 2) * s, m: M, r: 6, hue: 0.33 });
    w.add({ x: 0, y: 0, vx: vx3 * s, vy: vy3 * s, m: M, r: 6, hue: 0.62 });
    return { h: 0.08, eps: 0.01, merge: false, trails: true };
  }
  if (id === "galaxies") {
    w.eps = 4;
    const half = Math.max(50, Math.floor(stars / 2));
    const disk = (cx: number, cy: number, vx: number, vy: number, dir: number, hue: number) => {
      const Mc = 3000;
      w.add({ x: cx, y: cy, vx, vy, m: Mc, r: 3, hue });
      const ms = (Mc * 0.15) / half;
      for (let k = 0; k < half; k++) {
        const r = 25 + 175 * Math.sqrt(R());
        const a = R() * Math.PI * 2;
        const v = circ(Mc + Mc * 0.15 * ((r - 25) / 175) ** 2, r);
        w.add({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, vx: vx - Math.sin(a) * v * dir, vy: vy + Math.cos(a) * v * dir, m: ms, r: 0.5, hue: hue + (R() - 0.5) * 0.06 });
      }
    };
    disk(-330, -90, 1.4, 0.25, 1, 0.58);
    disk(330, 90, -1.4, -0.25, -1, 0.05);
    return { h: 0.25, eps: 4, merge: false, trails: false };
  }
  if (id === "cluster") {
    // cold collapse: bodies at rest in a disc that fall in, collide and grow
    w.eps = 1;
    for (let k = 0; k < 220; k++) {
      const r = 260 * Math.sqrt(R()),
        a = R() * Math.PI * 2;
      const spin = 0.08 * Math.sqrt(r);
      w.add({ x: Math.cos(a) * r, y: Math.sin(a) * r, vx: -Math.sin(a) * spin, vy: Math.cos(a) * spin, m: 2 + R() * 18, hue: R() });
    }
    w.zeroMomentum();
    return { h: 0.25, eps: 1, merge: true, trails: true };
  }
  w.eps = 0.5;
  return { h: 0.2, eps: 0.5, merge: true, trails: true };
}

/* ---------------------------------------------------------------- share format */

export type GravityScene = { v: 1; G: number; eps: number; b: number[][] } | { v: 1; preset: PresetId; seed: number; stars: number };

/** Small scenes share every body (5 decimals of precision kept); big runs share preset + seed. */
export function sceneFromWorld(w: World, preset: PresetId | null, seed: number, stars: number): GravityScene {
  if (w.n > 400 && preset) return { v: 1, preset, seed, stars };
  const r = (v: number) => Math.round(v * 1e4) / 1e4;
  const b: number[][] = [];
  for (let i = 0; i < Math.min(w.n, 2000); i++) b.push([r(w.x[i]), r(w.y[i]), r(w.vx[i]), r(w.vy[i]), r(w.m[i]), r(w.r[i]), Math.round(w.hue[i] * 100) / 100]);
  return { v: 1, G: w.G, eps: w.eps, b };
}

export function worldFromScene(w: World, s: GravityScene): boolean {
  if (!s || s.v !== 1) return false;
  if ("preset" in s) {
    loadPreset(w, s.preset, s.seed, Math.min(16000, Math.max(100, s.stars | 0)));
    return true;
  }
  if (!Array.isArray(s.b)) return false;
  w.clear();
  w.G = typeof s.G === "number" ? s.G : 1;
  w.eps = typeof s.eps === "number" ? s.eps : 0.5;
  for (const q of s.b.slice(0, 2000)) {
    if (!Array.isArray(q) || q.length < 5 || q.slice(0, 5).some((v) => typeof v !== "number" || !isFinite(v))) continue;
    w.add({ x: q[0], y: q[1], vx: q[2], vy: q[3], m: q[4], r: q[5], hue: q[6] });
  }
  return true;
}
