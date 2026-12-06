// Stock quotes on the user's own free key: Finnhub (quote, search, company profile; 60 calls/min free) or Twelve Data
// (quote with 52-week range, search, daily history for a chart; 8 calls/min, 800/day free). Finnhub's CORS preflight
// does not allow its X-Finnhub-Token header, so its token goes as the `token` query parameter (vault auth "query");
// Twelve Data uses `apikey`. Both only to their own API host. Node-tested with mocked fetch (t/quotes.test.mjs).
import { vaultFetch } from "@/lib/key-vault";
import { LlmError } from "./llm";
import { httpError, netError } from "./http";

export type QuoteProvider = "finnhub" | "twelvedata";
export type Quote = { symbol: string; name?: string; currency?: string; exchange?: string; price: number; change: number; changePct: number; open?: number; high?: number; low?: number; prevClose?: number; volume?: number; low52?: number; high52?: number; time?: number; marketOpen?: boolean; logo?: string; web?: string };
export type Match = { symbol: string; name: string; exchange?: string; type?: string; country?: string };
export type Bar = { t: string; c: number };

const n = (x: unknown): number | undefined => {
  const v = typeof x === "number" ? x : typeof x === "string" && x.trim() ? Number(x) : NaN;
  return Number.isFinite(v) ? v : undefined;
};
export const SYMBOL_RE = /^[A-Za-z0-9.:^=/-]{1,24}$/;
export function parseSymbols(text: string): string[] {
  const out: string[] = [];
  for (const s of text.split(/[\s,;]+/)) {
    const x = s.trim().toUpperCase();
    if (x && SYMBOL_RE.test(x) && !out.includes(x)) out.push(x);
  }
  return out.slice(0, 30);
}

