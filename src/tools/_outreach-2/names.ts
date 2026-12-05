// Name helpers: accent folding, proper casing, prefix/suffix stripping, full-name splitting.

export const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/œ/g, "oe").replace(/ł/g, "l").replace(/đ/g, "d");

/** Lowercase ASCII letters only, for email local parts. */
export const slugPart = (s: string) => fold(s.toLowerCase()).replace(/[^a-z0-9]/g, "");

export const PREFIXES = new Set(["mr", "mrs", "ms", "miss", "mx", "dr", "prof", "professor", "sir", "dame", "lady", "lord", "rev", "reverend", "fr", "father", "hon", "honorable", "capt", "captain", "col", "colonel", "gen", "general", "lt", "maj", "major", "sgt", "eng", "engr", "atty", "herr", "frau", "mme", "mlle", "m", "sr", "sra", "srta", "don", "dona", "doña", "sheikh", "shaikh", "hr", "fru"]);
export const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "v", "phd", "ph.d", "md", "m.d", "mba", "cpa", "pmp", "esq", "dds", "dmd", "do", "rn", "cfa", "cfp", "pe", "msc", "bsc", "ma", "ba", "bs", "ms", "mph", "jd", "llm", "edd", "dvm", "od", "pharmd", "facs", "frcs", "shrm-cp", "shrm-scp", "csm", "cissp", "cism", "cisa", "aws", "pmi-acp", "acca", "aca", "fca", "cma", "lpc", "lcsw", "obe", "mbe", "cbe", "qc", "kc", "faicp", "aia", "leed ap", "she/her", "he/him", "they/them"]);
const PARTICLES = new Set(["van", "von", "der", "den", "de", "del", "della", "di", "da", "du", "la", "le", "dos", "das", "do", "ter", "ten", "bin", "binti", "ibn", "al", "el", "y", "e", "zu", "af", "av"]);

/** Strip emojis and pictographs. */
export const stripEmoji = (s: string) => s.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f\u20e3]/gu, "").replace(/[\u{1F1E6}-\u{1F1FF}]/gu, "");

function capWord(w: string, isFirstWord: boolean): string {
  if (!w) return w;
  const lower = w.toLowerCase();
  if (!isFirstWord && PARTICLES.has(lower)) return lower;
  // Hyphenated and apostrophe parts: Garcia-Lopez, O'Brien, D'Angelo.
  if (w.includes("-")) return w.split("-").map((p, i) => capWord(p, isFirstWord && i === 0 ? true : true)).join("-");
  const ap = /^([a-z])['’]([a-z].*)$/i.exec(w);
  if (ap) return ap[1].toUpperCase() + "'" + capWord(ap[2], true);
  const mc = /^(mc)([a-z])(.*)$/i.exec(w);
  if (mc && w.length > 3) return "Mc" + mc[2].toUpperCase() + mc[3].toLowerCase();
  const mac = /^(mac)([a-z])(.*)$/i.exec(w);
  if (mac && w.length > 6 && !/^mac(h|k|e|i|o|y|aw)/i.test(w)) return "Mac" + mac[2].toUpperCase() + mac[3].toLowerCase();
  return lower.charAt(0).toLocaleUpperCase() + lower.slice(1);
}

/** Proper-case a name: "JOHN o'brien-smith" -> "John O'Brien-Smith", keeps "van der" lowercase mid-name. */
export function properCase(s: string, onlyIfUniform = false): string {
  const t = s.trim();
  if (!t) return t;
  if (onlyIfUniform && t !== t.toUpperCase() && t !== t.toLowerCase()) return t;
  return t
    .split(/\s+/)
    .map((w, i) => capWord(w, i === 0))
    .join(" ");
}

const tokenKey = (w: string) => w.toLowerCase().replace(/[.,()]/g, "");

export type NameOpts = { prefixes: boolean; suffixes: boolean; emoji: boolean; brackets: boolean; nickname: boolean; afterSep: boolean };

/** Remove decorations from a name. Returns cleaned text and a nickname if one was given in quotes/brackets. */
export function cleanName(raw: string, o: NameOpts): { name: string; nick: string } {
  let s = raw ?? "";
  let nick = "";
  if (o.emoji) s = stripEmoji(s);
  const q = /(?:^|\s)["“”‘'(]([\p{L}][\p{L} .-]{1,19})["“”’')](?=\s|$)/u.exec(s);
  if (q && s.replace(q[0], " ").trim()) {
    nick = q[1].trim();
    s = s.replace(q[0], " ");
  }
  if (o.brackets) {
    const b = /\(([^)]*)\)/.exec(s);
    if (b && !nick && /^[\p{L}]{2,15}$/u.test(b[1].trim())) nick = b[1].trim();
    s = s.replace(/\([^)]*\)|\[[^\]]*\]/g, " ");
  }
  if (o.afterSep) s = s.split(/\s[|•·–—]\s|\s-\s|\|/)[0];
  // Credentials after a comma: "Jane Doe, MBA, CPA"
  if (o.suffixes) {
    const parts = s.split(",");
    if (parts.length > 1) {
      const tail = parts.slice(1).map((p) => p.trim());
      if (tail.every((p) => !p || SUFFIXES.has(tokenKey(p)) || /^[A-Z.]{2,8}$/.test(p))) s = parts[0];
    }
  }
  let words = s.replace(/,/g, " ").split(/\s+/).filter(Boolean);
  if (o.prefixes) while (words.length > 1 && PREFIXES.has(tokenKey(words[0]))) words = words.slice(1);
  if (o.prefixes && words.length === 1 && PREFIXES.has(tokenKey(words[0])) && /\./.test(words[0])) words = [];
  if (o.suffixes) while (words.length > 1 && SUFFIXES.has(tokenKey(words[words.length - 1]))) words = words.slice(0, -1);
  if (o.suffixes && words.length === 1 && SUFFIXES.has(tokenKey(words[0])) && words[0] === words[0].toUpperCase() && words[0].length > 1 && !/^[A-Z][a-z]/.test(words[0])) words = [];
  return { name: words.join(" ").replace(/^[^\p{L}]+|[^\p{L}.'’]+$/gu, "").trim(), nick: o.nickname ? nick : "" };
}

/** Split a full name into first / last. "Last, First" is understood. Particles join the last name. */
export function splitFull(full: string): { first: string; last: string; middle: string } {
  const s = full.trim();
  if (!s) return { first: "", last: "", middle: "" };
  if (s.includes(",")) {
    const [a, b] = s.split(",", 2).map((x) => x.trim());
    if (a && b && !/\s/.test(a)) return { first: b.split(/\s+/)[0], middle: b.split(/\s+/).slice(1).join(" "), last: a };
  }
  const w = s.split(/\s+/);
  if (w.length === 1) return { first: w[0], last: "", middle: "" };
  let li = w.length - 1;
  while (li > 1 && PARTICLES.has(w[li - 1].toLowerCase())) li--;
  return { first: w[0], middle: w.slice(1, li).join(" "), last: w.slice(li).join(" ") };
}
