// Pure text helpers for the text-3 pack. No imports, so node can test them directly.

const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

/** Split into user-perceived characters (emoji, flags and combining marks stay whole). */
export function graphemeList(s: string): string[] {
  if (seg) return Array.from(seg.segment(s), (x) => x.segment);
  return Array.from(s);
}

// ---------- reverse ----------
export type ReverseMode = "chars" | "words" | "eachWord";

export function reverseText(s: string, mode: ReverseMode, perLine: boolean): string {
  const one = (t: string) => {
    if (mode === "chars") return graphemeList(t).reverse().join("");
    // Keep whitespace runs where they are; only the words move or flip.
    const parts = t.split(/(\s+)/);
    if (mode === "eachWord") return parts.map((p) => (/^\s+$/.test(p) || !p ? p : graphemeList(p).reverse().join(""))).join("");
    const words = parts.filter((p, i) => i % 2 === 0 && p);
    const rev = [...words].reverse();
    let k = 0;
    return parts.map((p, i) => (i % 2 === 0 && p ? rev[k++] : p)).join("");
  };
  return perLine ? s.split("\n").map(one).join("\n") : one(s);
}

// ---------- punctuation ----------
export type PunctOpts = { keepApostrophes: boolean; keepHyphens: boolean; symbols: boolean; collapse: boolean; keep: string };

export function removePunctuation(s: string, o: PunctOpts): { out: string; removed: number } {
  const keep = new Set(Array.from(o.keep));
  let removed = 0;
  const chars = Array.from(s);
  const isWordChar = (ch: string | undefined) => !!ch && /[\p{L}\p{N}]/u.test(ch);
  const out: string[] = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const hit = /\p{P}/u.test(ch) || (o.symbols && /\p{S}/u.test(ch));
    if (!hit || keep.has(ch)) {
      out.push(ch);
      continue;
    }
    const inside = isWordChar(chars[i - 1]) && isWordChar(chars[i + 1]);
    if (o.keepApostrophes && inside && /['\u2019\u02BC]/.test(ch)) {
      out.push(ch);
      continue;
    }
    if (o.keepHyphens && inside && /[-\u2010\u2011]/.test(ch)) {
      out.push(ch);
      continue;
    }
    removed++;
  }
  let r = out.join("");
  if (o.collapse) r = r.replace(/[^\S\n]{2,}/g, " ").replace(/[^\S\n]+$/gm, "").replace(/^[^\S\n]+/gm, "");
  return { out: r, removed };
}

// ---------- palindromes ----------
/** Letters and digits only, lower-cased, accents removed. */
export function normalizeForPalindrome(s: string, o: { ignoreCase: boolean; ignoreAccents: boolean; lettersOnly: boolean }): string {
  let t = s;
  if (o.ignoreAccents) t = t.normalize("NFD").replace(/\p{M}/gu, "");
  if (o.ignoreCase) t = t.toLocaleLowerCase();
  if (o.lettersOnly) t = t.replace(/[^\p{L}\p{N}]/gu, "");
  return t;
}

export function isPalindrome(norm: string): boolean {
  const g = graphemeList(norm);
  for (let i = 0, j = g.length - 1; i < j; i++, j--) if (g[i] !== g[j]) return false;
  return g.length > 0;
}

/** Longest palindromic run (Manacher) over an array of symbols. Returns [start, length]. */
export function longestPalRun(a: string[]): [number, number] {
  if (!a.length) return [0, 0];
  const t: string[] = ["^"];
  for (const x of a) t.push("#", x);
  t.push("#", "$");
  const p = new Array<number>(t.length).fill(0);
  let c = 0, r = 0;
  for (let i = 1; i < t.length - 1; i++) {
    if (i < r) p[i] = Math.min(r - i, p[2 * c - i]);
    while (t[i + p[i] + 1] === t[i - p[i] - 1]) p[i]++;
    if (i + p[i] > r) (c = i), (r = i + p[i]);
  }
  let best = 0, at = 0;
  for (let i = 1; i < t.length - 1; i++) if (p[i] > best) (best = p[i]), (at = i);
  return [(at - best) >> 1, best];
}

