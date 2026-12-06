// Natural language notepad calculator engine (Numi style). One line in, one answer out, top to bottom,
// with a shared mathjs scope. Natural language is rewritten into mathjs syntax; dates and time zones have
// their own small evaluator. Pure apart from the mathjs instance it is given; unit-checked in node.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { MathJsInstance } from "mathjs";

export type Out =
  | { kind: "empty" }
  | { kind: "comment"; heading?: boolean }
  | { kind: "value"; text: string; value?: unknown }
  | { kind: "pending" }
  | { kind: "error"; text: string };

export type RatesState = "none" | "loading" | "ok" | "error";
export type Ctx = { codes: Set<string>; rates: RatesState; now: Date; decimals: number | null; zones: string[] };

export const POPULAR_CODES = "usd eur gbp jpy inr pkr aud cad chf cny aed sar ngn bdt egp try brl mxn zar sek nok dkk pln krw sgd hkd nzd thb idr php myr czk huf ils kes ghs".split(" ");
const SYMBOLS: Record<string, string> = { $: "USD", "€": "EUR", "£": "GBP", "¥": "JPY", "₹": "INR", "₨": "PKR", "₩": "KRW", "₺": "TRY", "₦": "NGN", "₱": "PHP", "₪": "ILS" };
const CUR_WORDS: [RegExp, string][] = [
  [/\b(dollars?|bucks)\b/gi, "USD"],
  [/\beuros?\b/gi, "EUR"],
  [/\byen\b/gi, "JPY"],
];

/** Make a fresh mathjs instance and, when rates are given (units of each code per 1 EUR), add currencies as units. */
export function makeMath(mathjs: typeof import("mathjs"), rates: Record<string, number> | null): { math: MathJsInstance; added: Set<string> } {
  const math = mathjs.create(mathjs.all, { number: "number", precision: 14 }) as MathJsInstance;
  const added = new Set<string>();
  for (const [name, def] of [
    ["mph", "1 mi/h"],
    ["kph", "1 km/h"],
    ["kmh", "1 km/h"],
  ] as const)
    try {
      math.createUnit(name, def);
    } catch {}
  if (rates && rates.EUR) {
    try {
      math.createUnit("EUR");
      added.add("EUR");
    } catch {}
    for (const [code, r] of Object.entries(rates)) {
      if (code === "EUR" || !(r > 0)) continue;
      try {
        math.createUnit(code, { definition: `${1 / r} EUR` });
        added.add(code);
      } catch {
        /* clashes with a mathjs unit: skip */
      }
    }
  }
  return { math, added };
}

const NUM = String.raw`\d+(?:\.\d+)?`;

