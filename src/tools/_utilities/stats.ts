// Descriptive statistics for the average tools.
import { parseNum } from "./num";

/** Pull every number out of free text (spaces, commas, semicolons, new lines, tabs). */
export function numbersIn(s: string): { nums: number[]; bad: string[] } {
  const nums: number[] = [];
  const bad: string[] = [];
  // Separators: whitespace, semicolons, pipes and commas. A token shaped like "1,234,567" is read as one
  // grouped number; any other comma separates values (so decimal commas are not supported in lists).
  for (const tok of s.split(/[\s;|]+/)) {
    if (!tok) continue;
    const parts = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(tok) ? [tok] : tok.split(",");
    for (const p of parts) {
      if (!p) continue;
      const n = parseNum(p);
      if (Number.isFinite(n)) nums.push(n);
      else bad.push(p);
    }
  }
  return { nums, bad };
}

export function describe(xs: number[]) {
  const n = xs.length;
  if (!n) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  // Kahan sum for stability.
  let sum = 0,
    comp = 0;
  for (const x of xs) {
    const y = x - comp;
    const tt = sum + y;
    comp = tt - sum - y;
    sum = tt;
  }
  const mean = sum / n;
  const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const counts = new Map<number, number>();
  for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
  const top = Math.max(...counts.values());
  const modes = top > 1 ? [...counts].filter(([, c]) => c === top).map(([v]) => v).sort((a, b) => a - b) : [];
  const ss = xs.reduce((s, x) => s + (x - mean) ** 2, 0);
  const allPos = xs.every((x) => x > 0);
  const geo = allPos ? Math.exp(xs.reduce((s, x) => s + Math.log(x), 0) / n) : NaN;
  const harm = allPos ? n / xs.reduce((s, x) => s + 1 / x, 0) : NaN;
  const q = (p: number) => {
    const i = (n - 1) * p;
    const lo = Math.floor(i);
    return sorted[lo] + (sorted[Math.min(lo + 1, n - 1)] - sorted[lo]) * (i - lo);
  };
  return {
    n,
    sum,
    mean,
    median,
    modes,
    min: sorted[0],
    max: sorted[n - 1],
    range: sorted[n - 1] - sorted[0],
    popSd: Math.sqrt(ss / n),
    sampleSd: n > 1 ? Math.sqrt(ss / (n - 1)) : NaN,
    popVar: ss / n,
    sampleVar: n > 1 ? ss / (n - 1) : NaN,
    geo,
    harm,
    q1: q(0.25),
    q3: q(0.75),
    sorted,
  };
}
