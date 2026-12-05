// One search engine for the home search bar and the command palette.
// Ranked, typo-tolerant, synonym-aware, and multilingual: every locale also matches the English
// tool name, accents and Arabic/Urdu letter variants are folded, and CJK works by substring.

export type SearchDoc = {
  slug: string;
  name: string;
  desc: string;
  /** English name, for non-English locales (so "merge pdf" works everywhere). */
  alt?: string;
  /** Localised category name. */
  cat?: string;
  /** Tag names, localised and English, space separated. */
  tags?: string;
  /** 0..1, higher = more popular (registry order). */
  rank?: number;
};

type Prepared<T extends SearchDoc> = {
  doc: T;
  name: string;
  nameW: string[];
  alt: string;
  altW: string[];
  slugW: string[];
  cat: string;
  desc: string;
  descW: string[];
  tagW: string[];
  stems: Set<string>;
};

/** Lowercase, drop accents and Arabic short vowels, unify letter variants, punctuation to spaces. */
export function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ًͯ-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ىی]/g, "ي")
    .replace(/ک/g, "ك")
    .replace(/[ہۃة]/g, "ه")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const words = (s: string) => s.split(" ").filter(Boolean);

// Groups of interchangeable query words (English; most people type English even on other locales).
const SYN_GROUPS = [
  "merge combine join concat append unite",
  "split separate divide cut extract",
  "compress shrink reduce smaller optimize optimise",
  "resize scale enlarge dimensions",
  "convert converter conversion transform change",
  "image img picture photo pic photos pictures",
  "jpg jpeg",
  "remove delete erase strip clean",
  "password passphrase pwd pass",
  "generator generate create maker make builder",
  "counter count",
  "calculator calc calculate compute",
  "qr qrcode",
  "uuid guid",
  "base64 b64",
  "url link uri",
  "color colour",
  "gray grey",
  "video movie clip mp4",
  "audio sound music mp3",
  "timer stopwatch countdown clock",
  "signature sign",
  "duplicate duplicates dedupe dedup unique",
  "random randomizer shuffle",
  "currency money",
  "invoice bill receipt",
  "email mail",
  "hash md5 sha sha256 checksum",
  "regex regexp",
  "markdown md",
  "spreadsheet excel xlsx csv sheet",
  "background bg",
  "crop trim",
  "rotate turn",
  "ocr scan scanner",
  "youtube yt",
  "twitter x tweet",
  "case uppercase lowercase capitalize titlecase",
  "minify minifier uglify",
  "beautify prettify format formatter pretty",
  "encrypt encryption cipher",
  "watermark stamp",
  "font fonts typeface",
  "qr barcode",
  "lorem placeholder dummy",
].map((g) => g.split(" "));

const SYN = new Map<string, string[]>();
for (const g of SYN_GROUPS) for (const w of g) SYN.set(w, [...new Set([...(SYN.get(w) ?? []), ...g.filter((x) => x !== w)])]);

/** Cheap English stem so "merging", "merged", "merges" find "merge". */
function stem(w: string) {
  if (w.length <= 4 || !/^[a-z]+$/.test(w)) return w;
  return w.replace(/(ing|ers|er|ed|es|s)$/, "") || w;
}

/** Levenshtein distance with an early exit once it exceeds max. */
function within(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}

export function prepare<T extends SearchDoc>(docs: T[]): Prepared<T>[] {
  return docs.map((doc) => {
    const name = normalize(doc.name);
    const alt = normalize(doc.alt ?? "");
    const desc = normalize(doc.desc);
    const nameW = words(name), altW = words(alt), slugW = doc.slug.split("-"), descW = words(desc);
    return { doc, name, nameW, alt, altW, slugW, cat: normalize(doc.cat ?? ""), desc, descW, tagW: words(normalize(doc.tags ?? "")), stems: new Set([...nameW, ...altW, ...slugW].map(stem)) };
  });
}

/** Score one query word (already normalised) against a doc; 0 = no match. */
function termScore(p: Prepared<SearchDoc>, t: string, fuzzy = true) {
  const st = stem(t);
  const ws = (list: string[], exact: number, prefix: number) => {
    let s = 0;
    for (const w of list) {
      if (w === t || stem(w) === st) return exact;
      if (w.startsWith(t) || (st.length >= 3 && w.startsWith(st))) s = prefix;
    }
    return s;
  };
  let s = ws(p.nameW, 100, 80) || (p.name.includes(t) ? 55 : 0);
  s = Math.max(s, ws(p.altW, 72, 60) || (p.alt.includes(t) ? 40 : 0));
  s = Math.max(s, ws(p.slugW, 60, 50));
  if (!s) s = ws(p.tagW, 45, 32);
  if (!s && p.cat && (p.cat === t || p.cat.startsWith(t))) s = 30;
  if (!s && fuzzy) s = ws(p.descW, 22, 18) || (t.length >= 3 && p.desc.includes(t) ? 10 : 0);
  if (!s && fuzzy && t.length >= 4 && /^\p{Script=Latin}+$/u.test(t)) {
    // Typos: one edit for 4-6 letters, two for longer words. Name and English name only.
    const max = t.length >= 7 ? 2 : 1;
    if ([...p.nameW, ...p.altW, ...p.slugW].some((w) => w.length >= 3 && within(t, w.slice(0, t.length + max), max))) s = 34;
  }
  return s;
}

// Spellings that mean the same file format or word, folded before matching slugs.
const ALIAS: Record<string, string> = { jpeg: "jpg", colour: "color", grey: "gray", tif: "tiff", htm: "html", yml: "yaml", md: "markdown" };

export function search<T extends SearchDoc>(items: Prepared<T>[], query: string, limit = Infinity): T[] {
  const q = normalize(query);
  const terms = words(q);
  if (!terms.length) return [];
  const slugQ = terms.map((t) => ALIAS[t] ?? t).join("-");
  const scored: { doc: T; s: number }[] = [];
  for (const p of items) {
    let total = 0;
    for (const t of terms) {
      let s = termScore(p, t);
      for (const syn of SYN.get(t) ?? SYN.get(stem(t)) ?? []) {
        if (s >= 60) break;
        s = Math.max(s, Math.round(termScore(p, syn, false) * 0.8));
      }
      if (!s && CJK.test(t) && t.length > 2) {
        // No spaces in Chinese/Japanese: match every two-character piece, in any order.
        const parts = Array.from({ length: t.length - 1 }, (_, i) => t.slice(i, i + 2));
        const hay = p.name + " " + p.desc;
        const hit = parts.filter((b) => hay.includes(b)).length;
        if (hit === parts.length || (parts.length >= 3 && hit >= parts.length - 1 && parts.some((b) => p.name.includes(b)))) s = parts.some((b) => p.name.includes(b)) ? 45 : 15;
      }
      if (!s) {
        total = 0;
        break;
      }
      total += s;
    }
    if (!total) continue;
    if (terms.length > 1 && (p.doc.slug === slugQ || p.doc.slug.startsWith(slugQ + "-"))) total += 150;
    else if (terms.length > 1 && p.doc.slug.includes(slugQ)) total += 70;
    if (p.name === q || p.alt === q) total += 120;
    else if (p.name.startsWith(q) || p.alt.startsWith(q)) total += 60;
    total += (p.doc.rank ?? 0) * 12 - p.name.length / 50;
    scored.push({ doc: p.doc, s: total });
  }
  scored.sort((a, b) => b.s - a.s);
  return scored.slice(0, limit).map((x) => x.doc);
}
