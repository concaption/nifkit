// iCalendar (RFC 5545) VEVENT text for event QR codes and .ics files. Pure functions.

/** Escape TEXT values: backslash, semicolon, comma and line breaks. */
export const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-05T18:30" (local wall time) -> floating "20261205T183000" or UTC "20261205T133000Z". */
export function icsDateTime(local: string, utc: boolean): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(local);
  if (!m) return "";
  if (!utc) return `${m[1]}${m[2]}${m[3]}T${m[4]}${m[5]}${m[6] ?? "00"}`;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** "2026-12-05" -> "20261205"; `plusDays` for the exclusive DTEND of all-day events. */
export function icsDate(day: string, plusDays = 0): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  if (!m) return "";
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + plusDays));
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

export type EventInput = { title: string; start: string; end: string; allDay: boolean; utc: boolean; location: string; description: string; url: string };

/** Property lines of one VEVENT (without BEGIN/END). */
export function eventLines(e: EventInput): string[] {
  const lines = [`SUMMARY:${icsText(e.title)}`];
  if (e.allDay) {
    const s = icsDate(e.start);
    // End day is inclusive in the form; iCalendar wants the day after.
    const endDay = e.end && e.end.slice(0, 10) >= e.start.slice(0, 10) ? e.end : e.start;
    lines.push(`DTSTART;VALUE=DATE:${s}`, `DTEND;VALUE=DATE:${icsDate(endDay, 1)}`);
  } else {
    lines.push(`DTSTART:${icsDateTime(e.start, e.utc)}`);
    if (e.end) lines.push(`DTEND:${icsDateTime(e.end, e.utc)}`);
  }
  if (e.location.trim()) lines.push(`LOCATION:${icsText(e.location.trim())}`);
  if (e.description.trim()) lines.push(`DESCRIPTION:${icsText(e.description.trim())}`);
  if (e.url.trim()) lines.push(`URL:${e.url.trim()}`);
  return lines;
}

/** Compact payload for a QR code (what phone camera apps recognise). */
export const qrPayload = (e: EventInput) => ["BEGIN:VEVENT", ...eventLines(e), "END:VEVENT"].join("\n");

/** Fold a content line at 75 octets (UTF-8), continuation lines start with a space. */
export function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = out.length ? 74 : 75; // continuation lines carry the leading space
    if (size + n > limit) {
      out.push(cur);
      cur = "";
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/** Full .ics file with one event. `uid` and `stamp` are passed in so the output is testable. */
export function icsFile(e: EventInput, uid: string, stamp: Date): string {
  const st = `${stamp.getUTCFullYear()}${pad(stamp.getUTCMonth() + 1)}${pad(stamp.getUTCDate())}T${pad(stamp.getUTCHours())}${pad(stamp.getUTCMinutes())}${pad(stamp.getUTCSeconds())}Z`;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nifkit//Event QR Generator//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT", `UID:${uid}`, `DTSTAMP:${st}`, ...eventLines(e), "END:VEVENT", "END:VCALENDAR"];
  return lines.map(fold).join("\r\n") + "\r\n";
}
