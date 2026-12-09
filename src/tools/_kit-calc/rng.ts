// Seeded randomness shared by the kit-calc generators. A text seed (as typed in a share link)
// is hashed to 32 bits and fed to mulberry32, so the same seed always gives the same output.

export type Rng = () => number;

/** FNV-1a 32-bit hash of a string. */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: small, fast, good enough for procedural content (not for secrets). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rng from any text seed plus optional salt parts. */
export function seeded(...parts: (string | number)[]): Rng {
  return mulberry32(hash32(parts.join("\u0001")));
}

export const pick = <T>(r: Rng, list: readonly T[]): T => list[Math.floor(r() * list.length)];
export const chance = (r: Rng, p: number) => r() < p;
export const between = (r: Rng, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));

/** Weighted pick from [item, weight] pairs. */
export function weighted<T>(r: Rng, items: readonly (readonly [T, number])[]): T {
  const total = items.reduce((a, [, w]) => a + w, 0);
  let x = r() * total;
  for (const [it, w] of items) {
    x -= w;
    if (x < 0) return it;
  }
  return items[items.length - 1][0];
}

/** A short random seed for share links, from the browser's crypto when available. */
export function newSeed(len = 6): string {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  const buf = new Uint32Array(len);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(buf);
  else for (let i = 0; i < len; i++) buf[i] = Math.floor(Math.random() * 2 ** 32);
  return Array.from(buf, (n) => abc[n % abc.length]).join("");
}
