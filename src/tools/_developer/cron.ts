// Cron expression parser and next-run calculator.
// Supports 5 fields (min hour dom month dow) or 6 (seconds first), names (JAN, MON),
// lists, ranges, steps, ?, L (last day of month), nL (last weekday n of month), n#k (k-th weekday n), and @macros.

export type FieldKind = "second" | "minute" | "hour" | "dom" | "month" | "dow";
export const RANGES: Record<FieldKind, [number, number]> = { second: [0, 59], minute: [0, 59], hour: [0, 23], dom: [1, 31], month: [1, 12], dow: [0, 7] };
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

export const MACROS: Record<string, string> = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};

export type Field = { kind: FieldKind; raw: string; values: Set<number>; any: boolean; last?: boolean; nth?: [number, number][]; lastDow?: number[] };
export type Cron = { fields: Field[]; hasSeconds: boolean; expanded: string };

export class CronError extends Error {
  constructor(
    public code: string,
    public field?: FieldKind,
    public token?: string,
  ) {
    super(code);
  }
}

function num(tok: string, kind: FieldKind): number {
  const up = tok.toUpperCase();
  if (kind === "month" && MONTHS.includes(up)) return MONTHS.indexOf(up) + 1;
  if (kind === "dow" && DAYS.includes(up)) return DAYS.indexOf(up);
  if (!/^\d+$/.test(tok)) throw new CronError("badValue", kind, tok);
  const n = Number(tok);
  const [lo, hi] = RANGES[kind];
  if (n < lo || n > hi) throw new CronError("outOfRange", kind, tok);
  return n;
}

function parseField(raw: string, kind: FieldKind): Field {
  const [lo, hi] = RANGES[kind];
  const f: Field = { kind, raw, values: new Set(), any: raw === "*" || raw === "?" };
  for (const part of raw.split(",")) {
    if (!part) throw new CronError("badValue", kind, raw);
    if (kind === "dom" && part.toUpperCase() === "L") {
      f.last = true;
      continue;
    }
    if (kind === "dow" && /^\w+#[1-5]$/.test(part)) {
      const [d, k] = part.split("#");
      (f.nth ??= []).push([num(d, kind) % 7, Number(k)]);
      continue;
    }
    if (kind === "dow" && /^\w+L$/i.test(part)) {
      (f.lastDow ??= []).push(num(part.slice(0, -1), kind) % 7);
      continue;
    }
    const [range, stepS] = part.split("/");
    let step = 1;
    if (stepS !== undefined) {
      if (!/^\d+$/.test(stepS) || Number(stepS) < 1) throw new CronError("badStep", kind, part);
      step = Number(stepS);
    }
    let a: number, b: number;
    if (range === "*" || range === "?") {
      a = lo;
      b = kind === "dow" ? 6 : hi;
    } else if (range.includes("-")) {
      const [x, y] = range.split("-");
      a = num(x, kind);
      b = num(y, kind);
      if (a > b && kind !== "dow") throw new CronError("badRange", kind, part);
    } else {
      a = num(range, kind);
      b = stepS !== undefined ? (kind === "dow" ? 6 : hi) : a;
    }
    if (a <= b) for (let v = a; v <= b; v += step) f.values.add(kind === "dow" ? v % 7 : v);
    else for (let v = a, i = 0; i <= (b + 7 - a) % 7; v++, i++) if (i % step === 0) f.values.add(v % 7); // wrap-around like FRI-MON
  }
  return f;
}

export function parseCron(expr: string): Cron {
  let e = expr.trim().replace(/\s+/g, " ");
  if (!e) throw new CronError("empty");
  if (e.startsWith("@")) {
    const m = MACROS[e.toLowerCase()];
    if (!m) throw new CronError(e.toLowerCase() === "@reboot" ? "reboot" : "badMacro", undefined, e);
    e = m;
  }
  const parts = e.split(" ");
  if (parts.length !== 5 && parts.length !== 6) throw new CronError("fieldCount", undefined, String(parts.length));
  const hasSeconds = parts.length === 6;
  const kinds: FieldKind[] = hasSeconds ? ["second", "minute", "hour", "dom", "month", "dow"] : ["minute", "hour", "dom", "month", "dow"];
  const fields = parts.map((p, i) => parseField(p, kinds[i]));
  if (!hasSeconds) fields.unshift({ kind: "second", raw: "0", values: new Set([0]), any: false });
  return { fields, hasSeconds, expanded: e };
}

const get = (c: Cron, k: FieldKind) => c.fields.find((f) => f.kind === k)!;

function dayMatches(c: Cron, y: number, mo: number, d: number, utc: boolean) {
  const dom = get(c, "dom");
  const dow = get(c, "dow");
  const date = utc ? new Date(Date.UTC(y, mo - 1, d)) : new Date(y, mo - 1, d);
  const wd = utc ? date.getUTCDay() : date.getDay();
  const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const domHit = dom.values.has(d) || (!!dom.last && d === dim);
  const dowHit = dow.values.has(wd) || !!dow.nth?.some(([w, k]) => w === wd && Math.ceil(d / 7) === k) || !!dow.lastDow?.some((w) => w === wd && d + 7 > dim);
  const domStar = dom.any;
  const dowStar = dow.any;
  if (domStar && dowStar) return true;
  if (domStar) return dowHit;
  if (dowStar) return domHit;
  return domHit || dowHit; // classic cron: either matches when both are restricted
}

/** Next `count` run times after `from` (ms). Searches up to ~8 years ahead. */
export function nextRuns(c: Cron, from: number, count: number, utc: boolean): Date[] {
  const out: Date[] = [];
  const mk = (y: number, mo: number, d: number, h: number, mi: number, s: number) => (utc ? new Date(Date.UTC(y, mo - 1, d, h, mi, s)) : new Date(y, mo - 1, d, h, mi, s));
  const secs = [...get(c, "second").values].sort((a, b) => a - b);
  const mins = [...get(c, "minute").values].sort((a, b) => a - b);
  const hours = [...get(c, "hour").values].sort((a, b) => a - b);
  const months = get(c, "month").values;
  const start = new Date(Math.floor(from / 1000) * 1000 + 1000);
  let y = utc ? start.getUTCFullYear() : start.getFullYear();
  const endY = y + 8;
  let first = true;
  const sm = (utc ? start.getUTCMonth() : start.getMonth()) + 1;
  const sd = utc ? start.getUTCDate() : start.getDate();
  for (; y <= endY && out.length < count; y++) {
    for (let mo = first ? sm : 1; mo <= 12 && out.length < count; mo++) {
      if (!months.has(mo)) {
        first = false;
        continue;
      }
      const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
      for (let d = first && mo === sm ? sd : 1; d <= dim && out.length < count; d++) {
        if (!dayMatches(c, y, mo, d, utc)) {
          first = false;
          continue;
        }
        for (const h of hours) {
          for (const mi of mins) {
            for (const s of secs) {
              const dt = mk(y, mo, d, h, mi, s);
              // skip times that do not exist locally (DST gap) or are in the past
              if (dt.getTime() < start.getTime()) continue;
              if (!utc && (dt.getHours() !== h || dt.getMinutes() !== mi)) continue;
              out.push(dt);
              if (out.length >= count) return out;
            }
          }
        }
        first = false;
      }
      first = false;
    }
    first = false;
  }
  return out;
}