/** Natural language -> mathjs. Returns the rewritten text and whether the answer is a percentage. */
export function rewrite(src: string, codes: Set<string>): { expr: string; percent: boolean } {
  let s = ` ${src} `;
  // 1,250,000 -> 1250000 (not inside function argument lists like max(1, 2))
  s = s.replace(/(\d{1,3})((?:,\d{3})+)(?![\d,])/g, (_, a: string, b: string) => a + b.replace(/,/g, ""));
  // Currency symbols before or after a number.
  s = s.replace(/([$€£¥₹₨₩₺₦₱₪])\s?(\d[\d.]*)\s*(k|thousand|million|billion|bn|m)?\b/g, (_, sym: string, n: string, mag?: string) => ` (${n}${mag ? ` ${mag}` : ""}) ${SYMBOLS[sym]} `);
  s = s.replace(/(\d[\d.]*)\s?([$€£¥₹₨₩₺₦₱₪])/g, (_, n: string, sym: string) => `${n} ${SYMBOLS[sym]} `);
  s = s.replace(/\bRs\.?\s?(\d[\d.]*)/g, "$1 PKR");
  for (const [re, code] of CUR_WORDS) s = s.replace(re, code);
  // Lowercase currency codes (only well-known ones, so words like "all" and "cup" stay words).
  s = s.replace(/\b([a-z]{3})\b/g, (m: string) => (POPULAR_CODES.includes(m) && codes.has(m.toUpperCase()) ? m.toUpperCase() : m));
  // Magnitudes.
  s = s.replace(new RegExp(`(${NUM})\\s*k\\b`, "g"), "($1 * 1000)");
  s = s.replace(new RegExp(`(${NUM})\\s*(thousand)\\b`, "gi"), "($1 * 1e3)");
  s = s.replace(new RegExp(`(${NUM})\\s*(million|m(?=\\s+[A-Z]{3}\\b))\\b`, "gi"), "($1 * 1e6)");
  s = s.replace(new RegExp(`(${NUM})\\s*(billion|bn)\\b`, "gi"), "($1 * 1e9)");
  // Operator words.
  s = s
    .replace(/\bmultiplied by\b/gi, "*")
    .replace(/\btimes\b/gi, "*")
    .replace(/\bdivided by\b/gi, "/")
    .replace(/\bplus\b/gi, "+")
    .replace(/\bminus\b/gi, "-")
    .replace(/\bto the power of\b/gi, "^")
    .replace(/\bsquared\b/gi, "^2")
    .replace(/\bcubed\b/gi, "^3")
    .replace(/\bsquare root of\b|\bsqrt of\b/gi, "sqrt ")
    .replace(/(\d|\))\s*[x×]\s*(?=[\d(])/g, "$1 * ")
    .replace(/÷/g, "/");
  // Temperatures.
  s = s.replace(/°\s*C\b|\bcelsius\b/gi, " degC").replace(/°\s*F\b|\bfahrenheit\b/gi, " degF");
  s = s.replace(/(\d)\s*C\b/g, "$1 degC").replace(/(\d)\s*F\b/g, "$1 degF");
  if (/deg[CF]/.test(s)) s = s.replace(/\b(to|in|as|into)\s+([CF])\b/g, (_, k: string, u: string) => `${k} deg${u}`);
  // "2 hours 30 minutes", "5 feet 11 inches": adjacent quantities add up.
  const OPS = /^(to|in|as|of|off|on|x|into|and|plus|minus|times|mod|per)$/i;
  s = s.replace(/(\d+(?:\.\d+)?)\s*([a-zA-Z]+)\s+(\d+(?:\.\d+)?)\s*([a-zA-Z]+)/g, (all, a: string, u: string, b: string, v: string) => (OPS.test(u) || OPS.test(v) ? all : `(${a} ${u} + ${b} ${v})`));
  // Percent phrases.
  let percent = false;
  const ofPct = s.match(/^(.+?)\s+(?:as\s+(?:a\s+)?%|is\s+what\s+(?:%|percent))\s+of\s+(.+)$/i);
  if (ofPct) {
    percent = true;
    s = ` (${ofPct[1]}) / (${ofPct[2]}) * 100 `;
  }
  s = s.replace(new RegExp(`(${NUM}|[A-Za-z_]\\w*)\\s*(?:%|percent)\\s+off\\s+(.+)$`, "i"), (_, p: string, rest: string) => `(${rest}) * (1 - ${p} / 100)`);
  s = s.replace(new RegExp(`(${NUM}|[A-Za-z_]\\w*)\\s*(?:%|percent)\\s+on\\s+(.+)$`, "i"), (_, p: string, rest: string) => `(${rest}) * (1 + ${p} / 100)`);
  s = s.replace(new RegExp(`(${NUM}|[A-Za-z_]\\w*)\\s*(?:%|percent)\\s+of\\s+(.+)$`, "i"), (_, p: string, rest: string) => `(${p} / 100) * (${rest})`);
  s = s.replace(new RegExp(`(${NUM})\\s*percent\\b`, "gi"), "$1%");
  // Conversions: "as" and "into" mean "to" (mathjs already knows "to" and "in").
  s = s.replace(/\s(as|into)\s/gi, " to ");
  return { expr: s.trim(), percent };
}

