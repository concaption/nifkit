// Polyalphabetic ciphers (Vigenere, Beaufort, variant Beaufort; repeating keyword or autokey) over any
// alphabet, plus a cracker for the repeating-key case: index of coincidence, Kasiski examination and
// per-column frequency analysis (chi-squared against a language's letter frequencies).

export type Variant = "vigenere" | "beaufort" | "variant";
export type KeyMode = "keyword" | "autokey";

export const ALPHABETS = {
  latin: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  latinDigits: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
} as const;

export type Alpha = { chars: string[]; index: Map<string, number>; fold: boolean };

/** Build an alphabet. Letters are matched case-insensitively when the alphabet has no letter in both cases. */
export function makeAlphabet(spec: string): Alpha | null {
  const chars = Array.from(new Set(Array.from(spec.normalize("NFC")).filter((ch) => !/\s/.test(ch))));
  if (chars.length < 2) return null;
  const hasBoth = chars.some((ch) => ch !== ch.toUpperCase() && chars.includes(ch.toUpperCase()));
  const fold = !hasBoth;
  const index = new Map<string, number>();
  chars.forEach((ch, i) => index.set(fold ? ch.toUpperCase() : ch, i));
  return { chars: fold ? chars.map((c) => c.toUpperCase()) : chars, index, fold };
}

const idx = (a: Alpha, ch: string) => a.index.get(a.fold ? ch.toUpperCase() : ch);
const mod = (x: number, m: number) => ((x % m) + m) % m;

/** Key as alphabet indexes; characters outside the alphabet are dropped. */
export function keyIndexes(a: Alpha, key: string): number[] {
  const out: number[] = [];
  for (const ch of Array.from(key.normalize("NFC"))) {
    const i = idx(a, ch);
    if (i !== undefined) out.push(i);
  }
  return out;
}

function encOne(p: number, k: number, m: number, v: Variant) {
  return v === "vigenere" ? mod(p + k, m) : v === "beaufort" ? mod(k - p, m) : mod(p - k, m);
}
function decOne(c: number, k: number, m: number, v: Variant) {
  return v === "vigenere" ? mod(c - k, m) : v === "beaufort" ? mod(k - c, m) : mod(c + k, m);
}

export type Step = { pos: number; inp: string; key: string; shift: number; out: string };

export type CipherOptions = {
  alphabet: Alpha;
  key: string;
  variant: Variant;
  keyMode: KeyMode;
  /** Keep characters outside the alphabet (spaces, punctuation) in the output. */
  keepOther: boolean;
  /** Split output into blocks of this many characters (0 = off). */
  group: number;
};

/** Encrypt or decrypt. Returns the text and the per-character steps (alphabet characters only). */
export function vigenere(text: string, decrypt: boolean, o: CipherOptions): { text: string; steps: Step[]; error?: "key" } {
  const a = o.alphabet;
  const m = a.chars.length;
  const k0 = keyIndexes(a, o.key);
  if (!k0.length) return { text: "", steps: [], error: "key" };
  const stream = k0.slice(); // autokey extends this with plaintext
  const steps: Step[] = [];
  let out = "";
  let n = 0;
  for (const ch of Array.from(text.normalize("NFC"))) {
    const i = idx(a, ch);
    if (i === undefined) {
      if (o.keepOther) out += ch;
      continue;
    }
    const k = o.keyMode === "autokey" ? stream[n] : k0[n % k0.length];
    const r = decrypt ? decOne(i, k, m, o.variant) : encOne(i, k, m, o.variant);
    if (o.keyMode === "autokey") stream.push(decrypt ? r : i);
    let rc = a.chars[r];
    if (a.fold && ch !== ch.toUpperCase()) rc = rc.toLowerCase();
    out += rc;
    steps.push({ pos: n, inp: ch, key: a.chars[k], shift: k, out: rc });
    n++;
  }
  if (o.group > 0 && !o.keepOther) out = out.replace(new RegExp(`(.{${o.group}})(?=.)`, "gu"), "$1 ");
  return { text: out, steps };
}

/* ------------------------------------------------------------- analysis (A-Z) */

