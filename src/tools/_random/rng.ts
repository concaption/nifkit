// Unbiased random helpers backed by crypto.getRandomValues (never Math.random).

const buf = new Uint32Array(1);

/** Uniform 32-bit unsigned integer. */
export function u32(): number {
  crypto.getRandomValues(buf);
  return buf[0];
}

/** Uniform float in [0, 1) with 53 bits of precision. */
export function rand(): number {
  const hi = u32() >>> 5; // 27 bits
  const lo = u32() >>> 6; // 26 bits
  return (hi * 67108864 + lo) / 9007199254740992;
}

/** Uniform integer in [0, n) without modulo bias. n may be up to 2^53. */
export function randInt(n: number): number {
  if (!(n > 0)) return 0;
  if (n <= 0x100000000) {
    // Rejection sampling on 32 bits.
    const lim = Math.floor(0x100000000 / n) * n;
    for (;;) {
      const v = u32();
      if (v < lim) return v % n;
    }
  }
  // Large ranges: draw 53-bit values and reject the biased tail.
  const max = 9007199254740992;
  const lim = Math.floor(max / n) * n;
  for (;;) {
    const v = Math.floor(rand() * max);
    if (v < lim) return v % n;
  }
}

/** Uniform integer in [min, max] (inclusive). */
export const between = (min: number, max: number) => min + randInt(max - min + 1);

/** Fisher-Yates shuffle (returns a new array). */
export function shuffle<T>(a: readonly T[]): T[] {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

/** k distinct values from [min, max] (k must not exceed the range size). */
export function sample(min: number, max: number, k: number, exclude: Set<number> = new Set()): number[] {
  const pool: number[] = [];
  for (let v = min; v <= max; v++) if (!exclude.has(v)) pool.push(v);
  return shuffle(pool).slice(0, k);
}

/** Index chosen with probability proportional to weights[i]. */
export function weightedIndex(weights: number[]): number {
  const total = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (total <= 0) return randInt(weights.length);
  let r = rand() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= Math.max(0, weights[i]);
    if (r < 0) return i;
  }
  return weights.length - 1;
}
