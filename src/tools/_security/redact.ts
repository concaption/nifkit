// Detectors for personal data in free text. Each returns [start, end) ranges; overlaps are resolved by priority.

export type Cat = "email" | "url" | "card" | "iban" | "ssn" | "ip" | "date" | "phone" | "name" | "custom";
export const CATS: Cat[] = ["email", "phone", "card", "iban", "ssn", "ip", "url", "date", "name", "custom"];
// Earlier wins when two matches overlap.
const PRIORITY: Cat[] = ["email", "url", "custom", "card", "iban", "ssn", "ip", "date", "phone", "name"];

export type Hit = { start: number; end: number; cat: Cat };

function luhn(d: string) {
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let n = +d[d.length - 1 - i];
    if (i % 2) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}

function ibanOk(s: string) {
  const v = s.replace(/\s+/g, "").toUpperCase();
  if (v.length < 15 || v.length > 34) return false;
  const r = (v.slice(4) + v.slice(0, 4)).replace(/[A-Z]/g, (ch) => String(ch.charCodeAt(0) - 55));
  let m = 0;
  for (let i = 0; i < r.length; i += 7) m = Number(String(m) + r.slice(i, i + 7)) % 97;
  return m === 1;
}

const STOP = new Set("The This That These Those A An In On At For And But Or If When While Dear Hi Hello Hey Thanks Thank Best Regards Kind Sincerely Yours Please Our Your My We I It Its Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October November December".split(" "));

function* all(re: RegExp, s: string) {
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m[0] === "") {
      re.lastIndex++;
      continue;
    }
    yield m;
  }
}

const RX = {
  email: /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu,
  url: /\b(?:https?:\/\/|www\.)[^\s<>"']+/giu,
  card: /(?<![\d-])(?:\d[ -]?){12,18}\d(?![\d-])/g,
  iban: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g,
  ssn: /\b\d{3}-\d{2}-\d{4}\b/g,
  ipv4: /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\d.]\d)/g,
  ipv6: /(?<![\w:])(?:[0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{1,4}){7}|(?:[0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{1,4})*)?::(?:[0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{1,4})*)?)(?![\w:])/g,
  date: /\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})\b|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}\b|\b\d{1,2}(?:st|nd|rd|th)? (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?,? \d{4}\b/gi,
  phone: /(?<![\w+])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?)?\d{2,4}(?:[\s.-]?\d{2,4}){1,3}(?!\w)/g,
  name: /(?:\b(?:Mr|Mrs|Ms|Mx|Dr|Prof)\.?\s+)?\p{Lu}[\p{Ll}'-]+(?:\s+\p{Lu}[\p{Ll}'-]+){1,2}/gu,
};

export function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export type Opts = { on: Record<Cat, boolean>; terms: string[]; regex: RegExp | null };

export function detect(s: string, o: Opts): Hit[] {
  const hits: Hit[] = [];
  const add = (cat: Cat, start: number, end: number) => end > start && hits.push({ cat, start, end });
  if (o.on.email) for (const m of all(RX.email, s)) add("email", m.index, m.index + m[0].length);
  if (o.on.url)
    for (const m of all(RX.url, s)) {
      const v = m[0].replace(/[.,;:!?)\]]+$/, "");
      add("url", m.index, m.index + v.length);
    }
  if (o.on.card)
    for (const m of all(RX.card, s)) {
      const d = m[0].replace(/\D/g, "");
      if (d.length >= 13 && d.length <= 19 && luhn(d)) add("card", m.index, m.index + m[0].length);
    }
  if (o.on.iban) for (const m of all(RX.iban, s)) if (ibanOk(m[0])) add("iban", m.index, m.index + m[0].length);
  if (o.on.ssn) for (const m of all(RX.ssn, s)) add("ssn", m.index, m.index + m[0].length);
  if (o.on.ip) {
    for (const m of all(RX.ipv4, s)) add("ip", m.index, m.index + m[0].length);
    for (const m of all(RX.ipv6, s)) if (m[0].length >= 6 && (m[0].includes("::") || /[a-f]/i.test(m[0]) || m[0].split(":").length === 8)) add("ip", m.index, m.index + m[0].length);
  }
  if (o.on.date) for (const m of all(RX.date, s)) add("date", m.index, m.index + m[0].length);
  if (o.on.phone)
    for (const m of all(RX.phone, s)) {
      const d = m[0].replace(/\D/g, "");
      if (d.length < 7 || d.length > 15) continue;
      if (/^\d{4}[-./]\d{1,2}[-./]\d{1,2}$/.test(m[0]) || /^\d{1,2}[-./]\d{1,2}[-./]\d{2,4}$/.test(m[0])) continue; // a date
      if (!/[\s().+-]/.test(m[0]) && d.length < 10) continue; // short bare number: likely an amount or id
      add("phone", m.index, m.index + m[0].length);
    }
  if (o.on.name)
    for (const m of all(RX.name, s)) {
      // Drop leading sentence words ("Dear", "The") and keep the rest if it is still 2+ words.
      const words = m[0].split(/(\s+)/);
      let offset = 0;
      while (words.length && STOP.has(words[0])) {
        offset += words[0].length + (words[1]?.length ?? 0);
        words.splice(0, 2);
      }
      if (words.filter((w) => w.trim()).length < 2 || words.some((w) => STOP.has(w))) continue;
      add("name", m.index + offset, m.index + m[0].length);
    }
  if (o.on.custom) {
    for (const term of o.terms) {
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(term)}(?![\\p{L}\\p{N}])`, "giu");
      for (const m of all(re, s)) add("custom", m.index, m.index + m[0].length);
    }
    if (o.regex) for (const m of all(o.regex, s)) add("custom", m.index, m.index + m[0].length);
  }
  // Resolve overlaps: by priority, then longest.
  hits.sort((a, b) => PRIORITY.indexOf(a.cat) - PRIORITY.indexOf(b.cat) || b.end - b.start - (a.end - a.start));
  const kept: Hit[] = [];
  for (const h of hits) if (!kept.some((k) => h.start < k.end && k.start < h.end)) kept.push(h);
  return kept.sort((a, b) => a.start - b.start);
}

export type Style = "block" | "stars" | "label" | "fixed" | "partial";
const BLOCK = "\u2588";

export function mask(value: string, cat: Cat, style: Style, tags: Record<Cat, string>, fixed: string) {
  if (style === "label") return `[${tags[cat]}]`;
  if (style === "fixed") return fixed;
  const ch = style === "block" ? BLOCK : "*";
  if (style === "partial") {
    // Keep the last 4 letters/digits (or the domain of an email), mask the rest; separators stay.
    if (cat === "email") {
      const at = value.indexOf("@");
      return value[0] + "*".repeat(Math.max(1, at - 1)) + value.slice(at);
    }
    const alnum = value.replace(/[^\p{L}\p{N}]/gu, "").length;
    const keep = alnum >= 10 ? 4 : alnum >= 6 ? 2 : 0;
    let seen = 0;
    return value.replace(/[\p{L}\p{N}]/gu, (x) => (++seen > alnum - keep ? x : "*"));
  }
  return Array.from(value, (x) => (/\s/.test(x) ? x : ch)).join("");
}
