"use client";
// Life-like automaton engines with one interface: WebGPU compute, WebGL2 fragment ping-pong, and CPU.
// Each engine owns the tool canvas context and draws the grid itself through a pan/zoom view.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { BUF, Readback, bindGroup, computePipeline, makeBuffer, readBuffer, type BackendKind, type GpuInfo } from "./backend";
import { FULLSCREEN_VS, compile, dropTarget, fullscreenVao, target, uniforms, type Target } from "./gl";
import { stepCpu, type Rule } from "./life-core";

export type RGB = readonly [number, number, number];
export type LifeView = { cx: number; cy: number; scale: number; cw: number; ch: number; dpr: number };
export type LifeLook = { alive: RGB; dead: RGB; outside: RGB; grid: RGB; trail: RGB; trails: boolean; gridLines: boolean };

export interface LifeEngine {
  readonly kind: BackendKind;
  readonly w: number;
  readonly h: number;
  setRule(r: Rule): void;
  setWrap(wrap: boolean): void;
  step(n: number): void;
  /** Set cells within `r` cells of the segment (cell coordinates) to `value`. */
  paint(x0: number, y0: number, x1: number, y1: number, r: number, value: 0 | 1): void;
  /** Overwrite a rectangle with a 0/1 pattern (clipped, or wrapped when wrap is on). */
  stamp(x: number, y: number, pw: number, ph: number, cells: Uint8Array): void;
  load(cells: Uint8Array): void;
  read(): Promise<Uint8Array>;
  /** Latest known population (GPU counts arrive a frame or two late), or null before the first count. */
  population(): number | null;
  render(v: LifeView, look: LifeLook): void;
  destroy(): void;
}

const TRAIL_DECAY = 20;

/* ================================================================ CPU */

