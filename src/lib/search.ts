// One search engine for the command palette, the home/category/tag directories, the Start page and the 404 page.
// Ranked, typo-tolerant, synonym-aware, multilingual. Every locale also matches the English tool name, tag names
// and keywords; case, accents, Arabic/Urdu/Saraiki letter forms, Indic nuktas, full-width forms and native digits are folded.
//
// How it works: prepare() builds an inverted index (word -> [doc, field] postings). A query word is expanded once
// against the vocabulary (exact, stem, prefix, infix, typo, synonym) and every hit scores its postings by field
// weight: name > English name > slug > tag > keyword > category > description. Each query word must hit
// something (stop words and "to" are optional); scores add up, plus bonuses for whole-name matches, "x to y"
// conversions and popularity. Word hits are cached, so typing one more letter only re-expands the last word.

export type SearchDoc = {
  slug: string;
  name: string;
  desc: string;
  /** English name, for non-English locales (so "merge pdf" works everywhere). */
  alt?: string;
  /** Localised category name (and English, space separated). */
  cat?: string;
  /** Tag names, localised and English, space separated. */
  tags?: string;
  /** Tag ids, for tag filters (AND). */
  tagIds?: string[];
  /** Extra search words (English). */
  kw?: string;
  /** 0..1, higher = more popular (registry order). */
  rank?: number;
};

const F_NAME = 0, F_ALT = 1, F_SLUG = 2, F_TAG = 3, F_KW = 4, F_CAT = 5, F_DESC = 6;
const FIELD_W = [100, 90, 80, 62, 56, 40, 24];

/** Lowercase; fold accents, Arabic short vowels and letter variants, nukta, full-width forms and native digits. */
export function normalize(s: string) {
  // Plain ASCII (most English text) skips the Unicode folding.
  if (/^[\x00-\x7f]*$/.test(s)) return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ًͯ-ٰٟـ़॑-়॔]/g, "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966))
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ىیئےۓ]/g, "ي")
    .replace(/ؤ/g, "و")
    // Saraiki implosives and nasal letters fold to the letter an Urdu keyboard types instead.
    .replace(/ٻ/g, "ب")
    .replace(/ڄ/g, "ج")
    .replace(/ݙ/g, "ڈ")
    .replace(/ڳ/g, "گ")
    .replace(/[ݨڻ]/g, "ن")
    .replace(/ک/g, "ك")
    .replace(/[ہۃةۀھ]/g, "ه")
    .replace(/ँ/g, "ं")
    .replace(/ß/g, "ss")
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim();
}

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const LATIN = /^[a-z0-9]+$/;
const split = (s: string) => s.split(" ").filter(Boolean);

// Groups of interchangeable words. Each word also finds the others (at a small discount). Mostly English, plus the
// everyday spellings people type for faith tools and file formats in any language.
const SYN_GROUPS = [
  "merge combine join concat append unite joiner",
  "split separate divide splitter",
  "compress shrink reduce smaller optimize optimise compressor minimize",
  "resize scale enlarge dimensions resizer",
  "convert converter conversion transform",
  "image img picture photo pic photos pictures images",
  "jpg jpeg",
  "tiff tif",
  "html htm",
  "yaml yml",
  "word docx doc",
  "excel xlsx xls spreadsheet",
  "powerpoint pptx ppt slides",
  "remove delete erase strip remover",
  "password passphrase pwd passwrd",
  "generator generate maker make builder creator gen",
  "counter count",
  "calculator calc calculate compute estimator",
  "qr qrcode",
  "uuid guid",
  "base64 b64",
  "url link uri",
  "color colour",
  "gray grey",
  "video movie clip mp4",
  "audio sound music mp3",
  "timer stopwatch countdown",
  "signature sign",
  "duplicate duplicates dedupe dedup unique",
  "random randomizer shuffle",
  "currency money forex",
  "money finance financial",
  "invoice bill receipt",
  "email mail",
  "hash md5 sha sha256 checksum",
  "regex regexp",
  "markdown md",
  "csv spreadsheet",
  "background bg",
  "crop trim",
  "rotate turn",
  "ocr scan scanner",
  "youtube yt",
  "twitter tweet",
  "case uppercase lowercase capitalize titlecase",
  "minify minifier uglify",
  "beautify prettify format formatter pretty",
  "encrypt encryption cipher",
  "watermark stamp",
  "font fonts typeface",
  "lorem placeholder dummy",
  "viewer view reader open",
  "editor edit",
  "game games",
  "calendar calender almanac",
  "age birthday",
  // Faith and culture
  "prayer namaz salah salat salaat namaaz نماز صلاة صلوات नमाज",
  "quran koran quraan qur'an قرآن القرآن कुरान",
  "ramadan ramzan ramadhan ramazan رمضان रमज़ान रमजान",
  "tasbih tasbeeh tasbeh dhikr zikr تسبيح تسبیح",
  "qibla kibla qiblah قبلة القبلة قبلہ क़िबला",
  "zakat zakah زكاة الزكاة زکات ज़कात",
  "hijri islamic muslim هجري ہجری हिजरी",
  "eid id",
  "panchang panchangam पंचांग पञ्चाङ्ग",
  "hindu vedic",
  "jewish hebrew",
  "shabbat sabbath shabbos",
  "bible scripture الكتاب بائبل बाइबिल",
  "christmas xmas",
  "zodiac horoscope",
].map((g) => split(normalize(g)));

