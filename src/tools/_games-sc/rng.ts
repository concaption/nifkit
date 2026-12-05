// Randomness for the games-sc pack. Fresh games use crypto.getRandomValues; daily puzzles use a seeded PRNG
// so everyone gets the same board on the same local date.

/** Uniform integer in [0, n) from crypto.getRandomValues (rejection sampling, no modulo bias). */
export function randInt(n: number): number {
  if (n <= 1) return 0;
  const max = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < max) return buf[0] % n;
  }
}

/** A function returning an integer in [0, n). */
export type Rand = (n: number) => number;

/** Mulberry32: tiny, fast, good enough for laying out puzzles. Returns a Rand. */
export function seeded(seed: number): Rand {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return (n: number) => Math.floor(next() * n);
}

/** FNV-1a hash of a string to a 32-bit seed. */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Today's local date as YYYY-MM-DD. */
export function todayKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Whole days between 2026-01-01 and the given local date (puzzle number for daily modes). */
export function dayNumber(d = new Date()): number {
  const a = Date.UTC(2026, 0, 1);
  const b = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((b - a) / 86400000) + 1;
}

/** Fisher-Yates shuffle (returns a new array). */
export function shuffle<T>(arr: readonly T[], rnd: Rand = randInt): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Random element. */
export function pick<T>(arr: readonly T[], rnd: Rand = randInt): T {
  return arr[rnd(arr.length)];
}