/** Letter frequencies (%) A-Z for languages the cracker can score against. */
export const FREQ: Record<string, number[]> = {
  en: [8.17, 1.49, 2.78, 4.25, 12.7, 2.23, 2.02, 6.09, 6.97, 0.15, 0.77, 4.03, 2.41, 6.75, 7.51, 1.93, 0.1, 5.99, 6.33, 9.06, 2.76, 0.98, 2.36, 0.15, 1.97, 0.07],
  es: [12.53, 1.42, 4.68, 5.86, 13.68, 0.69, 1.01, 0.7, 6.25, 0.44, 0.02, 4.97, 3.15, 6.71, 8.68, 2.51, 0.88, 6.87, 7.98, 4.63, 3.93, 0.9, 0.01, 0.22, 0.9, 0.52],
  fr: [7.64, 0.9, 3.26, 3.67, 14.72, 1.07, 0.87, 0.74, 7.53, 0.61, 0.05, 5.46, 2.97, 7.1, 5.8, 2.52, 1.36, 6.69, 7.95, 7.24, 6.31, 1.84, 0.05, 0.43, 0.13, 0.33],
  de: [6.52, 1.89, 2.73, 5.08, 16.4, 1.66, 3.01, 4.58, 6.55, 0.27, 1.42, 3.44, 2.53, 9.78, 2.59, 0.67, 0.02, 7.0, 7.27, 6.15, 4.17, 0.85, 1.92, 0.03, 0.04, 1.13],
};
/** Expected index of coincidence for each language (sum of p squared). */
export const LANG_IOC: Record<string, number> = Object.fromEntries(Object.entries(FREQ).map(([k, f]) => [k, f.reduce((a, p) => a + (p / 100) ** 2, 0)]));
export const RANDOM_IOC = 1 / 26;

/** Upper-case A-Z letters only (accents stripped), as 0-25 codes. */
export function letterCodes(s: string): number[] {
  const out: number[] = [];
  for (const ch of s.normalize("NFD").toUpperCase()) {
    const c = ch.charCodeAt(0) - 65;
    if (c >= 0 && c < 26) out.push(c);
  }
  return out;
}

export function ioc(codes: number[]): number {
  const n = codes.length;
  if (n < 2) return 0;
  const f = new Array(26).fill(0);
  for (const c of codes) f[c]++;
  return f.reduce((a, x) => a + x * (x - 1), 0) / (n * (n - 1));
}

/** Average IoC of the columns when the text is split into `len` interleaved columns. */
export function columnIoc(codes: number[], len: number): number {
  let sum = 0;
  for (let j = 0; j < len; j++) {
    const col: number[] = [];
    for (let i = j; i < codes.length; i += len) col.push(codes[i]);
    sum += ioc(col);
  }
  return sum / len;
}

export type Repeat = { seq: string; positions: number[]; distances: number[] };

/** Kasiski: repeated sequences (3 to 5 letters) and the distances between their occurrences. */
export function kasiski(codes: number[], maxRepeats = 40): { repeats: Repeat[]; factors: number[] } {
  const s = String.fromCharCode(...codes.slice(0, 20000).map((c) => c + 65));
  const found = new Map<string, number[]>();
  for (let L = 5; L >= 3; L--) {
    const seen = new Map<string, number[]>();
    for (let i = 0; i + L <= s.length; i++) {
      const sub = s.slice(i, i + L);
      const arr = seen.get(sub);
      if (arr) arr.push(i);
      else seen.set(sub, [i]);
    }
    for (const [sub, pos] of seen) {
      if (pos.length < 2) continue;
      // Skip sequences already covered by a longer repeat.
      if ([...found.keys()].some((f) => f.includes(sub) && found.get(f)!.length >= pos.length)) continue;
      found.set(sub, pos);
    }
  }
  const repeats: Repeat[] = [...found.entries()]
    .map(([seq, positions]) => ({ seq, positions, distances: positions.slice(1).map((p, i) => p - positions[i]) }))
    .sort((a, b) => b.seq.length - a.seq.length || b.positions.length - a.positions.length)
    .slice(0, maxRepeats);
  const factors = new Array(41).fill(0);
  for (const r of repeats) for (const d of r.distances) for (let f = 2; f <= 40; f++) if (d % f === 0) factors[f]++;
  return { repeats, factors };
}

/** Chi-squared distance between counts and a language's expected frequencies. */
export function chi2(counts: number[], n: number, freq: number[]): number {
  if (!n) return Infinity;
  let x = 0;
  for (let i = 0; i < 26; i++) {
    const e = (freq[i] / 100) * n;
    x += (counts[i] - e) ** 2 / e;
  }
  return x;
}

/** Plain-letter code for cipher code c under key shift k. */
const plainOf = (c: number, k: number, v: Variant) => decOne(c, k, 26, v);

