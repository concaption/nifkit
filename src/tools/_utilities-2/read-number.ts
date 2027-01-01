// Reads what people type into number-to-words: digits ("1,234,567.8") or an English number in words ("one million two
// hundred thirty-four thousand ... point eight", "1.5 million", "nineteen eighty-four", "twenty-first"). Whole part and
// decimals stay strings / BigInt, so nothing is rounded. Strict on purpose: a word that does not fit is named, never guessed.
import { MAX_DIGITS, ONES, SCALES, TENS, digitsWords, intWords, ordinal } from "./words";

export type NumberParts = { int: string; frac: string; neg: boolean };
export type Reading =
  | { kind: "empty" }
  | ({ kind: "digits" | "words" } & NumberParts)
  /** `word` is the part that could not be read; "" when the input is not a number at all. */
  | { kind: "bad"; word: string }
  | { kind: "big" };

const DIGIT = new Map<string, number>([...ONES.slice(0, 10).map((w, i) => [w, i] as [string, number]), ["oh", 0], ["o", 0], ["nought", 0], ["naught", 0], ["nil", 0]]);
const SMALL = new Map<string, number>([...ONES.map((w, i) => [w, i] as [string, number]), ...TENS.map((w, i) => [w, i * 10] as [string, number]).slice(2), ["fourty", 40]]);
// Powers of ten: "hundred" is handled on its own.
const SCALE = new Map<string, number>([...SCALES.map((w, i) => [w, i * 3] as [string, number]).slice(1), ["lakh", 5], ["lac", 5], ["crore", 7]]);
for (const [w, zeros] of [...SCALE]) SCALE.set(`${w}s`, zeros);
const ORDINALS = new Map<string, string>([...ONES.slice(1), ...TENS.slice(2), "hundred", ...SCALES.slice(1), "lakh", "crore"].map((w) => [ordinal(w), w]));
const POINT = new Set(["point", "dot", "decimal"]);

