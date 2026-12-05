// Text analysis shared by the copy tools: spam-phrase matching, readability, spintax and mail-merge variables.
import { SPAM_WORDS, CAT_WEIGHT, type SpamCat, type SpamWord } from "./data";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

let spamRe: RegExp | null = null;
let spamMap: Map<string, SpamWord> | null = null;
function spamMatcher() {
  if (!spamRe) {
    spamMap = new Map();
    for (const w of SPAM_WORDS) if (!spamMap.has(w.w)) spamMap.set(w.w, w);
    const words = [...spamMap.keys()].sort((a, b) => b.length - a.length);
    // Word-ish boundaries that also work for phrases starting/ending with symbols ($$$, #1, 100%).
    spamRe = new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map(esc).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  }
  return { re: spamRe, map: spamMap! };
}

export type SpamHit = SpamWord & { index: number; text: string };

export function findSpam(text: string): SpamHit[] {
  const { re, map } = spamMatcher();
  const out: SpamHit[] = [];
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const w = map.get(m[0].toLowerCase());
    if (w) out.push({ ...w, index: m.index, text: m[0] });
  }
  return out;
}

/** Text split into plain and matched segments for highlighting. */
export function segments(text: string, hits: SpamHit[]): { s: string; hit?: SpamHit }[] {
  const out: { s: string; hit?: SpamHit }[] = [];
  let pos = 0;
  for (const h of hits) {
    if (h.index < pos) continue;
    if (h.index > pos) out.push({ s: text.slice(pos, h.index) });
    out.push({ s: h.text, hit: h });
    pos = h.index + h.text.length;
  }
  if (pos < text.length) out.push({ s: text.slice(pos) });
  return out;
}

/** Words in ALL CAPS (3+ letters), excluding common acronyms. */
const ACRONYMS = new Set(["CEO", "CTO", "CFO", "COO", "CMO", "VP", "USA", "UK", "EU", "API", "CRM", "SaaS", "SEO", "B2B", "B2C", "ROI", "KPI", "HR", "IT", "AI", "PDF", "FAQ", "LLC", "INC", "LTD", "GDPR", "SMS", "URL", "HTML", "CSV", "ASAP", "PS", "NYC", "SF", "LA", "AWS", "GCP", "SQL", "OK"]);
export function capsWords(text: string): string[] {
  return (text.match(/\b[A-Z]{3,}\b/g) ?? []).filter((w) => !ACRONYMS.has(w));
}

/** 0-100 spam risk from hits plus formatting signals. */
export function spamScore(text: string, hits: SpamHit[]) {
  const words = Math.max(1, wordCount(text));
  let pts = 0;
  for (const h of hits) pts += CAT_WEIGHT[h.cat];
  const caps = capsWords(text).length;
  const bangs = (text.match(/!/g) ?? []).length;
  const multiBang = (text.match(/[!?]{2,}/g) ?? []).length;
  const dollars = (text.match(/\$\d|\$\$/g) ?? []).length;
  pts += caps * 2 + Math.max(0, bangs - 1) * 1.5 + multiBang * 3 + dollars * 2;
  // Normalise by length: a long email tolerates a few more matches.
  const density = (pts / Math.sqrt(words)) * 10;
  const risk = Math.max(0, Math.min(100, Math.round(density)));
  const byCat: Partial<Record<SpamCat, number>> = {};
  for (const h of hits) byCat[h.cat] = (byCat[h.cat] ?? 0) + 1;
  return { risk, caps, bangs, multiBang, dollars, byCat };
}

export function wordCount(text: string) {
  return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
}

function syllables(word: string) {
  let w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const m = w.match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}

