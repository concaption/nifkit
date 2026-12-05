// Value and header transforms used by the CSV cleaner and studio.
import { toNumber } from "./csv";

export type HeaderCase = "keep" | "snake" | "camel" | "kebab" | "title" | "lower" | "upper";

function words(s: string) {
  return s
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

export function headerCase(s: string, mode: HeaderCase) {
  if (mode === "keep") return s;
  const w = words(s);
  if (!w.length) return s;
  switch (mode) {
    case "snake":
      return w.map((x) => x.toLowerCase()).join("_");
    case "kebab":
      return w.map((x) => x.toLowerCase()).join("-");
    case "camel":
      return w.map((x, i) => (i ? x[0].toUpperCase() + x.slice(1).toLowerCase() : x.toLowerCase())).join("");
    case "title":
      return w.map((x) => x[0].toUpperCase() + x.slice(1).toLowerCase()).join(" ");
    case "lower":
      return s.toLowerCase();
    case "upper":
      return s.toUpperCase();
  }
}

export type ValueOp = "none" | "lower" | "upper" | "title" | "sentence" | "number" | "integer" | "date" | "digits" | "bool" | "email";

export function titleCase(s: string) {
  return s.toLowerCase().replace(/(^|[\s\-'(/])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** Best-effort date to ISO (YYYY-MM-DD, keeps time if present). Returns the input if it cannot be read. */
export function toIsoDate(s: string, order: "dmy" | "mdy") {
  const v = s.trim();
  if (!v) return v;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(v);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}${m[4] ? `T${pad(+m[4])}:${m[5]}${m[6] ? `:${m[6]}` : ""}` : ""}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(v);
  if (m) {
    let [a, b] = [+m[1], +m[2]];
    if (order === "mdy") [a, b] = [b, a];
    if (a > 12 && b <= 12) {
      // a is the day
    } else if (b > 12 && a <= 12) [a, b] = [b, a];
    let y = +m[3];
    if (m[3].length === 2) y += y < 70 ? 2000 : 1900;
    if (b < 1 || b > 12 || a < 1 || a > 31) return v;
    return `${y}-${pad(b)}-${pad(a)}${m[4] ? `T${pad(+m[4])}:${m[5]}${m[6] ? `:${m[6]}` : ""}` : ""}`;
  }
  if (/[a-z]/i.test(v)) {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return v;
}

export function applyValueOp(v: string, op: ValueOp, dateOrder: "dmy" | "mdy" = "dmy"): string {
  switch (op) {
    case "none":
      return v;
    case "lower":
      return v.toLowerCase();
    case "upper":
      return v.toUpperCase();
    case "title":
      return titleCase(v);
    case "sentence": {
      const l = v.toLowerCase();
      return l.replace(/\p{L}/u, (ch) => ch.toUpperCase());
    }
    case "number": {
      let s = v.trim();
      // European style 1.234,56
      if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^-?\d+,\d+$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
      const n = toNumber(s);
      return n === null ? v : String(n);
    }
    case "integer": {
      const n = toNumber(v);
      return n === null ? v : String(Math.round(n));
    }
    case "date":
      return toIsoDate(v, dateOrder);
    case "digits":
      return v.replace(/[^\d+]/g, "");
    case "bool": {
      const l = v.trim().toLowerCase();
      if (["true", "yes", "y", "1", "on"].includes(l)) return "true";
      if (["false", "no", "n", "0", "off"].includes(l)) return "false";
      return v;
    }
    case "email":
      return v.trim().toLowerCase();
  }
}

export const VALUE_OPS: ValueOp[] = ["none", "lower", "upper", "title", "sentence", "number", "integer", "date", "digits", "bool", "email"];
export const HEADER_CASES: HeaderCase[] = ["keep", "snake", "camel", "kebab", "title", "lower", "upper"];
