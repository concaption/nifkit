// Exchange rates from two free, keyless public sources, fetched from the browser.
//   ecb  European Central Bank reference rates via Frankfurter (about 30 currencies, working days).
//   fx   fawazahmed0/currency-api on jsDelivr (about 150 ISO currencies incl. PKR, AED, SAR, NGN, BDT, EGP; daily),
//        with its Cloudflare Pages mirror as a fallback domain.
// Each source is fetched once with a fixed base (EUR), so the request names only that base code, never the
// user's amount or chosen pair. A pair is converted with ONE source (never a mix): ECB when it has both
// currencies, otherwise the second source.
export type SourceId = "ecb" | "fx";
export type Source = { id: SourceId; base: string; date: string; rates: Record<string, number>; fetchedAt: number };
export type FxData = Partial<Record<SourceId, Source>>;

export const ECB_URL = "https://api.frankfurter.app/latest?from=EUR";
export const FX_URLS = [
  "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/eur.min.json",
  "https://latest.currency-api.pages.dev/v1/currencies/eur.min.json",
];
export const SOURCE_LABEL: Record<SourceId, string> = { ecb: "ECB via Frankfurter", fx: "fawazahmed0 currency-api" };
export const STALE = 12 * 3600 * 1000;

const ISO = /^[A-Z]{3}$/;

/** Parse a Frankfurter /latest response. */
export function parseEcb(j: unknown, now = Date.now()): Source {
  const o = j as { base?: string; date?: string; rates?: Record<string, number> };
  if (!o || typeof o.rates !== "object" || !o.base || !o.date) throw new Error("bad ECB response");
  return { id: "ecb", base: o.base, date: o.date, rates: { ...clean(o.rates), [o.base]: 1 }, fetchedAt: now };
}

/** Parse a currency-api /currencies/eur.json response; keeps only ISO 4217 codes the browser knows (drops crypto, metals). */
export function parseFx(j: unknown, iso: Set<string> | null, now = Date.now()): Source {
  const o = j as { date?: string; eur?: Record<string, number> };
  if (!o || typeof o.eur !== "object" || !o.date) throw new Error("bad currency-api response");
  const rates: Record<string, number> = {};
  for (const [k, v] of Object.entries(o.eur)) {
    const code = k.toUpperCase();
    if (!ISO.test(code) || (iso && iso.size && !iso.has(code))) continue;
    if (typeof v === "number" && Number.isFinite(v) && v > 0) rates[code] = v;
  }
  rates.EUR = 1;
  return { id: "fx", base: "EUR", date: o.date, rates, fetchedAt: now };
}

function clean(r: Record<string, number>) {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(r)) if (ISO.test(k) && typeof v === "number" && v > 0) out[k] = v;
  return out;
}

export type Quote = { rate: number; source: Source } | null;

/** Rate for 1 `a` in `b`, from the first source that has both currencies (ECB first). */
export function quote(d: FxData, a: string, b: string): Quote {
  for (const id of ["ecb", "fx"] as const) {
    const s = d[id];
    if (s && s.rates[a] && s.rates[b]) return { rate: a === b ? 1 : s.rates[b] / s.rates[a], source: s };
  }
  return null;
}

/** Every currency any source covers. */
export function covered(d: FxData): Set<string> {
  return new Set([...Object.keys(d.ecb?.rates ?? {}), ...Object.keys(d.fx?.rates ?? {})]);
}

export const isStale = (s: Source | undefined, now = Date.now()) => !s || !s.fetchedAt || now - s.fetchedAt > STALE;

async function getJson(url: string, signal?: AbortSignal) {
  const res = await fetch(url, { signal, cache: "no-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function fetchEcb(signal?: AbortSignal) {
  return parseEcb(await getJson(ECB_URL, signal));
}

export async function fetchFx(iso: Set<string> | null, signal?: AbortSignal) {
  let last: unknown;
  for (const url of FX_URLS) {
    try {
      return parseFx(await getJson(url, signal), iso);
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") throw e;
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error("currency-api unreachable");
}
