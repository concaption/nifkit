// Number parsing and formatting for the converters-2 and math-2 packs.

/** Parse a user-typed number. Accepts "1,234.5", "1 234,5", "1.234,5", "1e6", "-3". NaN if empty or invalid. */
export function parseNum(raw: string | null | undefined): number {
  if (raw == null) return NaN;
  let s = String(raw).trim().replace(/[\s_']/g, "").replace(/−/g, "-");
  if (!s) return NaN;
  const lastDot = s.lastIndexOf("."),
    lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    const parts = s.split(",");
    s = parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0] !== "0" && parts[0] !== "-0") ? parts.join("") : parts.join(".");
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return NaN;
  return Number(s);
}

export const ok = (...xs: number[]) => xs.every((x) => Number.isFinite(x));

/** Precision setting: "auto" = 10 significant digits, "sci" = scientific, a number = fixed decimals. */
export type Precision = "auto" | "sci" | number;

export function parsePrecision(s: string): Precision {
  if (s === "auto" || s === "sci") return s;
  const n = Number(s);
  return Number.isFinite(n) ? n : "auto";
}

/** Locale display of a number at the chosen precision. */
export function show(x: number, p: Precision = "auto"): string {
  if (Number.isNaN(x)) return "-";
  if (!Number.isFinite(x)) return x > 0 ? "∞" : "-∞";
  if (p === "sci") return x.toExponential(6).replace(/\.?0+e/, "e");
  if (p === "auto") {
    if (x !== 0 && (Math.abs(x) >= 1e15 || Math.abs(x) < 1e-9)) return x.toExponential(9).replace(/\.?0+e/, "e");
    return Number(x.toPrecision(10)).toLocaleString(undefined, { maximumFractionDigits: 12 });
  }
  if (x !== 0 && Math.abs(x) >= 1e21) return x.toExponential(Math.min(p, 20));
  // Values that would round to 0 at this many decimals are shown in scientific form instead of "0".
  if (x !== 0 && Math.abs(x) < 0.5 * 10 ** -p) return x.toExponential(Math.max(p, 2));
  return x.toLocaleString(undefined, { minimumFractionDigits: p, maximumFractionDigits: p });
}

/** Plain machine string at the chosen precision (no grouping), for copying. */
export function plainP(x: number, p: Precision = "auto"): string {
  if (!Number.isFinite(x)) return "";
  if (p === "sci") return x.toExponential(6).replace(/\.?0+e/, "e");
  if (p === "auto") return String(Number(x.toPrecision(12)));
  if (x !== 0 && Math.abs(x) < 0.5 * 10 ** -p) return x.toExponential(Math.max(p, 2));
  return x.toFixed(Math.min(p, 20));
}

/** Short display: up to `max` decimals, trailing zeros dropped. */
export function nf(x: number, max = 6): string {
  if (Number.isNaN(x)) return "-";
  if (!Number.isFinite(x)) return x > 0 ? "∞" : "-∞";
  if (Math.abs(x) >= 1e21 || (x !== 0 && Math.abs(x) < 10 ** -max)) return x.toExponential(Math.min(max, 6)).replace(/\.?0+e/, "e");
  return x.toLocaleString(undefined, { maximumFractionDigits: max });
}

/** Like nf but without grouping (for formulas and copying). */
export function pf(x: number, max = 6): string {
  if (!Number.isFinite(x)) return String(x);
  if (Math.abs(x) >= 1e21 || (x !== 0 && Math.abs(x) < 10 ** -max)) return x.toExponential(Math.min(max, 6)).replace(/\.?0+e/, "e");
  return String(Number(x.toFixed(max)));
}

export function toCsv(rows: (string | number)[][]): string {
  return rows.map((r) => r.map((v) => (typeof v === "string" && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : String(v))).join(",")).join("\n");
}

export const PRECISION_VALUES = ["auto", "0", "1", "2", "3", "4", "5", "6", "8", "10", "sci"];

export function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function safeSet(key: string, v: string | null) {
  try {
    if (v == null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch {
    /* storage blocked */
  }
}