/**
 * Longest palindrome inside free text, ignoring case/spaces/punctuation, mapped back to the
 * original text so the user sees the real span (e.g. "A man, a plan").
 */
export function longestPalindromeIn(text: string, o: { ignoreCase: boolean; ignoreAccents: boolean }): string {
  const g = graphemeList(text);
  const keep: number[] = [];
  const sym: string[] = [];
  g.forEach((ch, i) => {
    const n = normalizeForPalindrome(ch, { ...o, lettersOnly: true });
    if (n) keep.push(i), sym.push(n);
  });
  const [s, len] = longestPalRun(sym);
  if (len < 2) return "";
  return g.slice(keep[s], keep[s + len - 1] + 1).join("");
}

// ---------- letter frequency ----------
/** Relative frequency (%) of letters in typical English text (well-known corpus figures, rounded). */
export const ENGLISH_FREQ: Record<string, number> = {
  a: 8.2, b: 1.5, c: 2.8, d: 4.3, e: 12.7, f: 2.2, g: 2.0, h: 6.1, i: 7.0, j: 0.15, k: 0.77, l: 4.0, m: 2.4,
  n: 6.7, o: 7.5, p: 1.9, q: 0.095, r: 6.0, s: 6.3, t: 9.1, u: 2.8, v: 0.98, w: 2.4, x: 0.15, y: 2.0, z: 0.074,
};

export function letterCounts(s: string, latinOnly: boolean, caseSensitive: boolean): Map<string, number> {
  const m = new Map<string, number>();
  let t = s.normalize("NFC");
  if (latinOnly) t = t.normalize("NFD").replace(/\p{M}/gu, "");
  for (const ch0 of t) {
    const ch = caseSensitive ? ch0 : ch0.toLocaleLowerCase();
    if (latinOnly ? !/[a-z]/i.test(ch) : !/\p{L}/u.test(ch)) continue;
    m.set(ch, (m.get(ch) ?? 0) + 1);
  }
  return m;
}

/** Index of coincidence: ~0.066 for English, ~0.038 for random letters. */
export function indexOfCoincidence(counts: Map<string, number>): number {
  let n = 0, s = 0;
  for (const v of counts.values()) (n += v), (s += v * (v - 1));
  return n > 1 ? s / (n * (n - 1)) : 0;
}

/** Chi-squared of A-Z counts against English. Lower = more English-like. */
export function chiEnglish(counts: Map<string, number>, shift = 0): number {
  let n = 0;
  for (let i = 0; i < 26; i++) n += counts.get(String.fromCharCode(97 + i)) ?? 0;
  if (!n) return Infinity;
  let chi = 0;
  for (let i = 0; i < 26; i++) {
    // Observed count of ciphertext letter (i + shift) is compared with English letter i.
    const obs = counts.get(String.fromCharCode(97 + ((i + shift) % 26))) ?? 0;
    const exp = (ENGLISH_FREQ[String.fromCharCode(97 + i)] / 100) * n;
    chi += (obs - exp) ** 2 / exp;
  }
  return chi;
}

/** Most likely Caesar shift (0-25) of A-Z counts, by lowest chi-squared. */
export function bestCaesarShift(counts: Map<string, number>): { shift: number; chi: number } {
  let best = { shift: 0, chi: Infinity };
  for (let k = 0; k < 26; k++) {
    const chi = chiEnglish(counts, k);
    if (chi < best.chi) best = { shift: k, chi };
  }
  return best;
}

export function caesar(s: string, shift: number): string {
  return s.replace(/[a-z]/gi, (ch) => {
    const base = ch <= "Z" ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base - shift + 260) % 26) + base);
  });
}

