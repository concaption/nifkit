// Time zone helpers built on Intl (no tz database shipped).

const FALLBACK = ["UTC", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Sao_Paulo", "Europe/London", "Europe/Paris", "Europe/Berlin", "Europe/Moscow", "Africa/Cairo", "Africa/Lagos", "Asia/Dubai", "Asia/Karachi", "Asia/Kolkata", "Asia/Dhaka", "Asia/Bangkok", "Asia/Shanghai", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney", "Pacific/Auckland"];

export function allZones(): string[] {
  try {
    const z = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone");
    if (z?.length) return z.includes("UTC") ? z : ["UTC", ...z];
  } catch {
    /* old browser */
  }
  return FALLBACK;
}

export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function partsIn(d: Date, tz: string) {
  let f = dtfCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    dtfCache.set(tz, f);
  }
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(d)) if (p.type !== "literal") o[p.type] = Number(p.value);
  return o;
}

/** Offset of `tz` from UTC at instant `d`, in minutes (e.g. +300 for UTC+5). */
export function offsetMin(d: Date, tz: string): number {
  const p = partsIn(d, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

export function fmtOffset(min: number): string {
  const s = min < 0 ? "-" : "+";
  const a = Math.abs(min);
  return `UTC${s}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}

/** Wall-clock fields of `d` in `tz`. */
export function wall(d: Date, tz: string) {
  return partsIn(d, tz);
}

/** Convert a wall-clock time in `tz` to an instant. */
export function fromWall(y: number, mo: number, da: number, h: number, mi: number, tz: string): Date {
  const guess = Date.UTC(y, mo - 1, da, h, mi);
  let off = offsetMin(new Date(guess), tz);
  let t = guess - off * 60000;
  const off2 = offsetMin(new Date(t), tz);
  if (off2 !== off) t = guess - off2 * 60000;
  return new Date(t);
}

/** "Tokyo" from "Asia/Tokyo", "Argentina - Buenos Aires" from "America/Argentina/Buenos_Aires". */
export function cityOf(tz: string): string {
  const parts = tz.split("/");
  return parts.slice(1).join(" - ").replace(/_/g, " ") || tz;
}
