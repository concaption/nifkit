// Audio DSP for the media pack. Works on a plain PCM shape (channels of Float32 samples),
// so every effect is a small pure function. Decoding and resampling use the Web Audio API.

export type Pcm = { ch: Float32Array[]; rate: number };

let ctx: AudioContext | null = null;
/** One shared AudioContext (created lazily, after a user gesture). */
export function audioCtx() {
  if (!ctx || ctx.state === "closed") ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

export const frames = (p: Pcm) => p.ch[0]?.length ?? 0;
export const seconds = (p: Pcm) => frames(p) / p.rate;
export const yieldNow = () => new Promise<void>((r) => setTimeout(r, 0));

export function fromBuffer(b: AudioBuffer): Pcm {
  const ch: Float32Array[] = [];
  // No copy: effects never write into their input.
  for (let i = 0; i < b.numberOfChannels; i++) ch.push(b.getChannelData(i));
  return { ch, rate: b.sampleRate };
}

export function toBuffer(p: Pcm): AudioBuffer {
  const b = new AudioBuffer({ length: Math.max(1, frames(p)), numberOfChannels: p.ch.length, sampleRate: p.rate });
  p.ch.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
  return b;
}

export class DecodeError extends Error {}

/** Decode any audio (or video with an audio track) the browser understands. */
export async function decodeAudio(file: Blob): Promise<Pcm> {
  const data = await file.arrayBuffer();
  try {
    const b = await audioCtx().decodeAudioData(data);
    return fromBuffer(b);
  } catch {
    throw new DecodeError("decode");
  }
}

export function silence(len: number, channels: number, rate: number): Pcm {
  return { ch: Array.from({ length: channels }, () => new Float32Array(Math.max(0, Math.round(len)))), rate };
}

export const clone = (p: Pcm): Pcm => ({ ch: p.ch.map((c) => new Float32Array(c)), rate: p.rate });

/** Copy of [a, b) in seconds. */
export function slice(p: Pcm, a: number, b: number): Pcm {
  const s = Math.max(0, Math.floor(a * p.rate));
  const e = Math.min(frames(p), Math.ceil(b * p.rate));
  return { ch: p.ch.map((c) => c.slice(s, Math.max(s, e))), rate: p.rate };
}

/** Join clips end to end; all must share the rate and channel count. */
export function concat(parts: Pcm[]): Pcm {
  const rate = parts[0].rate;
  const n = parts[0].ch.length;
  const len = parts.reduce((s, p) => s + frames(p), 0);
  const out = silence(len, n, rate);
  let o = 0;
  for (const p of parts) {
    for (let c = 0; c < n; c++) out.ch[c].set(p.ch[Math.min(c, p.ch.length - 1)], o);
    o += frames(p);
  }
  return out;
}

export type Curve = "linear" | "exp" | "log" | "scurve";
function curveAt(x: number, curve: Curve) {
  switch (curve) {
    case "exp":
      return x * x;
    case "log":
      return Math.sqrt(x);
    case "scurve":
      return 0.5 - 0.5 * Math.cos(Math.PI * x);
    default:
      return x;
  }
}

/** Fade in and out (seconds), in place on a copy. */
export function fade(p: Pcm, fin: number, fout: number, curve: Curve = "linear"): Pcm {
  const out = clone(p);
  const n = frames(p);
  const fi = Math.min(n, Math.round(fin * p.rate));
  const fo = Math.min(n, Math.round(fout * p.rate));
  for (const c of out.ch) {
    for (let i = 0; i < fi; i++) c[i] *= curveAt(i / fi, curve);
    for (let i = 0; i < fo; i++) c[n - 1 - i] *= curveAt(i / fo, curve);
  }
  return out;
}

export const dbToGain = (db: number) => Math.pow(10, db / 20);
export const gainToDb = (g: number) => (g <= 0 ? -Infinity : 20 * Math.log10(g));

export function gain(p: Pcm, g: number, limit = false): Pcm {
  const out = clone(p);
  for (const c of out.ch)
    for (let i = 0; i < c.length; i++) {
      let v = c[i] * g;
      if (limit) v = softClip(v);
      c[i] = v;
    }
  return out;
}

/** Gentle limiter: linear below 0.9, tanh knee above, never past 1. */
function softClip(v: number) {
  const a = Math.abs(v);
  if (a <= 0.9) return v;
  return Math.sign(v) * (0.9 + 0.1 * Math.tanh((a - 0.9) / 0.1));
}

export function peak(p: Pcm) {
  let m = 0;
  for (const c of p.ch)
    for (let i = 0; i < c.length; i++) {
      const a = Math.abs(c[i]);
      if (a > m) m = a;
    }
  return m;
}

export function rms(p: Pcm) {
  let s = 0;
  let n = 0;
  for (const c of p.ch) {
    for (let i = 0; i < c.length; i++) s += c[i] * c[i];
    n += c.length;
  }
  return n ? Math.sqrt(s / n) : 0;
}

export function reverse(p: Pcm): Pcm {
  return { ch: p.ch.map((c) => c.slice().reverse()), rate: p.rate };
}

export function toMono(p: Pcm): Float32Array {
  if (p.ch.length === 1) return p.ch[0];
  const n = frames(p);
  const m = new Float32Array(n);
  for (const c of p.ch) for (let i = 0; i < n; i++) m[i] += c[i];
  const k = 1 / p.ch.length;
  for (let i = 0; i < n; i++) m[i] *= k;
  return m;
}

/** Make every clip share one rate and channel count (for joining). */
export async function conform(p: Pcm, rate: number, channels: number): Promise<Pcm> {
  let q = p.rate === rate ? p : await resample(p, rate);
  if (q.ch.length !== channels) {
    if (channels === 1) q = { ch: [toMono(q)], rate: q.rate };
    else q = { ch: Array.from({ length: channels }, (_, i) => q.ch[Math.min(i, q.ch.length - 1)]), rate: q.rate };
  }
  return q;
}

/**
 * Render samples recorded at `srcRate` into `dstRate` with the browser's resampler.
 * Used for plain resampling and for tape-style speed changes (srcRate = rate * speed).
 */
async function render(ch: Float32Array[], srcRate: number, dstRate: number): Promise<Pcm> {
  const len = ch[0].length;
  const outLen = Math.max(1, Math.round((len * dstRate) / srcRate));
  const off = new OfflineAudioContext(ch.length, outLen, dstRate);
  const b = off.createBuffer(ch.length, Math.max(1, len), srcRate);
  ch.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
  const src = off.createBufferSource();
  src.buffer = b;
  src.connect(off.destination);
  src.start();
  return fromBuffer(await off.startRendering());
}

export function resample(p: Pcm, rate: number) {
  if (rate === p.rate) return Promise.resolve(clone(p));
  return render(p.ch, p.rate, rate);
}

/** Tape speed: faster is higher and shorter. Buffer rates must stay in 3000..768000 Hz. */
export async function speed(p: Pcm, factor: number): Promise<Pcm> {
  if (Math.abs(factor - 1) < 1e-6) return clone(p);
  const src = p.rate * factor;
  if (src >= 3000 && src <= 768000) return render(p.ch, src, p.rate);
  // Out of range: go in two steps.
  const half = Math.sqrt(factor);
  return speed(await speed(p, half), factor / half);
}

/**
 * Time-stretch without changing pitch (WSOLA). `tempo` > 1 is faster/shorter.
 * Offsets are found on a mono mix so stereo stays phase-aligned.
 */
export async function stretch(p: Pcm, tempo: number, onProgress?: (f: number) => void): Promise<Pcm> {
  if (Math.abs(tempo - 1) < 1e-6) return clone(p);
  const n = frames(p);
  const N = p.rate >= 32000 ? 2048 : 1024;
  const Hs = N / 2;
  const Ha = Hs * tempo;
  const D = N / 4;
  const mono = toMono(p);
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const outLen = Math.ceil(n / tempo) + N;
  const out = p.ch.map(() => new Float32Array(outLen));
  const norm = new Float32Array(outLen);
  const at = (i: number) => (i >= 0 && i < n ? mono[i] : 0);
  let prev = 0;
  const total = Math.ceil(outLen / Hs);
  for (let k = 0; k * Hs < outLen - N; k++) {
    const nominal = Math.round(k * Ha);
    let best = nominal;
    if (k > 0) {
      const target = prev + Hs;
      const score = (cand: number, step: number) => {
        let xy = 0;
        let yy = 1e-9;
        for (let i = 0; i < Hs; i += step) {
          const y = at(cand + i);
          xy += at(target + i) * y;
          yy += y * y;
        }
        return xy / Math.sqrt(yy);
      };
      let bs = -Infinity;
      for (let d = -D; d <= D; d += 4) {
        const s = score(nominal + d, 4);
        if (s > bs) (bs = s), (best = nominal + d);
      }
      const coarse = best;
      bs = -Infinity;
      for (let d = -3; d <= 3; d++) {
        const s = score(coarse + d, 2);
        if (s > bs) (bs = s), (best = coarse + d);
      }
    }
    const o = k * Hs;
    for (let c = 0; c < out.length; c++) {
      const src = p.ch[c];
      const dst = out[c];
      for (let i = 0; i < N; i++) {
        const j = best + i;
        if (j >= 0 && j < n) dst[o + i] += src[j] * win[i];
      }
    }
    for (let i = 0; i < N; i++) norm[o + i] += win[i];
    prev = best;
    if (k % 300 === 0) {
      onProgress?.(k / total);
      await yieldNow();
    }
  }
  const len = Math.round(n / tempo);
  const ch = out.map((c) => {
    const r = new Float32Array(len);
    for (let i = 0; i < len; i++) r[i] = norm[i] > 1e-3 ? c[i] / norm[i] : c[i];
    return r;
  });
  onProgress?.(1);
  return { ch, rate: p.rate };
}

/** Shift pitch by semitones, keeping the length: stretch, then change speed. */
export async function pitchShift(p: Pcm, semis: number, onProgress?: (f: number) => void) {
  if (!semis) return clone(p);
  const r = Math.pow(2, semis / 12);
  const longer = await stretch(p, 1 / r, onProgress);
  const out = await speed(longer, r);
  const n = frames(p);
  return { ch: out.ch.map((c) => (c.length === n ? c : fit(c, n))), rate: p.rate };
}

function fit(c: Float32Array, n: number) {
  const r = new Float32Array(n);
  r.set(c.subarray(0, n));
  return r;
}

/** Regions [start, end) in seconds where the level stays under `db` for at least `minLen` seconds. */
export function findSilences(p: Pcm, db: number, minLen: number): [number, number][] {
  const thr = dbToGain(db);
  const win = Math.max(1, Math.round(p.rate * 0.01));
  const n = frames(p);
  const quiet: boolean[] = [];
  for (let s = 0; s < n; s += win) {
    let m = 0;
    for (const c of p.ch)
      for (let i = s; i < Math.min(n, s + win); i++) {
        const a = Math.abs(c[i]);
        if (a > m) m = a;
      }
    quiet.push(m < thr);
  }
  const out: [number, number][] = [];
  let start = -1;
  for (let i = 0; i <= quiet.length; i++) {
    if (i < quiet.length && quiet[i]) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      const a = (start * win) / p.rate;
      const b = Math.min(n, i * win) / p.rate;
      if (b - a >= minLen) out.push([a, b]);
      start = -1;
    }
  }
  return out;
}

