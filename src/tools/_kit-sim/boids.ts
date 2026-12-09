"use client";
// Boids (Reynolds flocking) with two engines sharing one model:
// - WebGPU: tiled all-pairs compute (workgroup shared memory), positions read back each frame for drawing
// - CPU: uniform spatial grid, O(n) neighbour search
// World units are canvas CSS pixels; speeds are px/s, forces px/s^2.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { BUF, Readback, bindGroup, computePipeline, makeBuffer, type GpuInfo } from "./backend";

export type BoidParams = {
  n: number;
  w: number;
  h: number;
  radius: number; // perception radius
  sep: number; // weights
  ali: number;
  coh: number;
  maxSpeed: number;
  maxForce: number;
  wrap: boolean;
  /** pointer action: 0 none, 1 attract, 2 repel */
  pMode: number;
  px: number;
  py: number;
  pr: number;
};

/** Circles (x, y, r) the flock avoids, and predators (x, y) it flees. */
export type Extras = { obstacles: [number, number, number][]; predators: [number, number][] };

export const MAX_EXTRAS = 128;
const SEP_FRAC = 0.45;

export interface BoidEngine {
  readonly kind: "webgpu" | "cpu";
  readonly n: number;
  /** Latest positions/velocities as [x, y, vx, vy] * n (may lag a frame on the GPU). */
  data(): Float32Array | null;
  step(p: BoidParams, ex: Extras, dt: number, steps: number): void;
  destroy(): void;
}

export function seedBoids(n: number, w: number, h: number, seed: number, speed: number): Float32Array {
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const ang = rnd() * Math.PI * 2;
    a[i * 4] = rnd() * w;
    a[i * 4 + 1] = rnd() * h;
    a[i * 4 + 2] = Math.cos(ang) * speed * 0.7;
    a[i * 4 + 3] = Math.sin(ang) * speed * 0.7;
  }
  return a;
}

/* ================================================================ shared steering (CPU) */

function limit(x: number, y: number, m: number): [number, number] {
  const l = Math.hypot(x, y);
  return l > m && l > 0 ? [(x / l) * m, (y / l) * m] : [x, y];
}

/** Forces from predators, obstacles, the pointer and the walls. Same maths as the WGSL version. */
function extraForce(x: number, y: number, p: BoidParams, ex: Extras): [number, number] {
  let ax = 0,
    ay = 0;
  const F = p.maxForce;
  for (const [ox, oy] of ex.predators) {
    let dx = x - ox,
      dy = y - oy;
    if (p.wrap) {
      dx -= p.w * Math.round(dx / p.w);
      dy -= p.h * Math.round(dy / p.h);
    }
    const d = Math.hypot(dx, dy);
    const R = p.radius * 2.5;
    if (d < R && d > 0) {
      const k = (1 - d / R) * F * 4;
      ax += (dx / d) * k;
      ay += (dy / d) * k;
    }
  }
  for (const [ox, oy, r] of ex.obstacles) {
    const dx = x - ox,
      dy = y - oy;
    const d = Math.hypot(dx, dy);
    const margin = Math.max(20, p.radius * 0.8);
    const gap = d - r;
    if (gap < margin && d > 0) {
      const k = Math.min(3, 1 - gap / margin) * F * 5;
      ax += (dx / d) * k;
      ay += (dy / d) * k;
    }
  }
  if (p.pMode) {
    const dx = p.px - x,
      dy = p.py - y;
    const d = Math.hypot(dx, dy);
    if (d < p.pr && d > 0) {
      const k = (p.pMode === 1 ? 1 : -2.5) * F * 2 * (1 - d / p.pr);
      ax += (dx / d) * k;
      ay += (dy / d) * k;
    }
  }
  if (!p.wrap) {
    const m = 40;
    if (x < m) ax += F * 3 * (1 - x / m);
    if (x > p.w - m) ax -= F * 3 * (1 - (p.w - x) / m);
    if (y < m) ay += F * 3 * (1 - y / m);
    if (y > p.h - m) ay -= F * 3 * (1 - (p.h - y) / m);
  }
  return [ax, ay];
}

