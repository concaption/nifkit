// Monophonic pitch detection: the McLeod Pitch Method (normalised square difference function, key maxima, parabolic
// interpolation), plus a small stabiliser that rejects octave jumps and smooths the reading. Own code, no
// dependency. Pure, so it runs in workers and node tests.
import { autocorrelate, fft, hann, nextPow2 } from "./fft";
// Reference: P. McLeod and G. Wyvill, "A smarter way to find pitch", ICMC 2005.

export type PitchReading = { freq: number; clarity: number };

export type MpmOptions = {
  minFreq?: number;
  maxFreq?: number;
  /** Fraction of the highest key maximum a peak must reach to be picked (0.8-0.97). */
  cutoff?: number;
  /** Below this clarity the frame is treated as unpitched. */
  minClarity?: number;
};

/** Root mean square of a frame. */
export function rms(buf: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / Math.max(1, buf.length));
}

/** Fundamental frequency of a frame, or null when nothing pitched is found. */
export function mpm(buf: Float32Array, sampleRate: number, opts: MpmOptions = {}): PitchReading | null {
  const { minFreq = 27, maxFreq = 4200, cutoff = 0.9, minClarity = 0.6 } = opts;
  const n = buf.length;
  // Lags up to 2/3 of the frame are used for refinement; detection itself stops at the lowest wanted note.
  const fullLag = Math.floor(n * 0.66);
  const maxLag = Math.min(fullLag, Math.ceil(sampleRate / minFreq));
  const minLag = Math.max(2, Math.floor(sampleRate / maxFreq));
  if (maxLag <= minLag + 2) return null;

  // Remove DC so a mic offset does not bias the correlation.
  let mean = 0;
  for (let i = 0; i < n; i++) mean += buf[i];
  mean /= n;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = buf[i] - mean;

  const r = autocorrelate(x, fullLag + 1);
  const nsdf = new Float64Array(fullLag + 2);
  // m(tau) = sum x[j]^2 + x[j+tau]^2 over the overlap, updated incrementally.
  let m = 2 * r[0];
  for (let tau = 0; tau <= fullLag + 1; tau++) {
    nsdf[tau] = m > 0 ? (2 * r[tau]) / m : 0;
    m -= x[n - 1 - tau] * x[n - 1 - tau] + x[tau] * x[tau];
  }

  // Key maxima: the highest point between each positive-going and the next negative-going zero crossing.
  const peaks: number[] = [];
  let tau = 1;
  while (tau < maxLag && nsdf[tau] > 0) tau++; // skip the lobe around lag 0
  let best = -1;
  let bestV = -Infinity;
  let inLobe = false;
  for (; tau <= maxLag; tau++) {
    if (nsdf[tau] > 0 && nsdf[tau - 1] <= 0) {
      inLobe = true;
      best = tau;
      bestV = nsdf[tau];
    } else if (inLobe && nsdf[tau] <= 0) {
      inLobe = false;
      if (best >= minLag) peaks.push(best);
    } else if (inLobe && nsdf[tau] > bestV) {
      best = tau;
      bestV = nsdf[tau];
    }
  }
  if (inLobe && best >= minLag) peaks.push(best);
  if (!peaks.length) return null;

  let top = 0;
  for (const p of peaks) top = Math.max(top, nsdf[p]);
  const thresh = cutoff * top;
  const pick = peaks.find((p) => nsdf[p] >= thresh) ?? peaks[0];
  const coarse = interp(nsdf, pick);
  if (coarse.value < minClarity) return null;

  // Refine: the peak at k periods has the same shape but k times the lag, so interpolation error in cents shrinks
  // by k. Used for higher notes, where one period is only a few samples long.
  // Progressive: double k each step so the search window around k * lag always contains the true peak.
  let lag = coarse.lag;
  // Only for short periods (high notes): for long ones the shrinking overlap biases distant peaks.
  const kMax = coarse.lag < 120 ? Math.floor((n * 0.5) / coarse.lag) : 1;
  const ks: number[] = [];
  for (let k = 2; k < kMax; k *= 2) ks.push(k);
  if (kMax >= 2) ks.push(kMax);
  for (const k of ks) {
    const centre = Math.round(lag * k);
    const span = 2;
    let bi = -1;
    let bv = -Infinity;
    for (let i = Math.max(1, centre - span); i <= Math.min(fullLag, centre + span); i++) {
      if (nsdf[i] > bv) {
        bv = nsdf[i];
        bi = i;
      }
    }
    if (bi <= 0 || bv < coarse.value * 0.7) break;
    const est = interp(nsdf, bi).lag / k;
    if (Math.abs(est - lag) > 0.25) break;
    lag = est;
  }
  const freq = sampleRate / lag;
  if (freq < minFreq || freq > maxFreq) return null;
  return { freq, clarity: Math.min(1, coarse.value) };
}

