// Tempo, beat and key analysis for the audio kit. Own code (essentia.js is AGPL, so it is not used):
// - onset strength: log-magnitude spectral flux, locally normalised;
// - tempo: autocorrelation of the onset envelope with a harmonic comb and a log-normal tempo prior;
// - beats: dynamic-programming beat tracker (D. Ellis, "Beat tracking by dynamic programming", 2007), BPM refined
//   by a line fit through the beat times;
// - key: tuning-compensated chroma correlated with Krumhansl-Kessler major/minor profiles.
// Pure functions on Float32Array input, so the whole analysis runs in a worker and in node tests.
import { autocorrelate, magnitudes } from "./fft";

export const ANALYSIS_RATE = 11025;

/** Mix channels to mono and resample (box-filter average) to about ANALYSIS_RATE. Returns the exact new rate. */
export function toAnalysisRate(channels: Float32Array[], sampleRate: number): { x: Float32Array; rate: number } {
  const f = Math.max(1, Math.round(sampleRate / ANALYSIS_RATE));
  const len = Math.floor((channels[0]?.length ?? 0) / f);
  const x = new Float32Array(len);
  const nch = channels.length || 1;
  for (let i = 0; i < len; i++) {
    let s = 0;
    for (const c of channels) for (let k = 0; k < f; k++) s += c[i * f + k];
    x[i] = s / (f * nch);
  }
  return { x, rate: sampleRate / f };
}

export type Onsets = { env: Float32Array; fps: number };

/** Onset strength envelope: half-wave rectified log-spectral flux per hop, minus a moving average. */
export function onsetEnvelope(x: Float32Array, rate: number, hop = 128, n = 1024): Onsets {
  const frames = Math.max(0, Math.floor((x.length - n) / hop) + 1);
  const env = new Float32Array(frames);
  const maxBin = Math.min(n / 2, Math.round((5000 * n) / rate));
  let prev = new Float64Array(n / 2 + 1);
  let cur = new Float64Array(n / 2 + 1);
  for (let f = 0; f < frames; f++) {
    magnitudes(x, f * hop, n, cur);
    let flux = 0;
    for (let b = 1; b < maxBin; b++) {
      const v = Math.log1p(1000 * cur[b]);
      const d = v - prev[b];
      if (d > 0 && f > 0) flux += d;
      cur[b] = v;
    }
    env[f] = flux;
    const t = prev;
    prev = cur;
    cur = t;
  }
  // Remove the slowly varying level (about 0.4 s window) and rectify.
  const fps = rate / hop;
  const w = Math.max(1, Math.round(0.2 * fps));
  const out = new Float32Array(frames);
  let sum = 0;
  let cnt = 0;
  for (let i = 0; i < frames + w; i++) {
    if (i < frames) {
      sum += env[i];
      cnt++;
    }
    if (i - 2 * w - 1 >= 0) {
      sum -= env[i - 2 * w - 1];
      cnt--;
    }
    const c = i - w;
    if (c >= 0 && c < frames) out[c] = Math.max(0, env[c] - sum / cnt);
  }
  // Normalise to unit standard deviation.
  let m = 0;
  for (const v of out) m += v;
  m /= out.length || 1;
  let sd = 0;
  for (const v of out) sd += (v - m) * (v - m);
  sd = Math.sqrt(sd / (out.length || 1)) || 1;
  for (let i = 0; i < out.length; i++) out[i] /= sd;
  return { env: out, fps };
}

export type TempoResult = {
  bpm: number;
  /** 0..1 */
  confidence: number;
  /** Beat times in seconds. */
  beats: number[];
  /** Other likely readings (usually half and double time), best first. */
  alternatives: number[];
};

const interpAt = (a: ArrayLike<number>, x: number) => {
  const i = Math.floor(x);
  const f = x - i;
  return (a[i] ?? 0) * (1 - f) + (a[i + 1] ?? 0) * f;
};

