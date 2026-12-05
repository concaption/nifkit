// Special functions and probability distributions (double precision, no dependencies).
// Incomplete gamma / beta follow the classic series + continued fraction approach (Numerical Recipes, Lentz).

const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];

export function lnGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lnGamma(1 - x);
  x -= 1;
  let a = LANCZOS[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

const EPS = 1e-16, FPMIN = 1e-300;

/** Regularized lower incomplete gamma P(a, x). */
export function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (!Number.isFinite(x)) return 1;
  if (x < a + 1) {
    let ap = a, sum = 1 / a, del = sum;
    for (let n = 0; n < 10000; n++) {
      ap++;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * EPS) break;
    }
    return Math.min(1, sum * Math.exp(-x + a * Math.log(x) - lnGamma(a)));
  }
  return 1 - gammaQcf(a, x);
}
/** Regularized upper incomplete gamma Q(a, x) = 1 - P(a, x), accurate in the tail. */
export function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  if (!Number.isFinite(x)) return 0;
  if (x < a + 1) return 1 - gammaP(a, x);
  return gammaQcf(a, x);
}
function gammaQcf(a: number, x: number): number {
  let b = x + 1 - a, c = 1 / FPMIN, d = 1 / b, h = d;
  for (let i = 1; i < 10000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h;
}

function betacf(a: number, b: number, x: number): number {
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 10000; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}
/** Regularized incomplete beta I_x(a, b). */
export function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export const erf = (x: number) => (x >= 0 ? gammaP(0.5, x * x) : -gammaP(0.5, x * x));
export const erfc = (x: number) => (x >= 0 ? gammaQ(0.5, x * x) : 1 + gammaP(0.5, x * x));

export const normPdf = (z: number) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
export const normCdf = (z: number) => 0.5 * erfc(-z / Math.SQRT2);

/** Inverse standard normal (Acklam) refined with Halley steps. */
export function normInv(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  let x: number;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= 1 - pl) {
    const q = p - 0.5, r = q * q;
    x = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  for (let k = 0; k < 2; k++) {
    const e = normCdf(x) - p;
    const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
    x -= u / (1 + (x * u) / 2);
  }
  return x;
}

export const tCdf = (t: number, v: number) => {
  if (!Number.isFinite(v)) return normCdf(t);
  const x = v / (v + t * t);
  const tail = 0.5 * betaInc(x, v / 2, 0.5);
  return t >= 0 ? 1 - tail : tail;
};
export const tPdf = (t: number, v: number) => Math.exp(lnGamma((v + 1) / 2) - lnGamma(v / 2) - 0.5 * Math.log(v * Math.PI) - ((v + 1) / 2) * Math.log(1 + (t * t) / v));
export const chi2Cdf = (x: number, k: number) => gammaP(k / 2, x / 2);
export const chi2Sf = (x: number, k: number) => gammaQ(k / 2, x / 2);
export const chi2Pdf = (x: number, k: number) => (x < 0 ? 0 : x === 0 ? (k === 2 ? 0.5 : k < 2 ? Infinity : 0) : Math.exp((k / 2 - 1) * Math.log(x) - x / 2 - (k / 2) * Math.LN2 - lnGamma(k / 2)));
export const fCdf = (x: number, d1: number, d2: number) => (x <= 0 ? 0 : betaInc((d1 * x) / (d1 * x + d2), d1 / 2, d2 / 2));
export const fSf = (x: number, d1: number, d2: number) => (x <= 0 ? 1 : betaInc(d2 / (d2 + d1 * x), d2 / 2, d1 / 2));
export const fPdf = (x: number, d1: number, d2: number) => {
  if (x <= 0) return x === 0 && d1 < 2 ? Infinity : x === 0 && d1 === 2 ? 1 : 0;
  return Math.exp(0.5 * (d1 * Math.log(d1 * x) + d2 * Math.log(d2) - (d1 + d2) * Math.log(d1 * x + d2)) - Math.log(x) - (lnGamma(d1 / 2) + lnGamma(d2 / 2) - lnGamma((d1 + d2) / 2)));
};

export const lnChoose = (n: number, k: number) => lnGamma(n + 1) - lnGamma(k + 1) - lnGamma(n - k + 1);
export const binomPmf = (k: number, n: number, p: number) => {
  if (k < 0 || k > n || !Number.isInteger(k)) return 0;
  if (p === 0) return k === 0 ? 1 : 0;
  if (p === 1) return k === n ? 1 : 0;
  return Math.exp(lnChoose(n, k) + k * Math.log(p) + (n - k) * Math.log(1 - p));
};
/** P(X <= k) */
export const binomCdf = (k: number, n: number, p: number) => {
  k = Math.floor(k);
  if (k < 0) return 0;
  if (k >= n) return 1;
  if (p === 0) return 1;
  if (p === 1) return 0;
  return betaInc(1 - p, n - k, k + 1);
};
export const poisPmf = (k: number, l: number) => (k < 0 || !Number.isInteger(k) ? 0 : l === 0 ? (k === 0 ? 1 : 0) : Math.exp(k * Math.log(l) - l - lnGamma(k + 1)));
export const poisCdf = (k: number, l: number) => (k < 0 ? 0 : gammaQ(Math.floor(k) + 1, l));

/** Monotone inverse by bisection on [lo, hi] (expanding hi when needed). */
export function invertCdf(cdf: (x: number) => number, p: number, lo: number, hi: number): number {
  let guard = 0;
  while (cdf(hi) < p && guard++ < 200) hi = hi * 2 + 1;
  guard = 0;
  while (cdf(lo) > p && guard++ < 200) lo = lo < 0 ? lo * 2 - 1 : lo - (hi - lo);
  for (let i = 0; i < 200; i++) {
    const m = (lo + hi) / 2;
    if (cdf(m) < p) lo = m;
    else hi = m;
    if (hi - lo <= 1e-14 * Math.max(1, Math.abs(m))) break;
  }
  return (lo + hi) / 2;
}
/** Upper-tail critical value: x with P(X > x) = alpha, using the survival function for accuracy. */
export function invertSf(sf: (x: number) => number, alpha: number, lo: number, hi: number): number {
  return invertCdf((x) => 1 - sf(x), 1 - alpha, lo, hi);
}

export const tInv = (p: number, v: number) => {
  if (!Number.isFinite(v)) return normInv(p);
  if (p === 0.5) return 0;
  const s = p < 0.5 ? -1 : 1;
  const q = p < 0.5 ? p : 1 - p; // lower tail mass
  // Solve tail(t) = q for t > 0, tail = 0.5 I_{v/(v+t^2)}(v/2, 1/2): invert x then map back.
  let lo = -745, hi = 0; // bisection on ln(x) keeps relative precision far in the tails
  for (let i = 0; i < 200; i++) {
    const m = (lo + hi) / 2;
    if (0.5 * betaInc(Math.exp(m), v / 2, 0.5) < q) lo = m;
    else hi = m;
    if (hi - lo < 1e-15) break;
  }
  const x = Math.exp((lo + hi) / 2);
  return s * Math.sqrt((v * (1 - x)) / x);
};
export const chi2Inv = (p: number, k: number) => invertCdf((x) => chi2Cdf(x, k), p, 0, Math.max(10, k * 3));
export const chi2InvUpper = (alpha: number, k: number) => invertCdf((x) => -chi2Sf(x, k), -alpha, 0, Math.max(10, k * 3));
export const fInv = (p: number, d1: number, d2: number) => invertCdf((x) => fCdf(x, d1, d2), p, 0, 10);
export const fInvUpper = (alpha: number, d1: number, d2: number) => invertCdf((x) => -fSf(x, d1, d2), -alpha, 0, 10);