function interp(nsdf: Float64Array, i: number): { lag: number; value: number } {
  const a = nsdf[i - 1];
  const b = nsdf[i];
  const c = nsdf[i + 1] ?? b;
  const den = a - 2 * b + c;
  const shift = den !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0;
  return { lag: i + shift, value: b - 0.25 * (a - c) * shift };
}

/**
 * Spectral refinement for low and mid notes: the exact frequency of the fundamental's peak in a zero-padded Hann
 * spectrum (quadratic interpolation on log magnitude). Time-domain periodicity reads a few cents sharp on strings
 * with stretched (inharmonic) overtones, while a tuner should read the fundamental. Returns null when the
 * fundamental is too weak to trust (then the time-domain value stands).
 */
export function refineFundamental(frame: Float32Array, sampleRate: number, approx: number): number | null {
  const n = frame.length;
  const size = nextPow2(n) * 4;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const w = hann(n);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += frame[i];
  mean /= n;
  for (let i = 0; i < n; i++) re[i] = (frame[i] - mean) * w[i];
  fft(re, im);
  const mag = (i: number) => Math.hypot(re[i], im[i]);
  const binHz = sampleRate / size;
  const lo = Math.max(1, Math.floor((approx * Math.pow(2, -40 / 1200)) / binHz));
  const hi = Math.min(size / 2 - 2, Math.ceil((approx * Math.pow(2, 40 / 1200)) / binHz));
  let bi = -1;
  let bv = 0;
  for (let i = lo; i <= hi; i++) {
    const m = mag(i);
    if (m > bv) {
      bv = m;
      bi = i;
    }
  }
  if (bi <= lo || bi >= hi) return null; // no local peak inside the window
  let top = 0;
  for (let i = 1, end = Math.min(size / 2, Math.ceil((approx * 8) / binHz)); i < end; i++) top = Math.max(top, mag(i));
  if (bv < 0.08 * top) return null;
  const a = Math.log(mag(bi - 1) + 1e-12);
  const b = Math.log(bv + 1e-12);
  const c = Math.log(mag(bi + 1) + 1e-12);
  const den = a - 2 * b + c;
  const shift = den !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0;
  return (bi + shift) * binHz;
}

/** Detect on a frame: McLeod for the note, then spectral refinement of the fundamental below ~1 kHz. */
export function detectPitch(frame: Float32Array, sampleRate: number, opts: MpmOptions = {}): PitchReading | null {
  const r = mpm(frame, sampleRate, opts);
  if (!r || r.freq > 1000) return r;
  // Needs about 6 periods in the frame for a sharp spectral peak.
  if ((frame.length / sampleRate) * r.freq < 6) return r;
  const f = refineFundamental(frame, sampleRate, r.freq);
  return f && Math.abs(1200 * Math.log2(f / r.freq)) < 30 ? { freq: f, clarity: r.clarity } : r;
}

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const k = s.length >> 1;
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
};

/**
 * Turns noisy frame readings into a steady display value. Keeps a short history, takes the median (which kills
 * single-frame octave errors), holds the last good value briefly through silence, and reports whether the reading
 * is stable (within a few cents for several frames).
 */
export class PitchStabilizer {
  private hist: number[] = [];
  private lastAt = 0;
  private value: number | null = null;
  constructor(private size = 5, private holdMs = 500) {}

  push(freq: number | null, now: number): { freq: number | null; stable: boolean } {
    if (freq == null) {
      if (this.value != null && now - this.lastAt > this.holdMs) {
        this.value = null;
        this.hist = [];
      }
      return { freq: this.value, stable: false };
    }
    const prev = this.hist.length ? median(this.hist) : freq;
    // A sudden move of more than ~70 cents starts a new note: drop the history so the reading follows at once.
    if (Math.abs(1200 * Math.log2(freq / prev)) > 70 && this.hist.length >= 2) {
      const lastTwo = this.hist.slice(-2);
      const near = lastTwo.every((h) => Math.abs(1200 * Math.log2(freq / h)) < 70);
      if (!near) this.hist = [];
    }
    this.hist.push(freq);
    if (this.hist.length > this.size) this.hist.shift();
    this.lastAt = now;
    const med = median(this.hist);
    this.value = this.value == null || Math.abs(1200 * Math.log2(med / this.value)) > 50 ? med : this.value + (med - this.value) * 0.5;
    const spread = this.hist.length >= 3 ? 1200 * Math.log2(Math.max(...this.hist) / Math.min(...this.hist)) : Infinity;
    return { freq: this.value, stable: spread < 6 };
  }

  reset() {
    this.hist = [];
    this.value = null;
  }
}
