// Date format tokens (Day.js / Moment style) mapped to other formatting syntaxes.

export type TokKind =
  | "YYYY" | "YY" | "M" | "MM" | "MMM" | "MMMM" | "D" | "DD" | "DDDD" | "ddd" | "dddd"
  | "H" | "HH" | "h" | "hh" | "m" | "mm" | "s" | "ss" | "SSS" | "A" | "a"
  | "Z" | "ZZ" | "z" | "X" | "x" | "Q" | "W";
export type Tok = { k: TokKind } | { k: "lit"; v: string };

export const TOKENS: TokKind[] = ["YYYY", "YY", "MMMM", "MMM", "MM", "M", "DDDD", "DD", "D", "dddd", "ddd", "HH", "H", "hh", "h", "mm", "m", "ss", "s", "SSS", "A", "a", "ZZ", "Z", "z", "X", "x", "Q", "W"];

export type Syntax = "dayjs" | "datefns" | "strftime" | "java" | "dotnet" | "go" | "php" | "postgres" | "mysql";
export const SYNTAXES: Syntax[] = ["dayjs", "datefns", "strftime", "java", "dotnet", "go", "php", "postgres", "mysql"];

type Map = Partial<Record<TokKind, string>>;
const MAPS: Record<Syntax, Map> = {
  dayjs: Object.fromEntries(TOKENS.map((k) => [k, k])) as Map,
  datefns: { YYYY: "yyyy", YY: "yy", M: "M", MM: "MM", MMM: "MMM", MMMM: "MMMM", D: "d", DD: "dd", DDDD: "DDD", ddd: "EEE", dddd: "EEEE", H: "H", HH: "HH", h: "h", hh: "hh", m: "m", mm: "mm", s: "s", ss: "ss", SSS: "SSS", A: "a", a: "aaa", Z: "xxx", ZZ: "xx", z: "zzz", X: "t", x: "T", Q: "Q", W: "I" },
  strftime: { YYYY: "%Y", YY: "%y", M: "%-m", MM: "%m", MMM: "%b", MMMM: "%B", D: "%-d", DD: "%d", DDDD: "%j", ddd: "%a", dddd: "%A", H: "%-H", HH: "%H", h: "%-I", hh: "%I", m: "%-M", mm: "%M", s: "%-S", ss: "%S", SSS: "%f", A: "%p", Z: "%:z", ZZ: "%z", z: "%Z", X: "%s", W: "%V" },
  java: { YYYY: "uuuu", YY: "uu", M: "M", MM: "MM", MMM: "MMM", MMMM: "MMMM", D: "d", DD: "dd", DDDD: "DDD", ddd: "EEE", dddd: "EEEE", H: "H", HH: "HH", h: "h", hh: "hh", m: "m", mm: "mm", s: "s", ss: "ss", SSS: "SSS", A: "a", Z: "xxx", ZZ: "xx", z: "z", Q: "Q" },
  dotnet: { YYYY: "yyyy", YY: "yy", M: "%M", MM: "MM", MMM: "MMM", MMMM: "MMMM", D: "%d", DD: "dd", ddd: "ddd", dddd: "dddd", H: "%H", HH: "HH", h: "%h", hh: "hh", m: "%m", mm: "mm", s: "%s", ss: "ss", SSS: "fff", A: "tt", Z: "zzz" },
  go: { YYYY: "2006", YY: "06", M: "1", MM: "01", MMM: "Jan", MMMM: "January", D: "2", DD: "02", DDDD: "002", ddd: "Mon", dddd: "Monday", HH: "15", h: "3", hh: "03", m: "4", mm: "04", s: "5", ss: "05", SSS: "000", A: "PM", a: "pm", Z: "-07:00", ZZ: "-0700", z: "MST" },
  php: { YYYY: "Y", YY: "y", M: "n", MM: "m", MMM: "M", MMMM: "F", D: "j", DD: "d", ddd: "D", dddd: "l", H: "G", HH: "H", h: "g", hh: "h", mm: "i", ss: "s", SSS: "v", A: "A", a: "a", Z: "P", ZZ: "O", z: "T", X: "U", W: "W" },
  postgres: { YYYY: "YYYY", YY: "YY", M: "FMMM", MM: "MM", MMM: "Mon", MMMM: "FMMonth", D: "FMDD", DD: "DD", DDDD: "DDD", ddd: "Dy", dddd: "FMDay", H: "FMHH24", HH: "HH24", h: "FMHH12", hh: "HH12", m: "FMMI", mm: "MI", s: "FMSS", ss: "SS", SSS: "MS", A: "AM", a: "am", Z: "OF", z: "TZ", Q: "Q", W: "IW" },
  mysql: { YYYY: "%Y", YY: "%y", M: "%c", MM: "%m", MMM: "%b", MMMM: "%M", D: "%e", DD: "%d", DDDD: "%j", ddd: "%a", dddd: "%W", H: "%k", HH: "%H", h: "%l", hh: "%h", mm: "%i", ss: "%s", SSS: "%f", A: "%p", W: "%v" },
};

