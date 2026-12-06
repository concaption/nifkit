// Pure date helpers behind the themed pickers in src/components/ui (Calendar, DatePicker, DateRangePicker,
// TimePicker, MonthPicker). Ported from FoxReach (frontend/lib/date-picker.ts) and made locale-aware.
// Days are plain local calendar days as "YYYY-MM-DD" strings: string comparison orders them, and no Date
// ever crosses a timezone boundary (toISOString() is UTC and would put "today" a day off east of Greenwich).
// The string shapes match what <input type="date|datetime-local|time|month"> used, so callers keep their parsing.

import { intlLocale } from "./i18n";

export type IsoDate = string;

export interface DateRange {
  start: IsoDate;
  end: IsoDate;
}

export interface DatePreset {
  /** Stable id, used to show which preset the current range matches (and to look up its label). */
  id: string;
  /** Range for this preset given today's local date; null clears the range. */
  range: (today: IsoDate) => DateRange | null;
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDay(value: string | null | undefined): value is IsoDate {
  if (!value) return false;
  const m = ISO.exec(value);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}

export function toIsoDay(d: Date): IsoDate {
  const y = String(d.getFullYear()).padStart(4, "0");
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function fromIsoDay(iso: IsoDate): Date {
  const [y, m, d] = iso.split("-").map(Number);
  const out = new Date(y, m - 1, d);
  // Years 0-99 would otherwise map to 1900-1999.
  if (y < 100) out.setFullYear(y);
  return out;
}

export function todayIso(now: Date = new Date()): IsoDate {
  return toIsoDay(now);
}

export function addDays(iso: IsoDate, days: number): IsoDate {
  const d = fromIsoDay(iso);
  d.setDate(d.getDate() + days);
  return toIsoDay(d);
}

export function addMonths(iso: IsoDate, months: number): IsoDate {
  const d = fromIsoDay(iso);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toIsoDay(d);
}

/** First day of the month containing iso. */
export function startOfMonth(iso: IsoDate): IsoDate {
  return `${iso.slice(0, 7)}-01`;
}

/** Inclusive day count between two days (same day = 1). */
export function daysInclusive(start: IsoDate, end: IsoDate): number {
  return Math.round((fromIsoDay(end).getTime() - fromIsoDay(start).getTime()) / 864e5) + 1;
}

/** First day of the week for a locale (0 = Sunday ... 6 = Saturday), from Intl week info when the browser has it. */
export function weekStart(locale: string): number {
  try {
    const loc = new Intl.Locale(intlLocale(locale)) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    const info = loc.getWeekInfo?.() ?? loc.weekInfo;
    if (info?.firstDay) return info.firstDay % 7;
  } catch {}
  return ["en", "ja", "zh", "ko", "hi", "pt", "te", "ta", "kn", "bho", "mai", "ur"].includes(intlLocale(locale).split("-")[0]) ? 0 : locale.startsWith("ar") ? 6 : 1;
}

/**
 * The 6x7 grid of days shown for a month, weeks starting on `firstDay` (0 = Sunday). Days outside the month
 * are included so every row is full; `inMonth` tells the two apart.
 */
export function monthGrid(monthIso: IsoDate, firstDay = 0): { iso: IsoDate; inMonth: boolean }[][] {
  const first = fromIsoDay(startOfMonth(monthIso));
  const offset = (first.getDay() - firstDay + 7) % 7;
  const cursor = new Date(first);
  cursor.setDate(1 - offset);
  const month = first.getMonth();
  const weeks: { iso: IsoDate; inMonth: boolean }[][] = [];
  for (let w = 0; w < 6; w++) {
    const row: { iso: IsoDate; inMonth: boolean }[] = [];
    for (let i = 0; i < 7; i++) {
      row.push({ iso: toIsoDay(cursor), inMonth: cursor.getMonth() === month });
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(row);
  }
  return weeks;
}

/** Short weekday names in the locale, starting on `firstDay`. 2024-01-07 was a Sunday. */
export function weekdayLabels(locale: string, firstDay = 0): string[] {
  const f = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "narrow" });
  const all = Array.from({ length: 7 }, (_, i) => f.format(new Date(2024, 0, 7 + i)));
  return [...all.slice(firstDay), ...all.slice(0, firstDay)];
}

export function monthLabel(locale: string, monthIso: IsoDate): string {
  return fromIsoDay(startOfMonth(monthIso)).toLocaleDateString(intlLocale(locale), { month: "long", year: "numeric" });
}

export function monthNames(locale: string, style: "long" | "short" = "short"): string[] {
  const f = new Intl.DateTimeFormat(intlLocale(locale), { month: style });
  return Array.from({ length: 12 }, (_, i) => f.format(new Date(2024, i, 1)));
}

/** "Oct 16, 2026" in the locale. */
export function formatDay(locale: string, iso: IsoDate): string {
  return fromIsoDay(iso).toLocaleDateString(intlLocale(locale), { month: "short", day: "numeric", year: "numeric" });
}

/** Full spoken date for screen readers: "Friday, October 16, 2026". */
export function spokenDay(locale: string, iso: IsoDate): string {
  return fromIsoDay(iso).toLocaleDateString(intlLocale(locale), { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

/** "Sep 17 - Oct 16, 2026" via Intl's range formatter (collapses the shared year/month); one day reads as that day. */
export function formatRange(locale: string, range: DateRange): string {
  if (range.start === range.end) return formatDay(locale, range.start);
  const f = new Intl.DateTimeFormat(intlLocale(locale), { month: "short", day: "numeric", year: "numeric" }) as Intl.DateTimeFormat & { formatRange?: (a: Date, b: Date) => string };
  const a = fromIsoDay(range.start);
  const b = fromIsoDay(range.end);
  return f.formatRange ? f.formatRange(a, b) : `${f.format(a)} - ${f.format(b)}`;
}

/** Next range while picking with clicks: the first click starts a range, the second closes it (either order). */
export function nextRangeSelection(current: { start: IsoDate | null; end: IsoDate | null }, clicked: IsoDate): { start: IsoDate; end: IsoDate | null } {
  if (!current.start || current.end) return { start: clicked, end: null };
  if (clicked < current.start) return { start: clicked, end: current.start };
  return { start: current.start, end: clicked };
}

export const lastNDays = (n: number) => (today: IsoDate): DateRange => ({ start: addDays(today, -(n - 1)), end: today });
export const nextNDays = (n: number) => (today: IsoDate): DateRange => ({ start: today, end: addDays(today, n - 1) });

export const PRESETS = {
  today: { id: "today", range: (t: IsoDate) => ({ start: t, end: t }) },
  yesterday: { id: "yesterday", range: (t: IsoDate) => ({ start: addDays(t, -1), end: addDays(t, -1) }) },
  last7: { id: "last7", range: lastNDays(7) },
  last30: { id: "last30", range: lastNDays(30) },
  last90: { id: "last90", range: lastNDays(90) },
  next7: { id: "next7", range: nextNDays(7) },
  next30: { id: "next30", range: nextNDays(30) },
  thisMonth: { id: "thisMonth", range: (t: IsoDate) => ({ start: startOfMonth(t), end: addDays(startOfMonth(addMonths(startOfMonth(t), 1)), -1) }) },
  lastMonth: { id: "lastMonth", range: (t: IsoDate) => ({ start: startOfMonth(addMonths(startOfMonth(t), -1)), end: addDays(startOfMonth(t), -1) }) },
  thisYear: { id: "thisYear", range: (t: IsoDate) => ({ start: `${t.slice(0, 4)}-01-01`, end: `${t.slice(0, 4)}-12-31` }) },
} satisfies Record<string, DatePreset>;

/** The preset whose range equals `range` today, or null for a custom range. */
export function matchPreset(presets: DatePreset[], range: DateRange | null, today: IsoDate): DatePreset | null {
  for (const p of presets) {
    const r = p.range(today);
    if (r === null && range === null) return p;
    if (r && range && r.start === range.start && r.end === range.end) return p;
  }
  return null;
}

/** "YYYY-MM-DDTHH:mm[:ss]" split into day + time, and back. */
export function splitLocalDateTime(value: string | null | undefined): { day: IsoDate | null; time: string } {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}(?::\d{2})?)/.exec(value || "");
  if (!m || !isIsoDay(m[1])) return { day: null, time: "" };
  return { day: m[1], time: m[2] };
}

/** "HH:mm" or "HH:mm:ss" to parts; null when not a time. */
export function parseTime(value: string | null | undefined): { h: number; m: number; s: number } | null {
  const t = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(value || "");
  if (!t) return null;
  const h = Number(t[1]);
  const m = Number(t[2]);
  const s = Number(t[3] ?? 0);
  return h < 24 && m < 60 && s < 60 ? { h, m, s } : null;
}
export const pad2 = (n: number) => String(n).padStart(2, "0");
export const joinTime = (h: number, m: number, s?: number) => `${pad2(h)}:${pad2(m)}${s === undefined ? "" : `:${pad2(s)}`}`;

/** Whether the locale writes times on a 12-hour clock. */
export function uses12h(locale: string): boolean {
  try {
    const o = new Intl.DateTimeFormat(intlLocale(locale), { hour: "numeric" }).resolvedOptions() as Intl.ResolvedDateTimeFormatOptions & { hourCycle?: string };
    return o.hourCycle ? o.hourCycle === "h12" || o.hourCycle === "h11" : !!o.hour12;
  } catch {
    return false;
  }
}

export function formatTime(locale: string, value: string, seconds = false): string {
  const t = parseTime(value);
  if (!t) return "";
  return new Date(2024, 0, 1, t.h, t.m, t.s).toLocaleTimeString(intlLocale(locale), { hour: "numeric", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}) });
}

export function formatMonth(locale: string, value: string): string {
  return /^\d{4}-\d{2}$/.test(value) ? fromIsoDay(`${value}-01`).toLocaleDateString(intlLocale(locale), { month: "long", year: "numeric" }) : "";
}
