// Excel-style number formats and date serials (1900 date system).
import { isErr, type Scalar } from "./types";

const DAY = 86400000;
const EPOCH = Date.UTC(1899, 11, 30);

export type DateParts = { y: number; m: number; d: number; H: number; M: number; S: number; ms: number; dow: number };

/** Excel serial -> calendar parts. Serial 60 is Excel's fake 1900-02-29. */
export function serialToParts(serial: number): DateParts {
  let days = Math.floor(serial);
  let ms = Math.round((serial - days) * DAY);
  if (ms >= DAY) {
    days += 1;
    ms -= DAY;
  }
  let y: number, m: number, d: number, dow: number;
  if (days === 60) {
    y = 1900;
    m = 2;
    d = 29;
    dow = 3;
  } else {
    const t = EPOCH + (days < 60 ? days + 1 : days) * DAY;
    const dt = new Date(t);
    y = dt.getUTCFullYear();
    m = dt.getUTCMonth() + 1;
    d = dt.getUTCDate();
    dow = dt.getUTCDay();
  }
  const H = Math.floor(ms / 3600000);
  const M = Math.floor((ms % 3600000) / 60000);
  const S = Math.floor((ms % 60000) / 1000);
  return { y, m, d, H, M, S, ms: ms % 1000, dow };
}

/** Calendar parts -> Excel serial. Month/day overflow rolls over like DATE(). */
export function partsToSerial(y: number, m: number, d: number, H = 0, M = 0, S = 0): number {
  const t = Date.UTC(y, m - 1, 1) + (d - 1) * DAY;
  let days = Math.round((t - EPOCH) / DAY);
  if (days < 61) days -= 1;
  return days + (H * 3600 + M * 60 + S) / 86400;
}