function integrate(a: Float32Array, i: number, ax: number, ay: number, p: BoidParams, dt: number) {
  let vx = a[i + 2] + ax * dt,
    vy = a[i + 3] + ay * dt;
  const sp = Math.hypot(vx, vy);
  const lo = p.maxSpeed * 0.35;
  if (sp > p.maxSpeed) {
    vx = (vx / sp) * p.maxSpeed;
    vy = (vy / sp) * p.maxSpeed;
  } else if (sp < lo && sp > 0) {
    vx = (vx / sp) * lo;
    vy = (vy / sp) * lo;
  }
  let x = a[i] + vx * dt,
    y = a[i + 1] + vy * dt;
  if (p.wrap) {
    x = ((x % p.w) + p.w) % p.w;
    y = ((y % p.h) + p.h) % p.h;
  } else {
    x = Math.min(p.w, Math.max(0, x));
    y = Math.min(p.h, Math.max(0, y));
  }
  a[i] = x;
  a[i + 1] = y;
  a[i + 2] = vx;
  a[i + 3] = vy;
}

/** One step for every boid from `src` into `dst` given neighbour sums. Exported for tests. */
export function steer(me: { x: number; y: number; vx: number; vy: number }, nb: { n: number; ax: number; ay: number; cx: number; cy: number; sx: number; sy: number }, p: BoidParams): [number, number] {
  let fx = 0,
    fy = 0;
  if (nb.n > 0) {
    const s = p.maxSpeed,
      F = p.maxForce;
    let [dx, dy] = norm(nb.ax / nb.n, nb.ay / nb.n, s);
    let [lx, ly] = limit(dx - me.vx, dy - me.vy, F);
    fx += lx * p.ali;
    fy += ly * p.ali;
    [dx, dy] = norm(nb.cx / nb.n, nb.cy / nb.n, s);
    [lx, ly] = limit(dx - me.vx, dy - me.vy, F);
    fx += lx * p.coh;
    fy += ly * p.coh;
    if (nb.sx || nb.sy) {
      [dx, dy] = norm(nb.sx, nb.sy, s);
      [lx, ly] = limit(dx - me.vx, dy - me.vy, F * 1.5);
      fx += lx * p.sep;
      fy += ly * p.sep;
    }
  }
  return [fx, fy];
}
function norm(x: number, y: number, m: number): [number, number] {
  const l = Math.hypot(x, y);
  return l > 0 ? [(x / l) * m, (y / l) * m] : [0, 0];
}

/* ================================================================ CPU engine */

