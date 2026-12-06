// Rule-based dates (holidays, feasts, festivals) plus .ics export and "Add to Google Calendar" links.
// Pure functions: tools download the .ics text with `download(text, "x.ics", ICS_MIME)` from the kit.
//
//   const defs: EventDef[] = [
//     { id: "easter", key: "evEaster", rule: { kind: "easter", offset: 0 } },
//     { id: "ash", key: "evAshWed", rule: { kind: "easter", offset: -46 } },
//     { id: "pascha", key: "evPascha", rule: { kind: "easter", offset: 0, computus: "julian" } },
//     { id: "xmas", key: "evChristmas", rule: { kind: "fixed", m: 12, d: 25 } },
//     { id: "advent1", key: "evAdvent", rule: { kind: "weekdayBefore", m: 12, d: 25, weekday: 0, nth: 4 } },
//     { id: "thanks", key: "evThanks", rule: { kind: "nthWeekday", m: 11, weekday: 4, n: 4 } },
//     { id: "pesach", key: "evPesach", rule: { kind: "system", system: intlCalendar("hebrew"), m: 8, d: 15, byName: "Nisan" } },
//     { id: "eq", key: "evEquinox", rule: { kind: "custom", dates: (gy) => [ ... ] } },
//   ];
//   occurrencesInRange(defs, from, to)          // [{ def, day, end }] sorted, day numbers
//   toIcs([{ title, start: day, days: 1 }], "Feasts 2027")   // RFC 5545 text, all-day or timed
//   googleCalendarUrl({ title, start: day })
import { easterOrthodox, easterWestern } from "./computus";
import type { CalendarSystem } from "./calendar-system";
import { DAY, dayFromYmd, ymdFromDay } from "./zone";

export type EventRule =
  /** Fixed Gregorian month and day every year (29 Feb only in leap years). */
  | { kind: "fixed"; m: number; d: number }
  /** Days from Easter Sunday: Western (Gregorian computus) or Orthodox (Julian computus, in Gregorian dates). */
  | { kind: "easter"; offset: number; computus?: "gregorian" | "julian" }
  /** nth weekday of a Gregorian month; n = -1 means the last. weekday 0 = Sunday. */
  | { kind: "nthWeekday"; m: number; weekday: number; n: number; offset?: number }
  /** The nth weekday strictly before a fixed date (4th Sunday before 25 Dec = Advent Sunday). */
  | { kind: "weekdayBefore"; m: number; d: number; weekday: number; nth: number }
  /**
   * A month and day in another calendar system, every occurrence inside the Gregorian year. `m` is the
   * ordinal month; with `byName` the month is found by its English name instead (robust to leap months:
   * Hebrew "Adar II", Chinese leap months). `fallbackDay` moves day 30 to 29 when the month is short.
   */
  | { kind: "system"; system: CalendarSystem; m: number; d: number; byName?: string; fallbackDay?: boolean }
  /** Anything else (astronomical, a published table): return the day numbers in Gregorian year gy. */
  | { kind: "custom"; dates: (gy: number) => number[] };

export type EventDef = {
  id: string;
  /** String key for the label in the tool's t. */
  key: string;
  rule: EventRule;
  /** Length in days (default 1). */
  days?: number;
  /** Free tags for filtering (e.g. "major", "fast", "orthodox"). */
  tags?: string[];
};

export type Occurrence = { def: EventDef; day: number; end: number };

const nthWeekday = (y: number, m: number, weekday: number, n: number) => {
  if (n > 0) {
    const first = dayFromYmd(y, m, 1);
    const shift = (weekday - ymdFromDay(first).wd + 7) % 7;
    const day = first + (shift + (n - 1) * 7) * DAY;
    return ymdFromDay(day).m === m ? day : null;
  }
  const last = dayFromYmd(y, m + 1, 1) - DAY;
  const shift = (ymdFromDay(last).wd - weekday + 7) % 7;
  return last - (shift + (-n - 1) * 7) * DAY;
};

