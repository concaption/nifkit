// Ideal reactor design equations (isothermal, steady state), Levenspiel form with f(X) = FA0 / (-rA).
//   CSTR: V = FA0 X / (-rA at exit)       PFR: V = FA0 integral_0^X dX / (-rA)
// Power-law kinetics: -rA = k CA^n with CA = CA0 (1 - X) / (1 + eps X)  (eps = 0 for liquids).
export type F = (X: number) => number;

export function powerLaw(FA0: number, CA0: number, k: number, n: number, eps: number): F {
  return (X) => {
    const CA = (CA0 * (1 - X)) / (1 + eps * X);
    const r = k * Math.pow(Math.max(CA, 0), n);
    return FA0 / r;
  };
}

/** Linear interpolation of f = FA0 / (-rA) through measured (X, -rA) points. */
export function fromData(FA0: number, pts: [number, number][]): F {
  const s = pts.slice().sort((a, b) => a[0] - b[0]);
  return (X) => {
    if (!s.length) return NaN;
    if (X <= s[0][0]) return FA0 / s[0][1];
    for (let i = 1; i < s.length; i++) {
      if (X <= s[i][0]) {
        const [x0, r0] = s[i - 1], [x1, r1] = s[i];
        const f0 = FA0 / r0, f1 = FA0 / r1;
        return f0 + ((f1 - f0) * (X - x0)) / (x1 - x0);
      }
    }
    return X <= s[s.length - 1][0] + 1e-12 ? FA0 / s[s.length - 1][1] : NaN;
  };
}

export const cstrVolume = (f: F, X: number, X0 = 0) => f(X) * (X - X0);

/** Composite Simpson integral of f from a to b. */
export function pfrVolume(f: F, X: number, X0 = 0, n = 2000) {
  if (X <= X0) return 0;
  const h = (X - X0) / n;
  let s = f(X0) + f(X);
  for (let i = 1; i < n; i++) s += f(X0 + i * h) * (i % 2 ? 4 : 2);
  return (s * h) / 3;
}

/** Exit conversion of one CSTR of volume V fed at conversion X0 (bisection; f assumed increasing). */
export function cstrExit(f: F, V: number, X0: number, Xmax: number) {
  let lo = X0, hi = Xmax;
  const g = (X: number) => f(X) * (X - X0) - V;
  if (g(hi) < 0) return hi;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (g(mid) > 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

/** N equal CSTRs in series reaching X: per-reactor volume and intermediate conversions. */
export function cstrSeries(f: F, N: number, X: number, Xmax: number) {
  const run = (V: number) => {
    const xs: number[] = [];
    let x = 0;
    for (let i = 0; i < N; i++) {
      x = cstrExit(f, V, x, Xmax);
      xs.push(x);
    }
    return xs;
  };
  let lo = 0, hi = cstrVolume(f, X); // one big CSTR is the upper bound per reactor
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    const xs = run(mid);
    if (xs[xs.length - 1] >= X) hi = mid;
    else lo = mid;
  }
  const V = hi;
  return { V, total: V * N, xs: run(V) };
}

export function parsePairs(text: string): [number, number][] {
  const out: [number, number][] = [];
  for (const line of text.split(/\r?\n/)) {
    const nums = line.trim().split(/[\s,;\t]+/).map(Number);
    if (nums.length >= 2 && Number.isFinite(nums[0]) && Number.isFinite(nums[1]) && nums[1] > 0 && nums[0] >= 0 && nums[0] < 1) out.push([nums[0], nums[1]]);
  }
  return out;
}