const SYN = new Map<string, string[]>();
for (const g of SYN_GROUPS) for (const x of g) SYN.set(x, [...new Set([...(SYN.get(x) ?? []), ...g.filter((y) => y !== x)])]);

// Multi-word phrases rewritten before matching (keys are normalised).
const PHRASES: [string, string][] = (
  [
    ["reduce size", "compress"],
    ["reduce file size", "compress"],
    ["make smaller", "compress"],
    ["file size", "size"],
    ["how old", "age"],
    ["pdf to doc", "pdf to word"],
    ["prayer time", "prayer times"],
    ["پی ڈی ایف", "pdf"],
    ["پي ڈي ايف", "pdf"],
    ["بي دي اف", "pdf"],
    ["بي دي إف", "pdf"],
    ["पीडीएफ", "pdf"],
    ["पी डी एफ", "pdf"],
    ["जेपीजी", "jpg"],
    ["क्यूआर", "qr"],
    ["क़ुरान", "quran"],
    ["कुरान", "quran"],
  ] as [string, string][]
)
  .map(([a, b]): [string, string] => [normalize(a), normalize(b)])
  .sort((a, b) => b[0].length - a[0].length);

// Words that never need to match (but add a little when they do): articles, prepositions, "online", "free"...
const STOP = new Set(
  split(
    normalize(
      "a an the to into for of and or with in on my me online free tool tools app best easy fast quick " +
        "de la el los las del para en y con un una gratis herramienta le les des pour et outil " +
        "का की के से में और को है " +
        "کا کی کے سے میں اور کو " +
        "دا دی دے دیاں تے وچ کوں توں نال " +
        "في من الى على و عن " +
        "zu von und fur mit kostenlos",
    ),
  ),
);
// "x to y" connectors in several languages (only when both sides look like formats or units).
const CONNECT = new Set(split(normalize("to 2 into -> a en zu na para sang से سے الی الى إلى ke")));
// Words that name a format, so "jpg to pdf" or "jpg a pdf" is read as a conversion.
const FORMAT = new Set(
  split(
    "pdf jpg jpeg png webp gif svg heic heif bmp ico tiff tif avif word doc docx excel xls xlsx csv tsv json xml yaml yml html htm markdown md txt text " +
      "mp3 mp4 wav ogg m4a webm mov avi flac aac mkv epub pptx ppt powerpoint base64 hex rgb hsl cmyk binary decimal octal ascii unicode morse " +
      "image images img video audio gif srt vtt sql latex rtf odt ods zip tar",
  ),
);
// Spellings that mean the same format, for matching "x-to-y" slugs.
const FORMAT_ALT: Record<string, string[]> = {
  jpg: ["jpg", "jpeg"],
  jpeg: ["jpg", "jpeg"],
  word: ["word", "docx", "doc"],
  doc: ["word", "docx", "doc"],
  docx: ["docx", "word", "doc"],
  excel: ["excel", "xlsx", "xls"],
  xls: ["excel", "xlsx", "xls"],
  xlsx: ["xlsx", "excel", "xls"],
  powerpoint: ["pptx", "ppt", "powerpoint"],
  ppt: ["pptx", "ppt", "powerpoint"],
  image: ["image", "images", "img"],
  images: ["image", "images", "img"],
  img: ["image", "images", "img"],
  htm: ["html"],
  yml: ["yaml"],
  md: ["markdown", "md"],
  tif: ["tiff"],
  heif: ["heic"],
  text: ["text", "txt"],
  txt: ["txt", "text"],
};
const alts = (f: string) => FORMAT_ALT[f] ?? [f];