export class CpuBoids implements BoidEngine {
  readonly kind = "cpu" as const;
  private a: Float32Array;
  private b: Float32Array;
  private head = new Int32Array(0);
  private next = new Int32Array(0);
  constructor(
    readonly n: number,
    init: Float32Array,
  ) {
    this.a = init.slice();
    this.b = new Float32Array(init.length);
    this.next = new Int32Array(n);
  }
  data() {
    return this.a;
  }
  step(p: BoidParams, ex: Extras, dt: number, steps: number) {
    for (let s = 0; s < steps; s++) this.once(p, ex, dt);
  }
  private once(p: BoidParams, ex: Extras, dt: number) {
    const a = this.a,
      b = this.b,
      n = this.n;
    const R = p.radius,
      R2 = R * R,
      S2 = (R * SEP_FRAC) ** 2;
    const cs = Math.max(R, 8);
    const gw = Math.max(1, Math.ceil(p.w / cs)),
      gh = Math.max(1, Math.ceil(p.h / cs));
    if (this.head.length !== gw * gh) this.head = new Int32Array(gw * gh);
    this.head.fill(-1);
    const cell = (x: number, y: number) => Math.min(gh - 1, Math.max(0, Math.floor(y / cs))) * gw + Math.min(gw - 1, Math.max(0, Math.floor(x / cs)));
    for (let i = 0; i < n; i++) {
      const c = cell(a[i * 4], a[i * 4 + 1]);
      this.next[i] = this.head[c];
      this.head[c] = i;
    }
    const nb = { n: 0, ax: 0, ay: 0, cx: 0, cy: 0, sx: 0, sy: 0 };
    const me = { x: 0, y: 0, vx: 0, vy: 0 };
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      me.x = a[o];
      me.y = a[o + 1];
      me.vx = a[o + 2];
      me.vy = a[o + 3];
      nb.n = nb.ax = nb.ay = nb.cx = nb.cy = nb.sx = nb.sy = 0;
      const gx = Math.min(gw - 1, Math.max(0, Math.floor(me.x / cs))),
        gy = Math.min(gh - 1, Math.max(0, Math.floor(me.y / cs)));
      for (let oy = -1; oy <= 1; oy++) {
        let yy = gy + oy;
        if (yy < 0 || yy >= gh) {
          if (!p.wrap) continue;
          yy = (yy + gh) % gh;
        }
        for (let ox = -1; ox <= 1; ox++) {
          let xx = gx + ox;
          if (xx < 0 || xx >= gw) {
            if (!p.wrap) continue;
            xx = (xx + gw) % gw;
          }
          for (let j = this.head[yy * gw + xx]; j >= 0; j = this.next[j]) {
            if (j === i) continue;
            const q = j * 4;
            let dx = a[q] - me.x,
              dy = a[q + 1] - me.y;
            if (p.wrap) {
              dx -= p.w * Math.round(dx / p.w);
              dy -= p.h * Math.round(dy / p.h);
            }
            const d2 = dx * dx + dy * dy;
            if (d2 >= R2) continue;
            nb.n++;
            nb.ax += a[q + 2];
            nb.ay += a[q + 3];
            nb.cx += dx;
            nb.cy += dy;
            if (d2 < S2) {
              const k = 1 / Math.max(d2, 1e-2);
              nb.sx -= dx * k;
              nb.sy -= dy * k;
            }
          }
        }
      }
      // Small grids (gw or gh < 3) visit some cells twice; the effect is only a stronger pull, acceptable.
      let [fx, fy] = steer(me, nb, p);
      const [ex1, ey1] = extraForce(me.x, me.y, p, ex);
      fx += ex1;
      fy += ey1;
      b[o] = a[o];
      b[o + 1] = a[o + 1];
      b[o + 2] = a[o + 2];
      b[o + 3] = a[o + 3];
      integrate(b, o, fx, fy, p, dt);
    }
    this.a = b;
    this.b = a;
  }
  destroy() {}
}

/* ================================================================ WebGPU engine */

