// Typing test engine: test text, comparison and scoring. Pure functions, no React.
import { LANGS, type LangId } from "./data";

/** One spelling for both the test text and what was typed: NFC, plus the Arabic letters Urdu keyboards
 *  sometimes send instead of the Urdu ones (yeh, kaf, heh). */
export function norm(lang: LangId, s: string) {
  let out = s.normalize("NFC");
  if (lang === "ur") out = out.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/ه/g, "ہ");
  return out;
}

const cache: Partial<Record<LangId, string[]>> = {};
export function wordList(lang: LangId) {
  return (cache[lang] ??= norm(lang, LANGS[lang].words).split(/\s+/).filter(Boolean));
}
export function passage(lang: LangId, i: number) {
  const ps = LANGS[lang].passages;
  return norm(lang, ps[((i % ps.length) + ps.length) % ps.length]).split(/\s+/).filter(Boolean);
}

/** Small seeded RNG so "repeat this test" gives the same words. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export type GenOpts = { punct: boolean; numbers: boolean };

/** `n` random words, no word twice in a row, with optional sentence punctuation and numbers. */
export function makeWords(lang: LangId, n: number, o: GenOpts, rand: () => number, prev = ""): string[] {
  const L = LANGS[lang];
  const list = wordList(lang);
  const out: string[] = [];
  let sentence = prev === "" || prev.endsWith(L.end) || prev.endsWith("?") ? 0 : 3;
  let last = prev;
  for (let i = 0; i < n; i++) {
    let w: string;
    if (o.numbers && lang === "en" && rand() < 0.1) w = String(Math.floor(rand() * (rand() < 0.5 ? 100 : 10000)));
    else {
      do w = list[Math.floor(rand() * list.length)];
      while (w === last && list.length > 1);
    }
    last = w;
    if (o.punct) {
      if (sentence === 0 && lang === "en") w = w[0].toUpperCase() + w.slice(1);
      sentence++;
      const r = rand();
      if (sentence > 3 && r < 0.18) {
        w += lang === "en" && r < 0.03 ? "?" : L.end;
        sentence = 0;
      } else if (sentence > 1 && r < 0.3) w += L.comma;
    }
    out.push(w);
  }
  return out;
}

/** Code points, so a typed Devanagari letter and its vowel sign count as two characters (as keystrokes do). */
export const cps = (s: string) => Array.from(s);

export type CharStats = { correct: number; incorrect: number; extra: number; missed: number };

/** Letter-level comparison of a finished (or current) word. */
export function compareWord(target: string, typed: string, finished: boolean): CharStats {
  const a = cps(target),
    b = cps(typed);
  let correct = 0,
    incorrect = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) a[i] === b[i] ? correct++ : incorrect++;
  return { correct, incorrect, extra: Math.max(0, b.length - a.length), missed: finished ? Math.max(0, a.length - b.length) : 0 };
}

export type Score = { wpm: number; raw: number; acc: number; chars: CharStats; wordsRight: number; wordsWrong: number; wrong: { target: string; typed: string }[] };

/**
 * Net WPM counts the letters of correctly typed words plus the spaces after them, divided by 5 per
 * minute (the usual typing test rule). Raw counts every letter typed. `realWords` counts words instead.
 */
export function score(words: string[], typed: string[], current: string, ms: number, keys: { total: number; wrong: number }, realWords: boolean): Score {
  const chars: CharStats = { correct: 0, incorrect: 0, extra: 0, missed: 0 };
  let good = 0,
    rawChars = 0,
    wordsRight = 0,
    wordsWrong = 0;
  const wrong: Score["wrong"] = [];
  typed.forEach((t, i) => {
    const target = words[i] ?? "";
    const c = compareWord(target, t, true);
    chars.correct += c.correct;
    chars.incorrect += c.incorrect;
    chars.extra += c.extra;
    chars.missed += c.missed;
    rawChars += cps(t).length + 1;
    if (t === target) {
      good += cps(t).length + 1;
      wordsRight++;
    } else {
      wordsWrong++;
      wrong.push({ target, typed: t });
    }
  });
  if (current) {
    const target = words[typed.length] ?? "";
    const c = compareWord(target, current, false);
    chars.correct += c.correct;
    chars.incorrect += c.incorrect;
    chars.extra += c.extra;
    rawChars += cps(current).length;
    if (target.startsWith(current)) {
      good += cps(current).length;
      if (current === target) wordsRight++;
    }
  }
  const min = Math.max(ms, 1) / 60000;
  const wpm = realWords ? wordsRight / min : good / 5 / min;
  const raw = realWords ? (typed.length + (current ? 1 : 0)) / min : rawChars / 5 / min;
  const acc = keys.total ? Math.max(0, (keys.total - keys.wrong) / keys.total) * 100 : 100;
  return { wpm, raw, acc, chars, wordsRight, wordsWrong, wrong };
}

/** Consistency: 100 minus the coefficient of variation of per-second raw speed (Monkeytype style, simplified). */
export function consistency(rawPerSec: number[]) {
  const v = rawPerSec.filter((x) => Number.isFinite(x));
  if (v.length < 2) return 100;
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  if (!mean) return 0;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
  return Math.max(0, Math.min(100, 100 - (sd / mean) * 100));
}
