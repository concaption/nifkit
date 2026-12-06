// Pure Quran helpers for the quran pack (no React, no DOM): ayah indexing, Madani page / juz / hizb spans,
// reference parsing ("2:255", "Kahf 10"), Arabic-Indic digits, the basmala that Tanzil prefixes to ayah 1,
// and diacritic-insensitive Arabic normalisation with an offset map for highlighting.
// Structure data comes from Tanzil's metadata in ../_islamic-2/quran-meta (CC BY 3.0); nothing is duplicated.
import { QURAN_META } from "../_islamic-2/quran-meta";

export type Ref = { s: number; a: number };
export type Span = { from: Ref; to: Ref };
export type UnitKind = "surah" | "juz" | "hizb" | "page";

export const SURAHS = 114;
export const PAGES = 604;
export const JUZS = 30;
export const HIZBS = 60;
export const UNIT_COUNT: Record<UnitKind, number> = { surah: SURAHS, juz: JUZS, hizb: HIZBS, page: PAGES };

type Meta = [number, string, string, string, "M" | "D", number];
const SURA = QURAN_META.sura.slice(0, SURAHS) as Meta[];
const COUNTS = SURA.map((m) => m[0]);
/** OFFSET[s - 1] = global index of s:1; OFFSET[114] = total ayahs (6236). */
const OFFSET: number[] = [0];
for (const n of COUNTS) OFFSET.push(OFFSET[OFFSET.length - 1] + n);
export const TOTAL_AYAHS = OFFSET[SURAHS];

export const ayahCount = (s: number) => COUNTS[s - 1] ?? 0;
export const surahMeta = (s: number) => {
  const m = SURA[s - 1];
  return { ayahs: m[0], ar: m[1], name: m[2], en: m[3], meccan: m[4] === "M", rukus: m[5] };
};
export const isRef = (r: Ref | null | undefined): r is Ref => !!r && Number.isInteger(r.s) && Number.isInteger(r.a) && r.s >= 1 && r.s <= SURAHS && r.a >= 1 && r.a <= ayahCount(r.s);
export const refKey = (r: Ref) => `${r.s}:${r.a}`;
export function parseKey(k: string): Ref | null {
  const m = /^(\d+):(\d+)$/.exec(k);
  const r = m ? { s: +m[1], a: +m[2] } : null;
  return isRef(r) ? r : null;
}

/** 0-based position of an ayah in the whole Quran (1:1 = 0, 114:6 = 6235). */
export const toIndex = (r: Ref) => OFFSET[r.s - 1] + r.a - 1;
export function fromIndex(i: number): Ref {
  const x = Math.max(0, Math.min(TOTAL_AYAHS - 1, Math.floor(i)));
  let lo = 0;
  let hi = SURAHS - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (OFFSET[mid] <= x) lo = mid;
    else hi = mid - 1;
  }
  return { s: lo + 1, a: x - OFFSET[lo] + 1 };
}

// Start index of each unit, with a trailing sentinel (TOTAL_AYAHS) from Tanzil's [115, 1] entries.
const idx = (l: [number, number][]) => l.map(([s, a]) => (s > SURAHS ? TOTAL_AYAHS : toIndex({ s, a })));
const QUARTER = idx(QURAN_META.hizbQuarter as [number, number][]);
const STARTS: Record<UnitKind, number[]> = {
  surah: OFFSET,
  juz: idx(QURAN_META.juz as [number, number][]),
  hizb: QUARTER.filter((_, i) => i % 4 === 0),
  page: idx(QURAN_META.page as [number, number][]),
};

/** Which unit (1-based) an ayah falls in. */
export function unitOf(kind: UnitKind, r: Ref): number {
  const st = STARTS[kind];
  const x = toIndex(r);
  let lo = 0;
  let hi = st.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (st[mid] <= x) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}