const WGSL = `
struct U { n: f32, w: f32, h: f32, radius: f32, sep: f32, ali: f32, coh: f32, maxSpeed: f32,
           maxForce: f32, dt: f32, wrap: f32, nObs: f32, nPred: f32, px: f32, py: f32, pMode: f32,
           pr: f32, sepFrac: f32, pad0: f32, pad1: f32 };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> src: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> dst: array<vec4f>;
@group(0) @binding(3) var<storage, read> ex: array<vec4f>;
var<workgroup> tile: array<vec4f, 256>;

fn lim(v: vec2f, m: f32) -> vec2f { let l = length(v); if (l > m && l > 0.0) { return v / l * m; } return v; }
fn nrm(v: vec2f, m: f32) -> vec2f { let l = length(v); if (l > 0.0) { return v / l * m; } return vec2f(0.0); }
fn wrapd(d: vec2f) -> vec2f { if (u.wrap > 0.5) { return d - vec2f(u.w, u.h) * round(d / vec2f(u.w, u.h)); } return d; }

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32) {
  let n = u32(u.n);
  let i = g.x;
  var me = vec4f(0.0);
  if (i < n) { me = src[i]; }
  let R2 = u.radius * u.radius;
  let S2 = (u.radius * u.sepFrac) * (u.radius * u.sepFrac);
  var cnt = 0.0; var al = vec2f(0.0); var co = vec2f(0.0); var se = vec2f(0.0);
  let tiles = (n + 255u) / 256u;
  for (var t = 0u; t < tiles; t++) {
    let idx = t * 256u + li;
    if (idx < n) { tile[li] = src[idx]; } else { tile[li] = vec4f(1e9, 1e9, 0.0, 0.0); }
    workgroupBarrier();
    for (var k = 0u; k < 256u; k++) {
      let j = t * 256u + k;
      if (j >= n || j == i) { continue; }
      let o = tile[k];
      let d = wrapd(o.xy - me.xy);
      let d2 = dot(d, d);
      if (d2 >= R2) { continue; }
      cnt += 1.0; al += o.zw; co += d;
      if (d2 < S2) { se -= d / max(d2, 1e-2); }
    }
    workgroupBarrier();
  }
  if (i >= n) { return; }
  var f = vec2f(0.0);
  let s = u.maxSpeed; let F = u.maxForce;
  if (cnt > 0.0) {
    f += lim(nrm(al / cnt, s) - me.zw, F) * u.ali;
    f += lim(nrm(co / cnt, s) - me.zw, F) * u.coh;
    if (se.x != 0.0 || se.y != 0.0) { f += lim(nrm(se, s) - me.zw, F * 1.5) * u.sep; }
  }
  let nO = u32(u.nObs); let nP = u32(u.nPred);
  for (var q = 0u; q < nP; q++) {
    let d = wrapd(me.xy - ex[q].xy); let l = length(d); let RR = u.radius * 2.5;
    if (l < RR && l > 0.0) { f += d / l * (1.0 - l / RR) * F * 4.0; }
  }
  for (var q = 0u; q < nO; q++) {
    let o = ex[nP + q]; let d = me.xy - o.xy; let l = length(d); let margin = max(20.0, u.radius * 0.8); let gap = l - o.z;
    if (gap < margin && l > 0.0) { f += d / l * min(3.0, 1.0 - gap / margin) * F * 5.0; }
  }
  if (u.pMode > 0.5) {
    let d = vec2f(u.px, u.py) - me.xy; let l = length(d);
    if (l < u.pr && l > 0.0) { let k = select(-2.5, 1.0, u.pMode < 1.5); f += d / l * k * F * 2.0 * (1.0 - l / u.pr); }
  }
  if (u.wrap < 0.5) {
    let m = 40.0;
    if (me.x < m) { f.x += F * 3.0 * (1.0 - me.x / m); }
    if (me.x > u.w - m) { f.x -= F * 3.0 * (1.0 - (u.w - me.x) / m); }
    if (me.y < m) { f.y += F * 3.0 * (1.0 - me.y / m); }
    if (me.y > u.h - m) { f.y -= F * 3.0 * (1.0 - (u.h - me.y) / m); }
  }
  var v = me.zw + f * u.dt;
  let sp = length(v); let lo = s * 0.35;
  if (sp > s) { v = v / sp * s; } else if (sp < lo && sp > 0.0) { v = v / sp * lo; }
  var p = me.xy + v * u.dt;
  if (u.wrap > 0.5) { p = ((p % vec2f(u.w, u.h)) + vec2f(u.w, u.h)) % vec2f(u.w, u.h); }
  else { p = clamp(p, vec2f(0.0), vec2f(u.w, u.h)); }
  dst[i] = vec4f(p, v);
}`;