/** Notes for mappings that are close but not exact. Keys: `${syntax}:${token}`. */
export const NOTES: Record<string, string> = {
  "strftime:M": "noPadUnix",
  "strftime:D": "noPadUnix",
  "strftime:H": "noPadUnix",
  "strftime:h": "noPadUnix",
  "strftime:m": "noPadUnix",
  "strftime:s": "noPadUnix",
  "strftime:Z": "pyColonZ",
  "strftime:X": "unixS",
  "go:SSS": "goFrac",
  "java:YYYY": "javaU",
  "dotnet:M": "dotnetPct",
  "php:SSS": "phpV",
  "strftime:SSS": "pyMicro",
  "mysql:SSS": "mysqlMicro",
};

export function parsePattern(p: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < p.length) {
    if (p[i] === "[") {
      const j = p.indexOf("]", i);
      const v = j < 0 ? p.slice(i + 1) : p.slice(i + 1, j);
      out.push({ k: "lit", v });
      i = j < 0 ? p.length : j + 1;
      continue;
    }
    const tok = TOKENS.find((k) => p.startsWith(k, i));
    if (tok) {
      out.push({ k: tok });
      i += tok.length;
    } else {
      const last = out[out.length - 1];
      if (last && last.k === "lit") last.v += p[i];
      else out.push({ k: "lit", v: p[i] });
      i++;
    }
  }
  return out;
}

const isLetter = (ch: string) => /\p{L}/u.test(ch);

function lit(v: string, s: Syntax, prev: Tok | undefined): string {
  if (!v) return "";
  switch (s) {
    case "dayjs":
      return /[A-Za-z]/.test(v) ? `[${v}]` : v;
    case "datefns":
    case "java":
      return /[A-Za-z']/.test(v) ? `'${v.replace(/'/g, "''")}'` : v;
    case "dotnet":
      return /[A-Za-z:/%\\'"]/.test(v) ? v.replace(/[A-Za-z%\\'"]/g, (ch) => "\\" + ch) : v;
    case "strftime":
    case "mysql":
      return v.replace(/%/g, "%%");
    case "php":
      return [...v].map((ch) => (isLetter(ch) || ch === "\\" ? "\\" + ch : ch)).join("");
    case "postgres":
      return /[A-Za-z]/.test(v) ? `"${v.replace(/"/g, '\\"')}"` : v;
    case "go":
      void prev;
      return v;
  }
}

export type Rendered = { pattern: string; missing: TokKind[]; notes: string[] };

export function render(toks: Tok[], s: Syntax): Rendered {
  const missing: TokKind[] = [];
  const notes = new Set<string>();
  let out = "";
  toks.forEach((tk, i) => {
    if (tk.k === "lit") {
      out += lit(tk.v, s, toks[i - 1]);
      return;
    }
    let m = MAPS[s][tk.k];
    if (s === "go" && tk.k === "SSS") {
      const prev = toks[i - 1];
      if (!(prev && prev.k === "lit" && /[.,]$/.test(prev.v))) m = undefined;
    }
    if (s === "dotnet" && m?.startsWith("%") && toks.length > 1) m = m.slice(1);
    if (m === undefined) {
      missing.push(tk.k);
      return;
    }
    const n = NOTES[`${s}:${tk.k}`];
    if (n && !(s === "dotnet" && toks.length > 1)) notes.add(n);
    out += m;
  });
  if (s === "go" && toks.some((tk) => tk.k === "lit" && /\d|Jan|Mon|MST|PM/.test(tk.v))) notes.add("goLiteral");
  return { pattern: out, missing, notes: [...notes] };
}

// ---- Formatting for the preview -------------------------------------------------------------

const pad = (n: number, w = 2) => String(Math.abs(n)).padStart(w, "0");

function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7);
}