/** Tempo, beat grid and confidence from an onset envelope. `min`/`max` limit the BPM range. */
export function estimateTempo({ env, fps }: Onsets, { min = 60, max = 200, prior = 120 }: { min?: number; max?: number; prior?: number } = {}): TempoResult | null {
  if (env.length < fps * 4) return null;
  const maxLag = Math.min(env.length - 1, Math.ceil((60 / (min / 2)) * fps * 2));
  const ac = autocorrelate(env, maxLag);
  const ac0 = ac[0] || 1;
  for (let i = 0; i < ac.length; i++) ac[i] /= ac0;
  // Harmonic comb: a true beat period also correlates at 2x, 3x and 4x its lag.
  const score = (lag: number) => {
    let s = 0;
    let wsum = 0;
    for (let k = 1; k <= 4; k++) {
      if (lag * k >= ac.length - 1) break;
      s += interpAt(ac, lag * k) / k;
      wsum += 1 / k;
    }
    return wsum ? s / wsum : 0;
  };
  const cands: { bpm: number; s: number; raw: number }[] = [];
  for (let bpm = min; bpm <= max; bpm += 0.25) {
    const lag = (60 / bpm) * fps;
    const raw = score(lag);
    const p = Math.exp(-0.5 * Math.pow(Math.log2(bpm / prior) / 1.0, 2));
    cands.push({ bpm, s: raw * (0.5 + 0.5 * p), raw });
  }
  // Local maxima, best first.
  const peaks = cands.filter((c, i) => i > 0 && i < cands.length - 1 && c.s >= cands[i - 1].s && c.s >= cands[i + 1].s).sort((a, b) => b.s - a.s);
  if (!peaks.length) return null;
  const best = peaks[0];
  const period = (60 / best.bpm) * fps;
  const beats = trackBeats(env, period, fps);

  // Refine BPM by a least-squares line through the beat times (sub-frame precision over the whole track).
  let bpm = best.bpm;
  if (beats.length >= 8) {
    const n = beats.length;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    for (let i = 0; i < n; i++) {
      sx += i;
      sy += beats[i];
      sxx += i * i;
      sxy += i * beats[i];
    }
    const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    const fit = 60 / slope;
    if (Math.abs(fit - best.bpm) / best.bpm < 0.04) bpm = fit;
  }

  // Confidence: how far the chosen peak stands above the typical score, and how even the beats are.
  const sorted = cands.map((c) => c.raw).sort((a, b) => a - b);
  const median = sorted[sorted.length >> 1];
  const top = sorted[sorted.length - 1] || 1;
  const peakiness = Math.max(0, Math.min(1, (best.raw - median) / Math.max(1e-6, top - median + 0.15)));
  let regular = 0;
  if (beats.length > 4) {
    const ibi = beats.slice(1).map((b, i) => b - beats[i]);
    const mean = ibi.reduce((s, v) => s + v, 0) / ibi.length;
    const sd = Math.sqrt(ibi.reduce((s, v) => s + (v - mean) * (v - mean), 0) / ibi.length);
    regular = Math.max(0, 1 - (sd / mean) * 6);
  }
  const confidence = Math.max(0, Math.min(1, 0.55 * peakiness + 0.45 * regular));
  const alternatives = peaks
    .slice(1)
    .map((p) => p.bpm)
    .filter((b) => Math.abs(b - best.bpm) > 3)
    .slice(0, 3);
  return { bpm: Math.round(bpm * 100) / 100, confidence, beats, alternatives };
}

/** Ellis dynamic-programming beat tracker. Returns beat times in seconds. */
export function trackBeats(env: Float32Array, period: number, fps: number, tightness = 100): number[] {
  const n = env.length;
  if (!n || period < 2) return [];
  const score = new Float64Array(n);
  const back = new Int32Array(n).fill(-1);
  const lo = Math.round(period / 2);
  const hi = Math.round(period * 2);
  for (let t = 0; t < n; t++) {
    let best = 0;
    let bi = -1;
    for (let tau = t - hi; tau <= t - lo; tau++) {
      if (tau < 0) continue;
      const d = Math.log((t - tau) / period);
      const v = score[tau] - tightness * d * d;
      if (bi < 0 || v > best) {
        best = v;
        bi = tau;
      }
    }
    score[t] = env[t] + (bi >= 0 ? Math.max(0, best) : 0);
    back[t] = bi >= 0 && best > 0 ? bi : -1;
  }
  // Start from the best-scoring frame in the last period.
  let t = n - 1;
  let bv = -Infinity;
  for (let i = Math.max(0, n - Math.round(period)); i < n; i++) {
    if (score[i] > bv) {
      bv = score[i];
      t = i;
    }
  }
  const out: number[] = [];
  while (t >= 0) {
    out.push(t / fps);
    t = back[t];
  }
  out.reverse();
  // Extend the grid back to the start if the chain stopped early (quiet intro).
  const step = period / fps;
  while (out.length && out[0] - step > 0) out.unshift(out[0] - step);
  return out;
}

/* --------------------------------------------------------------------- key */

