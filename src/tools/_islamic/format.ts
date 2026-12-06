// Formatting helpers for the Islamic tools: page language, clock times in a zone, numbers, Hijri dates.
import type { HDate } from "./hijri";
import { intlLocale } from "@/lib/i18n";

export const pageLang = () => (typeof document !== "undefined" ? intlLocale(document.documentElement.lang) || "en" : "en");

const cache = new Map<string, Intl.DateTimeFormat>();
function dtf(lang: string, o: Intl.DateTimeFormatOptions) {
  const k = lang + JSON.stringify(o);
  let f = cache.get(k);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat(lang, o);
    } catch {
      f = new Intl.DateTimeFormat("en", o);
    }
    cache.set(k, f);
  }
  return f;
}

/** "5:41 AM" or "05:41" in the given zone. `clock`: auto follows the language's habit. */
export function clockTime(ms: number, tz: string, clock: "auto" | "12" | "24", lang: string) {
  if (!Number.isFinite(ms)) return "--:--";
  return dtf(lang, { timeZone: tz, hour: "numeric", minute: "2-digit", ...(clock === "auto" ? {} : { hour12: clock === "12" }) }).format(ms);
}

/** Calendar fields of an instant in a zone. */
export function ymdIn(ms: number, tz: string) {
  const o: Record<string, number> = {};
  for (const p of dtf("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(ms)) if (p.type !== "literal") o[p.type] = Number(p.value);
  return { y: o.year, m: o.month, d: o.day, h: o.hour, mi: o.minute };
}

/** A day number (UTC midnight of a date) shown as a Gregorian date in the page language. */
export function gregLabel(day: number, lang: string, style: "full" | "long" | "medium" | "short" = "full") {
  return dtf(lang, { timeZone: "UTC", dateStyle: style }).format(day);
}
export const weekday = (day: number, lang: string, w: "long" | "short" | "narrow" = "short") => dtf(lang, { timeZone: "UTC", weekday: w }).format(day);
export const monthYear = (day: number, lang: string) => dtf(lang, { timeZone: "UTC", month: "long", year: "numeric" }).format(day);

/** Numbers in the page language's digits (Arabic-Indic for ar, and so on), no grouping. */
export const num = (n: number, lang: string) => {
  try {
    return new Intl.NumberFormat(lang, { useGrouping: false }).format(n);
  } catch {
    return String(n);
  }
};

/** "25 Jumada al-Akhirah 1448 AH" from translated month names (t.hm1..t.hm12) and the era (t.ah). */
export function hijriLabel(h: HDate, t: Record<string, string>, lang: string, withYear = true) {
  return `${num(h.d, lang)} ${t[`hm${h.m}`]}${withYear ? ` ${num(h.y, lang)} ${t.ah}` : ""}`;
}

/** hh:mm:ss countdown. */
export function countdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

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

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
