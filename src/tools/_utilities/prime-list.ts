// Reads what people type or paste into the prime checker (one number or a list) and checks list entries.
import { factorize, isDeterministic, isPrime, primesBetween } from "./prime";

export const MAX_DIGITS = 60;
export const MAX_LIST = 10_000;

/** `n` is set only for kind "ok". */
export type Entry = { text: string; kind: "ok" | "decimal" | "long" | "bad"; n: bigint | null };
/** How to read text such as "101,103,107", which can be one number or three. */
export type Reading = "one" | "many";
export type Parsed = {
  items: Entry[];
  /** The first piece of text that can be read both ways, and how it was read. */
  unclear: { text: string; as: Reading } | null;
  /** There were more than MAX_LIST entries. */
  cut: boolean;
};

// Code points of the digit zero in the scripts of the site's languages: Arabic, Urdu, Devanagari, Tamil, Telugu,
// Kannada and full-width.
const ZEROS = [0x660, 0x6f0, 0x966, 0xbe6, 0xc66, 0xce6, 0xff10];
const SAME: Record<number, string> = {
  0x60c: ",", // Arabic comma
  0x66c: ",", // Arabic thousands separator
  0xff0c: ",",
  0x3001: ",",
  0x66b: ".", // Arabic decimal separator
  0xff0e: ".",
  0x61b: ";",
  0xff1b: ";",
  0x2212: "-", // minus sign
  0x2013: "-",
  0xff0d: "-",
  0x2019: "'",
};

/** ASCII digits and separators, without invisible direction marks. */
function plain(s: string) {
  return s.replace(/[^ -~\s]/gu, (ch) => {
    const c = ch.codePointAt(0)!;
    const zero = ZEROS.find((z) => c >= z && c < z + 10);
    if (zero !== undefined) return String(c - zero);
    if (c === 0x200b || c === 0x200e || c === 0x200f || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069)) return "";
    return SAME[c] ?? ch;
  });
}

function classify(text: string): Entry {
  let x = text.replace(/[\s,_']/g, "").replace(/\.$/, "");
  if (/^[+-]?[1-9]\d{0,2}(\.\d{3}){2,}$/.test(x)) x = x.replace(/\./g, ""); // 1.000.003
  if (/^[+-]?\d+$/.test(x)) {
    if (x.replace(/^[+-]?0*/, "").length > MAX_DIGITS) return { text, kind: "long", n: null };
    return { text, kind: "ok", n: BigInt(x.replace("+", "")) };
  }
  return { text, kind: /^[+-]?\d*\.\d+$/.test(x) ? "decimal" : "bad", n: null };
}

/**
 * Is this text one number with grouped digits? "sure" when a later group starts with 0 (nobody lists 000 or 003),
 * otherwise the likelier reading of the two, or null when it is not grouped at all.
 */
function grouping(s: string, sep: "," | " "): "sure" | Reading | null {
  const parts = s.replace(/^[+-]/, "").split(sep);
  if (parts.length < 2 || !/^[1-9]\d{0,2}$/.test(parts[0])) return null;
  const rest = parts.slice(1);
  const thousands = rest.every((p) => /^\d{3}$/.test(p));
  // 12,34,567 as written in India and Pakistan.
  const lakh = sep === "," && parts[0].length < 3 && /^\d{3}$/.test(parts[parts.length - 1]) && rest.slice(0, -1).every((p) => /^\d\d$/.test(p));
  if (!thousands && !lakh) return null;
  if (rest.some((p) => p[0] === "0")) return "sure";
  if (!thousands) return "many";
  return sep === "," || parts[0].length < 3 ? "one" : "many";
}

export function parseNumbers(input: string, prefer: Reading | null = null): Parsed {
  const items: Entry[] = [];
  let unclear: Parsed["unclear"] = null;
  const isOne = (s: string, sep: "," | " ") => {
    const g = grouping(s, sep);
    if (!g || g === "sure") return g === "sure";
    const as = prefer ?? g;
    unclear ??= { text: s, as };
    return as === "one";
  };
  const word = (w: string) => {
    w = w.replace(/^,+|,+$/g, "");
    if (!w) return;
    if (!w.includes(",") || isOne(w, ",") || /^[+-]?\d{1,3}(,\d{3})+\.\d+$/.test(w)) items.push(classify(w));
    else for (const p of w.split(",")) if (p) items.push(classify(p));
  };
  const text = plain(input).replace(/[[\](){}"]/g, " ");
  // New lines, tabs, semicolons, bars and a comma next to a space always separate numbers.
  for (const raw of text.split(/[\n\r\t;|]+|,\s+|\s+,/)) {
    const chunk = raw.trim();
    if (!chunk) continue;
    if (/\s/.test(chunk)) {
      const spaced = chunk.replace(/\s/g, " ");
      if (isOne(spaced, " ")) items.push(classify(spaced));
      else chunk.split(/\s+/).forEach(word);
    } else word(chunk);
    if (items.length > MAX_LIST) break;
  }
  // Plain words are one wrong input, not a list.
  if (items.length > 1 && items.every((x) => x.kind === "bad")) return { items: [{ text: input.trim(), kind: "bad", n: null }], unclear: null, cut: false };
  return { items: items.slice(0, MAX_LIST), unclear, cut: items.length > MAX_LIST };
}

let trial: number[] | null = null;

/**
 * Smallest prime factor of a composite number. Always found up to 10^12; above that small factors are tried first,
 * then a search limited to `budgetMs`. null = not found.
 */
export function smallestFactor(n: bigint, budgetMs: number): bigint | null {
  trial ??= primesBetween(2, 1_000_000);
  if (n <= 1_000_000_000_000n) {
    const x = Number(n);
    for (const p of trial) {
      if (p * p > x) break;
      if (x % p === 0) return BigInt(p);
    }
    return null;
  }
  for (const p of trial) {
    if (p > 100_000) break;
    if (n % BigInt(p) === 0n) return BigInt(p);
  }
  if (budgetMs <= 0) return null;
  const { f, rest } = factorize(n, budgetMs);
  return rest || !f.length ? null : f[0][0];
}

export type Checked = Entry & { status: "prime" | "probable" | "no" | "skip"; factor: bigint | null };

export function checkEntry(e: Entry, budgetMs: number): Checked {
  if (e.n === null) return { ...e, status: "skip", factor: null };
  if (isPrime(e.n)) return { ...e, status: isDeterministic(e.n) ? "prime" : "probable", factor: null };
  return { ...e, status: "no", factor: e.n > 1n ? smallestFactor(e.n, budgetMs) : null };
}
