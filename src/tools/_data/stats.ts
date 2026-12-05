// Descriptive statistics for the data pack.

/** Pull every number out of free text (commas, spaces, new lines, tabs or semicolons between values). */
export function parseNumbers(s: string): number[] {
  const out: number[] = [];
  const re = /[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?/g;
  // Treat "1,234.5" as one number only when the comma is a thousands group.
  const cleaned = s.replace(/(\d),(\d{3})(?!\d)/g, (m, a, b, off, str) => (str[off - 1] === "." ? m : `${a}${b}`));
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleaned))) {
    const n = Number(m[0]);
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

export const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
export const mean = (a: number[]) => (a.length ? sum(a) / a.length : NaN);
export const sorted = (a: number[]) => [...a].sort((x, y) => x - y);

export type PctMethod = "linear" | "exclusive" | "nearest" | "lower" | "higher";

/** Percentile p in [0, 100] of an ascending array. "linear" is Excel PERCENTILE.INC / R type 7. */
export function percentile(s: number[], p: number, method: PctMethod = "linear"): number {
  const n = s.length;
  if (!n) return NaN;
  const q = Math.min(100, Math.max(0, p)) / 100;
  if (method === "nearest") return s[Math.max(0, Math.ceil(q * n) - 1)];
  if (method === "exclusive") {
    const h = q * (n + 1) - 1;
    if (h <= 0) return s[0];
    if (h >= n - 1) return s[n - 1];
    const lo = Math.floor(h);
    return s[lo] + (h - lo) * (s[lo + 1] - s[lo]);
  }
  const h = q * (n - 1);
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  if (method === "lower") return s[lo];
  if (method === "higher") return s[hi];
  return s[lo] + (h - lo) * (s[hi] - s[lo]);
}

/** Percent of values below x (plus half of ties), 0-100. */
export function percentileRank(s: number[], x: number) {
  if (!s.length) return NaN;
  let below = 0;
  let eq = 0;
  for (const v of s) {
    if (v < x) below++;
    else if (v === x) eq++;
  }
  return ((below + 0.5 * eq) / s.length) * 100;
}

export function modes(a: number[]) {
  const m = new Map<number, number>();
  for (const x of a) m.set(x, (m.get(x) ?? 0) + 1);
  let best = 0;
  for (const c of m.values()) best = Math.max(best, c);
  if (best <= 1) return { values: [] as number[], count: best };
  return { values: [...m].filter(([, c]) => c === best).map(([v]) => v).sort((x, y) => x - y), count: best };
}

export function describe(a: number[], method: PctMethod = "linear") {
  const n = a.length;
  const s = sorted(a);
  const total = sum(a);
  const mu = n ? total / n : NaN;
  const ss = a.reduce((t, x) => t + (x - mu) ** 2, 0);
  const varP = n ? ss / n : NaN;
  const varS = n > 1 ? ss / (n - 1) : NaN;
  const sdP = Math.sqrt(varP);
  const sdS = Math.sqrt(varS);
  const q1 = percentile(s, 25, method);
  const med = percentile(s, 50, "linear");
  const q3 = percentile(s, 75, method);
  const iqr = q3 - q1;
  const lowFence = q1 - 1.5 * iqr;
  const highFence = q3 + 1.5 * iqr;
  const outliers = s.filter((x) => x < lowFence || x > highFence);
  const m3 = n ? a.reduce((t, x) => t + (x - mu) ** 3, 0) / n : NaN;
  const m4 = n ? a.reduce((t, x) => t + (x - mu) ** 4, 0) / n : NaN;
  const skew = n > 2 && sdP ? ((m3 / sdP ** 3) * Math.sqrt(n * (n - 1))) / (n - 2) : NaN;
  const kurt = n > 3 && varP ? ((n - 1) / ((n - 2) * (n - 3))) * ((n + 1) * (m4 / varP ** 2) - 3 * (n - 1)) : NaN;
  const allPos = n > 0 && a.every((x) => x > 0);
  const geo = allPos ? Math.exp(a.reduce((t, x) => t + Math.log(x), 0) / n) : NaN;
  const harm = allPos ? n / a.reduce((t, x) => t + 1 / x, 0) : NaN;
  return {
    n,
    sum: total,
    mean: mu,
    median: med,
    modes: modes(a),
    min: s[0] ?? NaN,
    max: s[n - 1] ?? NaN,
    range: n ? s[n - 1] - s[0] : NaN,
    varP,
    varS,
    sdP,
    sdS,
    se: n > 1 ? sdS / Math.sqrt(n) : NaN,
    cv: mu ? (sdS / Math.abs(mu)) * 100 : NaN,
    q1,
    q3,
    iqr,
    lowFence,
    highFence,
    outliers,
    skew,
    kurt,
    geo,
    harm,
    ss,
    sortedValues: s,
  };
}

/** Round for display without trailing noise. */
export function nice(x: number, digits = 6): string {
  if (x === undefined || Number.isNaN(x)) return "-";
  if (!Number.isFinite(x)) return x > 0 ? "∞" : "-∞";
  const r = Number(x.toPrecision(12));
  if (Math.abs(r) >= 1e15 || (Math.abs(r) < 1e-6 && r !== 0)) return r.toExponential(4);
  return String(Number(r.toFixed(digits)));
}

/** Histogram bins (Freedman-Diaconis, falling back to Sturges). */
export function histogram(values: number[], binCount?: number) {
  const s = sorted(values);
  const n = s.length;
  if (!n) return [] as { from: number; to: number; count: number }[];
  const min = s[0];
  const max = s[n - 1];
  if (min === max) return [{ from: min, to: max, count: n }];
  let k = binCount ?? 0;
  if (!k) {
    const iqr = percentile(s, 75) - percentile(s, 25);
    const w = (2 * iqr) / Math.cbrt(n);
    k = w > 0 ? Math.ceil((max - min) / w) : Math.ceil(Math.log2(n) + 1);
    k = Math.max(1, Math.min(50, k));
  }
  const width = (max - min) / k;
  const bins = Array.from({ length: k }, (_, i) => ({ from: min + i * width, to: i === k - 1 ? max : min + (i + 1) * width, count: 0 }));
  for (const v of s) bins[Math.min(k - 1, Math.floor((v - min) / width))].count++;
  return bins;
}
