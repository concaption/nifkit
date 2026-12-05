// Number parsing and formatting shared by the business pack (copied from the utilities pack).

/** Parse a user-typed number. Accepts "1,234.5", "1 234,5", "1.234,5", "1e6", "-3". NaN if empty or invalid. */
export function parseNum(raw: string | null | undefined): number {
  if (raw == null) return NaN;
  let s = String(raw).trim().replace(/[\s_  ']/g, "");
  if (!s) return NaN;
  const lastDot = s.lastIndexOf("."),
    lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    // Whichever comes last is the decimal mark.
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    const parts = s.split(",");
    // "1,234" or "1,234,567" are thousands; "1,5" is a decimal.
    s = parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0] !== "0" && parts[0] !== "-0") ? parts.join("") : parts.join(".");
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return NaN;
  return Number(s);
}

export const ok = (...xs: number[]) => xs.every((x) => Number.isFinite(x));

/** Locale number with up to `max` decimals. "-" for non-finite. */
export function nf(x: number, max = 6, min = 0): string {
  if (!Number.isFinite(x)) return "-";
  if (Math.abs(x) >= 1e21 || (x !== 0 && Math.abs(x) < 1e-6 && max <= 6)) return x.toExponential(6).replace(/\.?0+e/, "e");
  return x.toLocaleString(undefined, { maximumFractionDigits: max, minimumFractionDigits: Math.min(min, max) });
}

/** Money-style: always 2 decimals. */
export const money = (x: number) => nf(x, 2, 2);

/** Precise display for conversions: 10 significant digits, locale grouping. */
export function sig(x: number, digits = 10): string {
  if (!Number.isFinite(x)) return "-";
  if (x !== 0 && (Math.abs(x) >= 1e15 || Math.abs(x) < 1e-9)) return x.toExponential(digits - 1).replace(/\.?0+e/, "e");
  return Number(x.toPrecision(digits)).toLocaleString(undefined, { maximumFractionDigits: 12 });
}

/** Plain machine string (for copying into other apps): no grouping. */
export function plain(x: number, digits = 12): string {
  if (!Number.isFinite(x)) return "";
  return String(Number(x.toPrecision(digits)));
}

export function toCsv(rows: (string | number)[][]): string {
  return rows.map((r) => r.map((v) => (typeof v === "string" && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : String(v))).join(",")).join("\n");
}

/** Percent with up to `max` decimals. */
export const pct = (x: number, max = 2) => (Number.isFinite(x) ? `${nf(x, max)}%` : "-");