// ---------- leetspeak ----------
export type LeetLevel = "basic" | "advanced";
const LEET_BASIC: Record<string, string> = { a: "4", e: "3", g: "6", l: "1", i: "1", o: "0", s: "5", t: "7", b: "8", z: "2" };
const LEET_ADV: Record<string, string> = {
  a: "4", b: "|3", c: "(", d: "|)", e: "3", f: "|=", g: "6", h: "|-|", i: "!", j: "_|", k: "|<", l: "1", m: "|\\/|",
  n: "|\\|", o: "0", p: "|*", q: "0_", r: "|2", s: "5", t: "7", u: "|_|", v: "\\/", w: "\\/\\/", x: "><", y: "`/", z: "2",
};
export const LEET_MAPS: Record<LeetLevel, Record<string, string>> = { basic: LEET_BASIC, advanced: LEET_ADV };

export function toLeet(s: string, level: LeetLevel, density = 1, seed = 1): string {
  const map = LEET_MAPS[level];
  let x = seed >>> 0 || 1;
  const rand = () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296);
  return Array.from(s, (ch) => {
    const r = map[ch.toLowerCase()];
    if (!r) return ch;
    if (density < 1 && rand() >= density) return ch;
    return r;
  }).join("");
}

/** Decode both basic and advanced leetspeak. Longest token wins. With keepNumbers, a standalone run of digits (like 2024) is left alone. */
export function fromLeet(s: string, keepNumbers = true): string {
  const pairs = new Map<string, string>();
  for (const [k, v] of Object.entries(LEET_ADV)) if (!pairs.has(v)) pairs.set(v, k);
  for (const [k, v] of Object.entries(LEET_BASIC)) if (!pairs.has(v)) pairs.set(v, k);
  // A few common extras.
  for (const [v, k] of [["@", "a"], ["$", "s"], ["+", "t"], ["|", "i"], ["9", "g"], ["ph", "f"]] as const) if (!pairs.has(v)) pairs.set(v, k);
  const tokens = [...pairs.keys()].sort((a, b) => b.length - a.length);
  let out = "";
  for (let i = 0; i < s.length; ) {
    // A run of 2+ digits with no letters next to it is a real number: leave it.
    const num = keepNumbers && (i === 0 || /[\s,.;:!?()]/.test(s[i - 1])) ? /^\d{2,}(?=[\s,.;:!?()]|$)/.exec(s.slice(i)) : null;
    if (num) {
      out += num[0];
      i += num[0].length;
      continue;
    }
    const tok = tokens.find((t) => s.startsWith(t, i));
    if (tok && tok.length > 1) {
      out += pairs.get(tok);
      i += tok.length;
      continue;
    }
    if (tok && (/[0-9@$+]/.test(tok) || (tok === "|" && /[a-z0-9]/i.test(s[i + 1] ?? "")))) {
      out += pairs.get(tok);
      i += 1;
      continue;
    }
    out += s[i];
    i += 1;
  }
  return out;
}

// ---------- truncate ----------
export type TruncOpts = {
  unit: "chars" | "words";
  max: number;
  ellipsis: string;
  wordBoundary: boolean;
  position: "end" | "middle" | "start";
  countEllipsis: boolean;
};