export const pageOf = (r: Ref) => unitOf("page", r);
export const juzOf = (r: Ref) => unitOf("juz", r);
export const hizbOf = (r: Ref) => unitOf("hizb", r);
/** Hizb quarter 1..240. */
export const quarterOf = (r: Ref) => {
  let q = 0;
  const x = toIndex(r);
  while (q + 1 < QUARTER.length - 1 && QUARTER[q + 1] <= x) q++;
  return q + 1;
};
/** True when a juz, hizb or hizb quarter starts at this ayah (for in-text markers). */
export function startsAt(r: Ref): { juz?: number; hizb?: number; quarter?: number } {
  const x = toIndex(r);
  const out: { juz?: number; hizb?: number; quarter?: number } = {};
  const j = STARTS.juz.indexOf(x);
  if (j >= 0 && j < JUZS) out.juz = j + 1;
  const q = QUARTER.indexOf(x);
  if (q >= 0 && q < 240) {
    if (q % 4 === 0) out.hizb = q / 4 + 1;
    else out.quarter = q + 1;
  }
  return out;
}

export function clampUnit(kind: UnitKind, n: number) {
  return Math.max(1, Math.min(UNIT_COUNT[kind], Math.round(n) || 1));
}
/** First and last ayah of a unit (inclusive). */
export function unitSpan(kind: UnitKind, n: number): Span {
  const st = STARTS[kind];
  const k = clampUnit(kind, n);
  return { from: fromIndex(st[k - 1]), to: fromIndex(st[k] - 1) };
}
export function spanRefs(sp: Span): Ref[] {
  const out: Ref[] = [];
  for (let i = toIndex(sp.from), e = toIndex(sp.to); i <= e; i++) out.push(fromIndex(i));
  return out;
}
export const spanSurahs = (sp: Span) => Array.from({ length: sp.to.s - sp.from.s + 1 }, (_, i) => sp.from.s + i);
export const spanLength = (sp: Span) => toIndex(sp.to) - toIndex(sp.from) + 1;

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
/** 255 -> "٢٥٥" (Arabic-Indic digits, as printed in a mushaf). */
export const arDigits = (n: number | string) => String(n).replace(/\d/g, (d) => AR_DIGITS[+d]);
/** Arabic-Indic and Persian digits back to ASCII. */
export const asciiDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