class CpuLife implements LifeEngine {
  readonly kind = "cpu" as const;
  private cur: Uint8Array;
  private nxt: Uint8Array;
  private trail: Uint8Array;
  private rule: Rule = { born: 8, survive: 12 };
  private wrap = false;
  private pop: number | null = 0;
  private off: HTMLCanvasElement;
  private img: ImageData;
  private ctx: CanvasRenderingContext2D;
  constructor(
    private canvas: HTMLCanvasElement,
    readonly w: number,
    readonly h: number,
  ) {
    this.cur = new Uint8Array(w * h);
    this.nxt = new Uint8Array(w * h);
    this.trail = new Uint8Array(w * h);
    this.off = document.createElement("canvas");
    this.off.width = w;
    this.off.height = h;
    this.img = new ImageData(w, h);
    this.ctx = canvas.getContext("2d", { alpha: false })!;
  }
  setRule(r: Rule) {
    this.rule = r;
  }
  setWrap(w: boolean) {
    this.wrap = w;
  }
  step(n: number) {
    for (let i = 0; i < n; i++) {
      this.pop = stepCpu(this.cur, this.nxt, this.w, this.h, this.rule, this.wrap, this.trail, TRAIL_DECAY);
      const t = this.cur;
      this.cur = this.nxt;
      this.nxt = t;
    }
  }
  private set(x: number, y: number, v: number) {
    if (this.wrap) {
      x = ((x % this.w) + this.w) % this.w;
      y = ((y % this.h) + this.h) % this.h;
    } else if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    this.pop = (this.pop ?? 0) + v - this.cur[i];
    this.cur[i] = v;
    this.trail[i] = v ? 255 : 0;
  }
  paint(x0: number, y0: number, x1: number, y1: number, r: number, value: 0 | 1) {
    const minx = Math.floor(Math.min(x0, x1) - r),
      maxx = Math.ceil(Math.max(x0, x1) + r),
      miny = Math.floor(Math.min(y0, y1) - r),
      maxy = Math.ceil(Math.max(y0, y1) + r);
    const dx = x1 - x0,
      dy = y1 - y0,
      L2 = dx * dx + dy * dy;
    for (let y = miny; y <= maxy; y++)
      for (let x = minx; x <= maxx; x++) {
        const px = x + 0.5,
          py = y + 0.5;
        const tt = L2 ? Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / L2)) : 0;
        if (Math.hypot(px - (x0 + tt * dx), py - (y0 + tt * dy)) <= r) this.set(x, y, value);
      }
  }
  stamp(x: number, y: number, pw: number, ph: number, cells: Uint8Array) {
    for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) this.set(x + i, y + j, cells[j * pw + i]);
  }
  load(cells: Uint8Array) {
    this.cur.set(cells.subarray(0, this.cur.length));
    let p = 0;
    for (let i = 0; i < this.cur.length; i++) {
      p += this.cur[i];
      this.trail[i] = this.cur[i] ? 255 : 0;
    }
    this.pop = p;
  }
  async read() {
    return this.cur.slice();
  }
  population() {
    return this.pop;
  }
  render(v: LifeView, k: LifeLook) {
    const px = new Uint32Array(this.img.data.buffer);
    const pack = (c: RGB) => (255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0];
    const A = pack(k.alive),
      D = pack(k.dead);
    const ramp = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      const a = (i / 255) * 0.55;
      ramp[i] = pack([0, 1, 2].map((j) => Math.round(k.dead[j] + (k.trail[j] - k.dead[j]) * a)) as unknown as RGB);
    }
    const cur = this.cur,
      tr = this.trail,
      trails = k.trails;
    for (let i = 0; i < cur.length; i++) px[i] = cur[i] ? A : trails && tr[i] ? ramp[tr[i]] : D;
    this.off.getContext("2d")!.putImageData(this.img, 0, 0);
    const g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = `rgb(${k.outside.join(" ")})`;
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const s = v.scale * v.dpr;
    const ox = (0 - v.cx) * s + (v.cw * v.dpr) / 2,
      oy = (0 - v.cy) * s + (v.ch * v.dpr) / 2;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.off, ox, oy, this.w * s, this.h * s);
    if (k.gridLines && s >= 8) {
      g.strokeStyle = `rgb(${k.grid.join(" ")})`;
      g.lineWidth = 1;
      g.beginPath();
      const x0 = Math.max(0, Math.floor(-ox / s)),
        x1 = Math.min(this.w, Math.ceil((this.canvas.width - ox) / s));
      const y0 = Math.max(0, Math.floor(-oy / s)),
        y1 = Math.min(this.h, Math.ceil((this.canvas.height - oy) / s));
      for (let x = x0; x <= x1; x++) {
        const X = Math.round(ox + x * s) + 0.5;
        g.moveTo(X, oy + y0 * s);
        g.lineTo(X, oy + y1 * s);
      }
      for (let y = y0; y <= y1; y++) {
        const Y = Math.round(oy + y * s) + 0.5;
        g.moveTo(ox + x0 * s, Y);
        g.lineTo(ox + x1 * s, Y);
      }
      g.stroke();
    }
  }
  destroy() {}
}

/* ================================================================ WebGL2 */

