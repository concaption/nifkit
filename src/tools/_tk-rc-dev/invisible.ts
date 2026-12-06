// Invisible characters: find, decode, remove, insert, hide a message, silent mentions. Pure; unit-checked in node.

export type Kind = "zw" | "bidi" | "tag" | "blank" | "space" | "ctrl" | "vs";
export type CharInfo = { cp: number; abbr: string; name: string; kind: Kind; use?: string };

/** Characters people insert on purpose. `use` is a string-table key (use_<key>). */
export const CATALOG: CharInfo[] = [
  { cp: 0x200b, abbr: "ZWSP", name: "ZERO WIDTH SPACE", kind: "zw", use: "zwsp" },
  { cp: 0x200c, abbr: "ZWNJ", name: "ZERO WIDTH NON-JOINER", kind: "zw", use: "zwnj" },
  { cp: 0x200d, abbr: "ZWJ", name: "ZERO WIDTH JOINER", kind: "zw", use: "zwj" },
  { cp: 0x2060, abbr: "WJ", name: "WORD JOINER", kind: "zw", use: "wj" },
  { cp: 0xfeff, abbr: "BOM", name: "ZERO WIDTH NO-BREAK SPACE", kind: "zw", use: "bom" },
  { cp: 0x00ad, abbr: "SHY", name: "SOFT HYPHEN", kind: "zw", use: "shy" },
  { cp: 0x034f, abbr: "CGJ", name: "COMBINING GRAPHEME JOINER", kind: "zw", use: "cgj" },
  { cp: 0x3164, abbr: "HF", name: "HANGUL FILLER", kind: "blank", use: "hangul" },
  { cp: 0x2800, abbr: "BRL", name: "BRAILLE PATTERN BLANK", kind: "blank", use: "braille" },
  { cp: 0x115f, abbr: "HCF", name: "HANGUL CHOSEONG FILLER", kind: "blank", use: "hangul" },
  { cp: 0xffa0, abbr: "HWHF", name: "HALFWIDTH HANGUL FILLER", kind: "blank", use: "hangul" },
  { cp: 0x00a0, abbr: "NBSP", name: "NO-BREAK SPACE", kind: "space", use: "nbsp" },
  { cp: 0x202f, abbr: "NNBSP", name: "NARROW NO-BREAK SPACE", kind: "space", use: "nnbsp" },
  { cp: 0x2002, abbr: "ENSP", name: "EN SPACE", kind: "space", use: "wide" },
  { cp: 0x2003, abbr: "EMSP", name: "EM SPACE", kind: "space", use: "wide" },
  { cp: 0x2009, abbr: "THSP", name: "THIN SPACE", kind: "space", use: "thin" },
  { cp: 0x200a, abbr: "HSP", name: "HAIR SPACE", kind: "space", use: "thin" },
  { cp: 0x3000, abbr: "IDSP", name: "IDEOGRAPHIC SPACE", kind: "space", use: "wide" },
  { cp: 0x200e, abbr: "LRM", name: "LEFT-TO-RIGHT MARK", kind: "bidi", use: "lrm" },
  { cp: 0x200f, abbr: "RLM", name: "RIGHT-TO-LEFT MARK", kind: "bidi", use: "rlm" },
];

const BIDI: Record<number, string> = { 0x200e: "LRM", 0x200f: "RLM", 0x61c: "ALM", 0x202a: "LRE", 0x202b: "RLE", 0x202c: "PDF", 0x202d: "LRO", 0x202e: "RLO", 0x2066: "LRI", 0x2067: "RLI", 0x2068: "FSI", 0x2069: "PDI" };
const ZW: Record<number, string> = { 0x200b: "ZWSP", 0x200c: "ZWNJ", 0x200d: "ZWJ", 0x2060: "WJ", 0xfeff: "BOM", 0xad: "SHY", 0x34f: "CGJ", 0x180e: "MVS", 0x2061: "FA", 0x2062: "IT", 0x2063: "IS", 0x2064: "IP", 0x17b4: "KIV", 0x17b5: "KIV" };
const BLANK: Record<number, string> = { 0x3164: "HF", 0x115f: "HCF", 0x1160: "HJF", 0xffa0: "HWHF", 0x2800: "BRL" };
const SPACE: Record<number, string> = { 0xa0: "NBSP", 0x202f: "NNBSP", 0x2007: "FSP", 0x1680: "OGHAM", 0x2000: "NQSP", 0x2001: "MQSP", 0x2002: "ENSP", 0x2003: "EMSP", 0x2004: "3MSP", 0x2005: "4MSP", 0x2006: "6MSP", 0x2008: "PSP", 0x2009: "THSP", 0x200a: "HSP", 0x205f: "MMSP", 0x3000: "IDSP" };