/** Flesch reading ease and Flesch-Kincaid grade. */
export function readability(text: string) {
  const words = text.match(/[A-Za-z][A-Za-z'’-]*/g) ?? [];
  const sentences = Math.max(1, (text.match(/[^.!?\n]+([.!?]+|\n+|$)/g) ?? []).filter((s) => /[A-Za-z]/.test(s)).length);
  const syl = words.reduce((s, w) => s + syllables(w), 0);
  const wc = Math.max(1, words.length);
  const ease = 206.835 - 1.015 * (wc / sentences) - 84.6 * (syl / wc);
  const grade = 0.39 * (wc / sentences) + 11.8 * (syl / wc) - 15.59;
  return { ease: Math.round(ease), grade: Math.max(0, Math.round(grade * 10) / 10), sentences, words: words.length, avgSentence: wc / sentences };
}

// ---- spintax ----------------------------------------------------------------------------------------------
// Supports {a|b|c}, nested groups, empty options ({a|}) and Instantly-style {{RANDOM | a | b}}.
// {{variable}} and {{variable|fallback}} (no RANDOM) are mail-merge variables and stay literal.

export type SpinNode = string | SpinNode[][]; // a group is a list of options, each option a list of nodes

export class SpinError extends Error {
  pos: number;
  constructor(msg: string, pos: number) {
    super(msg);
    this.pos = pos;
  }
}

export function parseSpin(src: string): SpinNode[] {
  let i = 0;
  function seq(stopChars: string): SpinNode[] {
    const out: SpinNode[] = [];
    let buf = "";
    while (i < src.length) {
      const ch = src[i];
      if (src.startsWith("{{", i)) {
        const close = src.indexOf("}}", i + 2);
        const inner = close >= 0 ? src.slice(i + 2, close) : "";
        if (close >= 0 && /^\s*random\s*\|/i.test(inner)) {
          if (buf) out.push(buf), (buf = "");
          i += 2;
          const head = /^\s*random\s*\|/i.exec(src.slice(i))!;
          i += head[0].length;
          out.push(group("}}"));
          continue;
        }
        if (close >= 0 && !inner.includes("{")) {
          buf += src.slice(i, close + 2);
          i = close + 2;
          continue;
        }
      }
      if (ch === "\\" && i + 1 < src.length && "{}|\\".includes(src[i + 1])) {
        buf += src[i + 1];
        i += 2;
        continue;
      }
      if (ch === "{") {
        if (buf) out.push(buf), (buf = "");
        i++;
        out.push(group("}"));
        continue;
      }
      if (stopChars.includes(ch)) break;
      if (ch === "}" && !stopChars) throw new SpinError("unexpected-close", i);
      buf += ch;
      i++;
    }
    if (buf) out.push(buf);
    return out;
  }
  function group(close: string): SpinNode[][] {
    const start = i;
    const opts: SpinNode[][] = [];
    for (;;) {
      const o = seq(close === "}}" ? "|}" : "|}");
      opts.push(close === "}}" ? trimOpt(o) : o);
      if (i >= src.length) throw new SpinError("unclosed", start - 1);
      if (src[i] === "|") {
        i++;
        continue;
      }
      if (close === "}}") {
        if (!src.startsWith("}}", i)) throw new SpinError("unclosed", start - 2);
        i += 2;
      } else i++;
      return opts;
    }
  }
  const out = seq("");
  return out;
}
function trimOpt(o: SpinNode[]): SpinNode[] {
  if (!o.length) return o;
  const r = [...o];
  if (typeof r[0] === "string") r[0] = (r[0] as string).replace(/^\s+/, "");
  const l = r.length - 1;
  if (typeof r[l] === "string") r[l] = (r[l] as string).replace(/\s+$/, "");
  return r;
}

/** Number of distinct outputs (may be Infinity-ish for huge spins; capped at 1e18). */
export function countSpin(nodes: SpinNode[]): number {
  let n = 1;
  for (const x of nodes) {
    if (typeof x === "string") continue;
    let g = 0;
    for (const o of x) g += countSpin(o);
    n *= Math.max(1, g);
    if (n > 1e18) return 1e18;
  }
  return n;
}

export function groupCount(nodes: SpinNode[]): number {
  let n = 0;
  for (const x of nodes) if (typeof x !== "string") n += 1 + x.reduce((s, o) => s + groupCount(o), 0);
  return n;
}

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

/** One random output. Options are weighted by how many outputs they contain, so every output is equally likely. */
export function spinOnce(nodes: SpinNode[], rand: () => number = Math.random): string {
  let s = "";
  for (const x of nodes) {
    if (typeof x === "string") s += x;
    else {
      const weights = x.map((o) => countSpin(o));
      const total = weights.reduce((a, b) => a + b, 0);
      let r = rand() * total;
      let k = 0;
      while (k < x.length - 1 && r >= weights[k]) r -= weights[k++];
      s += spinOnce(x[k], rand);
    }
  }
  return s;
}

/** Every output, up to `limit`. */
export function spinAll(nodes: SpinNode[], limit = 1000): string[] {
  let acc = [""];
  for (const x of nodes) {
    if (typeof x === "string") acc = acc.map((a) => a + x);
    else {
      const opts = x.flatMap((o) => spinAll(o, limit));
      const next: string[] = [];
      outer: for (const a of acc)
        for (const o of opts) {
          next.push(a + o);
          if (next.length >= limit) break outer;
        }
      acc = next;
    }
  }
  return acc;
}

/** Write nodes back as spintax in a given syntax. */
export function writeSpin(nodes: SpinNode[], syntax: "brace" | "instantly"): string {
  return nodes
    .map((x) => {
      if (typeof x === "string") return x.split(/(\{\{[^{}]*\}\})/).map((part, i) => (i % 2 ? part : part.replace(/[{}|\\]/g, "\\$&"))).join("");
      const opts = x.map((o) => writeSpin(o, syntax));
      return syntax === "instantly" ? `{{RANDOM | ${opts.join(" | ")}}}` : `{${opts.join("|")}}`;
    })
    .join("");
}

/** Spin text, returning the input unchanged when it does not parse. */
export function safeSpin(text: string, rand: () => number) {
  try {
    return spinOnce(parseSpin(text), rand);
  } catch {
    return text;
  }
}

// ---- mail-merge variables -----------------------------------------------------------------------------------
// {{first_name}}, {{ first_name | there }}, {{first_name|"there"}}. Matching ignores case, spaces, _ and -.

export const VAR_RE = /\{\{\s*(?!random\s*\|)([^{}|]+?)\s*(?:\|\s*([^{}]*?)\s*)?\}\}/gi;
export const varKey = (s: string) => s.toLowerCase().replace(/[\s_\-.]+/g, "");

export type VarUse = { name: string; key: string; fallback: string | null };

export function findVars(text: string): VarUse[] {
  const out = new Map<string, VarUse>();
  for (const m of text.matchAll(VAR_RE)) {
    const name = m[1].trim();
    const key = varKey(name);
    const fb = m[2] !== undefined ? m[2].replace(/^["']|["']$/g, "") : null;
    const prev = out.get(key);
    if (!prev) out.set(key, { name, key, fallback: fb });
    else if (prev.fallback === null && fb !== null) prev.fallback = fb;
  }
  return [...out.values()];
}

/** Render variables. `get(key)` returns a value or "" / undefined when missing. Records keys left empty with no fallback. */
export function renderVars(text: string, get: (key: string) => string | undefined, missing?: Set<string>) {
  return text.replace(VAR_RE, (_, name: string, fb?: string) => {
    const key = varKey(name);
    const v = get(key);
    if (v !== undefined && v.trim() !== "") return v.trim();
    if (fb !== undefined) return fb.replace(/^["']|["']$/g, "");
    missing?.add(name.trim());
    return "";
  });
}
