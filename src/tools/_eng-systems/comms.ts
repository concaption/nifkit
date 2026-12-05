// Communications and RF math: FFT, Bessel J_n, erfc / Q function, digital constellations with AWGN,
// theoretical BER, free-space path loss, transmission line impedance from geometry, antenna dimensions.

export const C0 = 299792458;

/* ------------------------------------------------------------ special functions ------------------------------------------------------------ */

/** Complementary error function (Numerical Recipes erfcc, fractional error < 1.2e-7). */
export function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? r : 2 - r;
}
export const qfunc = (x: number) => 0.5 * erfc(x / Math.SQRT2);

/** Bessel function of the first kind, integer order, by power series (fine for |x| < 25). */
export function besselJ(n: number, x: number): number {
  const m = Math.abs(n);
  let term = 1;
  for (let i = 1; i <= m; i++) term *= x / 2 / i;
  let sum = term;
  for (let k = 1; k < 200; k++) {
    term *= -(x * x) / 4 / (k * (k + m));
    sum += term;
    if (Math.abs(term) < 1e-17 * Math.max(1, Math.abs(sum))) break;
  }
  return n < 0 && m % 2 ? -sum : sum;
}

/* ------------------------------------------------------------ FFT ------------------------------------------------------------ */

/** In-place radix-2 FFT (length must be a power of two). */
export function fft(re: Float64Array, im: Float64Array) {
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
    const wr = Math.cos(ang),
      wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k,
          b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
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
}

/** One-sided amplitude spectrum (peak amplitude per bin, Hann window corrected). */
export function spectrum(x: Float64Array, fs: number): { f: number; a: number }[] {
  const n = x.length;
  const re = new Float64Array(n),
    im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  fft(re, im);
  const out: { f: number; a: number }[] = [];
  for (let k = 0; k <= n / 2; k++) out.push({ f: (k * fs) / n, a: ((k === 0 ? 1 : 2) * Math.hypot(re[k], im[k])) / (n * 0.5) });
  return out;
}

/* ------------------------------------------------------------ modulation ------------------------------------------------------------ */

export type ModKind = "am" | "dsb" | "fm" | "pm" | "ask" | "fsk" | "psk";
export type ModParams = {
  kind: ModKind;
  fc: number;
  fm: number; // message tone (analog)
  ac: number;
  m: number; // AM index, FM beta (as delta f / fm), PM phase deviation kp (rad)
  bits: string;
  rb: number; // bit rate
  dfsk: number; // FSK tone spacing from fc (+/-)
};

/** Message and modulated signal at time t. Digital message is the NRZ bit sequence, repeated. */
export function modSample(p: ModParams, t: number): { msg: number; y: number } {
  const wc = 2 * Math.PI * p.fc;
  if (p.kind === "ask" || p.kind === "fsk" || p.kind === "psk") {
    const bits = p.bits.length ? p.bits : "0";
    const idx = Math.floor(t * p.rb);
    const b = bits[((idx % bits.length) + bits.length) % bits.length] === "1" ? 1 : 0;
    if (p.kind === "ask") return { msg: b, y: p.ac * b * Math.cos(wc * t) };
    if (p.kind === "psk") return { msg: b, y: p.ac * Math.cos(wc * t + (b ? 0 : Math.PI)) };
    // continuous-phase FSK: integrate frequency
    const T = 1 / p.rb;
    let phase = 0;
    for (let k = 0; k < idx; k++) {
      const bk = bits[k % bits.length] === "1" ? 1 : -1;
      phase += 2 * Math.PI * (p.fc + bk * p.dfsk) * T;
    }
    const bk = b ? 1 : -1;
    phase += 2 * Math.PI * (p.fc + bk * p.dfsk) * (t - idx * T);
    return { msg: b, y: p.ac * Math.cos(phase) };
  }
  const wm = 2 * Math.PI * p.fm;
  const msg = Math.cos(wm * t);
  if (p.kind === "am") return { msg, y: p.ac * (1 + p.m * msg) * Math.cos(wc * t) };
  if (p.kind === "dsb") return { msg, y: p.ac * msg * Math.cos(wc * t) };
  if (p.kind === "fm") return { msg, y: p.ac * Math.cos(wc * t + p.m * Math.sin(wm * t)) };
  return { msg, y: p.ac * Math.cos(wc * t + p.m * msg) };
}

/** Analog tone FM/PM: sideband amplitudes Ac J_n(beta). */
export function fmLines(ac: number, beta: number, nMax = 12) {
  return Array.from({ length: 2 * nMax + 1 }, (_, i) => {
    const n = i - nMax;
    return { n, a: ac * besselJ(n, beta) };
  });
}

/* ------------------------------------------------------------ constellations / BER ------------------------------------------------------------ */

export type Scheme = "bpsk" | "qpsk" | "8psk" | "16qam" | "64qam";
export const bitsPer: Record<Scheme, number> = { bpsk: 1, qpsk: 2, "8psk": 3, "16qam": 4, "64qam": 6 };

const gray = (n: number) => n ^ (n >> 1);

