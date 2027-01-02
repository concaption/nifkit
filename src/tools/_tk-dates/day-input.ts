// Reads the one box of "days from today": a whole number ("90", "-17") or a date ("2027-03-01", "1/3/2027"), and says
// which it was. Days are epoch days of the local calendar date (see calc.ts), so clock changes never move a result.
import { epochDay, fromEpochDay, monthDays } from "./calc";

export const MAX_COUNT = 1_000_000;

export type DayInput =
  | { kind: "empty" }
  /** `n` is never negative; `neg` is true for a typed minus (also for "-0"). */
  | { kind: "days"; n: number; neg: boolean }
  | { kind: "date"; day: number }
  /** text: not a number or date; number: not whole or too large; date: no such day (30 February). */
  | { kind: "bad"; why: "text" | "number" | "date" };

/** The calendar day a moment falls on, in the visitor's own time zone. */
export const localDay = (d: Date) => epochDay(d.getFullYear(), d.getMonth() + 1, d.getDate());

export function isoDay(z: number) {
  const { y, m, d } = fromEpochDay(z);
  return `${y < 0 ? "-" : ""}${String(Math.abs(y)).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Whether a language writes the day before the month (1/3/2027 is 1 March). */
export function dayFirst(locale: string) {
  try {
    const types = new Intl.DateTimeFormat(locale, { year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(0)).map((p) => p.type);
    return types.indexOf("day") < types.indexOf("month");
  } catch {
    return false;
  }
}

// Zero of each digit set the site's languages use: Arabic, Persian/Urdu, Devanagari, Bengali, Tamil, Telugu, Kannada.
const ZEROS = [0x660, 0x6f0, 0x966, 0x9e6, 0xbe6, 0xc66, 0xce6];

/** Full-width and local digits to 0-9, every kind of minus to "-", invisible direction marks removed. */
function clean(raw: string) {
  return raw
    .normalize("NFKC")
    .replace(/[\u200e\u200f\u061c\u2066-\u2069]/g, "")
    .replace(/[\u2010-\u2015\u2212\u30fc]/g, "-")
    .replace(/\p{Nd}/gu, (ch) => {
      const cp = ch.codePointAt(0)!;
      const zero = ZEROS.find((z) => cp >= z && cp <= z + 9);
      return zero === undefined ? ch : String(cp - zero);
    })
    .trim();
}

export const isNegative = (raw: string) => clean(raw).startsWith("-");

/** The same text with or without a leading minus. */
export const withSign = (raw: string, neg: boolean) => (neg ? "-" : "") + clean(raw).replace(/^[+-]\s*/, "");

const validDate = (y: number, m: number, d: number) => y >= 1 && m >= 1 && m <= 12 && d >= 1 && d <= monthDays(y, m);
const toDate = (y: number, m: number, d: number): DayInput => (validDate(y, m, d) ? { kind: "date", day: epochDay(y, m, d) } : { kind: "bad", why: "date" });

/** `dmy`: read 1/3/2027 as 1 March. A first or second part over 12 can only be the day, whatever the order. */
export function readDayInput(raw: string, dmy: boolean): DayInput {
  const s = clean(raw);
  if (s === "" || s === "-" || s === "+") return { kind: "empty" };

  const ymd = /^(\d{4})\s*[-/.年년]\s*(\d{1,2})\s*[-/.月월]\s*(\d{1,2})\s*[.日일]?$/.exec(s);
  if (ymd) return toDate(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));

  const yearLast = /^(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4})$/.exec(s);
  if (yearLast) {
    const [a, b, y] = yearLast.slice(1).map(Number);
    const dayIsFirst = a > 12 ? true : b > 12 ? false : dmy;
    return dayIsFirst ? toDate(y, b, a) : toDate(y, a, b);
  }

  // 20270301: over the largest count allowed, so it can only be a date.
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (compact && validDate(Number(compact[1]), Number(compact[2]), Number(compact[3]))) return toDate(Number(compact[1]), Number(compact[2]), Number(compact[3]));

  const num = /^([+-]?)\s*([\d.,' ]*\d[\d.,' ]*)$/.exec(s);
  if (!num) return { kind: "bad", why: "text" };
  // Plain, grouped by thousands (1,000 or 1.000 or 1 000), or grouped the Indian way (1,00,000).
  const whole = /^\d+$/.test(num[2]) || /^\d{1,3}(?:[.,' ]\d{3})+$/.test(num[2]) || /^\d{1,2}(?:,\d{2})*,\d{3}$/.test(num[2]);
  const n = whole ? Number(num[2].replace(/\D/g, "")) : NaN;
  if (!(n <= MAX_COUNT)) return { kind: "bad", why: "number" };
  return { kind: "days", n, neg: num[1] === "-" };
}