/** Remove the given regions, joining what is left with short crossfades. */
export function cutRegions(p: Pcm, regions: [number, number][], xfade = 0.005): Pcm {
  const keep: [number, number][] = [];
  let pos = 0;
  const end = seconds(p);
  for (const [a, b] of [...regions].sort((x, y) => x[0] - y[0])) {
    if (a > pos) keep.push([pos, a]);
    pos = Math.max(pos, b);
  }
  if (pos < end) keep.push([pos, end]);
  if (!keep.length) return silence(0, p.ch.length, p.rate);
  return joinWith(
    keep.map(([a, b]) => slice(p, a, b)),
    -xfade,
  );
}

/** Join clips with a gap (seconds, > 0) or an equal-power crossfade (gap < 0). */
export function joinWith(parts: Pcm[], gap: number): Pcm {
  if (parts.length === 1) return clone(parts[0]);
  const rate = parts[0].rate;
  const nc = parts[0].ch.length;
  if (gap >= 0) {
    const g = silence(gap * rate, nc, rate);
    const seq: Pcm[] = [];
    parts.forEach((p, i) => (i ? seq.push(g, p) : seq.push(p)));
    return concat(seq);
  }
  let acc = parts[0];
  for (let k = 1; k < parts.length; k++) {
    const b = parts[k];
    const x = Math.min(Math.round(-gap * rate), frames(acc), frames(b));
    const len = frames(acc) + frames(b) - x;
    const out = silence(len, nc, rate);
    for (let c = 0; c < nc; c++) {
      const A = acc.ch[c];
      const B = b.ch[c];
      const O = out.ch[c];
      O.set(A.subarray(0, frames(acc) - x));
      const s = frames(acc) - x;
      for (let i = 0; i < x; i++) {
        const t = (i + 0.5) / x;
        O[s + i] = A[s + i] * Math.cos((t * Math.PI) / 2) + B[i] * Math.sin((t * Math.PI) / 2);
      }
      O.set(B.subarray(x), s + x);
    }
    acc = out;
  }
  return acc;
}

