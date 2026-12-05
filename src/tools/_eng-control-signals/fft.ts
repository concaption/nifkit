// FFT (iterative radix-2, Bluestein for other lengths) and spectral windows.

function fft2(re: Float64Array, im: Float64Array, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) {
    re[i] /= n;
    im[i] /= n;
  }
}

const isPow2 = (n: number) => n > 0 && (n & (n - 1)) === 0;

/** Forward DFT of any length. Returns new arrays. */
export function fft(reIn: ArrayLike<number>, imIn?: ArrayLike<number>): { re: Float64Array; im: Float64Array } {
  const n = reIn.length;
  const re = Float64Array.from(reIn), im = imIn ? Float64Array.from(imIn) : new Float64Array(n);
  if (n <= 1 || isPow2(n)) {
    fft2(re, im);
    return { re, im };
  }
  // Bluestein: chirp-z with a power-of-two convolution.
  let m = 1;
  while (m < 2 * n - 1) m <<= 1;
  const wr = new Float64Array(n), wi = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const a = (Math.PI * ((k * k) % (2 * n))) / n;
    wr[k] = Math.cos(a);
    wi[k] = -Math.sin(a);
  }
  const ar = new Float64Array(m), ai = new Float64Array(m), br = new Float64Array(m), bi = new Float64Array(m);
  for (let k = 0; k < n; k++) {
    ar[k] = re[k] * wr[k] - im[k] * wi[k];
    ai[k] = re[k] * wi[k] + im[k] * wr[k];
  }
  br[0] = wr[0];
  bi[0] = -wi[0];
  for (let k = 1; k < n; k++) {
    br[k] = br[m - k] = wr[k];
    bi[k] = bi[m - k] = -wi[k];
  }
  fft2(ar, ai);
  fft2(br, bi);
  for (let k = 0; k < m; k++) {
    const r = ar[k] * br[k] - ai[k] * bi[k];
    ai[k] = ar[k] * bi[k] + ai[k] * br[k];
    ar[k] = r;
  }
  fft2(ar, ai, true);
  const outR = new Float64Array(n), outI = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    outR[k] = ar[k] * wr[k] - ai[k] * wi[k];
    outI[k] = ar[k] * wi[k] + ai[k] * wr[k];
  }
  return { re: outR, im: outI };
}

export type WindowName = "rect" | "hann" | "hamming" | "blackman" | "flattop";
export const WINDOWS: WindowName[] = ["rect", "hann", "hamming", "blackman", "flattop"];
/** Periodic (DFT-even) window of length n. */
export function windowFn(name: WindowName, n: number): Float64Array {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const x = (2 * Math.PI * i) / n;
    switch (name) {
      case "rect": w[i] = 1; break;
      case "hann": w[i] = 0.5 - 0.5 * Math.cos(x); break;
      case "hamming": w[i] = 0.54 - 0.46 * Math.cos(x); break;
      case "blackman": w[i] = 0.42 - 0.5 * Math.cos(x) + 0.08 * Math.cos(2 * x); break;
      case "flattop": w[i] = 0.21557895 - 0.41663158 * Math.cos(x) + 0.277263158 * Math.cos(2 * x) - 0.083578947 * Math.cos(3 * x) + 0.006947368 * Math.cos(4 * x); break;
    }
  }
  return w;
}

export type Spectrum = { f: number[]; amp: number[]; db: number[]; phase: number[]; n: number; nfft: number; df: number };
/**
 * Single-sided amplitude spectrum, corrected for the window's coherent gain so a sine of amplitude A reads A.
 * `pad` zero-pads to the next power of two times pad (1 = no padding beyond the next power of two when asked).
 */
export function spectrum(x: ArrayLike<number>, fs: number, win: WindowName, opts: { removeDc?: boolean; zeroPad?: number } = {}): Spectrum {
  const n = x.length;
  const w = windowFn(win, n);
  let mean = 0;
  if (opts.removeDc) {
    for (let i = 0; i < n; i++) mean += x[i];
    mean /= n;
  }
  let sumW = 0;
  for (let i = 0; i < n; i++) sumW += w[i];
  let nfft = n;
  if (opts.zeroPad && opts.zeroPad > 1) {
    nfft = 1;
    while (nfft < n * opts.zeroPad) nfft <<= 1;
  }
  const buf = new Float64Array(nfft);
  for (let i = 0; i < n; i++) buf[i] = (x[i] - mean) * w[i];
  const { re, im } = fft(buf);
  const half = Math.floor(nfft / 2);
  const f: number[] = [], amp: number[] = [], db: number[] = [], phase: number[] = [];
  for (let k = 0; k <= half; k++) {
    const m = Math.hypot(re[k], im[k]) / sumW;
    const a = k === 0 || (nfft % 2 === 0 && k === half) ? m : 2 * m;
    f.push((k * fs) / nfft);
    amp.push(a);
    db.push(20 * Math.log10(Math.max(a, 1e-12)));
    phase.push((Math.atan2(im[k], re[k]) * 180) / Math.PI);
  }
  return { f, amp, db, phase, n, nfft, df: fs / nfft };
}

export type Peak = { f: number; amp: number; db: number };
/** Local maxima, refined by parabolic interpolation on the dB curve, strongest first. */
export function findPeaks(sp: Spectrum, count = 8, floorDb = 60): Peak[] {
  const { db, amp, df } = sp;
  const max = Math.max(...db);
  const out: Peak[] = [];
  for (let k = 1; k < db.length - 1; k++) {
    if (db[k] >= db[k - 1] && db[k] > db[k + 1] && db[k] > max - floorDb) {
      const a = db[k - 1], b = db[k], c = db[k + 1];
      const den = a - 2 * b + c;
      const p = den === 0 ? 0 : (0.5 * (a - c)) / den;
      const pk = b - 0.25 * (a - c) * p;
      out.push({ f: (k + p) * df, db: pk, amp: amp[k] * 10 ** ((pk - b) / 20) });
    }
  }
  if (db[0] > db[1] && db[0] > max - floorDb) out.push({ f: 0, db: db[0], amp: amp[0] });
  return out.sort((x, y) => y.db - x.db).slice(0, count);
}
