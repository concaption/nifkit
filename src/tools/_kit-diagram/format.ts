// Numbers for diagrams: lenient parsing of pasted spreadsheet values, display formats, and "nice" axis ticks.
// Pure (no DOM), so it runs under node --test.

/** Parse a cell the way a person typed it: "1,234.5", "$12", "45%", "1.234,5", "(30)", "-", "". Null when not a number. */
export function parseNum(raw: string | number | null | undefined): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  // Only currency signs or a 3-letter currency code may lead ("$12", "USD 12"); "S1" or "Q3" stay text.
  s = s.replace(/^(?:[A-Z]{3}\s+|[-+]?[$\u20ac\u00a3\u00a5\u20b9\u20a9\u20bd\u00a2\u20ba\u20ab\u20b4\u20a6])/, (m) => (m.startsWith("-") ? "-" : ""));
  s = s.replace(/[\s\u00a0\u202f']/g, "").replace(/[^\d.,eE+\-]+$/, "");
  if (/^[+-]?\d+(\.\d+)?[eE][+-]?\d+$/.test(s)) return (neg ? -1 : 1) * Number(s);
  const comma = s.lastIndexOf(",");
  const dot = s.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) {
    // The later separator is the decimal one.
    s = comma > dot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (comma >= 0) {
    // "1,234" or "1,234,567" is thousands; "3,5" is a decimal comma.
    s = /^[+-]?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (dot >= 0 && /^[+-]?\d{1,3}(\.\d{3}){2,}$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

/** True when most non-empty cells parse as numbers. */
export function isNumericColumn(cells: readonly string[]): boolean {
  let n = 0,
    ok = 0;
  for (const c of cells) {
    if (!c || !c.trim()) continue;
    n++;
    if (parseNum(c) != null) ok++;
  }
  return n > 0 && ok / n >= 0.8;
}

export type NumStyle = "auto" | "plain" | "thousands" | "compact" | "percent";
export type Separators = "en" | "de" | "fr" | "none";
export type NumFormat = { style: NumStyle; decimals: number | null; prefix: string; suffix: string; sep: Separators };
export const DEFAULT_FORMAT: NumFormat = { style: "auto", decimals: null, prefix: "", suffix: "", sep: "en" };

const SEP: Record<Separators, [string, string]> = { en: [",", "."], de: [".", ","], fr: ["\u202f", ","], none: ["", "."] };

function group(intPart: string, sep: string) {
  return sep ? intPart.replace(/\B(?=(\d{3})+(?!\d))/g, sep) : intPart;
}

/** Plain decimal with fixed or automatic decimals and the chosen separators. */
function fixed(v: number, decimals: number | null, sep: Separators, grouping: boolean) {
  const abs = Math.abs(v);
  const d = decimals ?? (abs === 0 ? 0 : abs >= 100 ? 0 : abs >= 10 ? 1 : abs >= 1 ? 2 : Math.min(6, 2 - Math.floor(Math.log10(abs))));
  let s = abs.toFixed(d);
  if (decimals == null && s.includes(".")) s = s.replace(/\.?0+$/, "");
  const [i, f] = s.split(".");
  const [g, dec] = SEP[sep];
  const out = (grouping ? group(i, g) : i) + (f ? dec + f : "");
  return (v < 0 && Number(s) !== 0 ? "-" : "") + out;
}

/** Format a value for labels, ticks and tooltips. */
export function formatNum(v: number, f: NumFormat = DEFAULT_FORMAT): string {
  if (!Number.isFinite(v)) return "";
  let body: string;
  switch (f.style) {
    case "plain":
      body = fixed(v, f.decimals, f.sep, false);
      break;
    case "percent":
      body = fixed(v * 100, f.decimals ?? (Math.abs(v * 100) < 10 ? 1 : 0), f.sep, true) + "%";
      break;
    case "compact": {
      const a = Math.abs(v);
      const [div, unit] = a >= 1e12 ? [1e12, "T"] : a >= 1e9 ? [1e9, "B"] : a >= 1e6 ? [1e6, "M"] : a >= 1e3 ? [1e3, "K"] : [1, ""];
      body = fixed(v / div, f.decimals ?? (unit && Math.abs(v / div) < 10 ? 1 : 0), f.sep, true) + unit;
      if (f.decimals == null) body = body.replace(/([.,])0(?=[KMBT]?$)/, "");
      break;
    }
    case "thousands":
    case "auto":
    default:
      body = fixed(v, f.decimals, f.sep, true);
  }
  if (body.startsWith("-")) return "-" + f.prefix + body.slice(1) + f.suffix;
  return f.prefix + body + f.suffix;
}

/** About `count` evenly spaced round ticks that cover [min, max]. */
export function niceTicks(min: number, max: number, count = 5): { ticks: number[]; min: number; max: number; step: number } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { ticks: [0, 1], min: 0, max: 1, step: 1 };
  if (min === max) {
    const d = min === 0 ? 1 : Math.abs(min) * 0.5;
    min -= d;
    max += d;
  }
  if (min > max) [min, max] = [max, min];
  const raw = (max - min) / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const r = raw / mag;
  const step = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag;
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.ceil(max / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let x = lo; x <= hi + step * 1e-6; x += step) ticks.push(Number(x.toPrecision(12)));
  return { ticks, min: lo, max: hi, step };
}

/** Escape text for SVG/XML content and attributes. */
export function esc(s: string | number): string {
  return String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

/** Rough text width in px without a DOM (average glyph widths of a sans UI font). */
export function textWidth(s: string, size: number, bold = false): number {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c > 0x2e80) w += 1;
    else if ("il.,:;|!'`ijlf".includes(ch)) w += 0.28;
    else if ("mwMW@".includes(ch)) w += 0.86;
    else if (ch === " ") w += 0.28;
    else if (/[A-Z0-9#%&]/.test(ch)) w += 0.64;
    else w += 0.53;
  }
  return w * size * (bold ? 1.06 : 1);
}

/** Greedy word wrap to `max` px; at most `lines` lines, the last one ending in an ellipsis when cut. */
export function wrapText(s: string, size: number, max: number, lines = 2, bold = false): string[] {
  const words = s.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? cur + " " + w : w;
    if (textWidth(next, size, bold) <= max || !cur) cur = next;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  if (out.length > lines) {
    const kept = out.slice(0, lines);
    kept[lines - 1] = truncate(kept[lines - 1] + " " + out.slice(lines).join(" "), size, max, bold);
    return kept;
  }
  return out.map((l) => truncate(l, size, max, bold));
}

/** Cut a single line to `max` px with an ellipsis. */
export function truncate(s: string, size: number, max: number, bold = false): string {
  if (textWidth(s, size, bold) <= max) return s;
  let lo = 0,
    hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (textWidth(s.slice(0, mid) + "\u2026", size, bold) <= max) lo = mid;
    else hi = mid - 1;
  }
  return s.slice(0, Math.max(0, lo)).trimEnd() + "\u2026";
}
