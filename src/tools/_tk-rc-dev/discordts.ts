// Discord timestamp markup (<t:unix:style>): the seven styles, a preview that follows Discord's rendering in the
// reader's language, time zone maths for picking a wall-clock time anywhere, a small natural-language parser for
// "tomorrow 8pm" or "in 2h 30m", and decoding of tags found in a pasted message. Pure; unit-checked in node.

export const STYLES = ["t", "T", "d", "D", "f", "F", "R"] as const;
export type Style = (typeof STYLES)[number];
export const tagOf = (sec: number, style: Style | "") => (style ? `<t:${sec}:${style}>` : `<t:${sec}>`);

export type Clock = "auto" | "12" | "24";
function dtf(locale: string, clock: Clock, o: Intl.DateTimeFormatOptions, tz?: string) {
  const extra: Intl.DateTimeFormatOptions = clock === "auto" ? {} : { hour12: clock === "12" };
  return new Intl.DateTimeFormat(locale, { ...o, ...(o.hour ? extra : {}), ...(tz ? { timeZone: tz } : {}) });
}

/** How Discord shows the tag to a reader with this language, clock and time zone. */
export function preview(ms: number, style: Style, locale: string, clock: Clock = "auto", tz?: string, now = Date.now()): string {
  const d = new Date(ms);
  const time = { hour: "numeric", minute: "2-digit" } as const;
  try {
    switch (style) {
      case "t":
        return dtf(locale, clock, time, tz).format(d);
      case "T":
        return dtf(locale, clock, { ...time, second: "2-digit" }, tz).format(d);
      case "d":
        return dtf(locale, clock, { year: "numeric", month: "2-digit", day: "2-digit" }, tz).format(d);
      case "D":
        return dtf(locale, clock, { year: "numeric", month: "long", day: "numeric" }, tz).format(d);
      // Discord joins the date and the time with a space (no "at").
      case "f":
        return dtf(locale, clock, { year: "numeric", month: "long", day: "numeric" }, tz).format(d) + " " + dtf(locale, clock, time, tz).format(d);
      case "F":
        return dtf(locale, clock, { weekday: "long", year: "numeric", month: "long", day: "numeric" }, tz).format(d) + " " + dtf(locale, clock, time, tz).format(d);
      case "R":
        return relative(ms, now, locale);
    }
  } catch {
    return d.toISOString();
  }
}

/** Relative time with moment.js style thresholds (Discord's client uses the same buckets). */
export function relative(ms: number, now: number, locale: string): string {
  const diff = (ms - now) / 1000;
  const a = Math.abs(diff);
  const sign = diff < 0 ? -1 : 1;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "always" });
  if (a < 45) return rtf.format(sign * Math.max(1, Math.round(a)), "second");
  if (a < 45 * 60) return rtf.format(sign * Math.max(1, Math.round(a / 60)), "minute");
  if (a < 22 * 3600) return rtf.format(sign * Math.max(1, Math.round(a / 3600)), "hour");
  if (a < 26 * 86400) return rtf.format(sign * Math.max(1, Math.round(a / 86400)), "day");
  if (a < 320 * 86400) return rtf.format(sign * Math.max(1, Math.round(a / (30.4375 * 86400))), "month");
  return rtf.format(sign * Math.max(1, Math.round(a / (365.25 * 86400))), "year");
}

// ---------- time zones ----------
export function zoneList(): string[] {
  const I = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
  try {
    const list = I.supportedValuesOf ? I.supportedValuesOf("timeZone") : [];
    return ["UTC", ...list.filter((z) => z !== "UTC")];
  } catch {
    return ["UTC"];
  }
}
export const localZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};
export type Wall = { y: number; mo: number; d: number; h: number; mi: number; s: number; dow: number };
/** Wall-clock parts of an instant in a zone. */
export function wallOf(ms: number, tz: string): Wall {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short" }).formatToParts(new Date(ms));
  const g = (k: string) => parts.find((p) => p.type === k)?.value ?? "0";
  return { y: +g("year"), mo: +g("month"), d: +g("day"), h: +g("hour") % 24, mi: +g("minute"), s: +g("second"), dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday")) };
}
const offsetAt = (ms: number, tz: string) => {
  const w = wallOf(ms, tz);
  return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - Math.floor(ms / 1000) * 1000;
};
/** Epoch ms of a wall-clock time in a zone. Overflowing fields (day 32, hour 25) roll over like Date.UTC. */
export function wallToEpoch(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  if (tz === "UTC") return guess;
  let ms = guess - offsetAt(guess, tz);
  ms = guess - offsetAt(ms, tz);
  return ms;
}
/** "UTC+05:30" style label for a zone at an instant. */
export function offsetLabel(ms: number, tz: string): string {
  const m = Math.round(offsetAt(ms, tz) / 60000);
  const a = Math.abs(m);
  return `UTC${m < 0 ? "-" : "+"}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}
/** "YYYY-MM-DDTHH:mm" in a zone (for the date-time picker) and back. */
export const toLocalInput = (ms: number, tz: string) => {
  const w = wallOf(ms, tz);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${w.y}-${p(w.mo)}-${p(w.d)}T${p(w.h)}:${p(w.mi)}`;
};
export function fromLocalInput(v: string, tz: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(v);
  return m ? wallToEpoch(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] ?? 0), tz) : null;
}