const latinKey = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/^(al|an|ar|as|at|ad|adh|ash|az|aal i|aal-i)[- ']/, "")
    .replace(/[^a-z]/g, "")
    .replace(/(.)\1+/g, "$1");

/** Find a surah by number, Arabic name or transliteration ("kahf", "Al-Kahf", "yasin", "الكهف"). */
export function findSurah(q: string): number | null {
  const t = asciiDigits(q.trim());
  if (/^\d+$/.test(t)) return +t >= 1 && +t <= SURAHS ? +t : null;
  const ar = normalizeArabic(t, true).replace(/\s/g, "");
  if (ar && /[ء-ي]/.test(ar)) {
    for (let s = 1; s <= SURAHS; s++) if (normalizeArabic(surahMeta(s).ar, true).replace(/\s/g, "") === ar) return s;
  }
  const k = latinKey(t);
  if (!k) return null;
  const alias: Record<string, number> = { yasin: 36, yasen: 36, ysin: 36, fatiha: 1, fatihah: 1, ikhlas: 112, kursi: 2, imran: 3, taha: 20, rahman: 55, mulk: 67, waqia: 56, waqiah: 56, kahf: 18 };
  if (alias[k]) return alias[k];
  let best: number | null = null;
  for (let s = 1; s <= SURAHS; s++) {
    const m = surahMeta(s);
    const a = latinKey(m.name);
    const e = latinKey(m.en);
    if (a === k || e === k) return s;
    if (best === null && k.length >= 3 && (a.startsWith(k) || e.startsWith(k))) best = s;
  }
  return best;
}

/** Parse "2:255", "2 255", "2.255", "٢:٢٥٥", "18", "Kahf", "Kahf 10" or "al-kahf:10". Ayah is clamped out only if invalid. */
export function parseRef(input: string): { s: number; a?: number } | null {
  const t = asciiDigits(input.trim());
  if (!t) return null;
  const num = /^(\d{1,3})\s*(?:[:.\/,\s-]\s*(\d{1,3}))?$/.exec(t);
  if (num) {
    const s = +num[1];
    if (s < 1 || s > SURAHS) return null;
    if (num[2] === undefined) return { s };
    const a = +num[2];
    return a >= 1 && a <= ayahCount(s) ? { s, a } : null;
  }
  const named = /^(.*?)[\s:]+(\d{1,3})$/.exec(t);
  if (named) {
    const s = findSurah(named[1]);
    if (s === null) return null;
    const a = +named[2];
    return a >= 1 && a <= ayahCount(s) ? { s, a } : null;
  }
  const s = findSurah(t);
  return s === null ? null : { s };
}

// ---------------------------------------------------------------- Arabic normalisation

const isMark = (c: number) =>
  (c >= 0x0610 && c <= 0x061a) || // honorifics and small marks
  (c >= 0x064b && c <= 0x065f) || // harakat, shadda, sukun, maddah, hamza above / below
  c === 0x0670 || // superscript (dagger) alif
  (c >= 0x06d6 && c <= 0x06ed) || // Quranic annotation: pause marks, small waw / ya, rub el hizb, sajdah
  c === 0x0640 || // tatweel
  (c >= 0x08d3 && c <= 0x08ff) ||
  (c >= 0x200b && c <= 0x200f) ||
  c === 0x00ad;
const FOLD: Record<string, string> = {
  "آ": "ا", // alif madda
  "أ": "ا", // alif hamza above
  "إ": "ا", // alif hamza below
  "ٱ": "ا", // alif wasla
  "ٲ": "ا",
  "ٳ": "ا",
  "ى": "ي", // alif maqsura -> ya
  "ی": "ي", // Persian ya
  "ئ": "ي", // ya hamza
  "ؤ": "و", // waw hamza
  "ة": "ه", // ta marbuta -> ha
};

/**
 * Normalise Arabic for searching: drop harakat, Quranic marks and tatweel; fold alif, ya and ta marbuta
 * forms; read the Uthmani waw + dagger alif (as in salah, zakah) as alif; collapse spaces. With `loose`,
 * alifs are dropped entirely so Uthmani spellings (ٱلسَّمَـٰوَٰتِ) match modern ones (السماوات).
 * `map[i]` is the index in the original string of normalised character i.
 */
export function normalizeWithMap(text: string, loose = false): { norm: string; map: number[] } {
  let norm = "";
  const map: number[] = [];
  let space = true;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const c = ch.charCodeAt(0);
    if (/\s/.test(ch)) {
      if (!space) {
        norm += " ";
        map.push(i);
        space = true;
      }
      continue;
    }
    if (isMark(c)) continue;
    let out = FOLD[ch] ?? ch;
    if (ch === "و" && text.charCodeAt(i + 1) === 0x0670) out = "ا"; // ٱلصَّلَوٰةَ -> الصلاة
    if (loose && out === "ا") continue;
    norm += out.toLowerCase();
    map.push(i);
    space = false;
  }
  if (norm.endsWith(" ")) {
    norm = norm.slice(0, -1);
    map.pop();
  }
  return { norm, map };
}
/** Arabic word tokens of a verse: pause-mark-only tokens (ۚ ۖ ۗ ...) are attached to the word before them. */
export function arabicWords(text: string): string[] {
  const out: string[] = [];
  for (const tok of text.split(" ")) {
    if (!tok) continue;
    if (/[\u0621-\u064a\u0671-\u06d3]/.test(tok) || !out.length) out.push(tok);
    else out[out.length - 1] += " " + tok;
  }
  return out;
}
/** The first letter of a word together with its harakat (for "first letter" memorisation hints). */
export function firstLetter(word: string): string {
  let i = 1;
  while (i < word.length && isMark(word.charCodeAt(i))) i++;
  return word.slice(0, i);
}
/** Count of letters (marks excluded), for sizing blanks. */
export const letterCount = (word: string) => [...word].filter((ch) => /[\u0621-\u064a\u0671-\u06d3]/.test(ch)).length;
export const normalizeArabic = (text: string, loose = false) => normalizeWithMap(text, loose).norm;
export const hasArabic = (s: string) => /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/.test(s);