// ---------- dates and time zones ----------

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
type DateVal = { d: Date; time: boolean };

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function parseDateAtom(s: string, now: Date): DateVal | null {
  const x = s.trim().toLowerCase();
  if (x === "today") return { d: startOfDay(now), time: false };
  if (x === "now") return { d: new Date(now), time: true };
  if (x === "tomorrow" || x === "yesterday") {
    const d = startOfDay(now);
    d.setDate(d.getDate() + (x === "tomorrow" ? 1 : -1));
    return { d, time: false };
  }
  let m = x.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ t](\d{1,2}):(\d{2}))?$/);
  if (m) return { d: new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0), time: !!m[4] };
  m = x.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s*(\d{4})?$/);
  if (m && MONTHS.includes(m[2])) return { d: new Date(m[3] ? +m[3] : now.getFullYear(), MONTHS.indexOf(m[2]), +m[1]), time: false };
  m = x.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{4})?$/);
  if (m && MONTHS.includes(m[1])) return { d: new Date(m[3] ? +m[3] : now.getFullYear(), MONTHS.indexOf(m[1]), +m[2]), time: false };
  return null;
}

const STEP = /^\s*([+-])\s*(\d+(?:\.\d+)?)\s*(years?|yrs?|months?|weeks?|wks?|days?|d|hours?|hrs?|h|minutes?|mins?)\b/i;

/** "today + 3 weeks - 2 days" -> a date. */
export function parseDateExpr(s: string, now: Date): DateVal | null {
  const m = s.match(/^\s*(today|now|tomorrow|yesterday|\d{4}-\d{1,2}-\d{1,2}(?:[ tT]\d{1,2}:\d{2})?|\d{1,2}\s+[a-z]{3}[a-z]*\.?,?(?:\s*\d{4})?|[a-z]{3}[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{4})?)/i);
  if (!m) return null;
  const base = parseDateAtom(m[1], now);
  if (!base) return null;
  let rest = s.slice(m[0].length);
  const d = new Date(base.d);
  let time = base.time;
  while (rest.trim()) {
    const st = rest.match(STEP);
    if (!st) return null;
    const n = Number(st[2]) * (st[1] === "-" ? -1 : 1);
    const u = st[3].toLowerCase();
    if (u.startsWith("y")) d.setFullYear(d.getFullYear() + n);
    else if (u.startsWith("mo")) {
      const day = d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + n);
      d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    } else if (u.startsWith("w")) d.setDate(d.getDate() + 7 * n);
    else if (u === "d" || u.startsWith("day")) d.setDate(d.getDate() + n);
    else if (u.startsWith("h")) {
      d.setTime(d.getTime() + n * 3600e3);
      time = true;
    } else {
      d.setTime(d.getTime() + n * 60e3);
      time = true;
    }
    rest = rest.slice(st[0].length);
  }
  return { d, time };
}

export function fmtDate(v: DateVal): string {
  const o: Intl.DateTimeFormatOptions = { weekday: "short", year: "numeric", month: "short", day: "numeric" };
  if (v.time) Object.assign(o, { hour: "2-digit", minute: "2-digit", hour12: false });
  return new Intl.DateTimeFormat("en-GB", o).format(v.d);
}

const ZONE_ALIAS: Record<string, string> = { nyc: "America/New_York", "new york": "America/New_York", la: "America/Los_Angeles", sf: "America/Los_Angeles", "san francisco": "America/Los_Angeles", utc: "UTC", gmt: "UTC", london: "Europe/London", dubai: "Asia/Dubai", delhi: "Asia/Kolkata", india: "Asia/Kolkata", mumbai: "Asia/Kolkata", beijing: "Asia/Shanghai", pakistan: "Asia/Karachi", lahore: "Asia/Karachi", islamabad: "Asia/Karachi" };

export function findZone(q: string, zones: string[]): string | null {
  const x = q.trim().toLowerCase().replace(/\s+/g, " ");
  if (ZONE_ALIAS[x]) return ZONE_ALIAS[x];
  const exact = zones.find((z) => z.toLowerCase() === x || z.split("/").pop()!.replace(/_/g, " ").toLowerCase() === x);
  return exact ?? zones.find((z) => z.toLowerCase().replace(/_/g, " ").includes(x)) ?? null;
}