// ---------- natural language ----------
const UNITS: Record<string, number> = { s: 1, sec: 1, secs: 1, second: 1, seconds: 1, m: 60, min: 60, mins: 60, minute: 60, minutes: 60, h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, d: 86400, day: 86400, days: 86400, w: 604800, wk: 604800, week: 604800, weeks: 604800, mo: 2629800, month: 2629800, months: 2629800, y: 31557600, yr: 31557600, year: 31557600, years: 31557600 };
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const ZONE_ABBR: Record<string, string> = { utc: "UTC", gmt: "UTC", z: "UTC", est: "America/New_York", edt: "America/New_York", et: "America/New_York", cst: "America/Chicago", cdt: "America/Chicago", ct: "America/Chicago", mst: "America/Denver", mdt: "America/Denver", mt: "America/Denver", pst: "America/Los_Angeles", pdt: "America/Los_Angeles", pt: "America/Los_Angeles", bst: "Europe/London", cet: "Europe/Paris", cest: "Europe/Paris", ist: "Asia/Kolkata", pkt: "Asia/Karachi", jst: "Asia/Tokyo", aest: "Australia/Sydney", aedt: "Australia/Sydney", sgt: "Asia/Singapore" };

/** Parse a time phrase. Wall-clock phrases use `tz` unless the text names a zone (EST, UTC, +02:00). */
export function parseWhen(input: string, now: number, tz: string): { ms: number; zone?: string } | null {
  let s = input.trim().toLowerCase().replace(/\s+/g, " ").replace(/[,.]$/, "");
  if (!s) return null;
  // Unix seconds or milliseconds, or an existing tag.
  const tag = /^<t:(-?\d{1,13})(?::[tTdDfFR])?>$/i.exec(input.trim());
  if (tag) return { ms: +tag[1] * 1000 };
  if (/^-?\d{9,13}$/.test(s)) return { ms: s.replace("-", "").length >= 12 ? +s : +s * 1000 };
  if (s === "now") return { ms: now };
  // ISO 8601 with an offset or Z: let Date do it.
  if (/^\d{4}-\d{2}-\d{2}t\d{2}:\d{2}(:\d{2}(\.\d+)?)?(z|[+-]\d{2}:?\d{2})$/.test(s)) {
    const v = Date.parse(input.trim());
    return isNaN(v) ? null : { ms: v };
  }
  // Durations: "in 2h 30m", "2 hours ago", "+90m".
  const dur = /^(in |\+)?((?:\d+(?:\.\d+)? ?[a-z]+ ?(?:and )?)+)( ago)?$/.exec(s);
  if (dur && (dur[1] || dur[3])) {
    let total = 0;
    for (const m of dur[2].matchAll(/(\d+(?:\.\d+)?) ?([a-z]+)/g)) {
      const u = UNITS[m[2]];
      if (!u) return null;
      total += +m[1] * u;
    }
    return { ms: now + (dur[3] ? -1 : 1) * total * 1000 };
  }
  // Optional trailing zone.
  let zone = tz;
  let named: string | undefined;
  const zm = / ?(utc|gmt|z|[a-z]{2,4}t|[a-z]{2,4}|[+-]\d{1,2}(?::?\d{2})?|utc[+-]\d{1,2}(?::?\d{2})?)$/.exec(s);
  if (zm) {
    const z = zm[1];
    const off = /^(?:utc)?([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(z);
    if (ZONE_ABBR[z]) {
      named = zone = ZONE_ABBR[z];
      s = s.slice(0, zm.index).trim();
    } else if (off && (z.startsWith("utc") || /\d:?\d{2}$/.test(z) || / /.test(zm[0]))) {
      const mins = (off[1] === "-" ? -1 : 1) * (+off[2] * 60 + +(off[3] ?? 0));
      named = zone = `fixed:${mins}`;
      s = s.slice(0, zm.index).trim();
    }
  }
  const toEpoch = (y: number, mo: number, d: number, h: number, mi: number, sec = 0) => {
    if (zone.startsWith("fixed:")) return Date.UTC(y, mo - 1, d, h, mi, sec) - +zone.slice(6) * 60000;
    return wallToEpoch(y, mo, d, h, mi, sec, zone);
  };
  const base = wallOf(now, zone.startsWith("fixed:") ? "UTC" : zone);
  if (zone.startsWith("fixed:")) {
    const w = wallOf(now + +zone.slice(6) * 60000, "UTC");
    Object.assign(base, w);
  }

  // Split into a date part and a time part.
  let h: number | null = null,
    mi = 0,
    sec = 0;
  const tm = /(?:^| )(?:at )?(\d{1,2})(?::(\d{2}))?(?::(\d{2}))? ?(am|pm|a|p)?$|(?:^| )(?:at )?(noon|midnight)$/.exec(s);
  if (tm) {
    const rest = s.slice(0, tm.index).trim();
    const explicit = tm[5] || tm[2] !== undefined || tm[4] || / ?at \d+$/.test(s);
    // A bare number after a month name is a day ("dec 25"); after a day word it is an hour ("tonight 9").
    const bareOk = rest && !MONTHS.includes(rest.slice(0, 3)) && !/\d$/.test(rest);
    if (explicit || bareOk) {
      if (tm[5]) h = tm[5] === "noon" ? 12 : 0;
      else {
        h = +tm[1];
        mi = +(tm[2] ?? 0);
        sec = +(tm[3] ?? 0);
        const ap = tm[4];
        if (ap) {
          if (h < 1 || h > 12) return null;
          if (ap[0] === "p" && h < 12) h += 12;
          if (ap[0] === "a" && h === 12) h = 0;
        }
        if (h > 23 || mi > 59 || sec > 59) return null;
      }
      s = rest;
    }
  }

  let y = base.y,
    mo = base.mo,
    d = base.d;
  let dateGiven = true;
  if (!s || s === "today") dateGiven = !!s;
  else if (s === "tomorrow" || s === "tmr" || s === "tmrw") d += 1;
  else if (s === "yesterday") d -= 1;
  else if (s === "next week") d += 7;
  else if (s === "next month") mo += 1;
  else if (s === "tonight") {
    if (h === null) h = 20;
    else if (h < 12) h += 12;
  } else {
    let m: RegExpExecArray | null;
    if ((m = /^(next |this )?(sun|mon|tue|wed|thu|fri|sat)[a-z]*$/.exec(s))) {
      const target = DAYS.indexOf(m[2]);
      let add = (target - base.dow + 7) % 7;
      if (m[1] === "next ") add = add === 0 ? 7 : add;
      else if (add === 0 && h !== null && toEpoch(y, mo, d, h, mi, sec) <= now) add = 7;
      d += add;
    } else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) {
      y = +m[1];
      mo = +m[2];
      d = +m[3];
    } else if ((m = /^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?$/.exec(s))) {
      // Ambiguous day/month: month first only when the first number cannot be a month... use day/month unless second > 12.
      const a = +m[1],
        b = +m[2];
      [d, mo] = b > 12 ? [b, a] : [a, b];
      if (m[3]) y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    } else if ((m = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3})[a-z]*(?: (\d{4}))?$/.exec(s)) || (m = /^([a-z]{3})[a-z]* (\d{1,2})(?:st|nd|rd|th)?(?: (\d{4}))?$/.exec(s))) {
      const [dd, mon] = /^\d/.test(m[1]) ? [+m[1], m[2]] : [+m[2], m[1]];
      const mIdx = MONTHS.indexOf(mon);
      if (mIdx < 0) return null;
      mo = mIdx + 1;
      d = dd;
      if (m[3]) y = +m[3];
      else if (toEpoch(y, mo, d, h ?? 23, mi, sec) < now) y += 1;
    } else return null;
  }
  if (mo < 1 || mo > 13 || d < -31 || d > 62) return null;
  if (h === null) {
    if (!dateGiven) return null;
    h = s === "today" ? base.h : 0;
    if (s === "today") mi = base.mi;
  } else if (!dateGiven && toEpoch(y, mo, d, h, mi, sec) <= now - 60_000) d += 1; // "5pm" means the next 5pm
  return { ms: toEpoch(y, mo, d, h, mi, sec), zone: named };
}

// ---------- decoding ----------
export type Found = { index: number; length: number; raw: string; sec: number; style: Style };
export function findTags(text: string): Found[] {
  const out: Found[] = [];
  for (const m of text.matchAll(/<t:(-?\d{1,13})(?::([tTdDfFR]))?>/g)) out.push({ index: m.index ?? 0, length: m[0].length, raw: m[0], sec: +m[1], style: (m[2] as Style) ?? "f" });
  return out;
}

export const LOCALES: [string, string][] = [
  ["en-US", "English (US)"], ["en-GB", "English (UK)"], ["de", "Deutsch"], ["fr", "Français"], ["es-ES", "Español"], ["es-419", "Español (LATAM)"], ["pt-BR", "Português (Brasil)"], ["it", "Italiano"], ["nl", "Nederlands"], ["pl", "Polski"], ["ru", "Русский"], ["uk", "Українська"], ["tr", "Türkçe"], ["sv-SE", "Svenska"], ["ja", "日本語"], ["ko", "한국어"], ["zh-CN", "中文 (简体)"], ["zh-TW", "中文 (繁體)"], ["hi", "हिन्दी"], ["ar", "العربية"],
];
