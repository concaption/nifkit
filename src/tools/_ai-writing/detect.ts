// Offline language detector: Unicode script first, then character trigrams + common-word hits within the script.
import { COMMON_WORDS, MARKERS, SCRIPT_CANDIDATES, SCRIPT_LANG } from "./langs";
import { intlLocale } from "@/lib/i18n";

export type Guess = { lang: string; confidence: number };

const SCRIPTS = [
  "Latin", "Cyrillic", "Arabic", "Devanagari", "Greek", "Hebrew", "Thai", "Hangul", "Hiragana", "Katakana", "Han", "Bengali", "Tamil", "Telugu", "Kannada", "Malayalam",
  "Gujarati", "Gurmukhi", "Georgian", "Armenian", "Khmer", "Lao", "Myanmar", "Sinhala", "Ethiopic", "Oriya", "Tibetan", "Mongolian",
] as const;
const SCRIPT_RE = Object.fromEntries(SCRIPTS.map((s) => [s, new RegExp(`\\p{Script=${s}}`, "u")])) as Record<string, RegExp>;

type Profile = Map<string, number>;
const profiles = new Map<string, { tri: Profile; norm: number; words: Set<string> }>();

function trigrams(word: string, into: Profile, weight = 1) {
  const w = ` ${word} `;
  const cps = [...w];
  for (let i = 0; i + 3 <= cps.length; i++) {
    const g = cps.slice(i, i + 3).join("");
    into.set(g, (into.get(g) ?? 0) + weight);
  }
}

function profile(lang: string) {
  let p = profiles.get(lang);
  if (p) return p;
  const list = (COMMON_WORDS[lang] ?? "").split(/\s+/).filter(Boolean);
  const tri: Profile = new Map();
  // Earlier words are more frequent: weight by rank (Zipf-ish).
  list.forEach((w, i) => trigrams(w, tri, 1 / Math.sqrt(i + 1)));
  let norm = 0;
  for (const v of tri.values()) norm += v * v;
  p = { tri, norm: Math.sqrt(norm) || 1, words: new Set(list) };
  profiles.set(lang, p);
  return p;
}

/** Count letters per script. */
export function scriptCounts(text: string) {
  const counts: Record<string, number> = {};
  let letters = 0;
  for (const ch of text) {
    if (!/\p{L}/u.test(ch)) continue;
    letters++;
    for (const s of SCRIPTS) {
      if (SCRIPT_RE[s].test(ch)) {
        counts[s] = (counts[s] ?? 0) + 1;
        break;
      }
    }
  }
  return { counts, letters };
}

function scoreWithin(text: string, cands: string[]): Guess[] {
  const ws = (text.toLocaleLowerCase().match(/[\p{L}\p{M}'’·]+/gu) ?? []).slice(0, 4000);
  if (!ws.length) return [];
  const input: Profile = new Map();
  for (const w of ws) trigrams(w, input);
  let inNorm = 0;
  for (const v of input.values()) inNorm += v * v;
  inNorm = Math.sqrt(inNorm) || 1;
  const lower = text.toLocaleLowerCase();
  const raw = cands.map((lang) => {
    const p = profile(lang);
    let dot = 0;
    for (const [g, v] of input) {
      const pv = p.tri.get(g);
      if (pv) dot += v * pv;
    }
    const cos = dot / (inNorm * p.norm);
    let hits = 0;
    for (const w of ws) if (p.words.has(w)) hits++;
    const hitRate = hits / ws.length;
    let mark = 0;
    const m = MARKERS[lang];
    if (m) {
      let n = 0;
      for (const ch of m) if (lower.includes(ch)) n++;
      mark = Math.min(1, n / 3);
    }
    return { lang, score: 0.55 * hitRate + 0.3 * cos + 0.15 * mark };
  });
  // Sharpen and normalise into confidences.
  const max = Math.max(...raw.map((r) => r.score), 1e-9);
  const exps = raw.map((r) => ({ lang: r.lang, e: Math.exp((r.score / max) * 12) }));
  const sum = exps.reduce((a, b) => a + b.e, 0);
  const strength = Math.min(1, max / 0.35); // little evidence (short or unusual text) lowers every confidence
  return exps.map((x) => ({ lang: x.lang, confidence: (x.e / sum) * strength })).sort((a, b) => b.confidence - a.confidence);
}

/** Top guesses, best first. Confidence 0-1. */
export function detectOffline(text: string, top = 5): Guess[] {
  const sample = text.slice(0, 20000);
  const { counts, letters } = scriptCounts(sample);
  if (!letters) return [];
  const guesses: Guess[] = [];
  const add = (lang: string, conf: number) => {
    const g = guesses.find((x) => x.lang === lang);
    if (g) g.confidence += conf;
    else guesses.push({ lang, confidence: conf });
  };
  // Japanese uses Han too; kana anywhere means Japanese.
  const kana = (counts.Hiragana ?? 0) + (counts.Katakana ?? 0);
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  for (const [script, n] of entries) {
    const share = n / letters;
    if (share < 0.05) continue;
    if (script === "Han" || script === "Hiragana" || script === "Katakana") {
      if (kana > 0) add("ja", share);
      else add("zh", share);
      continue;
    }
    if (SCRIPT_LANG[script]) {
      add(SCRIPT_LANG[script], share);
      continue;
    }
    const cands = SCRIPT_CANDIDATES[script];
    if (cands) {
      for (const g of scoreWithin(sample, cands)) add(g.lang, g.confidence * share);
    }
  }
  return guesses.sort((a, b) => b.confidence - a.confidence).slice(0, top);
}

export function langName(code: string, locale?: string) {
  try {
    const dn = new Intl.DisplayNames([locale || (typeof document !== "undefined" ? intlLocale(document.documentElement.lang) : "") || "en"], { type: "language" });
    return dn.of(code) ?? code;
  } catch {
    return code;
  }
}
