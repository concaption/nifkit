// Small helpers for the random-2 pack. Randomness comes from crypto.getRandomValues via _random/rng.
import { randInt } from "../_random/rng";

export { randInt, shuffle, between } from "../_random/rng";

/** One random element. */
export const pick = <T,>(a: readonly T[]): T => a[randInt(a.length)];

/** Clamp an integer count from a NumberField. */
export const clampInt = (v: number | null, lo: number, hi: number, dflt: number) => Math.max(lo, Math.min(hi, Math.round(v ?? dflt)));

/** Join generated items with a chosen separator key. */
export function joinWith(items: string[], sep: "newline" | "comma" | "space" | "none") {
  return items.join(sep === "newline" ? "\n" : sep === "comma" ? ", " : sep === "space" ? " " : "");
}