export function nowSerial(withTime = true): number {
  const n = new Date();
  return partsToSerial(n.getFullYear(), n.getMonth() + 1, n.getDate(), withTime ? n.getHours() : 0, withTime ? n.getMinutes() : 0, withTime ? n.getSeconds() + n.getMilliseconds() / 1000 : 0);
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Excel "General": up to 11 significant characters, scientific for very large/small numbers. */
export function generalNumber(v: number): string {
  if (!isFinite(v)) return "#NUM!";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (Number.isInteger(v) && a < 1e11) return String(v);
  if (a >= 1e11 || a < 1e-9) {
    const s = v.toExponential(5);
    return s.replace(/\.?0+e/, "E").replace(/E([+-])(\d)$/, "E$10$2").replace("e", "E");
  }
  const intDigits = Math.max(1, Math.floor(Math.log10(a)) + 1);
  const dec = Math.max(0, Math.min(10 - intDigits, 15));
  let s = v.toFixed(dec);
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s === "-0" ? "0" : s;
}

const COLORS: Record<string, string> = { black: "#000000", red: "#e02424", green: "#16a34a", blue: "#2563eb", yellow: "#ca8a04", magenta: "#c026d3", cyan: "#0891b2", white: "#ffffff" };

type FTok =
  | { k: "lit"; s: string }
  | { k: "d"; ch: "0" | "#" | "?" }
  | { k: "dot" }
  | { k: "comma" }
  | { k: "pct" }
  | { k: "exp"; sign: string }
  | { k: "text" }
  | { k: "date"; s: string };

type Section = { toks: FTok[]; color?: string; isDate: boolean; hasText: boolean; cond?: { op: string; v: number } };

const cache = new Map<string, Section[]>();

function splitSections(fmt: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  let br = false;
  for (let i = 0; i < fmt.length; i++) {
    const ch = fmt[i];
    if (ch === '"' && !br) q = !q;
    else if (ch === "\\" && !q) {
      cur += ch + (fmt[i + 1] ?? "");
      i++;
      continue;
    } else if (ch === "[" && !q) br = true;
    else if (ch === "]" && !q) br = false;
    else if (ch === ";" && !q && !br) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

function parseSection(src: string): Section {
  const toks: FTok[] = [];
  let color: string | undefined;
  let cond: Section["cond"];
  // Date-ness: date letters outside quotes/brackets and no digit placeholders.
  const bare = src.replace(/"[^"]*"/g, "").replace(/\\./g, "").replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, "");
  const isDate = !/[0#?]/.test(bare.replace(/\.0+/g, "")) && /[ydhsm]/i.test(bare.replace(/AM\/PM|A\/P/gi, ""));
  let hasText = false;
  const lit = (s: string) => {
    const last = toks[toks.length - 1];
    if (last && last.k === "lit") last.s += s;
    else toks.push({ k: "lit", s });
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const rest = src.slice(i);
    if (ch === '"') {
      const j = src.indexOf('"', i + 1);
      lit(src.slice(i + 1, j < 0 ? src.length : j));
      i = j < 0 ? src.length : j;
    } else if (ch === "\\") {
      lit(src[i + 1] ?? "");
      i++;
    } else if (ch === "_") {
      lit(" ");
      i++;
    } else if (ch === "*") {
      i++;
    } else if (ch === "[") {
      const j = src.indexOf("]", i);
      const inner = src.slice(i + 1, j < 0 ? src.length : j);
      i = j < 0 ? src.length : j;
      const low = inner.toLowerCase();
      if (COLORS[low]) color = COLORS[low];
      else if (/^color\d+$/.test(low)) color = undefined;
      else if (inner.startsWith("$")) lit(inner.slice(1).split("-")[0]);
      else if (/^(h+|m+|s+)$/i.test(inner)) toks.push({ k: "date", s: "[" + low + "]" });
      else {
        const m = /^(<=|>=|<>|<|>|=)(-?[\d.]+)$/.exec(inner);
        if (m) cond = { op: m[1], v: +m[2] };
      }
    } else if (isDate) {
      const m = /^(yyyy|yy|y|mmmmm|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|s|AM\/PM|am\/pm|A\/P|a\/p|\.0+)/i.exec(rest);
      if (m && !(m[0][0] === "." && !toks.some((t) => t.k === "date" && /^s/i.test(t.s)))) {
        const s = m[0];
        toks.push({ k: "date", s: /^(am\/pm|a\/p)$/i.test(s) ? s : s[0] === "." ? s : s.toLowerCase() });
        i += s.length - 1;
      } else if (ch === "@") {
        toks.push({ k: "text" });
        hasText = true;
      } else lit(ch);
    } else if (ch === "0" || ch === "#" || ch === "?") toks.push({ k: "d", ch });
    else if (ch === ".") toks.push({ k: "dot" });
    else if (ch === ",") toks.push({ k: "comma" });
    else if (ch === "%") {
      toks.push({ k: "pct" });
    } else if ((ch === "E" || ch === "e") && (src[i + 1] === "+" || src[i + 1] === "-")) {
      toks.push({ k: "exp", sign: src[i + 1] });
      i++;
    } else if (ch === "@") {
      toks.push({ k: "text" });
      hasText = true;
    } else lit(ch);
  }
  return { toks, color, isDate, hasText, cond };
}

function sections(fmt: string): Section[] {
  let s = cache.get(fmt);
  if (!s) {
    s = splitSections(fmt).map(parseSection);
    if (cache.size > 500) cache.clear();
    cache.set(fmt, s);
  }
  return s;
}

export function isDateFormat(fmt?: string): boolean {
  if (!fmt || fmt === "General" || fmt === "@") return false;
  return sections(fmt)[0].isDate;
}

const pad = (n: number, w: number) => String(n).padStart(w, "0");

function formatDate(v: number, sec: Section): string {
  if (v < 0 || v > 2958465.99999) return "#".repeat(8);
  const p = serialToParts(v);
  const toks = sec.toks;
  const ampm = toks.some((t) => t.k === "date" && /^(am\/pm|a\/p)$/i.test(t.s));
  let out = "";
  const dateIdx = toks.map((t, i) => (t.k === "date" ? i : -1)).filter((i) => i >= 0);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.k === "lit") {
      out += t.s;
      continue;
    }
    if (t.k === "text") continue;
    if (t.k !== "date") continue;
    const s = t.s;
    const pos = dateIdx.indexOf(i);
    const prev = pos > 0 ? toks[dateIdx[pos - 1]] : null;
    const next = pos < dateIdx.length - 1 ? toks[dateIdx[pos + 1]] : null;
    const isMin = (s === "m" || s === "mm") && ((prev?.k === "date" && /^\[?h/.test(prev.s)) || (next?.k === "date" && /^\[?s/.test(next.s)));
    switch (s) {
      case "yyyy":
      case "y":
        out += s === "y" ? pad(p.y % 100, 2) : String(p.y);
        break;
      case "yy":
        out += pad(p.y % 100, 2);
        break;
      case "m":
        out += isMin ? String(p.M) : String(p.m);
        break;
      case "mm":
        out += isMin ? pad(p.M, 2) : pad(p.m, 2);
        break;
      case "mmm":
        out += MONTHS[p.m - 1].slice(0, 3);
        break;
      case "mmmm":
        out += MONTHS[p.m - 1];
        break;
      case "mmmmm":
        out += MONTHS[p.m - 1][0];
        break;
      case "d":
        out += String(p.d);
        break;
      case "dd":
        out += pad(p.d, 2);
        break;
      case "ddd":
        out += DAYS[p.dow].slice(0, 3);
        break;
      case "dddd":
        out += DAYS[p.dow];
        break;
      case "h":
      case "hh": {
        const h = ampm ? p.H % 12 || 12 : p.H;
        out += s === "hh" ? pad(h, 2) : String(h);
        break;
      }
      case "s":
        out += String(p.S);
        break;
      case "ss":
        out += pad(p.S, 2);
        break;
      case "[h]":
      case "[hh]":
        out += String(Math.floor(v * 24));
        break;
      case "[m]":
      case "[mm]":
        out += String(Math.floor(v * 1440));
        break;
      case "[s]":
      case "[ss]":
        out += String(Math.floor(v * 86400));
        break;
      default:
        if (/^am\/pm$/i.test(s)) out += p.H < 12 ? (s[0] === "a" ? "am" : "AM") : s[0] === "a" ? "pm" : "PM";
        else if (/^a\/p$/i.test(s)) out += p.H < 12 ? (s[0] === "a" ? "a" : "A") : s[0] === "a" ? "p" : "P";
        else if (s[0] === ".") out += "." + pad(p.ms, 3).slice(0, s.length - 1);
    }
  }
  return out;
}

function toFixedSafe(a: number, dec: number): string {
  if (a >= 1e21) return BigInt(Math.round(a)).toString() + (dec ? "." + "0".repeat(dec) : "");
  return a.toFixed(Math.min(dec, 100));
}

function formatNum(v: number, sec: Section, signed: boolean, text?: string): string {
  const toks = sec.toks;
  let a = Math.abs(v);
  // percent
  for (const t of toks) if (t.k === "pct") a *= 100;
  const firstD = toks.findIndex((t) => t.k === "d");
  if (firstD < 0) {
    // No digits: literal-only section (e.g. "Zero" or "-").
    let s = "";
    for (const t of toks) if (t.k === "lit") s += t.s;
      else if (t.k === "text") s += text ?? "";
    return (signed && v < 0 && s ? "-" : "") + s;
  }
  const dotIdx = toks.findIndex((t) => t.k === "dot");
  const expIdx = toks.findIndex((t) => t.k === "exp");
  const intEnd = dotIdx >= 0 ? dotIdx : expIdx >= 0 ? expIdx : toks.length;
  const decEnd = expIdx >= 0 ? expIdx : toks.length;
  const intPh: number[] = [];
  const decPh: number[] = [];
  const expPh: number[] = [];
  toks.forEach((t, i) => {
    if (t.k !== "d") return;
    if (i < intEnd) intPh.push(i);
    else if (i < decEnd) decPh.push(i);
    else expPh.push(i);
  });
  const lastIntD = intPh.length ? intPh[intPh.length - 1] : -1;
  let thousands = false;
  let scale = 0;
  toks.forEach((t, i) => {
    if (t.k !== "comma" || i >= intEnd) return;
    if (i < lastIntD && i > (intPh[0] ?? -1)) thousands = true;
    else if (i > lastIntD) scale++;
  });
  a /= Math.pow(1000, scale);
  let exp = 0;
  if (expIdx >= 0) {
    if (a !== 0) {
      exp = Math.floor(Math.log10(a)) - (Math.max(1, intPh.length) - 1);
      a = a / Math.pow(10, exp);
      if (+a.toFixed(decPh.length) >= Math.pow(10, Math.max(1, intPh.length))) {
        a /= 10;
        exp++;
      }
    }
  }
  const fixed = toFixedSafe(a, decPh.length);
  let [intStr, decStr = ""] = fixed.split(".");
  if (intStr === "0") intStr = "";
  // decimals: trim trailing zeros where placeholders are optional
  const decChars = decStr.split("");
  for (let j = decPh.length - 1; j >= 0; j--) {
    const ph = (toks[decPh[j]] as { ch: string }).ch;
    if (ph === "0" || decChars[j] !== "0") break;
    decChars[j] = ph === "?" ? " " : "";
  }
  // integer part
  const literalInside = toks.slice(intPh[0] ?? 0, intEnd).some((t, i) => t.k === "lit" && intPh[0] + i < lastIntD);
  let intOut: string[] = [];
  if (!literalInside) {
    const minZeros = intPh.filter((i) => (toks[i] as { ch: string }).ch === "0").length;
    let s = intStr.padStart(minZeros, "0");
    if (thousands) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const q = intPh.filter((i) => (toks[i] as { ch: string }).ch === "?").length;
    if (s.length < q) s = s.padStart(q, " ");
    intOut = [s];
  } else {
    // fill placeholders right to left (phone/SSN style masks)
    const digits = intStr.split("");
    const fill: Record<number, string> = {};
    for (let j = intPh.length - 1; j >= 0; j--) {
      const ph = (toks[intPh[j]] as { ch: string }).ch;
      const dch = digits.pop();
      fill[intPh[j]] = dch ?? (ph === "0" ? "0" : ph === "?" ? " " : "");
    }
    if (digits.length) fill[intPh[0]] = digits.join("") + fill[intPh[0]];
    let s = "";
    for (let i = intPh[0]; i < intEnd; i++) {
      const t = toks[i];
      if (t.k === "d") s += fill[i];
      else if (t.k === "lit") s += t.s;
    }
    intOut = [s];
  }
  let out = "";
  let decI = 0;
  let expDone = false;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (i === intPh[0]) {
      out += intOut[0];
      continue;
    }
    if (literalInside && i > intPh[0] && i < intEnd) continue;
    switch (t.k) {
      case "lit":
        out += t.s;
        break;
      case "text":
        out += text ?? "";
        break;
      case "pct":
        out += "%";
        break;
      case "dot":
        out += ".";
        break;
      case "comma":
        if (i >= intEnd && i < decEnd) out += ",";
        break;
      case "d":
        if (i > intEnd && i < decEnd) out += decChars[decI++] ?? "";
        else if (expIdx >= 0 && i > expIdx && !expDone) {
          expDone = true;
          out += String(Math.abs(exp)).padStart(expPh.length, "0");
        }
        break;
      case "exp":
        out += "E" + (exp < 0 ? "-" : t.sign === "+" ? "+" : "");
        break;
    }
  }
  const zero = !/[1-9]/.test(out);
  return (signed && v < 0 && !zero ? "-" : "") + out;
}

export type Formatted = { text: string; color?: string };

/** Format any cell value with a number format. */
export function formatValue(v: Scalar, nf?: string): Formatted {
  if (v === null || v === undefined) return { text: "" };
  if (isErr(v)) return { text: v.e };
  if (typeof v === "boolean") return { text: v ? "TRUE" : "FALSE" };
  if (typeof v === "string") {
    if (!nf || nf === "General" || nf === "@") return { text: v };
    const secs = sections(nf);
    const ts = secs.length >= 4 ? secs[3] : secs.find((s) => s.hasText);
    if (!ts) return { text: v };
    let s = "";
    for (const t of ts.toks) if (t.k === "lit") s += t.s;
      else if (t.k === "text") s += v;
    return { text: s, color: ts.color };
  }
  if (!isFinite(v)) return { text: "#NUM!" };
  if (!nf || nf === "General" || nf === "@") return { text: generalNumber(v) };
  const secs = sections(nf);
  let sec = secs[0];
  let signed = true;
  if (secs[0].cond || (secs[1] && secs[1].cond)) {
    // conditional sections like [>=100]
    const test = (c: { op: string; v: number }) =>
      c.op === "<" ? v < c.v : c.op === "<=" ? v <= c.v : c.op === ">" ? v > c.v : c.op === ">=" ? v >= c.v : c.op === "=" ? v === c.v : v !== c.v;
    if (secs[0].cond && test(secs[0].cond)) sec = secs[0];
    else if (secs[1]?.cond && test(secs[1].cond)) sec = secs[1];
    else sec = secs[2] ?? secs[1] ?? secs[0];
    signed = sec === secs[0] && !secs[1];
  } else if (v < 0 && secs.length >= 2 && !secs[1].hasText) {
    sec = secs[1];
    signed = false;
  } else if (v === 0 && secs.length >= 3 && !secs[2].hasText) {
    sec = secs[2];
  }
  if (sec.isDate) return { text: formatDate(v, sec), color: sec.color };
  if (sec.toks.length === 0) return { text: "", color: sec.color };
  if (sec.toks.length === 1 && sec.toks[0].k === "lit" && /^general$/i.test(sec.toks[0].s.trim())) return { text: (signed ? "" : "") + generalNumber(signed ? v : Math.abs(v)), color: sec.color };
  return { text: formatNum(v, sec, signed), color: sec.color };
}

/** Change the number of decimals in a numeric format (for the +/- decimals buttons). */
export function adjustDecimals(nf: string | undefined, delta: number, sample: number): string {
  let f = !nf || nf === "General" ? guessDecimalsFormat(sample) : nf;
  if (isDateFormat(f)) return f;
  return splitSections(f)
    .map((sec) => {
      const m = /([0#?])(\.([0#?]*))?(?![\s\S]*[0#?])/.exec(sec);
      if (!m) return sec;
      const decs = m[3]?.length ?? 0;
      const n = Math.max(0, decs + delta);
      const rep = m[1] + (n ? "." + "0".repeat(n) : "");
      return sec.slice(0, m.index) + rep + sec.slice(m.index + m[0].length);
    })
    .join(";");
}

function guessDecimalsFormat(v: number): string {
  if (!isFinite(v) || Number.isInteger(v)) return "0";
  const s = generalNumber(v);
  const d = s.includes(".") ? s.split(".")[1].length : 0;
  return d ? "0." + "0".repeat(d) : "0";
}

const MON = MONTHS.map((m) => m.slice(0, 3).toLowerCase());

/**
 * Parse text the way a person types into a cell: numbers (1,234.5), percents, currency, ISO and m/d/y dates,
 * times, booleans. Returns the value and a format to apply when the text implied one.
 */
export function parseTyped(raw: string): { v: number | boolean; nf?: string } | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^(true|false)$/i.test(s)) return { v: s.toLowerCase() === "true" };
  let m: RegExpExecArray | null;
  if ((m = /^([-+])?\(?([$€£¥₹])?\s?([-+])?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[eE]([-+]?\d+))?\s?(%)?\)?$/.exec(s))) {
    const neg = m[1] === "-" || m[3] === "-" || (s.startsWith("(") && s.endsWith(")"));
    let n = parseFloat(m[4].replace(/,/g, "") + (m[5] ? "e" + m[5] : ""));
    if (!isFinite(n)) return null;
    if (neg) n = -n;
    if (m[6]) return { v: n / 100, nf: /\./.test(m[4]) ? "0.00%" : "0%" };
    if (m[2]) return { v: n, nf: `${m[2]}#,##0.00` };
    if (m[4].includes(",")) return { v: n, nf: /\./.test(m[4]) ? "#,##0.00" : "#,##0" };
    return { v: n };
  }
  // ISO date (and optional time)
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s))) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const v = partsToSerial(y, mo, d, +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
    return { v, nf: m[4] ? "yyyy-mm-dd hh:mm" : "yyyy-mm-dd" };
  }
  // m/d/yyyy
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s))) {
    const [mo, d] = [+m[1], +m[2]];
    let y = +m[3];
    if (y < 100) y += y < 30 ? 2000 : 1900;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return { v: partsToSerial(y, mo, d), nf: "m/d/yyyy" };
  }
  // "4 Dec 2026" / "Dec 4, 2026"
  if ((m = /^(\d{1,2})[ -]([A-Za-z]{3,9})[ -,]*(\d{4})$/.exec(s)) || (m = /^([A-Za-z]{3,9}) (\d{1,2}),? (\d{4})$/.exec(s))) {
    const dayFirst = /^\d/.test(m[1]);
    const mon = MON.indexOf((dayFirst ? m[2] : m[1]).slice(0, 3).toLowerCase());
    if (mon < 0) return null;
    return { v: partsToSerial(+m[3], mon + 1, +(dayFirst ? m[1] : m[2])), nf: "d mmm yyyy" };
  }
  // time
  if ((m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]m)?$/i.exec(s))) {
    let H = +m[1];
    if (m[4]) H = (H % 12) + (m[4].toLowerCase() === "pm" ? 12 : 0);
    if (H > 23 || +m[2] > 59) return null;
    return { v: (H * 3600 + +m[2] * 60 + +(m[3] ?? 0)) / 86400, nf: m[3] ? "h:mm:ss" : m[4] ? "h:mm AM/PM" : "h:mm" };
  }
  return null;
}

/** Number in a text value for arithmetic ("12", "1,200", "50%", "2026-01-31"). */
export function textToNumber(s: string): number | null {
  const p = parseTyped(s);
  return p && typeof p.v === "number" ? p.v : null;
}