/** What an invisible or look-alike-blank code point is; ordinary characters (and plain space, tab, newline) return null. */
export function classify(cp: number): { kind: Kind; abbr: string } | null {
  if (ZW[cp]) return { kind: "zw", abbr: ZW[cp] };
  if (BIDI[cp]) return { kind: "bidi", abbr: BIDI[cp] };
  if (BLANK[cp]) return { kind: "blank", abbr: BLANK[cp] };
  if (SPACE[cp]) return { kind: "space", abbr: SPACE[cp] };
  if (cp >= 0xe0000 && cp <= 0xe007f) return { kind: "tag", abbr: "TAG" };
  if ((cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef)) return { kind: "vs", abbr: "VS" };
  if ((cp < 0x20 && cp !== 0x09 && cp !== 0x0a && cp !== 0x0d) || cp === 0x7f || (cp >= 0x80 && cp < 0xa0)) return { kind: "ctrl", abbr: cp.toString(16).toUpperCase().padStart(2, "0") };
  return null;
}

export const uplus = (cp: number) => "U+" + cp.toString(16).toUpperCase().padStart(4, "0");

export type Token = { text: string } | { cp: number; kind: Kind; abbr: string };
export type Scan = { tokens: Token[]; counts: Record<Kind, number>; total: number; byCp: Map<number, number> };

/** Split text into plain runs and invisible characters. Variation selectors right after an emoji are normal and not counted. */
export function scan(text: string, limit = 200_000): Scan {
  const counts: Record<Kind, number> = { zw: 0, bidi: 0, tag: 0, blank: 0, space: 0, ctrl: 0, vs: 0 };
  const byCp = new Map<number, number>();
  const tokens: Token[] = [];
  let plain = "";
  let prev = 0;
  let i = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    let c = classify(cp);
    // VS16 after a pictograph and ZWJ inside an emoji sequence are part of normal emoji, not hidden.
    if (c && (c.kind === "vs" || cp === 0x200d) && isEmojiish(prev)) c = null;
    if (c && cp === 0x200d && isEmojiish(prev)) c = null;
    prev = cp;
    if (!c) {
      if (i++ < limit) plain += ch;
      continue;
    }
    counts[c.kind]++;
    byCp.set(cp, (byCp.get(cp) ?? 0) + 1);
    if (i++ < limit) {
      if (plain) tokens.push({ text: plain });
      plain = "";
      tokens.push({ cp, ...c });
    }
  }
  if (plain) tokens.push({ text: plain });
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { tokens, counts, total, byCp };
}
function isEmojiish(cp: number) {
  return (cp >= 0x1f000 && cp <= 0x1faff) || (cp >= 0x2600 && cp <= 0x27bf) || (cp >= 0x2190 && cp <= 0x21ff) || (cp >= 0x2b00 && cp <= 0x2bff) || cp === 0x200d || (cp >= 0x1f3fb && cp <= 0x1f3ff) || cp === 0x20e3 || cp === 0xfe0f || (cp >= 0x30 && cp <= 0x39) || cp === 0x23 || cp === 0x2a || cp === 0xa9 || cp === 0xae;
}

export type RemoveOpts = { zw: boolean; bidi: boolean; tag: boolean; blank: boolean; space: boolean; ctrl: boolean; vs: boolean };
export function clean(text: string, o: RemoveOpts): string {
  let out = "";
  let prev = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    let c = classify(cp);
    if (c && (c.kind === "vs" || cp === 0x200d) && isEmojiish(prev)) c = null;
    prev = cp;
    if (!c) out += ch;
    else if (c.kind === "space") out += o.space ? " " : ch;
    else if (!o[c.kind]) out += ch;
  }
  return out;
}

// ---------- hidden messages ----------
const enc = (s: string) => new TextEncoder().encode(s);
const decUtf8 = (b: Uint8Array) => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return null;
  }
};

