// Shared text helpers for the text pack.

export const splitLines = (s: string) => s.split(/\r\n|\r|\n/);

const wordSeg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "word" }) : null;
const sentSeg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "sentence" }) : null;
const graphSeg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

/** Word tokens (letters/numbers), using Intl.Segmenter when present so CJK text counts properly. */
export function words(s: string): string[] {
  if (!s.trim()) return [];
  if (wordSeg) return [...wordSeg.segment(s)].filter((x) => x.isWordLike).map((x) => x.segment);
  return s.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) ?? [];
}

// Chinese and Japanese are written without spaces, so word counters count each Han, Hiragana and Katakana
// character as one word (the convention of Word and Google Docs). Korean puts spaces between words, so Hangul
// is counted by word like Latin text.
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u30FC\u3005]/gu;

/** Word count: Han and kana characters count one each, everything else by word (Intl.Segmenter when present). */
export function countWords(s: string): number {
  if (!s.trim()) return 0;
  let cjk = 0;
  const rest = s.replace(CJK, () => (cjk++, " "));
  if (!rest.trim()) return cjk;
  const other = wordSeg ? [...wordSeg.segment(rest)].filter((x) => x.isWordLike).length : (rest.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) ?? []).length;
  return cjk + other;
}

/** Words with their offsets in the source string. */
export function wordsAt(s: string): { w: string; i: number }[] {
  if (wordSeg) return [...wordSeg.segment(s)].filter((x) => x.isWordLike).map((x) => ({ w: x.segment, i: x.index }));
  return [...s.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu)].map((m) => ({ w: m[0], i: m.index ?? 0 }));
}

export function graphemes(s: string): number {
  if (!s) return 0;
  if (graphSeg) {
    let n = 0;
    for (const _ of graphSeg.segment(s)) n++;
    return n;
  }
  return [...s].length;
}

/** Sentences, trimmed, without empties. */
export function sentences(s: string): string[] {
  if (!s.trim()) return [];
  let parts: string[];
  if (sentSeg) parts = [...sentSeg.segment(s)].map((x) => x.segment);
  else parts = s.split(/(?<=[.!?。！？])\s+|\n/);
  return parts
    .map((x) => x.trim())
    .filter((x) => /[\p{L}\p{N}]/u.test(x));
}

export function paragraphs(s: string): string[] {
  return s.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
}

/** English syllable estimate (heuristic, good enough for readability scores). */
export function syllables(word: string): number {
  let w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const m = w.match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}

export function readability(text: string) {
  const ws = words(text);
  const ss = sentences(text);
  const W = ws.length;
  const S = Math.max(1, ss.length);
  if (!W) return null;
  const syl = ws.reduce((a, w) => a + syllables(w), 0);
  const complex = ws.filter((w) => syllables(w) >= 3).length;
  const letters = ws.reduce((a, w) => a + w.replace(/[^\p{L}\p{N}]/gu, "").length, 0);
  const ease = 206.835 - 1.015 * (W / S) - 84.6 * (syl / W);
  const grade = 0.39 * (W / S) + 11.8 * (syl / W) - 15.59;
  const fog = 0.4 * (W / S + 100 * (complex / W));
  const ari = 4.71 * (letters / W) + 0.5 * (W / S) - 21.43;
  const L = (letters / W) * 100;
  const Sx = (S / W) * 100;
  const cli = 0.0588 * L - 0.296 * Sx - 15.8;
  return { ease, grade, fog, ari, cli, syllables: syl, complex };
}

export function easeLabelKey(ease: number) {
  if (ease >= 90) return "veryEasy";
  if (ease >= 70) return "easy";
  if (ease >= 60) return "standard";
  if (ease >= 50) return "fairlyHard";
  if (ease >= 30) return "hard";
  return "veryHard";
}

export function round(n: number, d = 1) {
  const p = 10 ** d;
  return Math.round(n * p) / p;
}

/** "3 min 20 s" style duration from minutes. Units passed in so they can be translated. */
export function duration(min: number, u: { h: string; min: string; s: string }) {
  const total = Math.round(min * 60);
  if (total <= 0) return `0 ${u.s}`;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const out: string[] = [];
  if (h) out.push(`${h} ${u.h}`);
  if (m) out.push(`${m} ${u.min}`);
  if (s && !h) out.push(`${s} ${u.s}`);
  return out.join(" ");
}

export const STOPWORDS = new Set(
  "a an the and or but if then else of to in on at by for with from as is are was were be been being it its this that these those i you he she we they me him her us them my your his our their not no so do does did have has had will would can could should may might must there here what which who whom when where why how all any each some such than too very just also into over under about after before up down out off again more most other only own same both few s t don now".split(
    " ",
  ),
);

/** Seeded PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0];
}

export function shuffle<T>(arr: T[], rand: () => number): T[] {
  const l = arr.slice();
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l;
}

export function uniq<T>(arr: T[], key: (x: T) => string = (x) => String(x)): T[] {
  const seen = new Set<string>();
  return arr.filter((x) => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** CSV cell escaping. */
export function csv(rows: (string | number)[][]) {
  return rows.map((r) => r.map((v) => (/[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))).join(",")).join("\n") + "\n";
}
