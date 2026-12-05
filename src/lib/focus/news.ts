"use client";
// News reader sources that answer the browser directly with CORS headers (checked 2026-12-05):
// Hacker News (Algolia front page), dev.to (top of the day), GitHub search (new repos by stars, unauthenticated,
// 60 requests per hour per IP) and Wikipedia's featured feed (localized). Plain GETs only, no cookies, nothing
// about the user is sent. Results are cached for 15 minutes in localStorage ("nifkit:start-news-cache").

export type SourceId = "hn" | "devto" | "github" | "wiki";
export const SOURCES: SourceId[] = ["hn", "devto", "github", "wiki"];
export type NewsItem = { id: string; title: string; url: string; time?: number; points?: number; comments?: number; stars?: number; views?: number; lang?: string; discuss?: string; note?: string };
type CacheEntry = { at: number; key: string; items: NewsItem[] };

export const CACHE_KEY = "nifkit:start-news-cache";
export const TTL = 15 * 60000;
const LIMIT = 15;

function readCache(): Record<string, CacheEntry> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || "{}") ?? {};
  } catch {
    return {};
  }
}
export function cached(src: SourceId, key: string): CacheEntry | null {
  const e = readCache()[src];
  return e && e.key === key && Array.isArray(e.items) ? e : null;
}
function writeCache(src: SourceId, entry: CacheEntry) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...readCache(), [src]: entry }));
  } catch {}
}

const safeUrl = (u: unknown) => (typeof u === "string" && /^https:\/\//i.test(u) ? u : "");
const str = (v: unknown, n = 300) => (typeof v === "string" ? v.slice(0, n) : "");

async function getJson(url: string, signal?: AbortSignal) {
  const r = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** Wikipedia edition for a site locale (Bhojpuri lives at bh.wikipedia.org). */
export const wikiLang = (locale: string) => ({ bho: "bh" })[locale] ?? (/^[a-z]{2,3}$/.test(locale) ? locale : "en");

async function hn(signal?: AbortSignal): Promise<NewsItem[]> {
  const d = await getJson(`https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=${LIMIT}`, signal);
  return (Array.isArray(d?.hits) ? d.hits : []).map((h: Record<string, unknown>) => {
    const discuss = `https://news.ycombinator.com/item?id=${encodeURIComponent(String(h.objectID))}`;
    return { id: String(h.objectID), title: str(h.title), url: safeUrl(h.url) || discuss, time: Number(h.created_at_i) * 1000 || undefined, points: Number(h.points) || 0, comments: Number(h.num_comments) || 0, discuss };
  });
}
async function devto(signal?: AbortSignal): Promise<NewsItem[]> {
  const d = await getJson(`https://dev.to/api/articles?top=1&per_page=${LIMIT}`, signal);
  return (Array.isArray(d) ? d : []).map((a: Record<string, unknown>) => ({
    id: String(a.id),
    title: str(a.title),
    url: safeUrl(a.url),
    time: Date.parse(String(a.published_at)) || undefined,
    points: Number(a.positive_reactions_count) || 0,
    comments: Number(a.comments_count) || 0,
  }));
}
async function github(signal?: AbortSignal): Promise<NewsItem[]> {
  const since = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const d = await getJson(`https://api.github.com/search/repositories?q=${encodeURIComponent(`created:>${since}`)}&sort=stars&order=desc&per_page=${LIMIT}`, signal);
  return (Array.isArray(d?.items) ? d.items : []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    title: str(r.full_name, 140),
    note: str(r.description, 200),
    url: safeUrl(r.html_url),
    time: Date.parse(String(r.created_at)) || undefined,
    stars: Number(r.stargazers_count) || 0,
    lang: str(r.language, 30),
  }));
}
async function wiki(lang: string, signal?: AbortSignal): Promise<NewsItem[]> {
  // Today's feed (UTC) can be missing for a while after midnight: fall back to yesterday.
  let d: Record<string, unknown> | null = null;
  for (const back of [0, 1]) {
    const t = new Date(Date.now() - back * 86400000);
    const path = `${t.getUTCFullYear()}/${String(t.getUTCMonth() + 1).padStart(2, "0")}/${String(t.getUTCDate()).padStart(2, "0")}`;
    try {
      d = await getJson(`https://${lang}.wikipedia.org/api/rest_v1/feed/featured/${path}`, signal);
      if (d) break;
    } catch (e) {
      if (back === 1 || signal?.aborted) throw e;
    }
  }
  const out: NewsItem[] = [];
  const pageOf = (a: Record<string, unknown>) => safeUrl((a.content_urls as { desktop?: { page?: string } })?.desktop?.page);
  const tfa = d?.tfa as Record<string, unknown> | undefined;
  if (tfa && pageOf(tfa)) out.push({ id: "tfa", title: str(tfa.normalizedtitle) || str(tfa.title), url: pageOf(tfa), note: "tfa" });
  const most = ((d?.mostread as { articles?: Record<string, unknown>[] })?.articles ?? []).filter((a) => pageOf(a) && ((a.namespace as { id?: number } | undefined)?.id ?? 0) === 0);
  for (const a of most.slice(0, LIMIT - out.length)) out.push({ id: String(a.pageid ?? a.title), title: str(a.normalizedtitle) || str(a.title), url: pageOf(a), views: Number(a.views) || 0 });
  return out;
}

/** Fetch one source (cache first unless `force`). */
export async function loadSource(src: SourceId, locale: string, force = false, signal?: AbortSignal): Promise<CacheEntry> {
  const lang = wikiLang(locale);
  const key = src === "wiki" ? lang : "";
  const c = cached(src, key);
  if (c && !force && Date.now() - c.at < TTL) return c;
  let items: NewsItem[];
  if (src === "hn") items = await hn(signal);
  else if (src === "devto") items = await devto(signal);
  else if (src === "github") items = await github(signal);
  else {
    try {
      items = await wiki(lang, signal);
    } catch (e) {
      if (lang === "en" || signal?.aborted) throw e;
      items = await wiki("en", signal);
    }
  }
  const entry = { at: Date.now(), key, items: items.filter((i) => i.title && i.url) };
  writeCache(src, entry);
  return entry;
}
