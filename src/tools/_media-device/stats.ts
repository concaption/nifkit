// Small maths helpers for the reaction, click-speed and tempo tools (kept pure so they can be tested in node).

/** Standard normal CDF (Abramowitz and Stegun 7.1.26, error below 1.5e-7). */
export function normCdf(z: number) {
  const s = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + s * y);
}

/**
 * Rough share of people slower than this visual reaction time. Simple visual reaction times in online
 * tests cluster around a mean of about 270 ms with a spread of about 50 ms; this is an estimate, not a norm.
 */
export const REACTION_MEAN = 270;
export const REACTION_SD = 50;
export function fasterThan(ms: number) {
  return Math.round((1 - normCdf((ms - REACTION_MEAN) / REACTION_SD)) * 100);
}

export const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
export function median(a: number[]) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
export function stdev(a: number[]) {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
}

/** Tempo from tap timestamps (ms): 60000 / average interval, using only the most recent `keep` taps. */
export function tapBpm(taps: number[], keep = 8) {
  const t = taps.slice(-keep);
  if (t.length < 2) return null;
  return 60000 / ((t[t.length - 1] - t[0]) / (t.length - 1));
}

export type NoteKind = "straight" | "dotted" | "triplet";
export const NOTE_DIVS = [1, 2, 4, 8, 16, 32, 64] as const;
const KIND_MUL: Record<NoteKind, number> = { straight: 1, dotted: 1.5, triplet: 2 / 3 };

/** Length in ms of a 1/div note at a tempo (the beat is a quarter note). */
export function noteMs(bpm: number, div: number, kind: NoteKind = "straight") {
  return (60000 / bpm) * (4 / div) * KIND_MUL[kind];
}
export const msToHz = (ms: number) => 1000 / ms;

/** Clicks per second, guarding against a zero duration. */
export const cps = (clicks: number, ms: number) => (ms > 0 ? clicks / (ms / 1000) : 0);
