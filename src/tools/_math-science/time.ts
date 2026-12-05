// 12-hour and 24-hour (military) time parsing and formatting.
export type HMS = { h: number; m: number; s: number | null };

/**
 * Parse "3:45 PM", "3pm", "12:05 a.m.", "15:45", "1545", "1545 hours", "0730Z", "23:59:30". Returns 24-hour parts or null.
 */
export function parseTime(raw: string): HMS | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, " ").replace(/\.(?=m)/g, "").replace(/a\.m|p\.m/g, (x) => x.replace(".", ""));
  if (!s) return null;
  const ampm = /(am|pm|a|p)\.?$/.exec(s.replace(/\s/g, ""));
  const body = s.replace(/\s*(am|pm|a|p)\.?$/, "").replace(/\s*(hours|hrs|hr|h|z|zulu)$/, "").trim();
  let h: number, m: number, sec: number | null = null;
  let mm = /^(\d{1,2})(?::|\.|h)(\d{2})(?::(\d{2}))?$/.exec(body);
  if (mm) {
    h = +mm[1];
    m = +mm[2];
    sec = mm[3] != null ? +mm[3] : null;
  } else if ((mm = /^(\d{3,4})$/.exec(body))) {
    const d = mm[1].padStart(4, "0");
    h = +d.slice(0, 2);
    m = +d.slice(2);
  } else if ((mm = /^(\d{1,2})$/.exec(body))) {
    h = +mm[1];
    m = 0;
  } else return null;
  if (m > 59 || (sec !== null && sec > 59)) return null;
  if (ampm) {
    if (h < 1 || h > 12) return null;
    const pm = ampm[1].startsWith("p");
    h = (h % 12) + (pm ? 12 : 0);
  } else if (h > 24 || (h === 24 && (m > 0 || (sec ?? 0) > 0))) return null;
  if (h === 24) h = 0;
  return { h, m, s: sec };
}

const p2 = (n: number) => String(n).padStart(2, "0");

export function to12(t: HMS): { time: string; period: "AM" | "PM" } {
  const h = t.h % 12 === 0 ? 12 : t.h % 12;
  return { time: `${h}:${p2(t.m)}${t.s !== null ? ":" + p2(t.s) : ""}`, period: t.h < 12 ? "AM" : "PM" };
}
export const to24 = (t: HMS) => `${p2(t.h)}:${p2(t.m)}${t.s !== null ? ":" + p2(t.s) : ""}`;
export const toMilitary = (t: HMS) => `${p2(t.h)}${p2(t.m)}`;

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty"];
const two = (n: number) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : ""));

/** Spoken military time: 0000 "zero hundred hours", 0730 "zero seven thirty hours", 1500 "fifteen hundred hours", 1545 "fifteen forty-five hours". */
export function spoken(t: HMS): string {
  const hw = t.h < 10 ? `zero ${ONES[t.h]}` : two(t.h);
  if (t.h === 0 && t.m === 0) return "zero hundred hours";
  if (t.m === 0) return `${hw} hundred hours`;
  const mw = t.m < 10 ? `zero ${ONES[t.m]}` : two(t.m);
  return `${hw} ${mw} hours`;
}