export function formatDate(toks: Tok[], d: Date, locale: string | undefined) {
  const mon = (style: "short" | "long") => new Intl.DateTimeFormat(locale, { month: style }).format(d);
  const wd = (style: "short" | "long") => new Intl.DateTimeFormat(locale, { weekday: style }).format(d);
  const offMin = -d.getTimezoneOffset();
  const off = (colon: boolean) => `${offMin >= 0 ? "+" : "-"}${pad(Math.floor(Math.abs(offMin) / 60))}${colon ? ":" : ""}${pad(Math.abs(offMin) % 60)}`;
  const zoneAbbr = () => new Intl.DateTimeFormat("en-US", { timeZoneName: "short" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "";
  const doy = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 86400000);
  const h12 = d.getHours() % 12 || 12;
  return toks
    .map((tk) => {
      switch (tk.k) {
        case "lit": return tk.v;
        case "YYYY": return String(d.getFullYear()).padStart(4, "0");
        case "YY": return pad(d.getFullYear() % 100);
        case "M": return String(d.getMonth() + 1);
        case "MM": return pad(d.getMonth() + 1);
        case "MMM": return mon("short");
        case "MMMM": return mon("long");
        case "D": return String(d.getDate());
        case "DD": return pad(d.getDate());
        case "DDDD": return pad(doy, 3);
        case "ddd": return wd("short");
        case "dddd": return wd("long");
        case "H": return String(d.getHours());
        case "HH": return pad(d.getHours());
        case "h": return String(h12);
        case "hh": return pad(h12);
        case "m": return String(d.getMinutes());
        case "mm": return pad(d.getMinutes());
        case "s": return String(d.getSeconds());
        case "ss": return pad(d.getSeconds());
        case "SSS": return pad(d.getMilliseconds(), 3);
        case "A": return d.getHours() < 12 ? "AM" : "PM";
        case "a": return d.getHours() < 12 ? "am" : "pm";
        case "Z": return off(true);
        case "ZZ": return off(false);
        case "z": return zoneAbbr();
        case "X": return String(Math.floor(d.getTime() / 1000));
        case "x": return String(d.getTime());
        case "Q": return String(Math.floor(d.getMonth() / 3) + 1);
        case "W": return String(isoWeek(d));
      }
    })
    .join("");
}

// ---- Guessing a pattern from an example date string ---------------------------------------

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export function guessPattern(example: string, dayFirst: boolean): string {
  let s = example.trim();
  if (/^\d{10}$/.test(s)) return "X";
  if (/^\d{13}$/.test(s)) return "x";
  let tz = "";
  if (s.includes(":")) {
    const m = /(?:(Z)|([+-]\d{2}:\d{2})|([+-]\d{4})|(\s?)([A-Z]{2,5}))$/.exec(s);
    if (m && !/^(AM|PM)$/.test(m[5] ?? "")) {
      tz = m[1] ? "[Z]" : m[2] ? "Z" : m[3] ? "ZZ" : `${m[4]}z`;
      s = s.slice(0, m.index);
    }
  }
  const hasAmPm = /(am|pm)$/i.test(s) || /\b(am|pm)\b/i.test(s);
  const parts = s.match(/\d+|[A-Za-z]+|[^\dA-Za-z]+/g) ?? [];
  const out: string[] = [];
  const dateNums: { idx: number; len: number; val: number }[] = [];
  let inTime = false;
  let timeIdx = 0;
  parts.forEach((p, i) => {
    const prev = parts[i - 1] ?? "";
    const next = parts[i + 1] ?? "";
    if (/^\d+$/.test(p)) {
      if (inTime && timeIdx >= 3 && /^[.,]$/.test(prev)) {
        out.push("SSS");
        return;
      }
      if (next === ":" || prev === ":") {
        inTime = true;
        const kind = timeIdx === 0 ? (hasAmPm ? "h" : "H") : timeIdx === 1 ? "m" : "s";
        out.push(p.length === 2 ? kind + kind : kind);
        timeIdx++;
        return;
      }
      if (p.length === 4) {
        out.push("YYYY");
        return;
      }
      dateNums.push({ idx: out.length, len: p.length, val: Number(p) });
      out.push("?");
      return;
    }
    if (/^[A-Za-z]+$/.test(p)) {
      const low = p.toLowerCase();
      const mi = MONTHS.findIndex((m) => m === low || (low.length >= 3 && m.startsWith(low)));
      const di = DAYS.findIndex((d) => d === low || (low.length >= 3 && d.startsWith(low)));
      if (low === "am" || low === "pm") out.push(p === p.toUpperCase() ? "A" : "a");
      else if (mi >= 0) out.push(low.length > 4 ? "MMMM" : "MMM");
      else if (di >= 0) out.push(low.length > 3 ? "dddd" : "ddd");
      else out.push(`[${p}]`);
      return;
    }
    out.push(p);
  });
  const hasMonthName = out.includes("MMM") || out.includes("MMMM");
  const yearIdx = out.indexOf("YYYY");
  let roles: string[];
  const n = dateNums.map((d) => d.val);
  if (hasMonthName) roles = dateNums.map((d, j) => (j === 0 && d.len <= 2 && yearIdx !== -1 ? "D" : j === 0 ? "D" : "Y"));
  else if (dateNums.length === 2) {
    const yearFirst = yearIdx >= 0 && yearIdx < dateNums[0].idx;
    const first = yearFirst ? (dayFirst && n[0] <= 12 && n[1] > 12 ? "M" : n[0] > 12 ? "D" : "M") : n[0] > 12 || (dayFirst && n[1] <= 12) ? "D" : "M";
    roles = [first, first === "M" ? "D" : "M"];
  } else if (dateNums.length === 3) roles = n[0] > 31 ? ["Y", "M", "D"] : dayFirst || n[0] > 12 ? ["D", "M", "Y"] : ["M", "D", "Y"];
  else roles = dateNums.map(() => "D");
  dateNums.forEach((d, j) => {
    const r = roles[j];
    out[d.idx] = r === "Y" ? (d.len >= 4 ? "YYYY" : "YY") : d.len === 2 ? r + r : r;
  });
  return out.join("") + tz;
}
