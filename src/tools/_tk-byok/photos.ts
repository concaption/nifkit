// Stock photo search on the user's own Unsplash or Pexels key, following each API's guidelines:
// Unsplash: hotlink images.unsplash.com URLs, call the photo's download_location when the user downloads, credit the
// photographer and Unsplash with utm_source/utm_medium=referral links. Pexels: link back to Pexels and credit the
// photographer. API calls go through vaultFetch; image files are public CDN URLs fetched without a key.
// Node-tested with mocked fetch (t/photos.test.mjs).
import { vaultFetch } from "@/lib/key-vault";
import { LlmError } from "./llm";
import { httpError, netError } from "./http";

export type PhotoProvider = "unsplash" | "pexels";
export type Orientation = "any" | "landscape" | "portrait" | "square";
export type Photo = {
  id: string;
  provider: PhotoProvider;
  alt: string;
  w: number;
  h: number;
  color?: string;
  thumb: string;
  view: string;
  /** Builds a download URL for a target width (0 = original). */
  sized: (width: number) => string;
  page: string;
  author: string;
  authorUrl: string;
  /** Unsplash only: must be called (with the key) when the user downloads. */
  track?: string;
};
export type PhotoQuery = { provider: PhotoProvider; q: string; page?: number; perPage?: number; orientation?: Orientation; color?: string; safe?: boolean; signal?: AbortSignal };
export type PhotoPage = { items: Photo[]; total?: number; hasMore: boolean };

export const UTM = "utm_source=nifkit&utm_medium=referral";
export const withUtm = (u: string) => u + (u.includes("?") ? "&" : "?") + UTM;
const setW = (u: string, w: number) => {
  const x = new URL(u);
  x.searchParams.set("w", String(w));
  return x.toString();
};

export async function searchPhotos(r: PhotoQuery): Promise<PhotoPage> {
  try {
    return r.provider === "unsplash" ? await unsplash(r) : await pexels(r);
  } catch (e) {
    throw netError(e);
  }
}

type USPhoto = { id: string; description?: string | null; alt_description?: string | null; width: number; height: number; color?: string; urls: { raw: string; full: string; regular: string; small: string; thumb: string }; links: { html: string; download_location: string }; user: { name: string; username: string; links: { html: string } } };
const UNSPLASH_COLORS = ["black_and_white", "black", "white", "yellow", "orange", "red", "purple", "magenta", "green", "teal", "blue"];

async function unsplash(r: PhotoQuery): Promise<PhotoPage> {
  const q = r.q.trim();
  const per = Math.max(1, Math.min(30, r.perPage ?? 24));
  const page = Math.max(1, r.page ?? 1);
  const u = new URL(q ? "https://api.unsplash.com/search/photos" : "https://api.unsplash.com/photos");
  if (q) {
    u.searchParams.set("query", q.slice(0, 100));
    u.searchParams.set("content_filter", r.safe === false ? "low" : "high");
    if (r.orientation && r.orientation !== "any") u.searchParams.set("orientation", r.orientation === "square" ? "squarish" : r.orientation);
    if (r.color && UNSPLASH_COLORS.includes(r.color)) u.searchParams.set("color", r.color);
  }
  u.searchParams.set("page", String(page));
  u.searchParams.set("per_page", String(per));
  const res = await vaultFetch("unsplash", u.toString(), { signal: r.signal });
  if (!res.ok) {
    const e = await httpError(res);
    // Unsplash answers 403 "Rate Limit Exceeded" (50 requests an hour on demo keys); that is not a bad key.
    throw /rate limit/i.test(e.message) ? new LlmError("quota", e.message, e.status) : e;
  }
  const j = (await res.json()) as USPhoto[] | { total?: number; total_pages?: number; results?: USPhoto[] };
  const list = Array.isArray(j) ? j : (j.results ?? []);
  const items = list.map(
    (p): Photo => ({
      id: p.id,
      provider: "unsplash",
      alt: (p.alt_description || p.description || "").trim(),
      w: p.width,
      h: p.height,
      color: p.color,
      thumb: p.urls.small,
      view: p.urls.regular,
      sized: (w) => (w > 0 ? setW(p.urls.raw, w) : p.urls.full),
      page: withUtm(p.links.html),
      author: p.user.name,
      authorUrl: withUtm(p.user.links.html),
      track: p.links.download_location,
    }),
  );
  const totalPages = Array.isArray(j) ? undefined : j.total_pages;
  return { items, total: Array.isArray(j) ? undefined : j.total, hasMore: items.length === per && (totalPages == null || page < totalPages) };
}