// More digits than any answer can have; stops absurd input ("million" a thousand times) early.
const STOP = 200;
const QUOTES = /["'`\u2018-\u201f\u00ab\u00bb]/g;

const strip = (s: string) => s.replace(/^0+(?=\d)/, "");
const bad = (word: string): Reading => ({ kind: "bad", word });

function finish(kind: "digits" | "words", int: string, frac: string, neg: boolean): Reading {
  const whole = strip(int || "0");
  if (whole.length > MAX_DIGITS) return { kind: "big" };
  return { kind, int: whole, frac, neg: neg && /[1-9]/.test(whole + frac) };
}

export function readNumber(raw: string): Reading {
  const text = raw.replace(QUOTES, "").trim();
  if (!text) return raw.trim() ? bad("") : { kind: "empty" };
  if (/\p{L}/u.test(text)) return readWords(text.toLowerCase());
  const m = text.replace(/[,\s_]/g, "").match(/^([+\-\u2212])?(\d*)(?:\.(\d*))?$/);
  if (!m || (!m[2] && !m[3])) return bad("");
  return finish("digits", m[2], m[3] ?? "", !!m[1] && m[1] !== "+");
}

/** "1,234.5" -> ["1234", "5"], "20" -> ["20", undefined]; null when it is not a plainly written number. */
function numeral(w: string): [string, string | undefined] | null {
  if (!/^(\d*|\d{1,3}(,\d{2,3})*,\d{3})(\.\d+)?$/.test(w) || !/\d/.test(w)) return null;
  const [ip, fp] = w.replace(/,/g, "").split(".");
  return [ip, fp];
}

function readWords(text: string): Reading {
  let neg = /^[-\u2212\u2013]/.test(text);
  let tokens = text
    .replace(/^[-+\u2212\u2013]\s*/, "")
    // Hyphens beside a letter join words; commas split words but stay inside "1,234".
    .replace(/(\p{L})[-\u2010-\u2015]+/gu, "$1 ")
    .replace(/[-\u2010-\u2015]+(\p{L})/gu, " $1")
    .replace(/,(?!\d)/g, " ")
    .replace(/([^\d]),/g, "$1 ")
    .split(/\s+/)
    .map((w) => w.replace(/[.;:!?]+$/, ""))
    .filter(Boolean);
  if (!tokens.length) return bad("");
  const first = tokens[0];
  if (!neg && (first === "minus" || first === "negative")) {
    neg = true;
    tokens = tokens.slice(1);
  }

  // Digit by digit: "nine one one", "one two point five".
  const dot = tokens.findIndex((w) => POINT.has(w));
  const head = dot < 0 ? tokens : tokens.slice(0, dot);
  if (head.length > 1 && head.every((w) => DIGIT.has(w))) tokens = [head.map((w) => DIGIT.get(w)).join(""), ...tokens.slice(head.length)];

  let total = 0n; // finished groups: "one million two hundred thousand"
  let terms = 0; // how many of them
  let group = 0n; // the group being read: "two hundred thirty"
  let limit: bigint | null = null; // the last scale word; what follows must stay below it
  let frac = "";
  let inFrac = false, year = false, seen = false;
  let last: "start" | "zero" | "unit" | "teen" | "tens" | "hundred" | "numeral" | "scale" | "point" | "digit" | "fixed" | "done" = "start";

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    let w = tok;
    let ord = false;
    if (i === tokens.length - 1) {
      w = ORDINALS.get(tok) ?? tok.replace(/^(\d[\d,]*)(st|nd|rd|th)$/, "$1");
      ord = w !== tok;
    }
    if (w === "and") continue;
    if (last === "done") return bad(tok);
    if (POINT.has(w)) {
      if (inFrac) return bad(tok);
      inFrac = true;
      last = "point";
      continue;
    }
    const zeros = w === "hundred" ? 2 : SCALE.get(w);

    if (inFrac) {
      if (ord) return bad(tok);
      if (zeros !== undefined) {
        // "1.5 million", "one point two million": move the decimal point, exactly.
        if (limit !== null || !frac) return bad(tok);
        const f = frac.padEnd(zeros, "0");
        total = BigInt(group.toString() + f.slice(0, zeros));
        group = 0n;
        frac = f.slice(zeros).replace(/0+$/, "");
        last = "done";
        continue;
      }
      if (last === "fixed") return bad(tok);
      if (DIGIT.has(w)) frac += DIGIT.get(w);
      else if (/^\d+$/.test(w)) frac += w;
      else return bad(tok);
      last = "digit";
      continue;
    }

    const num = numeral(w);
    if (num) {
      if (last !== "start" && last !== "scale") return bad(tok);
      if (num[0].length > STOP) return { kind: "big" };
      group = BigInt(num[0] || "0");
      if (limit !== null && (num[1] !== undefined || group >= limit)) return bad(tok);
      last = "numeral";
      if (num[1] !== undefined) {
        frac = num[1];
        inFrac = true;
        last = "fixed";
      }
    } else if (w === "a" || w === "an") {
      // Only "a hundred", "a million".
      const next = tokens[i + 1];
      const base = next === undefined ? "" : (ORDINALS.get(next) ?? next);
      if (last !== "start" && last !== "scale") return bad(tok);
      if (base !== "hundred" && !SCALE.has(base)) return bad(next ?? tok);
      group = 1n;
      last = "unit";
    } else if (DIGIT.get(w) === 0) {
      if (last !== "start") return bad(tok);
      last = "zero";
    } else if (SMALL.has(w)) {
      const v = SMALL.get(w)!;
      const open = last === "start" || last === "scale" || last === "hundred";
      if (v < 10 ? open || last === "tens" : open) group += BigInt(v);
      else if (v >= 10 && limit === null && !year && ((last === "teen" && group > 10n) || (last === "tens" && group === 20n))) {
        // Years: "nineteen eighty-four", "twenty ten".
        group = group * 100n + BigInt(v);
        year = true;
      } else return bad(tok);
      last = v < 10 ? "unit" : v < 20 ? "teen" : "tens";
    } else if (w === "hundred") {
      if (last === "start") group = 1n;
      else if (year || last === "zero" || last === "hundred" || last === "scale" || group > 99n) return bad(tok);
      group *= 100n;
      if (limit !== null && group >= limit) return bad(tok);
      last = "hundred";
    } else if (zeros !== undefined) {
      const s = 10n ** BigInt(zeros);
      if (year || last === "zero") return bad(tok);
      if (last === "scale") {
        // "five thousand million", "one lakh crore".
        if (terms !== 1 || s < limit!) return bad(tok);
        total *= s;
      } else {
        const term = (last === "start" ? 1n : group) * s;
        if (limit !== null && term >= limit) return bad(tok);
        total += term;
        terms++;
      }
      if (total.toString().length > STOP) return { kind: "big" };
      group = 0n;
      limit = s;
      last = "scale";
    } else return bad(tok);
    seen = true;
  }
  // Nothing but "minus", "and" or "point".
  if (!seen && !frac && last !== "done") return bad(first);
  return finish("words", (total + group).toString(), frac, neg);
}

/** 1234567.8 -> "one million two hundred thirty-four thousand five hundred sixty-seven point eight". */
export function spell({ int, frac, neg }: NumberParts, and = false): string {
  return `${neg ? "minus " : ""}${intWords(BigInt(int), and)}${frac ? ` point ${digitsWords(frac)}` : ""}`;
}

/** Digits with `sep` between thousands: "-1,234,567.8". */
export function digits({ int, frac, neg }: NumberParts, sep = ","): string {
  return `${neg ? "-" : ""}${int.replace(/\B(?=(\d{3})+$)/g, sep)}${frac ? `.${frac}` : ""}`;
}

/** Money: the decimals rounded half up to whole cents, worked out on the digits. */
export function toCents({ int, frac }: NumberParts): { whole: bigint; cents: number } {
  const d = frac.padEnd(3, "0");
  const cents = Number(d.slice(0, 2)) + (d[2] >= "5" ? 1 : 0);
  return { whole: BigInt(int) + (cents === 100 ? 1n : 0n), cents: cents % 100 };
}