/** For one column: chi-squared for each of the 26 key shifts (lower = more like the language). */
export function columnScores(col: number[], freq: number[], v: Variant): number[] {
  const out: number[] = [];
  for (let k = 0; k < 26; k++) {
    const counts = new Array(26).fill(0);
    for (const c of col) counts[plainOf(c, k, v)]++;
    out.push(chi2(counts, col.length, freq));
  }
  return out;
}

export function columns(codes: number[], len: number): number[][] {
  const cols: number[][] = Array.from({ length: len }, () => []);
  codes.forEach((c, i) => cols[i % len].push(c));
  return cols;
}

/** Shortest repeating unit of a key ("LEMONLEMON" -> "LEMON"). */
export function reduceKey(k: number[]): number[] {
  for (let p = 1; p < k.length; p++) {
    if (k.length % p) continue;
    if (k.every((x, i) => x === k[i % p])) return k.slice(0, p);
  }
  return k;
}

export type LengthScore = { len: number; ioc: number; kasiski: number; score: number };
export type Candidate = { len: number; key: number[]; chi: number; preview: string };

/**
 * Rank key lengths 1..maxLen. Score mixes column IoC (closeness to the language) with Kasiski factor
 * support, and lightly penalises long keys (multiples of the true length also look good).
 */
export function rankLengths(codes: number[], lang: string, maxLen = 20): LengthScore[] {
  const target = LANG_IOC[lang] ?? LANG_IOC.en;
  const { factors } = kasiski(codes);
  const maxF = Math.max(1, ...factors.slice(2));
  const top = Math.min(maxLen, Math.max(1, Math.floor(codes.length / 4)));
  const list: LengthScore[] = [];
  for (let len = 1; len <= top; len++) {
    const ic = columnIoc(codes, len);
    const icScore = Math.max(0, 1 - Math.abs(ic - target) / (target - RANDOM_IOC));
    const ka = len >= 2 && len <= 40 ? factors[len] / maxF : 0;
    list.push({ len, ioc: ic, kasiski: factors[len] ?? 0, score: icScore * 0.75 + ka * 0.25 - len * 0.004 });
  }
  return list;
}

/** Best key for a given length: the lowest chi-squared shift per column. */
export function bestKey(codes: number[], len: number, lang: string, v: Variant): { key: number[]; chi: number } {
  const freq = FREQ[lang] ?? FREQ.en;
  const key: number[] = [];
  let chi = 0;
  for (const col of columns(codes, len)) {
    const sc = columnScores(col, freq, v);
    let b = 0;
    for (let k = 1; k < 26; k++) if (sc[k] < sc[b]) b = k;
    key.push(b);
    chi += sc[b];
  }
  return { key, chi: chi / len };
}

/** Top candidate keys (distinct after reducing repeats), best first. */
export function crack(text: string, lang: string, v: Variant, maxLen = 20, howMany = 5): { lengths: LengthScore[]; candidates: Candidate[]; ioc: number; letters: number } {
  const codes = letterCodes(text);
  const lengths = rankLengths(codes, lang, maxLen);
  const order = [...lengths].sort((a, b) => b.score - a.score).slice(0, 8);
  const seen = new Set<string>();
  const candidates: Candidate[] = [];
  for (const L of order) {
    const { key } = bestKey(codes, L.len, lang, v);
    const red = reduceKey(key);
    const id = red.join(",");
    if (seen.has(id)) continue;
    seen.add(id);
    const plain = codes.map((c, i) => plainOf(c, red[i % red.length], v));
    const counts = new Array(26).fill(0);
    for (const p of plain) counts[p]++;
    candidates.push({ len: red.length, key: red, chi: chi2(counts, plain.length, FREQ[lang] ?? FREQ.en), preview: String.fromCharCode(...plain.slice(0, 160).map((p) => p + 97)) });
  }
  // A long key can over-fit short texts; drop keys that mostly repeat a shorter candidate,
  // and charge each extra key letter a little.
  const kept = candidates.filter((cand) => !candidates.some((o) => o.len < cand.len && cand.len % o.len === 0 && cand.key.filter((x, i) => x === o.key[i % o.len]).length >= cand.len * 0.7));
  kept.sort((a, b) => a.chi + 2 * a.len - (b.chi + 2 * b.len));
  return { lengths, candidates: kept.slice(0, howMany), ioc: ioc(codes), letters: codes.length };
}

export const keyText = (k: number[]) => String.fromCharCode(...k.map((x) => x + 65));
