// GIF and sticker search on the user's own Giphy or Tenor key. API calls go through vaultFetch (the key is a query
// parameter on the provider's own host only). Media files are public CDN URLs, fetched without any key.
// Node-tested with mocked fetch (t/gifs.test.mjs).
import { vaultFetch } from "@/lib/key-vault";
import { httpError, netError } from "./http";

export type GifProvider = "giphy" | "tenor";
export type GifKind = "gifs" | "stickers";
export type Rating = "g" | "pg" | "pg-13" | "r";
export type Media = { url: string; w: number; h: number; size?: number };
export type Gif = { id: string; title: string; page: string; preview: Media; gif: Media; mp4?: string; webp?: string; user?: string };
export type GifQuery = { provider: GifProvider; q: string; kind?: GifKind; rating?: Rating; limit?: number; cursor?: string; lang?: string; signal?: AbortSignal };
export type GifPage = { items: Gif[]; next: string | null; total?: number };

const num = (x: unknown) => (typeof x === "number" ? x : parseInt(String(x ?? "0"), 10) || 0);

export async function searchGifs(r: GifQuery): Promise<GifPage> {
  try {
    return r.provider === "giphy" ? await giphy(r) : await tenor(r);
  } catch (e) {
    throw netError(e);
  }
}

type GiphyImg = { url?: string; width?: string; height?: string; size?: string; mp4?: string; webp?: string };
async function giphy(r: GifQuery): Promise<GifPage> {
  const kind = r.kind ?? "gifs";
  const q = r.q.trim();
  const u = new URL(`https://api.giphy.com/v1/${kind}/${q ? "search" : "trending"}`);
  const limit = Math.max(1, Math.min(50, r.limit ?? 24));
  const offset = num(r.cursor);
  if (q) u.searchParams.set("q", q.slice(0, 50));
  u.searchParams.set("limit", String(limit));
  u.searchParams.set("offset", String(offset));
  u.searchParams.set("rating", r.rating ?? "g");
  if (q && r.lang) u.searchParams.set("lang", r.lang.slice(0, 2));
  u.searchParams.set("bundle", "messaging_non_clips");
  const res = await vaultFetch("giphy", u.toString(), { signal: r.signal });
  if (!res.ok) throw await httpError(res);
  const j = (await res.json()) as { data?: { id: string; title?: string; url?: string; username?: string; images?: Record<string, GiphyImg> }[]; pagination?: { total_count?: number; count?: number; offset?: number } };
  const items = (j.data ?? [])
    .map((d): Gif | null => {
      const im = d.images ?? {};
      const orig = im.original;
      const prev = im.fixed_width ?? im.fixed_width_downsampled ?? orig;
      if (!orig?.url || !prev?.url) return null;
      return {
        id: d.id,
        title: (d.title ?? "").replace(/\s+GIF(\s+by\s+.*)?$/i, "").trim() || "GIF",
        page: d.url ?? `https://giphy.com/gifs/${d.id}`,
        preview: { url: prev.webp || prev.url, w: num(prev.width), h: num(prev.height) },
        gif: { url: orig.url, w: num(orig.width), h: num(orig.height), size: num(orig.size) || undefined },
        mp4: orig.mp4 || im.original_mp4?.mp4 || undefined,
        webp: orig.webp || undefined,
        user: d.username || undefined,
      };
    })
    .filter((x): x is Gif => !!x);
  const total = j.pagination?.total_count;
  const nextOff = offset + (j.pagination?.count ?? items.length);
  return { items, next: items.length && (total == null || nextOff < total) && nextOff < 4999 ? String(nextOff) : null, total };
}

type TenorFmt = { url?: string; dims?: number[]; size?: number };
async function tenor(r: GifQuery): Promise<GifPage> {
  const q = r.q.trim();
  const u = new URL(`https://tenor.googleapis.com/v2/${q ? "search" : "featured"}`);
  if (q) u.searchParams.set("q", q.slice(0, 50));
  u.searchParams.set("limit", String(Math.max(1, Math.min(50, r.limit ?? 24))));
  if (r.cursor) u.searchParams.set("pos", r.cursor);
  u.searchParams.set("client_key", "nifkit");
  u.searchParams.set("media_filter", "gif,tinygif,mp4,webp,tinywebp");
  u.searchParams.set("contentfilter", { g: "high", pg: "medium", "pg-13": "low", r: "off" }[r.rating ?? "g"]);
  if (r.kind === "stickers") u.searchParams.set("searchfilter", "sticker");
  if (r.lang) u.searchParams.set("locale", r.lang);
  const res = await vaultFetch("tenor", u.toString(), { signal: r.signal });
  if (!res.ok) throw await httpError(res);
  const j = (await res.json()) as { results?: { id: string; content_description?: string; title?: string; itemurl?: string; media_formats?: Record<string, TenorFmt> }[]; next?: string };
  const m = (f?: TenorFmt): Media | null => (f?.url ? { url: f.url, w: f.dims?.[0] ?? 0, h: f.dims?.[1] ?? 0, size: f.size } : null);
  const items = (j.results ?? [])
    .map((d): Gif | null => {
      const f = d.media_formats ?? {};
      const gif = m(f.gif) ?? m(f.webp);
      const prev = m(f.tinywebp) ?? m(f.tinygif) ?? gif;
      if (!gif || !prev) return null;
      return { id: d.id, title: (d.content_description || d.title || "GIF").trim(), page: d.itemurl ?? `https://tenor.com/view/${d.id}`, preview: prev, gif, mp4: f.mp4?.url, webp: f.webp?.url };
    })
    .filter((x): x is Gif => !!x);
  return { items, next: j.next && j.next !== "0" && items.length ? j.next : null };
}

/** Snippets for pasting the GIF elsewhere. */
export function snippets(g: Gif): { url: string; markdown: string; html: string } {
  const alt = g.title.replace(/[[\]"<>]/g, "");
  return { url: g.gif.url, markdown: `![${alt}](${g.gif.url})`, html: `<img src="${g.gif.url}" alt="${alt}" width="${g.gif.w}" height="${g.gif.h}">` };
}

/** Public media hosts the tool may download files from (no key is ever sent there). */
export function isMediaUrl(u: string): boolean {
  try {
    const h = new URL(u);
    return h.protocol === "https:" && (/^(media\d?|i)\.giphy\.com$/.test(h.hostname) || h.hostname === "media.tenor.com" || h.hostname === "c.tenor.com");
  } catch {
    return false;
  }
}