// Krumhansl-Kessler key profiles (major, minor), tonic first.
const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function pearson(a: number[], b: number[]): number {
  const n = a.length;
  const ma = a.reduce((s, v) => s + v, 0) / n;
  const mb = b.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

export type KeyResult = {
  /** Tonic pitch class (0 = C). */
  tonic: number;
  minor: boolean;
  /** 0..1 */
  confidence: number;
  /** Detected tuning offset of the recording in cents (A4 = 440 * 2^(cents/1200)). */
  tuningCents: number;
  chroma: number[];
  /** Runner-up key (often the relative major/minor). */
  second: { tonic: number; minor: boolean };
};

/** Musical key from audio at the analysis rate. Skips up to `maxSeconds` evenly across the track for speed. */
export function estimateKey(x: Float32Array, rate: number, maxSeconds = 120): KeyResult | null {
  const n = 4096;
  const hop = 2048;
  const totalFrames = Math.floor((x.length - n) / hop) + 1;
  if (totalFrames < 4) return null;
  const want = Math.min(totalFrames, Math.ceil((maxSeconds * rate) / hop));
  const stride = totalFrames / want;
  const binHz = rate / n;
  const loBin = Math.ceil(55 / binHz);
  const hiBin = Math.min(n / 2 - 1, Math.floor(1760 / binHz));
  const mags: Float64Array[] = [];
  const spec = new Float64Array(n / 2 + 1);
  // Pass 1: spectra and the tuning offset (circular mean of the deviation of spectral peaks from equal temperament).
  let cs = 0;
  let sn = 0;
  for (let k = 0; k < want; k++) {
    const start = Math.floor(k * stride) * hop;
    magnitudes(x, start, n, spec);
    const m = spec.slice(loBin - 1, hiBin + 2);
    mags.push(m);
    let peak = 0;
    for (let i = 1; i < m.length - 1; i++) peak = Math.max(peak, m[i]);
    for (let i = 1; i < m.length - 1; i++) {
      if (m[i] < 0.1 * peak || m[i] < m[i - 1] || m[i] < m[i + 1]) continue;
      const a = Math.log(m[i - 1] + 1e-9);
      const b = Math.log(m[i] + 1e-9);
      const c = Math.log(m[i + 1] + 1e-9);
      const den = a - 2 * b + c;
      const sh = den ? (0.5 * (a - c)) / den : 0;
      const f = (loBin - 1 + i + sh) * binHz;
      const semis = 12 * Math.log2(f / 440);
      const dev = semis - Math.round(semis); // -0.5..0.5
      const w = m[i];
      cs += w * Math.cos(2 * Math.PI * dev);
      sn += w * Math.sin(2 * Math.PI * dev);
    }
  }
  const tuning = (Math.atan2(sn, cs) / (2 * Math.PI)) * 100; // cents
  const ref = 440 * Math.pow(2, tuning / 1200);
  // Pass 2: chroma with that reference, log-compressed magnitudes.
  const chroma = new Array(12).fill(0);
  for (const m of mags) {
    for (let i = 1; i < m.length - 1; i++) {
      const f = (loBin - 1 + i) * binHz;
      const semis = 12 * Math.log2(f / ref) + 69;
      const pc = ((Math.round(semis) % 12) + 12) % 12;
      // Weight by closeness to the semitone centre so bins between notes count less.
      const near = 1 - Math.min(1, Math.abs(semis - Math.round(semis)) * 2);
      chroma[pc] += Math.log1p(100 * m[i]) * near;
    }
  }
  const scores: { tonic: number; minor: boolean; r: number }[] = [];
  for (let tonic = 0; tonic < 12; tonic++) {
    const rot = chroma.map((_, i) => chroma[(i + tonic) % 12]);
    scores.push({ tonic, minor: false, r: pearson(rot, KK_MAJOR) });
    scores.push({ tonic, minor: true, r: pearson(rot, KK_MINOR) });
  }
  scores.sort((a, b) => b.r - a.r);
  const [best, second] = scores;
  const confidence = Math.max(0, Math.min(1, (best.r - second.r) * 6 + Math.max(0, best.r - 0.5)));
  const max = Math.max(...chroma) || 1;
  return { tonic: best.tonic, minor: best.minor, confidence, tuningCents: Math.round(tuning * 10) / 10, chroma: chroma.map((v) => v / max), second: { tonic: second.tonic, minor: second.minor } };
}

/** Everything the BPM tool shows for one track. */
export type TrackAnalysis = { duration: number; tempo: TempoResult | null; key: KeyResult | null; peaks: Float32Array };

/** Peak envelope for drawing a waveform: max |x| per bucket. */
export function peakEnvelope(x: Float32Array, buckets = 2000): Float32Array {
  const out = new Float32Array(buckets);
  const per = x.length / buckets;
  for (let b = 0; b < buckets; b++) {
    let m = 0;
    const s = Math.floor(b * per);
    const e = Math.min(x.length, Math.floor((b + 1) * per));
    for (let i = s; i < e; i++) m = Math.max(m, Math.abs(x[i]));
    out[b] = m;
  }
  let top = 0;
  for (const v of out) top = Math.max(top, v);
  if (top > 0) for (let i = 0; i < out.length; i++) out[i] /= top;
  return out;
}

export function analyzeTrack(x: Float32Array, rate: number, opts: { min?: number; max?: number } = {}): TrackAnalysis {
  const on = onsetEnvelope(x, rate);
  return { duration: x.length / rate, tempo: estimateTempo(on, opts), key: estimateKey(x, rate), peaks: peakEnvelope(x) };
}