const DAY = 86400e3;
function evalDateLine(line: string, ctx: Ctx): Out | null {
  const x = line.trim();
  let m = x.match(/^(?:time|now)\s+in\s+(.+)$/i);
  if (m) {
    const z = findZone(m[1], ctx.zones);
    if (!z) return { kind: "error", text: "unknown place" };
    const t = new Intl.DateTimeFormat("en-GB", { timeZone: z, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(ctx.now);
    return { kind: "value", text: `${t} (${z.replace(/_/g, " ")})` };
  }
  m = x.match(/^(?:days?|weeks?)\s+(until|till|to|since|from)\s+(.+)$/i);
  if (m) {
    const d = parseDateExpr(m[2], ctx.now);
    if (!d) return null;
    const diff = Math.round((startOfDay(d.d).getTime() - startOfDay(ctx.now).getTime()) / DAY) * (/since|from/i.test(m[1]) ? -1 : 1);
    const weeks = /^weeks/i.test(x);
    return { kind: "value", text: weeks ? `${(diff / 7).toFixed(1).replace(/\.0$/, "")} weeks` : `${diff} days`, value: diff };
  }
  // date - date
  const parts = x.split(/\s+-\s+/);
  if (parts.length === 2) {
    const a = parseDateExpr(parts[0], ctx.now);
    const b = parseDateExpr(parts[1], ctx.now);
    if (a && b && !STEP.test(` - ${parts[1]}`)) {
      const days = Math.round((startOfDay(a.d).getTime() - startOfDay(b.d).getTime()) / DAY);
      return { kind: "value", text: `${days} days`, value: days };
    }
  }
  const d = parseDateExpr(x, ctx.now);
  if (d) return { kind: "value", text: fmtDate(d) };
  return null;
}

// ---------- formatting ----------

export function fmtNum(n: number, decimals: number | null): string {
  if (!Number.isFinite(n)) return n > 0 ? "∞" : n < 0 ? "-∞" : "NaN";
  if (decimals != null) return new Intl.NumberFormat("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n);
  const a = Math.abs(n);
  if (a !== 0 && (a >= 1e15 || a < 1e-6)) return n.toExponential(6).replace(/\.?0+e/, "e");
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 10 }).format(Number(n.toPrecision(12)));
}

function fmtValue(math: MathJsInstance, v: any, currencies: Set<string>, decimals: number | null, percent: boolean): string | null {
  const m = math as any;
  if (v == null) return null;
  if (typeof v === "number") return fmtNum(v, decimals) + (percent ? "%" : "");
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "function") return null;
  if (m.isUnit?.(v)) {
    const units = v.formatUnits?.() as string;
    if (units && currencies.has(units.trim())) return `${fmtNum(v.toNumber(units), decimals ?? 2)} ${units.trim()}`;
    try {
      if (units && v.value != null) {
        const n = v.toNumber(units);
        const shown = decimals == null ? fmtNum(Number(n.toFixed(Math.abs(n) < 0.01 ? 8 : 4)), null) : fmtNum(n, decimals);
        return `${shown} ${units.replace(/\bdegC\b/g, "°C").replace(/\bdegF\b/g, "°F")}`;
      }
    } catch {}
    return math.format(v, { precision: 10 });
  }
  if (m.isResultSet?.(v)) return v.entries.length ? fmtValue(math, v.entries[v.entries.length - 1], currencies, decimals, percent) : null;
  return math.format(v, { precision: 10 });
}

const SUM_WORDS = /^(sum|total|subtotal|average|avg|mean)(?:\s+(?:in|to|as|into)\s+(.+))?$/i;