const GL_STEP = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D s; uniform ivec2 size; uniform int born; uniform int surv; uniform bool wrap; uniform float decay;
out vec4 o;
int cell(ivec2 p) {
  if (wrap) p = (p % size + size) % size;
  else if (p.x < 0 || p.y < 0 || p.x >= size.x || p.y >= size.y) return 0;
  return texelFetch(s, p, 0).r > 0.5 ? 1 : 0;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int n = 0;
  for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) if (dx != 0 || dy != 0) n += cell(p + ivec2(dx, dy));
  vec4 me = texelFetch(s, p, 0);
  int a = me.r > 0.5 ? ((surv >> n) & 1) : ((born >> n) & 1);
  float tr = a == 1 ? 1.0 : max(0.0, me.g - decay);
  o = vec4(float(a), tr, 0.0, 1.0);
}`;

const GL_PAINT = `#version 300 es
precision highp float;
uniform sampler2D s; uniform vec2 a; uniform vec2 b; uniform float r; uniform float val; uniform ivec2 size; uniform bool wrap;
out vec4 o;
float segd(vec2 p) { vec2 d = b - a; float l = dot(d, d); float t = l > 0.0 ? clamp(dot(p - a, d) / l, 0.0, 1.0) : 0.0; return length(p - (a + t * d)); }
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec2 p = vec2(ip) + 0.5;
  float d = segd(p);
  if (wrap) {
    vec2 sz = vec2(size);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) d = min(d, segd(p + vec2(float(i), float(j)) * sz));
  }
  vec4 me = texelFetch(s, ip, 0);
  o = d <= r ? vec4(val, val, 0.0, 1.0) : me;
}`;

const GL_COUNT = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D s; uniform ivec2 size;
out vec4 o;
void main() {
  ivec2 base = ivec2(gl_FragCoord.xy) * 16;
  int c = 0;
  for (int y = 0; y < 16; y++) for (int x = 0; x < 16; x++) {
    ivec2 q = base + ivec2(x, y);
    if (q.x < size.x && q.y < size.y && texelFetch(s, q, 0).r > 0.5) c++;
  }
  o = vec4(float(c & 255) / 255.0, float(c >> 8) / 255.0, 0.0, 1.0);
}`;

const GL_RENDER = `#version 300 es
precision highp float;
uniform sampler2D s; uniform vec2 size; uniform vec2 center; uniform vec2 res; uniform float scale;
uniform vec3 cAlive; uniform vec3 cDead; uniform vec3 cOut; uniform vec3 cGrid; uniform vec3 cTrail; uniform bool trails; uniform bool grid;
out vec4 o;
void main() {
  vec2 sp = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y);
  vec2 c = (sp - res * 0.5) / scale + center;
  if (c.x < 0.0 || c.y < 0.0 || c.x >= size.x || c.y >= size.y) { o = vec4(cOut, 1.0); return; }
  vec4 me = texelFetch(s, ivec2(c), 0);
  vec3 col = me.r > 0.5 ? cAlive : (trails ? mix(cDead, cTrail, me.g * 0.55) : cDead);
  if (grid && scale >= 8.0) { vec2 f = fract(c) * scale; if (min(f.x, f.y) < 1.0) col = mix(col, cGrid, 0.8); }
  o = vec4(col, 1.0);
}`;

