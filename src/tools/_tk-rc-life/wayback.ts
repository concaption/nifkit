// Wayback Machine availability API helpers for wayback-machine. Research: memory/discovery/tool-research/wayback-machine.md.
// The CDX and sparkline endpoints send no CORS header, so only /wayback/available is used.

export const AVAIL = "https://archive.org/wayback/available";

export type Snapshot = { url: string; raw: string; ts: string; date: Date; status: string };
type Resp = { archived_snapshots?: { closest?: { url: string; timestamp: string; status: string; available: boolean } } };

/** Clean user input into what the API should look up (scheme optional). null when it cannot be a URL. */
export function cleanUrl(input: string): string | null {
  let s = input.trim().replace(/^<|>$/g, "");
  if (!s || /\s/.test(s)) return null;
  s = s.replace(/^(https?:\/\/)?web\.archive\.org\/web\/\d+(?:[a-z]{2}_)?\/(.*)$/i, "$2");
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `http://${s}`);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return null;
    return s;
  } catch {
    return null;
  }
}

/** "20100102003410" -> Date (UTC). */
export function tsDate(ts: string): Date {
  const p = (a: number, b: number) => Number(ts.slice(a, b) || "0");
  return new Date(Date.UTC(p(0, 4), Math.max(0, p(4, 6) - 1), p(6, 8) || 1, p(8, 10), p(10, 12), p(12, 14)));
}
/** Date -> "YYYYMMDD" for the API. */
export const apiTs = (d: Date) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;

export function lookupUrl(url: string, ts?: string): string {
  const p = new URLSearchParams({ url });
  if (ts) p.set("timestamp", ts);
  return `${AVAIL}?${p}`;
}

/** Parse an availability answer into a snapshot (https links, plus the raw id_ link without the toolbar). */
export function parse(r: Resp): Snapshot | null {
  const c = r.archived_snapshots?.closest;
  if (!c?.available || !c.url || !c.timestamp) return null;
  const url = c.url.replace(/^http:\/\//, "https://");
  const raw = url.replace(`/web/${c.timestamp}/`, `/web/${c.timestamp}id_/`);
  return { url, raw, ts: c.timestamp, date: tsDate(c.timestamp), status: c.status };
}

export const calendarUrl = (url: string) => `https://web.archive.org/web/*/${url}`;
export const saveUrl = (url: string) => `https://web.archive.org/save/${url}`;

/** Years to probe for the timeline: from the first capture year to this year, 1 July of each. */
export function probeYears(first: Date, now = new Date()): number[] {
  const a = first.getUTCFullYear();
  const b = now.getUTCFullYear();
  const out: number[] = [];
  for (let y = a; y <= b; y++) out.push(y);
  return out;
}

/** Run tasks with a concurrency limit, reporting progress; stops when signal aborts. */
export async function pool<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>, onDone: (i: number, r: R | null) => void, signal?: AbortSignal) {
  let next = 0;
  const worker = async () => {
    while (next < items.length && !signal?.aborted) {
      const i = next++;
      try {
        onDone(i, await fn(items[i]));
      } catch {
        if (!signal?.aborted) onDone(i, null);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/** Whole years and months between two dates, for "N years ago". */
export function ageParts(d: Date, now = new Date()): { years: number; months: number; days: number } {
  let months = (now.getUTCFullYear() - d.getUTCFullYear()) * 12 + now.getUTCMonth() - d.getUTCMonth();
  if (now.getUTCDate() < d.getUTCDate()) months--;
  const days = Math.floor((now.getTime() - d.getTime()) / 86400000);
  return { years: Math.floor(Math.max(0, months) / 12), months: Math.max(0, months) % 12, days: Math.max(0, days) };
}

export function toCsv(rows: string[][]): string {
  return rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",")).join("\n") + "\n";
}