/** Integrated loudness (ITU-R BS.1770 / EBU R128), in LUFS. */
export function loudness(p: Pcm): number {
  const ch = p.ch.slice(0, 2).map((c) => kWeight(c, p.rate));
  const block = Math.round(0.4 * p.rate);
  const hop = Math.round(0.1 * p.rate);
  const n = frames(p);
  const z: number[] = [];
  for (let s = 0; s + block <= n; s += hop) {
    let sum = 0;
    for (const c of ch) {
      let e = 0;
      for (let i = s; i < s + block; i++) e += c[i] * c[i];
      sum += e / block;
    }
    z.push(sum);
  }
  if (!z.length) return -Infinity;
  const L = (v: number) => -0.691 + 10 * Math.log10(v);
  const abs = z.filter((v) => L(v) > -70);
  if (!abs.length) return -Infinity;
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const rel = L(mean(abs)) - 10;
  const gated = abs.filter((v) => L(v) > rel);
  return gated.length ? L(mean(gated)) : -Infinity;
}

/** K-weighting: high-shelf then high-pass, coefficients derived for any sample rate. */
function kWeight(x: Float32Array, fs: number) {
  const biquad = (inp: Float32Array, b: number[], a: number[]) => {
    const y = new Float32Array(inp.length);
    let x1 = 0,
      x2 = 0,
      y1 = 0,
      y2 = 0;
    for (let i = 0; i < inp.length; i++) {
      const v = inp[i];
      const o = b[0] * v + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
      x2 = x1;
      x1 = v;
      y2 = y1;
      y1 = o;
      y[i] = o;
    }
    return y;
  };
  // Stage 1: shelf (G = 4 dB, f0 = 1681.97 Hz, Q = 0.7072)
  let K = Math.tan((Math.PI * 1681.974450955533) / fs);
  const Vh = Math.pow(10, 3.999843853973347 / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  const Q1 = 0.7071752369554196;
  let a0 = 1 + K / Q1 + K * K;
  const s1b = [(Vh + (Vb * K) / Q1 + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q1 + K * K) / a0];
  const s1a = [1, (2 * (K * K - 1)) / a0, (1 - K / Q1 + K * K) / a0];
  // Stage 2: high-pass (f0 = 38.14 Hz, Q = 0.5003)
  K = Math.tan((Math.PI * 38.13547087602444) / fs);
  const Q2 = 0.5003270373238773;
  a0 = 1 + K / Q2 + K * K;
  const s2b = [1, -2, 1];
  const s2a = [1, (2 * (K * K - 1)) / a0, (1 - K / Q2 + K * K) / a0];
  return biquad(biquad(x, s1b, s1a), s2b, s2a);
}

/** Min/max pairs per column, for drawing waveforms. */
export function peaks(c: Float32Array, cols: number, a = 0, b = c.length) {
  const out = new Float32Array(cols * 2);
  const span = Math.max(1, b - a);
  for (let x = 0; x < cols; x++) {
    const s = a + Math.floor((x * span) / cols);
    const e = Math.max(s + 1, a + Math.floor(((x + 1) * span) / cols));
    let lo = 1,
      hi = -1;
    const step = e - s > 4000 ? Math.floor((e - s) / 2000) : 1;
    for (let i = s; i < e && i < c.length; i += step) {
      const v = c[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (lo > hi) lo = hi = 0;
    out[x * 2] = lo;
    out[x * 2 + 1] = hi;
  }
  return out;
}

/** "1:05.32" style time. */
export function fmtTime(s: number, decimals = 2) {
  if (!isFinite(s)) return "-";
  const neg = s < 0;
  s = Math.abs(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const ss = sec.toFixed(decimals).padStart(decimals ? 3 + decimals : 2, "0");
  return (neg ? "-" : "") + (h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`);
}

/** Parse "1:05.3", "65.3" or "0:01:05" to seconds; NaN when invalid. */
export function parseTime(v: string) {
  const parts = v.trim().replace(",", ".").split(":");
  if (!parts.length || parts.some((p) => p === "" || isNaN(Number(p)))) return NaN;
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0);
}