export function truncate(s: string, o: TruncOpts): { out: string; cut: boolean } {
  const max = Math.max(0, Math.floor(o.max));
  if (o.unit === "words") {
    const words = s.trim().split(/\s+/).filter(Boolean);
    if (words.length <= max) return { out: s, cut: false };
    if (o.position === "start") return { out: o.ellipsis + words.slice(words.length - max).join(" "), cut: true };
    if (o.position === "middle") {
      const head = Math.ceil(max / 2);
      return { out: words.slice(0, head).join(" ") + " " + o.ellipsis + " " + words.slice(words.length - (max - head)).join(" "), cut: true };
    }
    return { out: words.slice(0, max).join(" ") + o.ellipsis, cut: true };
  }
  const g = graphemeList(s);
  if (g.length <= max) return { out: s, cut: false };
  const room = Math.max(0, max - (o.countEllipsis ? graphemeList(o.ellipsis).length : 0));
  if (o.position === "start") {
    let tail = g.slice(g.length - room).join("");
    if (o.wordBoundary) {
      const m = /^\S*\s+/.exec(tail);
      if (m && m[0].length < tail.length && !/\s/.test(g[g.length - room - 1] ?? " ")) tail = tail.slice(m[0].length);
      tail = tail.replace(/^\s+/, "");
    }
    return { out: o.ellipsis + tail, cut: true };
  }
  if (o.position === "middle") {
    const head = Math.ceil(room / 2);
    return { out: g.slice(0, head).join("").replace(/\s+$/, "") + o.ellipsis + g.slice(g.length - (room - head)).join("").replace(/^\s+/, ""), cut: true };
  }
  let head = g.slice(0, room).join("");
  if (o.wordBoundary && !/\s/.test(g[room] ?? " ")) {
    const k = head.search(/\s\S*$/);
    if (k > 0) head = head.slice(0, k);
  }
  head = head.replace(/[\s,;:.\-]+$/, "");
  return { out: head + o.ellipsis, cut: true };
}

// ---------- JSON array -> text ----------
export type JsonListOpts = { key: string; flatten: boolean; trim: boolean; skipEmpty: boolean; dedupe: boolean; sep: string };

/** Find the array to list: the root, or the first array property of a root object. */
export function findArray(v: unknown): unknown[] | null {
  if (Array.isArray(v)) return v;
  if (v && typeof v === "object") for (const x of Object.values(v)) if (Array.isArray(x)) return x;
  return null;
}

export function objectKeys(arr: unknown[]): string[] {
  const keys = new Set<string>();
  for (const x of arr.slice(0, 500)) if (x && typeof x === "object" && !Array.isArray(x)) Object.keys(x).forEach((k) => keys.add(k));
  return [...keys];
}

export function jsonArrayToLines(arr: unknown[], o: JsonListOpts): string[] {
  const out: string[] = [];
  const push = (x: unknown) => {
    if (o.flatten && Array.isArray(x)) return x.forEach(push);
    let s: string;
    if (x === null || x === undefined) s = "";
    else if (typeof x === "string") s = x;
    else if (typeof x === "object" && !Array.isArray(x) && o.key) {
      const v = (x as Record<string, unknown>)[o.key];
      s = v === undefined || v === null ? "" : typeof v === "string" ? v : JSON.stringify(v);
    } else if (typeof x === "object") s = JSON.stringify(x);
    else s = String(x);
    if (o.trim) s = s.trim();
    if (o.skipEmpty && !s) return;
    out.push(s);
  };
  arr.forEach(push);
  if (o.dedupe) return [...new Set(out)];
  return out;
}

// ---------- unicode ----------
export type NormForm = "NFC" | "NFD" | "NFKC" | "NFKD";
export const cp = (ch: string) => "U+" + ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0");
export const cps = (s: string) => Array.from(s, cp).join(" ");

/** Graphemes that change under the given form, with counts, in first-seen order. */
export function normalizationChanges(s: string, form: NormForm): { from: string; to: string; count: number }[] {
  const m = new Map<string, { from: string; to: string; count: number }>();
  for (const g of graphemeList(s)) {
    const n = g.normalize(form);
    if (n === g) continue;
    const e = m.get(g);
    if (e) e.count++;
    else m.set(g, { from: g, to: n, count: 1 });
  }
  return [...m.values()];
}