/** Day numbers of an event in a Gregorian year (usually one, two for some lunar dates, zero if none). */
export function occurrences(def: EventDef, gy: number): number[] {
  const r = def.rule;
  switch (r.kind) {
    case "fixed": {
      const day = dayFromYmd(gy, r.m, r.d);
      return ymdFromDay(day).d === r.d ? [day] : [];
    }
    case "easter":
      return [(r.computus === "julian" ? easterOrthodox(gy) : easterWestern(gy)) + r.offset * DAY];
    case "nthWeekday": {
      const day = nthWeekday(gy, r.m, r.weekday, r.n);
      return day === null ? [] : [day + (r.offset ?? 0) * DAY];
    }
    case "weekdayBefore": {
      const ref = dayFromYmd(gy, r.m, r.d);
      const back = (ymdFromDay(ref).wd - r.weekday + 7) % 7 || 7;
      return [ref - (back + (r.nth - 1) * 7) * DAY];
    }
    case "system": {
      const sys = r.system;
      if (!sys.supported) return [];
      const from = dayFromYmd(gy, 1, 1);
      const to = dayFromYmd(gy + 1, 1, 1);
      const out: number[] = [];
      const y0 = sys.toParts(from).y;
      const y1 = sys.toParts(to - DAY).y;
      for (let y = y0; y <= y1; y++) {
        const months = sys.months(y);
        const mi = r.byName ? months.find((x) => sys.monthName(y, x.m, "en") === r.byName) : months[r.m - 1];
        if (!mi) continue;
        const d = Math.min(r.d, r.fallbackDay ? mi.days : r.d);
        if (d > mi.days) continue;
        const day = mi.start + (d - 1) * DAY;
        if (day >= from && day < to) out.push(day);
      }
      return out;
    }
    case "custom":
      return r.dates(gy);
  }
}

/** Every occurrence overlapping [from, to), sorted by date. */
export function occurrencesInRange(defs: EventDef[], from: number, to: number): Occurrence[] {
  const out: Occurrence[] = [];
  const y0 = ymdFromDay(from).y - 1;
  const y1 = ymdFromDay(to).y;
  for (const def of defs)
    for (let y = y0; y <= y1; y++)
      for (const day of occurrences(def, y)) {
        const end = day + (def.days ?? 1) * DAY;
        if (end > from && day < to) out.push({ def, day, end });
      }
  return out.sort((a, b) => a.day - b.day || a.def.id.localeCompare(b.def.id));
}

// ---- iCalendar (RFC 5545) ----

export const ICS_MIME = "text/calendar;charset=utf-8";

export type IcsEvent = {
  title: string;
  /** All-day: a day number. Timed: an instant (UTC ms) with `timed: true`. */
  start: number;
  timed?: boolean;
  /** All-day length in days (default 1) or timed length in minutes (default 0). */
  days?: number;
  minutes?: number;
  description?: string;
  location?: string;
  url?: string;
  uid?: string;
  /** Minutes before start for a reminder (VALARM), optional. */
  alarm?: number;
};

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const dateVal = (day: number) => {
  const { y, m, d } = ymdFromDay(day);
  return `${pad(y, 4)}${pad(m)}${pad(d)}`;
};
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Fold lines longer than 75 octets (UTF-8 aware), as RFC 5545 requires. */
function fold(line: string) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > (parts.length ? 74 : 75)) {
      parts.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

let seq = 0;
/** A complete VCALENDAR document. `name` becomes X-WR-CALNAME. */
export function toIcs(events: IcsEvent[], name = "Nifkit"): string {
  const now = stamp(Date.now());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nifkit//Faith and calendar tools//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${esc(name)}`];
  for (const e of events) {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${e.uid ?? `${e.start}-${(seq++).toString(36)}-${Math.random().toString(36).slice(2, 8)}@nifkit.com`}`);
    lines.push(`DTSTAMP:${now}`);
    if (e.timed) {
      lines.push(`DTSTART:${stamp(e.start)}`);
      lines.push(`DTEND:${stamp(e.start + (e.minutes ?? 0) * 60000)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${dateVal(e.start)}`);
      lines.push(`DTEND;VALUE=DATE:${dateVal(e.start + (e.days ?? 1) * DAY)}`);
      lines.push("TRANSP:TRANSPARENT");
    }
    lines.push(`SUMMARY:${esc(e.title)}`);
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    if (e.alarm !== undefined) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.title)}`, `TRIGGER:-PT${Math.max(0, Math.round(e.alarm))}M`, "END:VALARM");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** "Add to Google Calendar" link for one event (opens Google's page; nothing is sent until the user saves). */
export function googleCalendarUrl(e: IcsEvent): string {
  const dates = e.timed ? `${stamp(e.start)}/${stamp(e.start + (e.minutes ?? 0) * 60000)}` : `${dateVal(e.start)}/${dateVal(e.start + (e.days ?? 1) * DAY)}`;
  const p = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates });
  if (e.description) p.set("details", e.description);
  if (e.location) p.set("location", e.location);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

/** Turn occurrences into all-day ICS events with labels from the tool's strings. */
export function occurrencesToIcs(list: Occurrence[], label: (o: Occurrence) => string, name: string, note?: string) {
  return toIcs(
    list.map((o) => ({ title: label(o), start: o.day, days: (o.end - o.day) / DAY, description: note, uid: `${o.def.id}-${dateVal(o.day)}@nifkit.com` })),
    name,
  );
}
