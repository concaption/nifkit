// Formatting for the faith and calendar tools: page language, clock times in a zone, localized numbers
// and dates, durations, CSV and printing. Pure functions (DOM only in printHtml / pageLang).
//
//   clock(ms, "Asia/Kolkata", "auto", lang)   // "6:41 AM" / "06:41"; "--:--" for NaN
//   dateLabel(day, lang, "full")              // Gregorian day number in the page language
//   duration(ms, t.hm)                        // "10 h 32 min" from a "{h} h {m} min" template
//   toCsv(rows)                               // RFC 4180 text with a BOM for Excel
import { pageIntlLocale } from "@/lib/i18n";

/** The page language for Intl and data lookups (Saraiki -> Urdu, see intlLocale). */
export const pageLang = () => pageIntlLocale();

const cache = new Map<string, Intl.DateTimeFormat>();
export function dtf(lang: string, o: Intl.DateTimeFormatOptions) {
  const k = lang + JSON.stringify(o);
  let f = cache.get(k);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat(lang, o);
    } catch {
      try {
        f = new Intl.DateTimeFormat("en", o);
      } catch {
        f = new Intl.DateTimeFormat("en", { ...o, timeZone: "UTC" });
      }
    }
    cache.set(k, f);
  }
  return f;
}

export type ClockMode = "auto" | "12" | "24";

/** Clock time of an instant in a zone. `seconds` adds seconds. */
export function clock(ms: number, tz: string, mode: ClockMode, lang: string, seconds = false) {
  if (!Number.isFinite(ms)) return "--:--";
  return dtf(lang, { timeZone: tz, hour: "numeric", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}), ...(mode === "auto" ? {} : { hour12: mode === "12" }) }).format(ms);
}

/** Date and time of an instant in a zone. */
export const dateTime = (ms: number, tz: string, lang: string, mode: ClockMode = "auto") =>
  Number.isFinite(ms) ? dtf(lang, { timeZone: tz, dateStyle: "medium", timeStyle: "short", ...(mode === "auto" ? {} : { hour12: mode === "12" }) }).format(ms) : "-";

/** A day number as a date in the page language. */
export const dateLabel = (day: number, lang: string, style: "full" | "long" | "medium" | "short" = "long") => dtf(lang, { timeZone: "UTC", dateStyle: style }).format(day);
export const weekdayName = (day: number, lang: string, w: "long" | "short" | "narrow" = "short") => dtf(lang, { timeZone: "UTC", weekday: w }).format(day);
export const monthYear = (day: number, lang: string) => dtf(lang, { timeZone: "UTC", month: "long", year: "numeric" }).format(day);

/** Integer or decimal in the page language's digits, no grouping. */
export function num(n: number, lang: string, digits?: number) {
  try {
    return new Intl.NumberFormat(lang, { useGrouping: false, ...(digits !== undefined ? { minimumFractionDigits: digits, maximumFractionDigits: digits } : {}) }).format(n);
  } catch {
    return digits !== undefined ? n.toFixed(digits) : String(n);
  }
}

/** "10 h 32 min" from a template with {h} and {m} (minutes rounded). Negative values get a minus sign. */
export function duration(ms: number, tpl: string, lang = "en") {
  if (!Number.isFinite(ms)) return "-";
  const sign = ms < 0 ? "-" : "";
  const total = Math.round(Math.abs(ms) / 60000);
  return sign + tpl.replace("{h}", num(Math.floor(total / 60), lang)).replace("{m}", num(total % 60, lang));
}

/** Signed "+2 min 13 s"-style change from a template with {m} and {s}. */
export function deltaMinSec(ms: number, tpl: string, lang = "en") {
  const sign = ms < 0 ? "-" : "+";
  const s = Math.round(Math.abs(ms) / 1000);
  return sign + tpl.replace("{m}", num(Math.floor(s / 60), lang)).replace("{s}", num(s % 60, lang));
}

/** CSV text (with a UTF-8 BOM so spreadsheet apps read accents). */
export function toCsv(rows: (string | number)[][]) {
  const cell = (v: string | number) => {
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Print a self-contained HTML document through a hidden frame (no pop-up window). */
export function printHtml(html: string) {
  const f = document.createElement("iframe");
  f.setAttribute("aria-hidden", "true");
  f.style.cssText = "position:fixed;inset-inline-end:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  const d = f.contentDocument!;
  d.open();
  d.write(html);
  d.close();
  setTimeout(() => {
    f.contentWindow?.focus();
    f.contentWindow?.print();
    setTimeout(() => f.remove(), 1000);
  }, 100);
}

/** A printable table page: title, subtitle, header row and body rows (all text is escaped). */
export function printTable(title: string, subtitle: string, head: string[], rows: string[][], dir: "ltr" | "rtl" = "ltr") {
  const th = head.map((h) => `<th>${esc(h)}</th>`).join("");
  const tr = rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("");
  printHtml(
    `<!doctype html><html dir="${dir}"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:12px system-ui,sans-serif;margin:24px;color:#111}h1{font-size:18px;margin:0 0 4px}p{margin:0 0 12px;color:#555}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:start}th{background:#f3f3f3}tr:nth-child(even) td{background:#fafafa}</style></head><body><h1>${esc(title)}</h1><p>${esc(subtitle)}</p><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></body></html>`,
  );
}