// ---------- similarity ----------
/** Levenshtein distance, two-row DP over symbol arrays. */
export function levenshtein(a: string[], b: string[]): number {
  if (a.length < b.length) [a, b] = [b, a];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  let cur = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    const ai = a[i - 1];
    for (let j = 1; j <= b.length; j++) {
      const cost = ai === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[b.length];
}

export function tokenize(s: string): string[] {
  return s.match(/[\p{L}\p{N}]+(?:['\u2019][\p{L}]+)*/gu) ?? [];
}

export function jaccard<T>(a: Set<T>, b: Set<T>): number {
  if (!a.size && !b.size) return 1;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

export function cosine(a: string[], b: string[]): number {
  const fa = new Map<string, number>(), fb = new Map<string, number>();
  a.forEach((w) => fa.set(w, (fa.get(w) ?? 0) + 1));
  b.forEach((w) => fb.set(w, (fb.get(w) ?? 0) + 1));
  let dot = 0, na = 0, nb = 0;
  for (const [w, v] of fa) (dot += v * (fb.get(w) ?? 0)), (na += v * v);
  for (const v of fb.values()) nb += v * v;
  if (!na && !nb) return 1;
  if (!na || !nb) return 0;
  return dot / Math.sqrt(na * nb);
}

export function bigrams(s: string): string[] {
  const g = graphemeList(s.replace(/\s+/g, " "));
  const out: string[] = [];
  for (let i = 0; i < g.length - 1; i++) out.push(g[i] + g[i + 1]);
  return out;
}

/** Sorensen-Dice on character bigram multisets. */
export function dice(a: string, b: string): number {
  const ba = bigrams(a), bb = bigrams(b);
  if (!ba.length && !bb.length) return a === b ? 1 : 0;
  const m = new Map<string, number>();
  ba.forEach((x) => m.set(x, (m.get(x) ?? 0) + 1));
  let inter = 0;
  for (const x of bb) {
    const n = m.get(x) ?? 0;
    if (n > 0) inter++, m.set(x, n - 1);
  }
  return (2 * inter) / (ba.length + bb.length);
}

// ---------- unscrambler ----------
/** Can `word` be built from the rack (letter counts) using up to `blanks` wildcards? */
export function fits(word: string, rack: Int32Array, blanks: number): boolean {
  const need = new Int32Array(26);
  for (let i = 0; i < word.length; i++) {
    const k = word.charCodeAt(i) - 97;
    if (k < 0 || k > 25) return false;
    if (++need[k] > rack[k]) {
      if (--blanks < 0) return false;
    }
  }
  return true;
}

export function rackOf(letters: string): { rack: Int32Array; blanks: number; size: number } {
  const rack = new Int32Array(26);
  let blanks = 0, size = 0;
  for (const ch of letters.toLowerCase()) {
    if (ch === "?" || ch === "*" || ch === "_") blanks++, size++;
    else if (ch >= "a" && ch <= "z") rack[ch.charCodeAt(0) - 97]++, size++;
  }
  return { rack, blanks, size };
}

/** Pattern like "c?t" or "_a__" (letters fixed, ? or _ any letter) to a RegExp; empty = no constraint. */
export function patternRe(p: string): RegExp | null {
  const t = p.trim().toLowerCase();
  if (!t) return null;
  return new RegExp("^" + Array.from(t, (ch) => (/[a-z]/.test(ch) ? ch : ch === "*" ? "[a-z]*" : "[a-z]")).join("") + "$");
}

export const SCRABBLE: Record<string, number> = {
  a: 1, b: 3, c: 3, d: 2, e: 1, f: 4, g: 2, h: 4, i: 1, j: 8, k: 5, l: 1, m: 3, n: 1, o: 1, p: 3, q: 10, r: 1, s: 1, t: 1, u: 1, v: 4, w: 4, x: 8, y: 4, z: 10,
};

/** Score with wildcards counted as 0: the letters covered by real tiles score, the rest do not. */
export function scrabbleScore(word: string, rack: Int32Array): number {
  const left = Int32Array.from(rack);
  let s = 0;
  for (const ch of word) {
    const k = ch.charCodeAt(0) - 97;
    if (left[k] > 0) (left[k]--, (s += SCRABBLE[ch] ?? 0));
  }
  return s;
}