class GlLife implements LifeEngine {
  readonly kind = "webgl2" as const;
  private gl: WebGL2RenderingContext;
  private vao: WebGLVertexArrayObject;
  private P: Record<"step" | "paint" | "count" | "render", { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null }>;
  private A: Target;
  private B: Target;
  private C: Target;
  private rule: Rule = { born: 8, survive: 12 };
  private wrap = false;
  private pop: number | null = null;
  private dirtyCount = true;
  private frame = 0;
  constructor(
    private canvas: HTMLCanvasElement,
    readonly w: number,
    readonly h: number,
  ) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, preserveDrawingBuffer: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("webgl2");
    this.gl = gl;
    this.vao = fullscreenVao(gl);
    const mk = (fs: string) => {
      const p = compile(gl, FULLSCREEN_VS, fs);
      return { p, u: uniforms(gl, p) };
    };
    this.P = { step: mk(GL_STEP), paint: mk(GL_PAINT), count: mk(GL_COUNT), render: mk(GL_RENDER) };
    this.A = target(gl, w, h);
    this.B = target(gl, w, h);
    this.C = target(gl, Math.ceil(w / 16), Math.ceil(h / 16));
  }
  static maxSize(): number {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      return gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : 0;
    } catch {
      return 0;
    }
  }
  setRule(r: Rule) {
    this.rule = r;
  }
  setWrap(w: boolean) {
    this.wrap = w;
  }
  private pass(prog: keyof GlLife["P"], dst: Target | null, src: Target, set: (u: (n: string) => WebGLUniformLocation | null) => void) {
    const gl = this.gl,
      P = this.P[prog];
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fbo : null);
    gl.viewport(0, 0, dst ? dst.w : this.canvas.width, dst ? dst.h : this.canvas.height);
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(P.u("s"), 0);
    set(P.u);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  private swap() {
    const t = this.A;
    this.A = this.B;
    this.B = t;
    this.dirtyCount = true;
  }
  step(n: number) {
    const gl = this.gl;
    for (let i = 0; i < n; i++) {
      this.pass("step", this.B, this.A, (u) => {
        gl.uniform2i(u("size"), this.w, this.h);
        gl.uniform1i(u("born"), this.rule.born);
        gl.uniform1i(u("surv"), this.rule.survive);
        gl.uniform1i(u("wrap"), this.wrap ? 1 : 0);
        gl.uniform1f(u("decay"), TRAIL_DECAY / 255);
      });
      this.swap();
    }
  }
  paint(x0: number, y0: number, x1: number, y1: number, r: number, value: 0 | 1) {
    const gl = this.gl;
    this.pass("paint", this.B, this.A, (u) => {
      gl.uniform2f(u("a"), x0, y0);
      gl.uniform2f(u("b"), x1, y1);
      gl.uniform1f(u("r"), r);
      gl.uniform1f(u("val"), value);
      gl.uniform2i(u("size"), this.w, this.h);
      gl.uniform1i(u("wrap"), this.wrap ? 1 : 0);
    });
    this.swap();
  }
  stamp(x: number, y: number, pw: number, ph: number, cells: Uint8Array) {
    const gl = this.gl;
    // clip to the grid (wrapping stamps are split into up to four rectangles)
    const parts: [number, number, number, number, number, number][] = []; // dst x,y, src x,y, w,h
    const xs = this.wrap ? [x - this.w, x, x + this.w] : [x];
    const ys = this.wrap ? [y - this.h, y, y + this.h] : [y];
    for (const X of xs)
      for (const Y of ys) {
        const dx0 = Math.max(0, X),
          dy0 = Math.max(0, Y),
          dx1 = Math.min(this.w, X + pw),
          dy1 = Math.min(this.h, Y + ph);
        if (dx1 > dx0 && dy1 > dy0) parts.push([dx0, dy0, dx0 - X, dy0 - Y, dx1 - dx0, dy1 - dy0]);
      }
    gl.bindTexture(gl.TEXTURE_2D, this.A.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (const [dx, dy, sx, sy, ww, hh] of parts) {
      const data = new Uint8Array(ww * hh * 4);
      for (let j = 0; j < hh; j++)
        for (let i = 0; i < ww; i++) {
          const v = cells[(sy + j) * pw + sx + i] ? 255 : 0;
          const o = (j * ww + i) * 4;
          data[o] = v;
          data[o + 1] = v;
          data[o + 3] = 255;
        }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, dx, dy, ww, hh, gl.RGBA, gl.UNSIGNED_BYTE, data);
    }
    this.dirtyCount = true;
  }
  load(cells: Uint8Array) {
    const gl = this.gl;
    const data = new Uint8Array(this.w * this.h * 4);
    for (let i = 0; i < this.w * this.h; i++) {
      const v = cells[i] ? 255 : 0;
      data[i * 4] = v;
      data[i * 4 + 1] = v;
      data[i * 4 + 3] = 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.A.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.w, this.h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    this.dirtyCount = true;
  }
  async read() {
    const gl = this.gl;
    const data = new Uint8Array(this.w * this.h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.A.fbo);
    gl.readPixels(0, 0, this.w, this.h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const out = new Uint8Array(this.w * this.h);
    for (let i = 0; i < out.length; i++) out[i] = data[i * 4] > 127 ? 1 : 0;
    return out;
  }
  private count() {
    const gl = this.gl;
    this.pass("count", this.C, this.A, (u) => gl.uniform2i(u("size"), this.w, this.h));
    const data = new Uint8Array(this.C.w * this.C.h * 4);
    gl.readPixels(0, 0, this.C.w, this.C.h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) n += data[i] + data[i + 1] * 256;
    this.pop = n;
    this.dirtyCount = false;
  }
  population() {
    return this.pop;
  }
  render(v: LifeView, k: LifeLook) {
    const gl = this.gl;
    // population readback is a sync stall: do it every third frame at most
    if (this.dirtyCount && this.frame++ % 3 === 0) this.count();
    const c = (x: RGB) => [x[0] / 255, x[1] / 255, x[2] / 255] as const;
    this.pass("render", null, this.A, (u) => {
      gl.uniform2f(u("size"), this.w, this.h);
      gl.uniform2f(u("center"), v.cx, v.cy);
      gl.uniform2f(u("res"), this.canvas.width, this.canvas.height);
      gl.uniform1f(u("scale"), v.scale * v.dpr);
      gl.uniform3f(u("cAlive"), ...c(k.alive));
      gl.uniform3f(u("cDead"), ...c(k.dead));
      gl.uniform3f(u("cOut"), ...c(k.outside));
      gl.uniform3f(u("cGrid"), ...c(k.grid));
      gl.uniform3f(u("cTrail"), ...c(k.trail));
      gl.uniform1i(u("trails"), k.trails ? 1 : 0);
      gl.uniform1i(u("grid"), k.gridLines ? 1 : 0);
    });
  }
  destroy() {
    const gl = this.gl;
    dropTarget(gl, this.A);
    dropTarget(gl, this.B);
    dropTarget(gl, this.C);
    for (const P of Object.values(this.P)) gl.deleteProgram(P.p);
  }
}

/* ================================================================ WebGPU */

const WG_COMMON = `
struct P { w: u32, h: u32, born: u32, surv: u32, wrap: u32, decay: u32, pa: u32, pb: u32 };
@group(0) @binding(0) var<uniform> p: P;
`;

const WG_STEP =
  WG_COMMON +
  `
@group(0) @binding(1) var<storage, read> src: array<u32>;
@group(0) @binding(2) var<storage, read_write> dst: array<u32>;
fn alive(x: i32, y: i32) -> u32 {
  let W = i32(p.w); let H = i32(p.h);
  var xx = x; var yy = y;
  if (p.wrap == 1u) { xx = (x + W) % W; yy = (y + H) % H; }
  else if (x < 0 || y < 0 || x >= W || y >= H) { return 0u; }
  return src[u32(yy) * p.w + u32(xx)] & 1u;
}
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= p.w || g.y >= p.h) { return; }
  let x = i32(g.x); let y = i32(g.y);
  let n = alive(x - 1, y - 1) + alive(x, y - 1) + alive(x + 1, y - 1) + alive(x - 1, y) + alive(x + 1, y) + alive(x - 1, y + 1) + alive(x, y + 1) + alive(x + 1, y + 1);
  let i = g.y * p.w + g.x;
  let me = src[i];
  let r = select((p.born >> n) & 1u, (p.surv >> n) & 1u, (me & 1u) == 1u);
  var tr = (me >> 8u) & 255u;
  if (r == 1u) { tr = 255u; } else { tr = select(0u, tr - p.decay, tr > p.decay); }
  dst[i] = r | (tr << 8u);
}`;

const WG_PAINT = `
struct S { w: u32, h: u32, val: u32, wrap: u32, a: vec2f, b: vec2f, r: f32, x0: i32, y0: i32, pad: u32 };
@group(0) @binding(0) var<uniform> s: S;
@group(0) @binding(1) var<storage, read_write> buf: array<u32>;
fn segd(p: vec2f) -> f32 { let d = s.b - s.a; let l = dot(d, d); var t = 0.0; if (l > 0.0) { t = clamp(dot(p - s.a, d) / l, 0.0, 1.0); } return length(p - (s.a + t * d)); }
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3u) {
  // runs over the stroke's bounding box only, starting at (x0, y0)
  var x = s.x0 + i32(g.x); var y = s.y0 + i32(g.y);
  let c = vec2f(f32(x) + 0.5, f32(y) + 0.5);
  if (segd(c) > s.r) { return; }
  let W = i32(s.w); let H = i32(s.h);
  if (s.wrap == 1u) { x = ((x % W) + W) % W; y = ((y % H) + H) % H; }
  else if (x < 0 || y < 0 || x >= W || y >= H) { return; }
  buf[u32(y) * s.w + u32(x)] = select(0u, 1u | (255u << 8u), s.val == 1u);
}`;

const WG_COUNT =
  WG_COMMON +
  `
@group(0) @binding(1) var<storage, read> src: array<u32>;
@group(0) @binding(2) var<storage, read_write> total: atomic<u32>;
var<workgroup> wc: atomic<u32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32, @builtin(num_workgroups) nw: vec3u) {
  let i = g.x + g.y * nw.x * 256u;
  if (i < p.w * p.h) { atomicAdd(&wc, src[i] & 1u); }
  workgroupBarrier();
  if (li == 0u) { atomicAdd(&total, atomicLoad(&wc)); }
}`;

const WG_RENDER = `
struct R { size: vec2f, center: vec2f, res: vec2f, scale: f32, flags: u32, alive: vec4f, dead: vec4f, outside: vec4f, grid: vec4f, trail: vec4f };
@group(0) @binding(0) var<uniform> r: R;
@group(0) @binding(1) var<storage, read> cells: array<u32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(p[i], 0.0, 1.0);
}
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let c = (pos.xy - r.res * 0.5) / r.scale + r.center;
  if (c.x < 0.0 || c.y < 0.0 || c.x >= r.size.x || c.y >= r.size.y) { return vec4f(r.outside.rgb, 1.0); }
  let me = cells[u32(c.y) * u32(r.size.x) + u32(c.x)];
  var col = r.dead.rgb;
  if ((me & 1u) == 1u) { col = r.alive.rgb; }
  else if ((r.flags & 1u) == 1u) { col = mix(r.dead.rgb, r.trail.rgb, f32((me >> 8u) & 255u) / 255.0 * 0.55); }
  if ((r.flags & 2u) == 2u && r.scale >= 8.0) { let f = fract(c) * r.scale; if (min(f.x, f.y) < 1.0) { col = mix(col, r.grid.rgb, 0.8); } }
  return vec4f(col, 1.0);
}`;

class GpuLife implements LifeEngine {
  readonly kind = "webgpu" as const;
  private d: any;
  private ctx: any;
  private bufs: any[];
  private params: any;
  private paintU: any;
  private renderU: any;
  private counter: any;
  private stepP: any;
  private paintP: any;
  private countP: any;
  private renderP: any;
  private stepBG: any[];
  private paintBG: any[];
  private countBG: any[];
  private renderBG: any[];
  private cur = 0;
  private rule: Rule = { born: 8, survive: 12 };
  private wrap = false;
  private rb: Readback;
  private countDirty = true;
  private pop: number | null = null;
  constructor(
    canvas: HTMLCanvasElement,
    gpu: GpuInfo,
    readonly w: number,
    readonly h: number,
  ) {
    const d = (this.d = gpu.device);
    this.ctx = canvas.getContext("webgpu" as never) as any;
    if (!this.ctx) throw new Error("webgpu canvas");
    this.ctx.configure({ device: d, format: gpu.format, alphaMode: "opaque" });
    const size = w * h * 4;
    this.bufs = [0, 1].map(() => makeBuffer(d, size, BUF.STORAGE | BUF.COPY_DST | BUF.COPY_SRC));
    this.params = makeBuffer(d, 32, BUF.UNIFORM | BUF.COPY_DST);
    this.paintU = makeBuffer(d, 48, BUF.UNIFORM | BUF.COPY_DST);
    this.renderU = makeBuffer(d, 112, BUF.UNIFORM | BUF.COPY_DST);
    this.counter = makeBuffer(d, 16, BUF.STORAGE | BUF.COPY_DST | BUF.COPY_SRC);
    this.stepP = computePipeline(d, WG_STEP);
    this.paintP = computePipeline(d, WG_PAINT);
    this.countP = computePipeline(d, WG_COUNT);
    const mod = d.createShaderModule({ code: WG_RENDER });
    this.renderP = d.createRenderPipeline({ layout: "auto", vertex: { module: mod, entryPoint: "vs" }, fragment: { module: mod, entryPoint: "fs", targets: [{ format: gpu.format }] }, primitive: { topology: "triangle-list" } });
    this.stepBG = [bindGroup(d, this.stepP, [this.params, this.bufs[0], this.bufs[1]]), bindGroup(d, this.stepP, [this.params, this.bufs[1], this.bufs[0]])];
    this.paintBG = [0, 1].map((i) => bindGroup(d, this.paintP, [this.paintU, this.bufs[i]]));
    this.countBG = [0, 1].map((i) => bindGroup(d, this.countP, [this.params, this.bufs[i], this.counter]));
    this.renderBG = [0, 1].map((i) => bindGroup(d, this.renderP, [this.renderU, this.bufs[i]]));
    this.rb = new Readback(d, 16);
    this.writeParams();
  }
  private writeParams() {
    this.d.queue.writeBuffer(this.params, 0, new Uint32Array([this.w, this.h, this.rule.born, this.rule.survive, this.wrap ? 1 : 0, TRAIL_DECAY, 0, 0]));
  }
  setRule(r: Rule) {
    this.rule = r;
    this.writeParams();
  }
  setWrap(w: boolean) {
    this.wrap = w;
    this.writeParams();
  }
  step(n: number) {
    if (n <= 0) return;
    const enc = this.d.createCommandEncoder();
    const gx = Math.ceil(this.w / 8),
      gy = Math.ceil(this.h / 8);
    for (let i = 0; i < n; i++) {
      const pass = enc.beginComputePass();
      pass.setPipeline(this.stepP);
      pass.setBindGroup(0, this.stepBG[this.cur]);
      pass.dispatchWorkgroups(gx, gy);
      pass.end();
      this.cur ^= 1;
    }
    this.d.queue.submit([enc.finish()]);
    this.countDirty = true;
  }
  paint(x0: number, y0: number, x1: number, y1: number, r: number, value: 0 | 1) {
    const bx0 = Math.floor(Math.min(x0, x1) - r) - 1,
      by0 = Math.floor(Math.min(y0, y1) - r) - 1;
    const bw = Math.ceil(Math.abs(x1 - x0) + 2 * r) + 3,
      bh = Math.ceil(Math.abs(y1 - y0) + 2 * r) + 3;
    const ab = new ArrayBuffer(48);
    const u = new Uint32Array(ab),
      f = new Float32Array(ab),
      i32 = new Int32Array(ab);
    u[0] = this.w;
    u[1] = this.h;
    u[2] = value;
    u[3] = this.wrap ? 1 : 0;
    f[4] = x0;
    f[5] = y0;
    f[6] = x1;
    f[7] = y1;
    f[8] = r;
    i32[9] = bx0;
    i32[10] = by0;
    this.d.queue.writeBuffer(this.paintU, 0, ab);
    const enc = this.d.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(this.paintP);
    pass.setBindGroup(0, this.paintBG[this.cur]);
    pass.dispatchWorkgroups(Math.ceil(bw / 8), Math.ceil(bh / 8));
    pass.end();
    this.d.queue.submit([enc.finish()]);
    this.countDirty = true;
  }
  stamp(x: number, y: number, pw: number, ph: number, cells: Uint8Array) {
    const row = new Uint32Array(pw);
    for (let j = 0; j < ph; j++) {
      let yy = y + j;
      if (this.wrap) yy = ((yy % this.h) + this.h) % this.h;
      else if (yy < 0 || yy >= this.h) continue;
      // split the row where it crosses the edge
      for (let i = 0; i < pw; i++) row[i] = cells[j * pw + i] ? 1 | (255 << 8) : 0;
      let i = 0;
      while (i < pw) {
        let xx = x + i;
        if (this.wrap) xx = ((xx % this.w) + this.w) % this.w;
        else if (xx < 0) {
          i = -x;
          continue;
        } else if (xx >= this.w) break;
        const n = Math.min(pw - i, this.w - xx);
        this.d.queue.writeBuffer(this.bufs[this.cur], (yy * this.w + xx) * 4, row, i, n);
        i += n;
      }
    }
    this.countDirty = true;
  }
  load(cells: Uint8Array) {
    const data = new Uint32Array(this.w * this.h);
    for (let i = 0; i < data.length; i++) data[i] = cells[i] ? 1 | (255 << 8) : 0;
    this.d.queue.writeBuffer(this.bufs[this.cur], 0, data);
    this.countDirty = true;
  }
  async read() {
    const ab = await readBuffer(this.d, this.bufs[this.cur], this.w * this.h * 4);
    const u = new Uint32Array(ab);
    const out = new Uint8Array(u.length);
    for (let i = 0; i < u.length; i++) out[i] = u[i] & 1;
    return out;
  }
  population() {
    return this.pop;
  }
  render(v: LifeView, k: LifeLook) {
    const d = this.d;
    const ab = new ArrayBuffer(112);
    const f = new Float32Array(ab),
      u = new Uint32Array(ab);
    f.set([this.w, this.h, v.cx, v.cy, this.ctx.canvas.width, this.ctx.canvas.height, v.scale * v.dpr], 0);
    u[7] = (k.trails ? 1 : 0) | (k.gridLines ? 2 : 0);
    const put = (o: number, c: RGB) => f.set([c[0] / 255, c[1] / 255, c[2] / 255, 1], o);
    put(8, k.alive);
    put(12, k.dead);
    put(16, k.outside);
    put(20, k.grid);
    put(24, k.trail);
    d.queue.writeBuffer(this.renderU, 0, ab);
    const enc = d.createCommandEncoder();
    if (this.countDirty) {
      d.queue.writeBuffer(this.counter, 0, new Uint32Array(4));
      const cp = enc.beginComputePass();
      cp.setPipeline(this.countP);
      cp.setBindGroup(0, this.countBG[this.cur]);
      const groups = Math.ceil((this.w * this.h) / 256);
      const gx = Math.min(groups, 65535);
      cp.dispatchWorkgroups(gx, Math.ceil(groups / gx));
      cp.end();
      if (this.rb.request(enc, this.counter, 0, 4)) this.countDirty = false;
    }
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: this.ctx.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
    pass.setPipeline(this.renderP);
    pass.setBindGroup(0, this.renderBG[this.cur]);
    pass.draw(3);
    pass.end();
    d.queue.submit([enc.finish()]);
    this.rb.collect((data) => {
      this.pop = new Uint32Array(data)[0];
    });
  }
  destroy() {
    this.rb.destroy();
    for (const b of [...this.bufs, this.params, this.paintU, this.renderU, this.counter])
      try {
        b.destroy();
      } catch {}
    try {
      this.ctx.unconfigure?.();
    } catch {}
  }
}

/** Largest grid side each backend may use. */
export function maxSide(kind: BackendKind, gpu: GpuInfo | null): number {
  if (kind === "webgpu" && gpu) return gpu.limits.maxStorageBufferBindingSize >= 4096 * 4096 * 4 ? 4096 : 2048;
  if (kind === "webgl2") return Math.min(4096, GlLife.maxSize() || 2048);
  return 1024;
}

export function createLife(kind: BackendKind, canvas: HTMLCanvasElement, gpu: GpuInfo | null, w: number, h: number): LifeEngine {
  if (kind === "webgpu" && gpu) return new GpuLife(canvas, gpu, w, h);
  if (kind === "webgl2") return new GlLife(canvas, w, h);
  return new CpuLife(canvas, w, h);
}
