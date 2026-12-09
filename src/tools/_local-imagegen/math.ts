// Pure maths for the local image pipelines: seeded noise, samplers, float16, latent packing and pixels.
// No browser APIs here, so all of it is unit-tested (scripts/test/local-imagegen.test.mjs).
//
// Samplers are reimplemented from the published algorithms (the diffusers SCMScheduler / FlowMatch with dynamic
// shifting, Apache-2.0, and the SDXS one-step formula from the model card); no code was copied.

/** mulberry32: a small seeded PRNG giving floats in [0, 1). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** n standard-normal floats from a seed (Box-Muller). */
export function gaussian(n: number, seed: number, scale = 1): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 2) {
    const u = Math.max(r(), 1e-12);
    const v = r();
    const m = Math.sqrt(-2 * Math.log(u)) * scale;
    out[i] = m * Math.cos(2 * Math.PI * v);
    if (i + 1 < n) out[i + 1] = m * Math.sin(2 * Math.PI * v);
  }
  return out;
}

export const randomSeed = () => Math.floor(Math.random() * 4294967295);

// ---------- SANA-Sprint: sCM / TrigFlow ----------

export const SANA = { sigmaData: 0.5, maxT: 1.5708, midT: 1.3, guidance: 4.5, guidanceScale: 0.1, scaling: 0.41407, maxSeq: 300 } as const;

/** Trigonometric timesteps from noise (maxT) to clean (0), as SCMScheduler.set_timesteps. */
export function scmTimesteps(steps: number, start: number = SANA.maxT): number[] {
  if (steps <= 1) return [start, 0];
  if (steps === 2 && start === SANA.maxT) return [start, SANA.midT, 0];
  return Array.from({ length: steps + 1 }, (_, i) => start - (start * i) / steps);
}

/** The scalar the transformer gets as its time input for trig time t. */
export const scmTime = (t: number) => Math.sin(t) / (Math.cos(t) + Math.sin(t));
/** The factor the model input is scaled by at sCM time s. */
export const scmNorm = (s: number) => Math.sqrt(s * s + (1 - s) * (1 - s));

/** Model input for one step: latents / sigmaData * norm. Returns a new array. */
export function scmInput(latents: Float32Array, t: number): Float32Array {
  const k = scmNorm(scmTime(t)) / SANA.sigmaData;
  const out = new Float32Array(latents.length);
  for (let i = 0; i < out.length; i++) out[i] = latents[i] * k;
  return out;
}

/**
 * One sCM step. `input` is what the model saw, `out` its raw output, t the current trig time and next the next one.
 * Returns [denoised x0, next latents]; at the last step the next latents equal x0.
 */
export function scmStep(latents: Float32Array, input: Float32Array, out: Float32Array, t: number, next: number, noise: Float32Array | null): [Float32Array, Float32Array] {
  const s = scmTime(t);
  const n = scmNorm(s);
  const a = (1 - 2 * s) / n;
  const b = (1 - 2 * s + 2 * s * s) / n;
  const c = Math.cos(t);
  const d = Math.sin(t);
  const x0 = new Float32Array(latents.length);
  for (let i = 0; i < x0.length; i++) {
    const pred = (a * input[i] + b * out[i]) * SANA.sigmaData;
    x0[i] = c * latents[i] - d * pred;
  }
  if (next <= 0 || !noise) return [x0, x0];
  const cn = Math.cos(next);
  const sn = Math.sin(next);
  const nx = new Float32Array(x0.length);
  for (let i = 0; i < nx.length; i++) nx[i] = cn * x0[i] + sn * noise[i] * SANA.sigmaData;
  return [x0, nx];
}

/** Starting latents for image to image: x_t = cos(t) z + sin(t) noise * sigmaData. */
export function scmNoised(z: Float32Array, t: number, noise: Float32Array): Float32Array {
  const c = Math.cos(t);
  const s = Math.sin(t) * SANA.sigmaData;
  const out = new Float32Array(z.length);
  for (let i = 0; i < out.length; i++) out[i] = c * z[i] + s * noise[i];
  return out;
}

// ---------- FLUX.2 klein: flow matching with dynamic shift ----------

export const FLUX = { baseShift: 0.5, maxShift: 1.15, baseSeq: 256, maxSeq: 4096, textLen: 512, channels: 128 } as const;

export function fluxMu(imageTokens: number): number {
  const m = (FLUX.maxShift - FLUX.baseShift) / (FLUX.maxSeq - FLUX.baseSeq);
  return imageTokens * m + (FLUX.baseShift - m * FLUX.baseSeq);
}

/** Sigmas from 1 to 0 (steps + 1 values), shifted for the image size. */
export function fluxSigmas(steps: number, imageTokens: number): number[] {
  const e = Math.exp(fluxMu(imageTokens));
  const out: number[] = [];
  for (let i = 0; i < steps; i++) {
    const s = steps === 1 ? 1 : 1 - (i * (1 - 1 / steps)) / (steps - 1);
    out.push(e / (e + (1 / s - 1)));
  }
  out.push(0);
  return out;
}

/** Euler step in place: latent += (next - cur) * velocity. */
export function eulerStep(latent: Float32Array, velocity: Float32Array, cur: number, next: number) {
  const d = next - cur;
  for (let i = 0; i < latent.length; i++) latent[i] += d * velocity[i];
}

