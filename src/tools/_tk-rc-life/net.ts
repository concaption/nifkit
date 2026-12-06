// Network helpers for the tk-rc-life packs (Raycast round): JSON GET with a timeout, typed failures and a small
// in-memory cache, plus a localStorage wrapper. Only the URL given is requested; nothing else is sent.

export type NetErrorKind = "offline" | "notfound" | "ratelimit" | "http" | "network" | "timeout" | "abort";
export class NetError extends Error {
  kind: NetErrorKind;
  status: number;
  constructor(kind: NetErrorKind, status = 0) {
    super(kind);
    this.kind = kind;
    this.status = status;
  }
}

const cache = new Map<string, { at: number; v: unknown }>();

/** GET a URL as JSON. `ttl` (ms) reuses an earlier answer for the same URL; 404 throws NetError("notfound"). */
type GetOpts = { signal?: AbortSignal; timeout?: number; ttl?: number; init?: RequestInit };
export const getJson = <T>(url: string, o: GetOpts = {}) => request<T>(url, o, (r) => r.json());
/** GET a URL as text (SVG files and the like). Same errors and cache as getJson. */
export const getText = (url: string, o: GetOpts = {}) => request<string>(url, o, (r) => r.text());

async function request<T>(url: string, { signal, timeout = 15000, ttl = 10 * 60 * 1000, init }: GetOpts, parse: (r: Response) => Promise<unknown>): Promise<T> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttl) return hit.v as T;
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new NetError("offline");
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort("timeout"), timeout);
  const onAbort = () => ctl.abort("abort");
  signal?.addEventListener("abort", onAbort);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal, credentials: "omit", referrerPolicy: "no-referrer" });
    if (r.status === 404) throw new NetError("notfound", 404);
    if (r.status === 429) throw new NetError("ratelimit", 429);
    if (!r.ok) throw new NetError("http", r.status);
    const v = (await parse(r)) as T;
    cache.set(url, { at: Date.now(), v });
    if (cache.size > 300) cache.delete(cache.keys().next().value as string);
    return v;
  } catch (e) {
    if (e instanceof NetError) throw e;
    if (ctl.signal.aborted) throw new NetError(signal?.aborted ? "abort" : "timeout");
    throw new NetError(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "network");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export const netKind = (e: unknown): NetErrorKind => (e instanceof NetError ? e.kind : "network");

/** localStorage read/write that never throws (private mode, blocked storage). */
export function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}
export function saveLocal(key: string, v: unknown) {
  try {
    if (v == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {}
}

/** Most-recent-first list with no duplicates, capped. */
export const pushRecent = <T>(list: T[], v: T, max = 12, same: (a: T, b: T) => boolean = (a, b) => a === b) => [v, ...list.filter((x) => !same(x, v))].slice(0, max);