export class GpuBoids implements BoidEngine {
  readonly kind = "webgpu" as const;
  private d: any;
  private bufs: any[];
  private uni: any;
  private exBuf: any;
  private pipe: any;
  private bgs: any[];
  private cur = 0;
  private rb: Readback;
  private latest: Float32Array;
  constructor(
    gpu: GpuInfo,
    readonly n: number,
    init: Float32Array,
  ) {
    const d = (this.d = gpu.device);
    this.bufs = [0, 1].map(() => makeBuffer(d, n * 16, BUF.STORAGE | BUF.COPY_DST | BUF.COPY_SRC));
    d.queue.writeBuffer(this.bufs[0], 0, init);
    this.uni = makeBuffer(d, 80, BUF.UNIFORM | BUF.COPY_DST);
    this.exBuf = makeBuffer(d, MAX_EXTRAS * 16, BUF.STORAGE | BUF.COPY_DST);
    this.pipe = computePipeline(d, WGSL);
    this.bgs = [bindGroup(d, this.pipe, [this.uni, this.bufs[0], this.bufs[1], this.exBuf]), bindGroup(d, this.pipe, [this.uni, this.bufs[1], this.bufs[0], this.exBuf])];
    this.rb = new Readback(d, n * 16);
    this.latest = init.slice();
  }
  data() {
    return this.latest;
  }
  step(p: BoidParams, ex: Extras, dt: number, steps: number) {
    const d = this.d;
    const nP = Math.min(ex.predators.length, MAX_EXTRAS);
    const nO = Math.min(ex.obstacles.length, MAX_EXTRAS - nP);
    d.queue.writeBuffer(
      this.uni,
      0,
      new Float32Array([this.n, p.w, p.h, p.radius, p.sep, p.ali, p.coh, p.maxSpeed, p.maxForce, dt, p.wrap ? 1 : 0, nO, nP, p.px, p.py, p.pMode, p.pr, SEP_FRAC, 0, 0]),
    );
    if (nP + nO) {
      const e = new Float32Array((nP + nO) * 4);
      ex.predators.slice(0, nP).forEach(([x, y], k) => e.set([x, y, 0, 0], k * 4));
      ex.obstacles.slice(0, nO).forEach(([x, y, r], k) => e.set([x, y, r, 0], (nP + k) * 4));
      d.queue.writeBuffer(this.exBuf, 0, e);
    }
    const enc = d.createCommandEncoder();
    for (let s = 0; s < steps; s++) {
      const pass = enc.beginComputePass();
      pass.setPipeline(this.pipe);
      pass.setBindGroup(0, this.bgs[this.cur]);
      pass.dispatchWorkgroups(Math.ceil(this.n / 256));
      pass.end();
      this.cur ^= 1;
    }
    this.rb.request(enc, this.bufs[this.cur], 0, this.n * 16);
    d.queue.submit([enc.finish()]);
    this.rb.collect((buf) => {
      this.latest = new Float32Array(buf);
    });
  }
  /** Ask for a fresh copy without stepping (after a pause, a resize). */
  refresh() {
    const enc = this.d.createCommandEncoder();
    this.rb.request(enc, this.bufs[this.cur], 0, this.n * 16);
    this.d.queue.submit([enc.finish()]);
    this.rb.collect((buf) => {
      this.latest = new Float32Array(buf);
    });
  }
  destroy() {
    this.rb.destroy();
    for (const b of [...this.bufs, this.uni, this.exBuf])
      try {
        b.destroy();
      } catch {}
  }
}

/** Polarisation (order parameter): length of the mean unit heading. 1 = everyone flies the same way, ~0 = disorder. */
export function polarisation(a: Float32Array, n: number): number {
  let sx = 0,
    sy = 0,
    k = 0;
  for (let i = 0; i < n; i++) {
    const vx = a[i * 4 + 2],
      vy = a[i * 4 + 3];
    const l = Math.hypot(vx, vy);
    if (l > 0) {
      sx += vx / l;
      sy += vy / l;
      k++;
    }
  }
  return k ? Math.hypot(sx, sy) / k : 0;
}

/** Move predators toward the nearest boid within reach, else wander. Mutates `preds` [x, y, vx, vy]. */
export function stepPredators(preds: number[][], boids: Float32Array | null, n: number, p: BoidParams, dt: number) {
  for (const q of preds) {
    let best = -1,
      bd = (p.radius * 6) ** 2;
    if (boids)
      for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 2000))) {
        let dx = boids[i * 4] - q[0],
          dy = boids[i * 4 + 1] - q[1];
        if (p.wrap) {
          dx -= p.w * Math.round(dx / p.w);
          dy -= p.h * Math.round(dy / p.h);
        }
        const d2 = dx * dx + dy * dy;
        if (d2 < bd) {
          bd = d2;
          best = i;
        }
      }
    let tx = 0,
      ty = 0;
    if (best >= 0 && boids) {
      tx = boids[best * 4] - q[0];
      ty = boids[best * 4 + 1] - q[1];
      if (p.wrap) {
        tx -= p.w * Math.round(tx / p.w);
        ty -= p.h * Math.round(ty / p.h);
      }
    } else {
      const a = Math.atan2(q[3], q[2]) + (Math.random() - 0.5) * 0.6;
      tx = Math.cos(a);
      ty = Math.sin(a);
    }
    const sp = p.maxSpeed * 0.9;
    const [dx, dy] = norm(tx, ty, sp);
    const [fx, fy] = limit(dx - q[2], dy - q[3], p.maxForce * 0.8);
    const arr = new Float32Array(q);
    integrate(arr, 0, fx, fy, { ...p, maxSpeed: sp }, dt);
    q[0] = arr[0];
    q[1] = arr[1];
    q[2] = arr[2];
    q[3] = arr[3];
  }
}