/** Evaluate every line. `math` must be made with makeMath; `currencies` are the codes it registered. */
export function evaluateSheet(math: MathJsInstance, currencies: Set<string>, lines: string[], ctx: Ctx): Out[] {
  const m = math as any;
  const scope = new Map<string, unknown>();
  const out: Out[] = [];
  let block: unknown[] = [];
  let prev: unknown = undefined;
  for (const raw of lines) {
    let line = raw.replace(/\s\/\/.*$|^\/\/.*$/, "").trim();
    if (!line) {
      out.push({ kind: raw.trim() ? "comment" : "empty" });
      if (!raw.trim()) block = [];
      continue;
    }
    if (line.startsWith("#")) {
      out.push({ kind: "comment", heading: true });
      block = [];
      continue;
    }
    // "Rent: 1200" -> the label is just a note.
    const lab = line.match(/^([A-Za-z][^:=()]{0,40}?):\s*(.*)$/);
    if (lab && !/^(time|now)\b/i.test(line)) {
      line = lab[2].trim();
      if (!line) {
        out.push({ kind: "comment" });
        continue;
      }
    }
    const sumM = line.match(SUM_WORDS);
    if (sumM) {
      const avg = /^(average|avg|mean)\b/i.test(line);
      let acc: any = undefined;
      let n = 0;
      for (const v of block) {
        try {
          acc = acc === undefined ? v : m.add(acc, v);
          n++;
        } catch {
          /* mixed dimensions: skip */
        }
      }
      if (acc === undefined) {
        out.push({ kind: "error", text: "nothing to add above" });
        continue;
      }
      let res = avg ? m.divide(acc, n) : acc;
      if (sumM[2]) {
        try {
          res = m.evaluate(`x to ${rewrite(sumM[2], ctx.codes).expr}`, new Map([["x", res]]));
        } catch {
          out.push({ kind: "error", text: "cannot convert the total" });
          continue;
        }
      }
      const text = fmtValue(math, res, currencies, ctx.decimals, false);
      out.push(text ? { kind: "value", text, value: res } : { kind: "empty" });
      prev = res;
      continue;
    }
    if (/^\d{1,2}:\d{2}(\s*(am|pm))?$/i.test(line)) {
      out.push({ kind: "comment" });
      continue;
    }
    const dateOut = evalDateLine(line, ctx);
    if (dateOut) {
      out.push(dateOut);
      if (dateOut.kind === "value" && typeof dateOut.value === "number") {
        block.push(dateOut.value);
        prev = dateOut.value;
      }
      continue;
    }
    let { expr, percent } = rewrite(line, ctx.codes);
    const usesCurrency = [...expr.matchAll(/\b[A-Z]{3}\b/g)].some((x) => ctx.codes.has(x[0]));
    if (usesCurrency && !currencies.size) {
      out.push(ctx.rates === "loading" || ctx.rates === "none" ? { kind: "pending" } : { kind: "error", text: "no exchange rates (offline?)" });
      continue;
    }
    if (prev !== undefined) {
      scope.set("prev", prev);
      scope.set("ans", prev);
    }
    try {
      let v: unknown;
      // Words the engine does not know ("4 nights x 95") are notes: drop them one at a time and retry.
      let src = line;
      let firstErr: unknown = null;
      for (let tries = 0; ; tries++) {
        try {
          v = math.evaluate(expr, scope);
          break;
        } catch (e) {
          firstErr ??= e;
          const w = String((e as Error)?.message ?? "").match(/Undefined symbol ([A-Za-z]{2,})/)?.[1];
          // Only a word right after a number counts as a note; a lone unknown word is likely a typo'd variable.
          const near = new RegExp(`(\\d\\s*)${w}\\b`);
          if (!w || tries > 3 || !near.test(src)) throw firstErr;
          src = src.replace(near, "$1 ");
          ({ expr, percent } = rewrite(src, ctx.codes));
        }
      }
      const text = fmtValue(math, v, currencies, ctx.decimals, percent);
      if (text == null) {
        out.push({ kind: "comment" });
        continue;
      }
      out.push({ kind: "value", text, value: v });
      if (typeof v === "number" || m.isUnit?.(v)) {
        block.push(v);
        prev = v;
      }
    } catch (e) {
      out.push({ kind: "error", text: shortError(String((e as Error)?.message ?? e)) });
    }
  }
  return out;
}

function shortError(msg: string): string {
  const u = msg.match(/Undefined symbol (\w+)/);
  if (u) return `unknown word "${u[1]}"`;
  if (/Units do not match|Unexpected type of argument/.test(msg)) return "units do not match";
  if (/Unexpected end of expression/.test(msg)) return "unfinished";
  return msg.length > 40 ? `${msg.slice(0, 40)}...` : msg;
}

export const SAMPLE = `# Trip budget
Flights: $640
Hotel: 4 nights x 95 EUR
Food: 30 EUR * 5
total in USD

# Shopping
Jacket: 120 - 25%
Tax: 8% of 90
20% off 80
40 as a % of 160

# Units
5 km in miles
72 F to C
3.5 GiB in MB
2 hours 30 minutes in minutes

# Dates
today + 3 weeks
days until 2027-01-01
time in Tokyo

# Variables
price = 18.50
qty = 12
price * qty
prev + 10%`;