/** Gray-coded constellation normalized to unit average symbol energy. Index = bit label. */
export function constellation(s: Scheme): { i: number; q: number; label: number }[] {
  const M = 2 ** bitsPer[s];
  const pts: { i: number; q: number; label: number }[] = [];
  if (s === "bpsk") return [{ i: -1, q: 0, label: 0 }, { i: 1, q: 0, label: 1 }];
  if (s === "qpsk" || s === "8psk") {
    for (let k = 0; k < M; k++) {
      const th = s === "qpsk" ? Math.PI / 4 + (k * Math.PI) / 2 : (k * 2 * Math.PI) / M;
      pts.push({ i: Math.cos(th), q: Math.sin(th), label: gray(k) });
    }
    return pts;
  }
  const L = Math.sqrt(M);
  const hb = Math.log2(L);
  const es = (2 * (M - 1)) / 3;
  for (let a = 0; a < L; a++)
    for (let b = 0; b < L; b++) {
      const i = (2 * a - L + 1) / Math.sqrt(es),
        q = (2 * b - L + 1) / Math.sqrt(es);
      pts.push({ i, q, label: (gray(a) << hb) | gray(b) });
    }
  return pts;
}

/** Theoretical bit error rate vs Eb/N0 (linear). BPSK/QPSK exact; M-PSK and square QAM Gray approximations from SER. */
export function berTheory(s: Scheme, ebn0: number): number {
  const k = bitsPer[s];
  const M = 2 ** k;
  if (s === "bpsk" || s === "qpsk") return qfunc(Math.sqrt(2 * ebn0));
  if (s === "8psk") {
    const ser = 2 * qfunc(Math.sqrt(2 * k * ebn0) * Math.sin(Math.PI / M));
    return Math.min(0.5, ser / k);
  }
  const L = Math.sqrt(M);
  const p = 2 * (1 - 1 / L) * qfunc(Math.sqrt((3 * k * ebn0) / (M - 1)));
  const ser = 1 - (1 - p) ** 2;
  return Math.min(0.5, ser / k);
}

export function serTheory(s: Scheme, ebn0: number): number {
  const k = bitsPer[s];
  const M = 2 ** k;
  if (s === "bpsk") return qfunc(Math.sqrt(2 * ebn0));
  if (s === "qpsk") {
    const p = qfunc(Math.sqrt(2 * ebn0));
    return 2 * p - p * p;
  }
  if (s === "8psk") return Math.min(1, 2 * qfunc(Math.sqrt(2 * k * ebn0) * Math.sin(Math.PI / M)));
  const L = Math.sqrt(M);
  const p = 2 * (1 - 1 / L) * qfunc(Math.sqrt((3 * k * ebn0) / (M - 1)));
  return 1 - (1 - p) ** 2;
}

/** Seeded PRNG (mulberry32) and Gaussian (Box-Muller). */
export function rng(seed: number) {
  let a = seed >>> 0;
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const g = () => {
    let x = 0;
    while (x === 0) x = u();
    return Math.sqrt(-2 * Math.log(x)) * Math.cos(2 * Math.PI * u());
  };
  return { u, g };
}

const popcount = (n: number) => {
  let c = 0;
  while (n) {
    c += n & 1;
    n >>= 1;
  }
  return c;
};