/** Unicode tag characters ("ASCII smuggling"): printable ASCII shifted to U+E0020..U+E007E. Invisible in most apps, read by AI models. */
export function toTags(secret: string): string {
  let out = "";
  for (const ch of secret) {
    const cp = ch.codePointAt(0)!;
    if (cp >= 0x20 && cp <= 0x7e) out += String.fromCodePoint(0xe0000 + cp);
    else if (cp === 0x0a) out += String.fromCodePoint(0xe0000 + 0x20);
  }
  return out;
}
export function hasNonAsciiForTags(secret: string) {
  return /[^\x20-\x7e\n]/.test(secret);
}

/** Our zero-width scheme: UTF-8 bits as ZWSP (0) and ZWNJ (1), wrapped in WORD JOINERs. */
const Z0 = "​",
  Z1 = "‌",
  ZM = "⁠";
export function toZeroWidth(secret: string): string {
  let bits = "";
  for (const b of enc(secret)) bits += b.toString(2).padStart(8, "0");
  return ZM + bits.replace(/0/g, Z0).replace(/1/g, Z1) + ZM;
}

/** Hide `secret` inside `cover`, after its first character so it survives trimming. */
export function hide(cover: string, secret: string, method: "zw" | "tag"): string {
  const payload = method === "tag" ? toTags(secret) : toZeroWidth(secret);
  const chars = Array.from(cover);
  if (!chars.length) return payload;
  return chars[0] + payload + chars.slice(1).join("");
}

export type Found = { method: "tag" | "zw"; text: string };
/** Decode hidden messages: tag-character runs, and zero-width bit runs in the common pairings. */
export function reveal(text: string): Found[] {
  const out: Found[] = [];
  // Tags
  let run = "";
  const flushTags = () => {
    const s = run.replace(/^\s+|\s+$/g, "");
    if (s) out.push({ method: "tag", text: run });
    run = "";
  };
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (cp >= 0xe0020 && cp <= 0xe007e) run += String.fromCharCode(cp - 0xe0000);
    else if (cp >= 0xe0000 && cp <= 0xe007f) continue; // begin/cancel tags
    else if (run) flushTags();
  }
  if (run) flushTags();
  // Zero-width runs (at least 8 bit characters long)
  const re = /[​‌‍⁠﻿]{8,}/g;
  for (const m of text.matchAll(re)) {
    const s = m[0].replace(/[⁠﻿]/g, "");
    const syms = [...new Set(s)];
    if (syms.length !== 2) continue;
    const pairs: [string, string][] = [
      [Z0, Z1],
      [Z1, Z0],
      ["‌", "‍"],
      ["‍", "‌"],
      [Z0, "‍"],
      ["‍", Z0],
    ];
    for (const [zero, one] of pairs) {
      if (!syms.includes(zero) || !syms.includes(one)) continue;
      const bits = Array.from(s, (ch) => (ch === zero ? "0" : "1")).join("");
      if (bits.length % 8) continue;
      const bytes = new Uint8Array(bits.length / 8);
      for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
      const txt = decUtf8(bytes);
      if (txt && /^[\p{L}\p{N}\p{P}\p{S}\p{Zs}\n\t]+$/u.test(txt)) {
        out.push({ method: "zw", text: txt });
        break;
      }
    }
  }
  return out;
}

// ---------- silent mentions ----------
export type SilentOpts = { mentions: boolean; hashtags: boolean; links: boolean; emails: boolean; ch: string };
/** Put an invisible character inside @mentions, #hashtags, links and emails so apps do not ping, tag or link them. */
export function silence(text: string, o: SilentOpts): string {
  const z = o.ch;
  let s = text;
  if (o.emails) s = s.replace(/([A-Z0-9._%+-]+)@([A-Z0-9.-]+\.[A-Z]{2,})/gi, (_, u: string, d: string) => `${u}@${z}${d.replace(/\./g, z + ".")}`);
  if (o.links)
    s = s.replace(/\b((?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s]*)?)/gi, (m) => {
      if (m.includes(z)) return m;
      if (!/^https?:\/\//i.test(m) && !/^(www\.)|\.(com|org|net|io|co|dev|app|ai|gg|me|ly|be|uk|de|fr|pk|in)\b/i.test(m)) return m;
      return m.replace(/:\/\//, ":" + z + "//").replace(/\.(?=[a-z0-9])/gi, z + ".");
    });
  if (o.mentions) s = s.replace(/(^|[^\w@])@(?=[\p{L}\p{N}_])/gu, `$1@${z}`);
  if (o.hashtags) s = s.replace(/(^|[^\w&#])#(?=[\p{L}\p{N}_])/gu, `$1#${z}`);
  return s;
}