type PXPhoto = { id: number; width: number; height: number; url: string; alt?: string; avg_color?: string; photographer: string; photographer_url: string; src: { original: string; large2x: string; large: string; medium: string; small: string; tiny: string } };
async function pexels(r: PhotoQuery): Promise<PhotoPage> {
  const q = r.q.trim();
  const per = Math.max(1, Math.min(80, r.perPage ?? 24));
  const page = Math.max(1, r.page ?? 1);
  const u = new URL(q ? "https://api.pexels.com/v1/search" : "https://api.pexels.com/v1/curated");
  if (q) {
    u.searchParams.set("query", q.slice(0, 100));
    if (r.orientation && r.orientation !== "any") u.searchParams.set("orientation", r.orientation);
    if (r.color) u.searchParams.set("color", r.color === "black_and_white" ? "gray" : r.color);
  }
  u.searchParams.set("page", String(page));
  u.searchParams.set("per_page", String(per));
  const res = await vaultFetch("pexels", u.toString(), { signal: r.signal });
  if (!res.ok) throw await httpError(res);
  const j = (await res.json()) as { photos?: PXPhoto[]; total_results?: number; next_page?: string };
  const items = (j.photos ?? []).map(
    (p): Photo => ({
      id: String(p.id),
      provider: "pexels",
      alt: (p.alt ?? "").trim(),
      w: p.width,
      h: p.height,
      color: p.avg_color,
      thumb: p.src.medium,
      view: p.src.large2x,
      sized: (w) => {
        if (w <= 0) return p.src.original;
        const x = new URL(p.src.original);
        x.searchParams.set("auto", "compress");
        x.searchParams.set("cs", "tinysrgb");
        x.searchParams.set("w", String(w));
        return x.toString();
      },
      page: p.url,
      author: p.photographer,
      authorUrl: p.photographer_url,
    }),
  );
  return { items, total: j.total_results, hasMore: !!j.next_page };
}

/** Unsplash requires calling the photo's download endpoint when the user downloads it (counts the download). */
export async function trackDownload(p: Photo): Promise<void> {
  if (p.provider !== "unsplash" || !p.track) return;
  try {
    await vaultFetch("unsplash", p.track, {});
  } catch {
    /* tracking failure must not block the user's download */
  }
}

/** Credit lines for pasting next to the photo. */
export function credit(p: Photo): { text: string; html: string; markdown: string } {
  const site = p.provider === "unsplash" ? "Unsplash" : "Pexels";
  const siteUrl = p.provider === "unsplash" ? withUtm("https://unsplash.com/") : "https://www.pexels.com";
  const esc = (x: string) => x.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
  return {
    text: `Photo by ${p.author} on ${site}`,
    html: `Photo by <a href="${esc(p.authorUrl)}">${esc(p.author)}</a> on <a href="${siteUrl}">${site}</a>`,
    markdown: `Photo by [${p.author}](${p.authorUrl}) on [${site}](${siteUrl})`,
  };
}

/** Public image hosts the tool may download from (no key is ever sent there). */
export function isImageHost(u: string): boolean {
  try {
    const h = new URL(u);
    return h.protocol === "https:" && (h.hostname === "images.unsplash.com" || h.hostname === "images.pexels.com");
  } catch {
    return false;
  }
}