/** Monte Carlo: send nSym random symbols through AWGN, min-distance detection. Returns received points and counts. */
export function simulate(s: Scheme, ebn0: number, nSym: number, seed = 1) {
  const pts = constellation(s);
  const k = bitsPer[s];
  const n0 = 1 / (k * ebn0); // Es = 1
  const sigma = Math.sqrt(n0 / 2);
  const r = rng(seed);
  const rx: { i: number; q: number; ok: boolean }[] = [];
  let bitErr = 0,
    symErr = 0;
  for (let n = 0; n < nSym; n++) {
    const tx = pts[Math.floor(r.u() * pts.length)];
    const yi = tx.i + sigma * r.g();
    const yq = s === "bpsk" ? 0 + sigma * r.g() : tx.q + sigma * r.g();
    let best = pts[0],
      bd = Infinity;
    for (const p of pts) {
      const d = (p.i - yi) ** 2 + (s === "bpsk" ? 0 : (p.q - yq) ** 2);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    const e = popcount(best.label ^ tx.label);
    bitErr += e;
    if (e) symErr++;
    rx.push({ i: yi, q: yq, ok: e === 0 });
  }
  return { rx, ber: bitErr / (nSym * k), ser: symErr / nSym, bitErr, symErr };
}

/* ------------------------------------------------------------ link budget ------------------------------------------------------------ */

/** Free-space path loss in dB (d in m, f in Hz). */
export const fspl = (d: number, f: number) => 20 * Math.log10((4 * Math.PI * d * f) / C0);
/** Thermal noise floor in dBm for bandwidth B (Hz) at T (K), plus noise figure. */
export const noiseFloor = (b: number, nf: number, tK = 290) => 10 * Math.log10(1.380649e-23 * tK * b * 1000) + nf;
/** First Fresnel zone radius (m) at distance d1 from one end of a path of length d (m). */
export const fresnel = (d1: number, d: number, f: number) => Math.sqrt(((C0 / f) * d1 * (d - d1)) / d);

/* ------------------------------------------------------------ transmission lines ------------------------------------------------------------ */

const ETA0 = 376.730313668;

function hjZ01(u: number) {
  const f = 6 + (2 * Math.PI - 6) * Math.exp(-((30.666 / u) ** 0.7528));
  return (ETA0 / (2 * Math.PI)) * Math.log(f / u + Math.sqrt(1 + 4 / (u * u)));
}
function hjEeff(u: number, er: number) {
  const a = 1 + Math.log((u ** 4 + (u / 52) ** 2) / (u ** 4 + 0.432)) / 49 + Math.log(1 + (u / 18.1) ** 3) / 18.7;
  const b = 0.564 * ((er - 0.9) / (er + 3)) ** 0.053;
  return (er + 1) / 2 + ((er - 1) / 2) * (1 + 10 / u) ** (-a * b);
}

/** Microstrip, Hammerstad and Jensen (1980) with strip thickness correction. Quasi-static. */
export function microstrip(w: number, h: number, t: number, er: number) {
  const u = w / h;
  let ur = u,
    u1 = u;
  if (t > 0) {
    const tn = t / h;
    const coth = 1 / Math.tanh(Math.sqrt(6.517 * u));
    const du1 = (tn / Math.PI) * Math.log(1 + (4 * Math.E) / (tn * coth * coth));
    const dur = 0.5 * (1 + 1 / Math.cosh(Math.sqrt(er - 1))) * du1;
    u1 = u + du1;
    ur = u + dur;
  }
  const z01r = hjZ01(ur);
  const ee = hjEeff(ur, er) * (hjZ01(u1) / z01r) ** 2;
  const z0 = z01r / Math.sqrt(hjEeff(ur, er));
  return { z0, eeff: ee };
}

/** Symmetric stripline (strip centred between planes b apart), Wheeler's formula with thickness correction. */
export function stripline(w: number, b: number, t: number, er: number) {
  let we = w;
  if (t > 0) {
    const x = t / b;
    const m = 2 / (1 + ((2 / 3) * x) / (1 - x));
    const dw = (x / Math.PI) * (1 - 0.5 * Math.log((x / (2 - x)) ** 2 + ((0.0796 * x) / (w / b + 1.1 * x)) ** m)) * (b - t);
    we = w + dw;
  }
  const k = (4 / Math.PI) * ((b - t) / we);
  const z0 = (30 / Math.sqrt(er)) * Math.log(1 + k * (2 * k + Math.sqrt((2 * k) ** 2 + 6.27)));
  return { z0, eeff: er };
}

/** Coaxial line: inner conductor diameter d, inner diameter of the outer conductor D. */
export const coax = (d: number, D: number, er: number) => ({ z0: (ETA0 / (2 * Math.PI * Math.sqrt(er))) * Math.log(D / d), eeff: er });

/** Two parallel round wires (twisted pair approximation): centre spacing s, conductor diameter d, effective permittivity. */
export const twinWire = (d: number, s: number, er: number) => ({ z0: (ETA0 / (Math.PI * Math.sqrt(er))) * Math.acosh(s / d), eeff: er });

/** Solve f(x) = target for x on [lo, hi] (monotone) by bisection on log x. */
export function solveMonotone(f: (x: number) => number, target: number, lo: number, hi: number) {
  const flo = f(lo) - target;
  for (let i = 0; i < 200; i++) {
    const mid = Math.sqrt(lo * hi);
    const v = f(mid) - target;
    if (Math.sign(v) === Math.sign(flo)) lo = mid;
    else hi = mid;
  }
  return Math.sqrt(lo * hi);
}

/* ------------------------------------------------------------ antennas ------------------------------------------------------------ */

/** Rectangular patch, transmission-line model (Balanis 14.2). f in Hz, h in m. */
export function patch(f: number, er: number, h: number) {
  const W = (C0 / (2 * f)) * Math.sqrt(2 / (er + 1));
  const ee = (er + 1) / 2 + ((er - 1) / 2) * (1 + (12 * h) / W) ** -0.5;
  const dL = (0.412 * h * (ee + 0.3) * (W / h + 0.264)) / ((ee - 0.258) * (W / h + 0.8));
  const L = C0 / (2 * f * Math.sqrt(ee)) - 2 * dL;
  return { W, L, eeff: ee, dL };
}

/** Rough Yagi-Uda starting dimensions (fractions of a wavelength) for n elements (3..10). */
export function yagi(n: number, lambda: number) {
  const els: { role: "reflector" | "driven" | "director"; length: number; pos: number }[] = [];
  els.push({ role: "reflector", length: 0.5 * lambda, pos: 0 });
  els.push({ role: "driven", length: 0.47 * lambda, pos: 0.2 * lambda });
  let pos = 0.2 * lambda;
  for (let k = 0; k < n - 2; k++) {
    pos += (k === 0 ? 0.15 : k < 3 ? 0.25 : 0.3) * lambda;
    els.push({ role: "director", length: Math.max(0.4, 0.45 - 0.01 * k) * lambda, pos });
  }
  return els;
}