async function get<T>(provider: QuoteProvider, path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const u = new URL(provider === "finnhub" ? `https://finnhub.io/api/v1${path}` : `https://api.twelvedata.com${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  try {
    const res = await vaultFetch(provider, u.toString(), { signal });
    if (!res.ok) {
      const e = await httpError(res);
      // Finnhub: 403 "You don't have access to this resource" means a paid-only symbol or endpoint, not a bad key.
      if (res.status === 403 && /access/i.test(e.message)) throw new LlmError("other", e.message, 403);
      throw e;
    }
    const j = (await res.json()) as T & { status?: string; code?: number; message?: string; error?: string };
    // Twelve Data reports errors as HTTP 200 with {status:"error", code}.
    if (j && j.status === "error") {
      const code = j.code ?? 400;
      throw new LlmError(code === 401 ? "badKey" : code === 429 ? "quota" : code === 404 ? "other" : "other", j.message ?? "error", code);
    }
    if (j && typeof j.error === "string") throw new LlmError(/limit/i.test(j.error) ? "quota" : "other", j.error);
    return j;
  } catch (e) {
    throw netError(e);
  }
}

export async function quote(provider: QuoteProvider, symbol: string, signal?: AbortSignal): Promise<Quote> {
  if (!SYMBOL_RE.test(symbol)) throw new LlmError("other", "invalid symbol");
  if (provider === "finnhub") {
    const j = await get<{ c: number; d: number | null; dp: number | null; h: number; l: number; o: number; pc: number; t: number }>("finnhub", "/quote", { symbol }, signal);
    // Unknown symbols come back as all zeros.
    if (!j.c && !j.pc && !j.t) throw new LlmError("other", `unknown symbol ${symbol}`, 404);
    return { symbol, price: j.c, change: j.d ?? j.c - j.pc, changePct: j.dp ?? (j.pc ? ((j.c - j.pc) / j.pc) * 100 : 0), open: j.o, high: j.h, low: j.l, prevClose: j.pc, time: j.t ? j.t * 1000 : undefined };
  }
  const j = await get<Record<string, unknown> & { fifty_two_week?: { low?: string; high?: string } }>("twelvedata", "/quote", { symbol }, signal);
  const price = n(j.close) ?? 0;
  return {
    symbol: String(j.symbol ?? symbol),
    name: j.name as string | undefined,
    currency: j.currency as string | undefined,
    exchange: j.exchange as string | undefined,
    price,
    change: n(j.change) ?? 0,
    changePct: n(j.percent_change) ?? 0,
    open: n(j.open),
    high: n(j.high),
    low: n(j.low),
    prevClose: n(j.previous_close),
    volume: n(j.volume),
    low52: n(j.fifty_two_week?.low),
    high52: n(j.fifty_two_week?.high),
    time: n(j.last_quote_at) ? n(j.last_quote_at)! * 1000 : n(j.timestamp) ? n(j.timestamp)! * 1000 : undefined,
    marketOpen: typeof j.is_market_open === "boolean" ? j.is_market_open : undefined,
  };
}

/** Finnhub company profile (name, logo, currency, exchange); best-effort, null when unavailable. */
export async function profile(symbol: string, signal?: AbortSignal): Promise<Partial<Quote> | null> {
  try {
    const j = await get<{ name?: string; currency?: string; exchange?: string; logo?: string; weburl?: string }>("finnhub", "/stock/profile2", { symbol }, signal);
    if (!j.name) return null;
    return { name: j.name, currency: j.currency, exchange: j.exchange, logo: j.logo && /^https:\/\//.test(j.logo) ? j.logo : undefined, web: j.weburl };
  } catch (e) {
    if (e instanceof LlmError && e.kind !== "badKey" && e.kind !== "quota") return null;
    throw e;
  }
}

export async function search(provider: QuoteProvider, q: string, signal?: AbortSignal): Promise<Match[]> {
  const s = q.trim().slice(0, 40);
  if (!s) return [];
  if (provider === "finnhub") {
    const j = await get<{ result?: { symbol: string; description: string; displaySymbol?: string; type?: string }[] }>("finnhub", "/search", { q: s }, signal);
    return (j.result ?? []).slice(0, 12).map((r) => ({ symbol: r.symbol, name: r.description, type: r.type }));
  }
  const j = await get<{ data?: { symbol: string; instrument_name: string; exchange?: string; instrument_type?: string; country?: string }[] }>("twelvedata", "/symbol_search", { symbol: s, outputsize: "12" }, signal);
  return (j.data ?? []).slice(0, 12).map((r) => ({ symbol: r.symbol, name: r.instrument_name, exchange: r.exchange, type: r.instrument_type, country: r.country }));
}

/** Daily closes, oldest first (Twelve Data only; Finnhub candles are paid). */
export async function history(symbol: string, days = 90, signal?: AbortSignal): Promise<Bar[]> {
  const j = await get<{ values?: { datetime: string; close: string }[] }>("twelvedata", "/time_series", { symbol, interval: "1day", outputsize: String(Math.max(5, Math.min(365, days))) }, signal);
  return (j.values ?? [])
    .map((v) => ({ t: v.datetime, c: n(v.close) ?? NaN }))
    .filter((b) => Number.isFinite(b.c))
    .reverse();
}

/** SVG path for a sparkline in a w x h box. */
export function sparkPath(bars: Bar[], w: number, h: number): string {
  if (bars.length < 2) return "";
  const cs = bars.map((b) => b.c);
  const lo = Math.min(...cs);
  const hi = Math.max(...cs);
  const span = hi - lo || 1;
  return cs.map((c, i) => `${i ? "L" : "M"}${((i / (cs.length - 1)) * w).toFixed(1)},${(h - ((c - lo) / span) * h).toFixed(1)}`).join(" ");
}

export function toCsv(rows: Quote[]): string {
  const head = "symbol,name,price,change,change_pct,open,high,low,prev_close,volume,currency,time";
  const cell = (x: unknown) => (x == null ? "" : /[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x));
  return [head, ...rows.map((q) => [q.symbol, q.name, q.price, q.change, q.changePct, q.open, q.high, q.low, q.prevClose, q.volume, q.currency, q.time ? new Date(q.time).toISOString() : ""].map(cell).join(","))].join("\n") + "\n";
}