/** Cheap English stem so "merging", "merged", "merges" find "merge" and "games" finds "game". */
function stem(x: string) {
  if (x.length <= 3 || !/^[a-z]+$/.test(x)) return x;
  let s = x;
  if (s.endsWith("ies") && s.length > 4) s = s.slice(0, -3) + "y";
  else if (/(ss|x|z|ch|sh)es$/.test(s)) s = s.slice(0, -2);
  else if (s.endsWith("s") && !s.endsWith("ss") && !s.endsWith("us")) s = s.slice(0, -1);
  else if (s.endsWith("ing") && s.length > 5) s = s.slice(0, -3);
  else if (s.endsWith("ed") && s.length > 4) s = s.slice(0, -2);
  if (s.endsWith("e") && s.length > 3) s = s.slice(0, -1);
  return s;
}

/** Optimal string alignment distance (a swap of two letters counts as one edit), with an early exit past max. */
function within(a: string, b: string, max: number) {
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > max) return false;
  let p2: number[] = [], p1 = Array.from({ length: lb + 1 }, (_, i) => i);
  for (let i = 1; i <= la; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(p1[j] + 1, cur[j - 1] + 1, p1[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return false;
    p2 = p1;
    p1 = cur;
  }
  return p1[lb] <= max;
}

type Hits = Map<number, number>;
export type Engine<T extends SearchDoc> = {
  docs: T[];
  names: string[];
  alts: string[];
  hay: string[];
  slugs: string[];
  /** word -> postings (doc * 8 + field). */
  post: Map<string, number[]>;
  /** Vocabulary arrays for scans: every word, and words from short fields only (typo matching). */
  /** Sorted vocabulary (prefix ranges by binary search), words from short fields only, and stem -> words. */
  sorted: string[];
  short: string[];
  stems: Map<string, string[]>;
  cache: Map<string, Hits>;
};
/** Kept for older imports: the prepared engine. */
export type Prepared<T extends SearchDoc> = Engine<T>;

export function prepare<T extends SearchDoc>(docs: T[]): Engine<T> {
  const post = new Map<string, number[]>();
  const shortSet = new Set<string>();
  const add = (text: string | undefined, d: number, f: number) => {
    if (!text) return;
    for (const x of new Set(split(normalize(text)))) {
      let l = post.get(x);
      if (!l) post.set(x, (l = []));
      l.push(d * 8 + f);
      if (f !== F_DESC) shortSet.add(x);
    }
  };
  const names: string[] = [], altsN: string[] = [], hay: string[] = [], slugs: string[] = [];
  docs.forEach((doc, d) => {
    add(doc.name, d, F_NAME);
    if (doc.alt && doc.alt !== doc.name) add(doc.alt, d, F_ALT);
    add(doc.slug.replace(/-/g, " "), d, F_SLUG);
    add(doc.tags, d, F_TAG);
    add(doc.kw, d, F_KW);
    add(doc.cat, d, F_CAT);
    add(doc.desc, d, F_DESC);
    names.push(normalize(doc.name));
    altsN.push(normalize(doc.alt ?? ""));
    slugs.push(doc.slug);
    hay.push(CJK.test(doc.name + doc.desc) ? normalize(doc.name + " " + doc.desc) : "");
  });
  const sorted = [...post.keys()].sort();
  const stems = new Map<string, string[]>();
  for (const x of sorted) {
    const st = stem(x);
    if (st === x) continue;
    const l = stems.get(st);
    if (l) l.push(x);
    else stems.set(st, [x]);
  }
  return { docs, names, alts: altsN, hay, slugs, post, sorted, short: [...shortSet], stems, cache: new Map() };
}

/** Raise each posting of `word` to quality q (0..1) of its field weight. */
function bump(e: Engine<SearchDoc>, hits: Hits, word: string, q: number, minField = F_DESC) {
  for (const p of e.post.get(word) ?? []) {
    const f = p & 7;
    if (f > minField) continue;
    const s = FIELD_W[f] * q;
    const d = p >> 3;
    if ((hits.get(d) ?? 0) < s) hits.set(d, s);
  }
}

/** Every doc a single (normalised) query word reaches, with its best score. Cached per engine. */
function termHits(e: Engine<SearchDoc>, t: string, fuzzy = true): Hits {
  const key = (fuzzy ? "" : "!") + t;
  const cached = e.cache.get(key);
  if (cached) return cached;
  const hits: Hits = new Map();
  const st = stem(t);
  const cjk = CJK.test(t);
  const len = [...t].length;
  // Exact word and same stem ("merging" = "merge").
  bump(e, hits, t, 1);
  if (st.length >= 3) {
    if (st !== t) bump(e, hits, st, 0.9);
    for (const x of e.stems.get(st) ?? []) if (x !== t) bump(e, hits, x, 0.9);
  }
  // Prefix while typing (a binary search finds the range): short prefixes only count in names.
  let lo = 0, hi = e.sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (e.sorted[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo; i < e.sorted.length && e.sorted[i].startsWith(t); i++) {
    const x = e.sorted[i];
    if (x === t) continue;
    if (len >= 3 || cjk) bump(e, hits, x, 0.8);
    else bump(e, hits, x, len === 2 ? 0.75 : 0.6, len === 2 ? F_TAG : F_SLUG);
  }
  // Inside a word: names only (CJK: anywhere, since those languages do not split words).
  if (fuzzy && (len >= 3 || cjk)) for (const x of cjk ? e.sorted : e.short) if (x.length > len && !x.startsWith(t) && x.includes(t)) bump(e, hits, x, cjk ? 0.7 : 0.45, cjk ? F_DESC : F_ALT);
  if (fuzzy && !cjk && len >= 3 && hits.size < 3) {
    // Typos, only when the word as typed finds (almost) nothing: one edit (a swapped pair counts as one) for 3-7
    // letters, two from 8. Short fields only.
    const max = len >= 8 ? 2 : 1;
    for (const x of e.short) {
      if (x.length < 3 || x === t) continue;
      if (len === 3) {
        if (x.length === 3 && within(t, x, 1)) bump(e, hits, x, 0.62, F_KW);
      } else if (within(t, x, max)) bump(e, hits, x, 0.7, F_KW);
      else if (x.length > len && within(t, x.slice(0, len), max)) bump(e, hits, x, 0.6, F_KW);
    }
  }
  if (cjk && len > 2) {
    // No spaces in Chinese/Japanese: match two-character pieces in any order.
    const parts = Array.from({ length: len - 1 }, (_, i) => t.slice(i, i + 2));
    e.hay.forEach((h, d) => {
      if (!h) return;
      const hit = parts.filter((b) => h.includes(b)).length;
      if (hit === parts.length || (parts.length >= 3 && hit >= parts.length - 1)) {
        const s = parts.some((b) => e.names[d].includes(b)) ? 45 : 15;
        if ((hits.get(d) ?? 0) < s) hits.set(d, s);
      }
    });
  }
  // Synonyms ("join" finds "merge", "namaz" finds "prayer"), exact or prefix, at a small discount.
  const syns = SYN.get(t) ?? SYN.get(st);
  if (fuzzy && syns) for (const y of syns) for (const [d, s] of termHits(e, y, false)) if ((hits.get(d) ?? 0) < s * 0.85) hits.set(d, s * 0.85);
  if (e.cache.size > 400) e.cache.clear();
  e.cache.set(key, hits);
  return hits;
}

/** Normalise a query, apply phrase rewrites, split "jpg2pdf", and find an "x to y" conversion. */
export function parseQuery(query: string) {
  let q = " " + normalize(query) + " ";
  for (const [a, b] of PHRASES) if (q.includes(" " + a + " ")) q = q.split(" " + a + " ").join(" " + b + " ");
  let words = split(q);
  words = words.flatMap((x) => {
    const m = /^([a-z]+)2([a-z]+)$/.exec(x);
    return m && FORMAT.has(m[1]) && FORMAT.has(m[2]) ? [m[1], "to", m[2]] : [x];
  });
  let conv: [string, string] | null = null;
  const opt = new Set<number>();
  words.forEach((x, i) => {
    if (CONNECT.has(x) && i > 0 && i < words.length - 1 && (FORMAT.has(words[i - 1]) || FORMAT.has(words[i + 1]))) {
      conv = [words[i - 1], words[i + 1]];
      opt.add(i);
    } else if (STOP.has(x)) opt.add(i);
  });
  // A query made only of stop words still has to match.
  if (opt.size === words.length) opt.clear();
  return { text: words.join(" "), words, opt, conv: conv as [string, string] | null };
}

export type SearchOptions = { tags?: string[] };

export function search<T extends SearchDoc>(e: Engine<T>, query: string, limit = Infinity, opts: SearchOptions = {}): T[] {
  const { text, words, opt, conv } = parseQuery(query);
  const tags = opts.tags?.length ? opts.tags : null;
  const allowed = (d: number) => !tags || tags.every((t) => e.docs[d].tagIds?.includes(t));
  if (!words.length) {
    if (!tags) return [];
    const list = e.docs.map((doc, d) => ({ doc, d })).filter(({ d }) => allowed(d));
    list.sort((a, b) => (b.doc.rank ?? 0) - (a.doc.rank ?? 0));
    return list.slice(0, limit).map((x) => x.doc);
  }
  const E = e as unknown as Engine<SearchDoc>;
  const req = words.map((x, i) => (opt.has(i) ? null : termHits(E, x))).filter(Boolean) as Hits[];
  const optional = words.filter((_, i) => opt.has(i) && !CONNECT.has(words[i])).map((x) => termHits(E, x, false));
  // Start from the rarest required word.
  req.sort((a, b) => a.size - b.size);
  const slugQ = words.filter((x) => !STOP.has(x) || CONNECT.has(x)).map((x) => (x === "2" ? "to" : x)).join("-");
  const convSlugs = conv ? alts(conv[0]).flatMap((a) => alts(conv![1]).map((b) => `${a}-to-${b}`)) : [];
  const scored: { doc: T; s: number }[] = [];
  for (const [d, first] of req[0] ?? []) {
    if (!allowed(d)) continue;
    let total = first;
    let ok = true;
    for (let i = 1; i < req.length; i++) {
      const s = req[i].get(d);
      if (!s) {
        ok = false;
        break;
      }
      total += s;
    }
    if (!ok) continue;
    for (const h of optional) total += (h.get(d) ?? 0) * 0.2;
    const slug = e.slugs[d];
    const name = e.names[d], alt = e.alts[d];
    if (convSlugs.length) {
      if (convSlugs.some((c) => slug === c || slug.startsWith(c + "-"))) total += 220;
      else if (convSlugs.some((c) => slug.includes(c))) total += 120;
    }
    if (slug === slugQ) total += words.length > 1 ? 150 : 90;
    else if (words.length > 1 && slug.startsWith(slugQ + "-")) total += 110;
    else if (words.length > 1 && slug.includes(slugQ)) total += 60;
    if (name === text || alt === text) total += 120;
    else if (name.startsWith(text) || (alt && alt.startsWith(text))) total += 60;
    total += (e.docs[d].rank ?? 0) * 12 - name.length / 50;
    scored.push({ doc: e.docs[d], s: total });
  }
  scored.sort((a, b) => b.s - a.s);
  return (limit < scored.length ? scored.slice(0, limit) : scored).map((x) => x.doc);
}

// ---- The static per-locale index (/<locale>/search.json) ----

/** tools: [slug, category, name, desc, English name ("" when same/English), tag indexes into `tags`, keywords?]. */
export type IndexTool = [string, string, string, string, string, number[]?, string?];
/** tags: [id, name, English name ("" in English), tool count]. */
export type IndexTag = [string, string, string, number?];
export type SearchIndexData = { tools: IndexTool[]; categories: [string, string, string?, number?][]; tags?: IndexTag[] };

// Tags every tool has: searching them would match everything, so they only work as filters.
const QUIET_TAGS = new Set(["free", "local"]);

/** Turn the search index into the ranked engine (palette, Start page, 404 page). */
export function prepareIndex<C extends string = string>(index: SearchIndexData) {
  const catName = Object.fromEntries(index.categories.map(([c, name, en]) => [c, en && en !== name ? `${name} ${en}` : name]));
  const tagList = index.tags ?? [];
  const tagText = tagList.map(([id, name, en]) => (QUIET_TAGS.has(id) ? "" : en && en !== name ? `${name} ${en}` : name));
  const seen: Record<string, number> = {};
  const tools = index.tools.map(([slug, category, name, desc, alt, tagIdx, kw]) => {
    const i = (seen[category] = (seen[category] ?? -1) + 1);
    const ids = Array.isArray(tagIdx) ? tagIdx.map((n) => tagList[n]?.[0]).filter(Boolean) : [];
    const tags = Array.isArray(tagIdx) ? tagIdx.map((n) => tagText[n]).join(" ") : typeof tagIdx === "string" ? (tagIdx as string) : "";
    return { slug, category: category as C, name, desc, alt: alt || undefined, tags, tagIds: ids, kw, cat: catName[category], rank: 1 - Math.min(i, 40) / 40 };
  });
  return { tools, engine: prepare(tools), cats: index.categories, tags: tagList };
}