/** Image to image start: index into the schedule and the mixed latent (1 - s) x0 + s noise. */
export function flowStart(sigmas: number[], strength: number): number {
  const steps = sigmas.length - 1;
  return Math.min(steps - 1, Math.max(0, Math.round(steps * (1 - strength))));
}
export function flowNoised(x0: Float32Array, s: number, noise: Float32Array): Float32Array {
  const out = new Float32Array(x0.length);
  for (let i = 0; i < out.length; i++) out[i] = (1 - s) * x0[i] + s * noise[i];
  return out;
}

/** Position ids: image tokens (0, row, col, 0), text tokens (0, 0, 0, index). As BigInt64 for ONNX int64. */
export function fluxImageIds(h: number, w: number): BigInt64Array {
  const out = new BigInt64Array(h * w * 4);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const i = (r * w + c) * 4;
    out[i + 1] = BigInt(r);
    out[i + 2] = BigInt(c);
  }
  return out;
}
export function fluxTextIds(n: number): BigInt64Array {
  const out = new BigInt64Array(n * 4);
  for (let i = 0; i < n; i++) out[i * 4 + 3] = BigInt(i);
  return out;
}

/** Tokens [h*w, C] (token i holds every channel of pixel i) to channel-first [C, h, w]. */
export function unpackTokens(tokens: Float32Array, h: number, w: number, ch: number): Float32Array {
  const hw = h * w;
  const out = new Float32Array(hw * ch);
  for (let i = 0; i < hw; i++) for (let c = 0; c < ch; c++) out[c * hw + i] = tokens[i * ch + c];
  return out;
}
export function packTokens(chw: Float32Array, h: number, w: number, ch: number): Float32Array {
  const hw = h * w;
  const out = new Float32Array(hw * ch);
  for (let i = 0; i < hw; i++) for (let c = 0; c < ch; c++) out[i * ch + c] = chw[c * hw + i];
  return out;
}

/** The FLUX chat prompt (Qwen3 template, thinking switched off), as the reference pipeline builds it. */
export const fluxPrompt = (p: string) => `<|im_start|>user\n${p}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`;

// ---------- SDXS: one step ----------

export const SDXS = { sigma: 14.614646911621094, timestep: 999, len: 77, latent: 64, channels: 4 } as const;

/** x0 = x - sigma * eps, for the one-step SDXS sampler. Also returns the scaled UNet input. */
export const sdxsInput = (x: Float32Array) => x.map((v) => v / Math.sqrt(SDXS.sigma * SDXS.sigma + 1));
export function sdxsDenoise(x: Float32Array, eps: Float32Array): Float32Array {
  const out = new Float32Array(x.length);
  for (let i = 0; i < out.length; i++) out[i] = x[i] - SDXS.sigma * eps[i];
  return out;
}

// ---------- float16 ----------

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

/** float32 -> IEEE half bits, round to nearest even, with infinities and NaN. */
export function toHalf(v: number): number {
  f32[0] = v;
  const x = u32[0];
  const sign = (x >>> 16) & 0x8000;
  const exp = (x >>> 23) & 0xff;
  let mant = x & 0x7fffff;
  if (exp === 0xff) return sign | 0x7c00 | (mant ? 0x200 : 0);
  let e = exp - 127 + 15;
  if (e >= 0x1f) return sign | 0x7c00;
  if (e <= 0) {
    if (e < -10) return sign;
    mant |= 0x800000;
    const shift = 14 - e;
    let half = mant >>> shift;
    const rem = mant & ((1 << shift) - 1);
    const mid = 1 << (shift - 1);
    if (rem > mid || (rem === mid && half & 1)) half++;
    return sign | half;
  }
  let half = sign | (e << 10) | (mant >>> 13);
  const rem = mant & 0x1fff;
  if (rem > 0x1000 || (rem === 0x1000 && half & 1)) half++;
  return half;
}
export function fromHalf(h: number): number {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >>> 10) & 0x1f;
  const m = h & 0x3ff;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 0x1f) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}
export function toHalfArray(a: ArrayLike<number>): Uint16Array {
  const out = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = toHalf(a[i]);
  return out;
}
export function fromHalfArray(a: Uint16Array): Float32Array {
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = fromHalf(a[i]);
  return out;
}

// ---------- pixels ----------

/** Model image [3, H, W] in [-1, 1] to RGBA bytes. */
export function chwToRgba(img: Float32Array, w: number, h: number): Uint8ClampedArray {
  const hw = w * h;
  const out = new Uint8ClampedArray(hw * 4);
  for (let i = 0; i < hw; i++) {
    out[i * 4] = Math.round((img[i] + 1) * 127.5);
    out[i * 4 + 1] = Math.round((img[hw + i] + 1) * 127.5);
    out[i * 4 + 2] = Math.round((img[2 * hw + i] + 1) * 127.5);
    out[i * 4 + 3] = 255;
  }
  return out;
}
/** RGBA bytes to a model image [3, H, W] in [-1, 1]. */
export function rgbaToChw(rgba: ArrayLike<number>, w: number, h: number): Float32Array {
  const hw = w * h;
  const out = new Float32Array(hw * 3);
  for (let i = 0; i < hw; i++) for (let c = 0; c < 3; c++) out[c * hw + i] = rgba[i * 4 + c] / 127.5 - 1;
  return out;
}

/** Crop rectangle that covers w x h from a source of sw x sh (centre crop, "cover"). */
export function coverRect(sw: number, sh: number, w: number, h: number): [number, number, number, number] {
  const k = Math.max(w / sw, h / sh);
  const cw = w / k;
  const ch = h / k;
  return [(sw - cw) / 2, (sh - ch) / 2, cw, ch];
}
