// In-place radix-2 FFT and spectrogram helpers.

export function fft(re: Float32Array, im: Float32Array) {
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
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

export function hann(n: number) {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
  return w;
}

/** Magnitude spectrum in dB (n/2 bins) of x[start..start+n). */
export function spectrumDb(x: Float32Array, start: number, win: Float32Array, re: Float32Array, im: Float32Array, out: Float32Array) {
  const n = win.length;
  for (let i = 0; i < n; i++) {
    const j = start + i;
    re[i] = (j >= 0 && j < x.length ? x[j] : 0) * win[i];
    im[i] = 0;
  }
  fft(re, im);
  const norm = 2 / (n / 2);
  for (let k = 0; k < n / 2; k++) {
    const m = Math.hypot(re[k], im[k]) * norm;
    out[k] = 20 * Math.log10(m + 1e-12);
  }
}

const MAPS: Record<string, number[][]> = {
  magma: [
    [0, 0, 4],
    [40, 11, 84],
    [101, 21, 110],
    [159, 42, 99],
    [212, 72, 66],
    [245, 125, 21],
    [250, 193, 39],
    [252, 255, 164],
  ],
  viridis: [
    [68, 1, 84],
    [65, 68, 135],
    [42, 120, 142],
    [34, 168, 132],
    [122, 209, 81],
    [253, 231, 37],
  ],
  gray: [
    [0, 0, 0],
    [255, 255, 255],
  ],
  ice: [
    [4, 6, 19],
    [24, 40, 100],
    [32, 110, 180],
    [110, 190, 230],
    [235, 250, 255],
  ],
};
export const COLORMAPS = Object.keys(MAPS);

/** 256-entry RGB lookup table. */
export function lut(name: string) {
  const stops = MAPS[name] ?? MAPS.magma;
  const out = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const x = (i / 255) * (stops.length - 1);
    const a = Math.floor(x);
    const b = Math.min(stops.length - 1, a + 1);
    const f = x - a;
    for (let k = 0; k < 3; k++) out[i * 3 + k] = stops[a][k] + (stops[b][k] - stops[a][k]) * f;
  }
  return out;
}

/** Strongest peaks of a dB spectrum, refined with parabolic interpolation. */
export function topPeaks(db: Float32Array, rate: number, n: number, count = 5, minHz = 30) {
  const binHz = rate / n;
  const peaks: { f: number; db: number }[] = [];
  for (let k = Math.max(2, Math.ceil(minHz / binHz)); k < db.length - 1; k++) {
    if (db[k] > db[k - 1] && db[k] >= db[k + 1]) {
      const a = db[k - 1],
        b = db[k],
        c = db[k + 1];
      const p = (0.5 * (a - c)) / (a - 2 * b + c || 1);
      peaks.push({ f: (k + p) * binHz, db: b - 0.25 * (a - c) * p });
    }
  }
  peaks.sort((x, y) => y.db - x.db);
  const out: { f: number; db: number }[] = [];
  for (const p of peaks) {
    if (out.every((q) => Math.abs(q.f - p.f) > binHz * 3)) out.push(p);
    if (out.length >= count) break;
  }
  return out;
}