/** Tanzil puts the basmala at the start of ayah 1 of every surah except 1 and 9; split it off for display. */
export function splitBasmala(s: number, a: number, text: string): { basmala: string | null; rest: string } {
  if (a !== 1 || s === 1 || s === 9) return { basmala: null, rest: text };
  const w = text.split(" ");
  if (w.length > 4 && normalizeArabic(w.slice(0, 4).join(" ")) === "بسم الله الرحمن الرحيم") return { basmala: w.slice(0, 4).join(" "), rest: w.slice(4).join(" ") };
  return { basmala: null, rest: text };
}

// ---------------------------------------------------------------- search

export type Indexed = { s: number; a: number; text: string; norm: string };
export type Hit = { s: number; a: number; count: number; at: number[] };
export type SearchOpts = { whole?: boolean; loose?: boolean; lang: "ar" | "en" };

// Translation search: lower case, curly quotes as ', and (for Urdu) Arabic-keyboard letter forms folded to
// the Urdu ones (ي ى to ی, ك to ک, ه to ہ, ة to ۃ). One character in, one out, so highlight offsets still match.
const TR_FOLD: Record<string, string> = { "‘": "'", "’": "'", "ي": "ی", "ى": "ی", "ك": "ک", "ه": "ہ", "ة": "ۃ" };
export const normalizeLatin = (s: string) => s.toLowerCase().replace(/[‘’يىكهة]/g, (c) => TR_FOLD[c] ?? c);
/** Normalise a query the same way as the indexed text. */
export const normalizeQuery = (q: string, o: SearchOpts) => (o.lang === "ar" ? normalizeArabic(q, o.loose) : normalizeLatin(q).replace(/\s+/g, " ").trim());
export const indexText = (text: string, o: SearchOpts) => (o.lang === "ar" ? normalizeArabic(text, o.loose) : normalizeLatin(text));

const wordChar = (ch: string | undefined, lang: "ar" | "en") => !!ch && (lang === "ar" ? ch !== " " : /[\p{L}\p{N}]/u.test(ch));
/** Start offsets (in `hay`) of non-overlapping matches of `needle`. */
export function findAll(hay: string, needle: string, whole: boolean, lang: "ar" | "en"): number[] {
  const out: number[] = [];
  if (!needle) return out;
  let i = hay.indexOf(needle);
  while (i >= 0) {
    const ok = !whole || (!wordChar(hay[i - 1], lang) && !wordChar(hay[i + needle.length], lang));
    if (ok) out.push(i);
    i = hay.indexOf(needle, ok ? i + needle.length : i + 1);
  }
  return out;
}

export function search(index: Indexed[], query: string, o: SearchOpts): { hits: Hit[]; total: number; perSurah: Map<number, { ayahs: number; count: number }> } {
  const q = normalizeQuery(query, o);
  const hits: Hit[] = [];
  const perSurah = new Map<number, { ayahs: number; count: number }>();
  let total = 0;
  if (!q) return { hits, total, perSurah };
  for (const v of index) {
    const at = findAll(v.norm, q, !!o.whole, o.lang);
    if (!at.length) continue;
    hits.push({ s: v.s, a: v.a, count: at.length, at });
    total += at.length;
    const p = perSurah.get(v.s) ?? { ayahs: 0, count: 0 };
    p.ayahs++;
    p.count += at.length;
    perSurah.set(v.s, p);
  }
  return { hits, total, perSurah };
}

/** Original-text ranges [start, end) to highlight for a query in one verse (Arabic or English). */
export function highlightRanges(text: string, query: string, o: SearchOpts): [number, number][] {
  const q = normalizeQuery(query, o);
  if (!q) return [];
  if (o.lang === "en") {
    const hay = normalizeLatin(text);
    if (hay.length !== text.length) return [];
    return findAll(hay, q, !!o.whole, "en").map((i) => [i, i + q.length]);
  }
  const { norm, map } = normalizeWithMap(text, o.loose);
  return findAll(norm, q, !!o.whole, "ar").map((i) => {
    let end = map[i + q.length - 1] + 1;
    // keep the harakat and marks that belong to the last matched letter
    while (end < text.length && isMark(text.charCodeAt(end)) && !/\s/.test(text[end])) end++;
    return [map[i], end] as [number, number];
  });
}
