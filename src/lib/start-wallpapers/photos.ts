// Photo wallpapers. Nothing here runs until the user picks a photo source in the picker.
// - Wikimedia Commons picture of the day: the Wikipedia featured feed (CORS: Access-Control-Allow-Origin *, checked
//   live 2026-12-06 from Origin https://nifkit.com), image from upload.wikimedia.org at 1920 px (also ACAO *), so the
//   day's picture is cached in IndexedDB for offline use. Title, author and licence (with links) are kept for the UI.
// - Unsplash and Pexels: the user's own key from the key vault (vaultFetch through the tk-byok photo client), today's
//   pick from a topic search; Unsplash images are hotlinked with the download endpoint called once when a photo
//   becomes the wallpaper, and both show the photographer and site credit with links (utm referral for Unsplash).
// - My photos: several of the user's own images in IndexedDB "nifkit-start" / "bg" under keys "mine:<id>" (the same
//   store and version as the single Start page photo, key "image", so nothing migrates), rotating by day or tab.
import { hash } from "./svg";
import type { PhotoPick } from "@/lib/start-wp";

export const MAX_MINE = 24;

/* ---------- IndexedDB (same database and store as src/lib/start.ts) ---------- */
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open("nifkit-start", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("bg");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const r = run(d.transaction("bg", mode).objectStore("bg"));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

/** Local date as YYYY-MM-DD. */
export function today(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* ---------- Wikimedia picture of the day ---------- */
type Feed = { image?: { title?: string; thumbnail?: { source: string }; image?: { source: string; width: number }; file_page?: string; artist?: { text?: string }; license?: { type?: string; url?: string }; description?: { text?: string } } };

async function feed(d: Date): Promise<Feed | null> {
  const p = (n: number) => String(n).padStart(2, "0");
  const url = `https://en.wikipedia.org/api/rest_v1/feed/featured/${d.getUTCFullYear()}/${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())}`;
  const r = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" });
  return r.ok ? ((await r.json()) as Feed) : null;
}
const clean = (s: string | undefined, n = 160) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n) || undefined;
const safeHttps = (u: string | undefined) => {
  try {
    const x = new URL(u ?? "", "https://commons.wikimedia.org");
    return x.protocol === "https:" ? x.toString() : undefined;
  } catch {
    return undefined;
  }
};

/** Today's picture of the day (falls back to yesterday's when today's feed has none yet). */
export async function wikimediaToday(): Promise<PhotoPick> {
  const now = new Date();
  let j = await feed(now);
  if (!j?.image) j = await feed(new Date(now.getTime() - 86400000));
  const im = j?.image;
  if (!im?.thumbnail?.source) throw new Error("no picture today");
  const thumb = im.thumbnail.source.split("?")[0];
  const big = im.image && im.image.width <= 1920 ? im.image.source.split("?")[0] : thumb.replace(/\/\d+px-([^/]+)$/, "/1920px-$1");
  const url = safeHttps(big);
  if (!url || !/^https:\/\/upload\.wikimedia\.org\//.test(url)) throw new Error("unexpected image host");
  return {
    day: today(),
    url,
    title: clean(im.description?.text) ?? clean(im.title?.replace(/^File:/, "").replace(/\.[a-z]+$/i, "")),
    author: clean(im.artist?.text, 80),
    licence: clean(im.license?.type, 40),
    licenceUrl: safeHttps(im.license?.url),
    page: safeHttps(im.file_page),
    site: "Wikimedia Commons",
    siteUrl: "https://commons.wikimedia.org/wiki/Commons:Picture_of_the_day",
  };
}

/** Keep the day's picture offline: the blob under "potd:<source>" with the URL it came from. */
export async function cachePhoto(src: string, url: string): Promise<void> {
  try {
    const r = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok) return;
    const b = await r.blob();
    if (!/^image\//.test(b.type) || b.size > 8e6) return;
    await tx("readwrite", (s) => s.put({ url, blob: b }, `potd:${src}`));
  } catch {
    /* offline cache is a bonus */
  }
}
/** The cached blob for a source if it is the same picture. */
export async function cachedPhoto(src: string, url: string): Promise<Blob | undefined> {
  try {
    const v = await tx<{ url: string; blob: Blob } | undefined>("readonly", (s) => s.get(`potd:${src}`));
    return v && v.url === url ? v.blob : undefined;
  } catch {
    return undefined;
  }
}

/* ---------- Unsplash / Pexels (own key) ---------- */
export async function stockToday(provider: "unsplash" | "pexels", query: string): Promise<PhotoPick & { track?: string }> {
  const { searchPhotos, withUtm } = await import("@/tools/_tk-byok/photos");
  const day = today();
  const h = hash(day + query);
  const res = await searchPhotos({ provider, q: query || "landscape", orientation: "landscape", perPage: 30, page: 1 + (h % 3), safe: true });
  if (!res.items.length) throw new Error("no photos");
  const p = res.items[h % res.items.length];
  return {
    day,
    id: p.id,
    url: p.sized(2560),
    title: clean(p.alt),
    author: p.author,
    authorUrl: provider === "unsplash" ? withUtm(p.authorUrl) : p.authorUrl,
    page: provider === "unsplash" ? withUtm(p.page) : p.page,
    site: provider === "unsplash" ? "Unsplash" : "Pexels",
    siteUrl: provider === "unsplash" ? withUtm("https://unsplash.com/") : "https://www.pexels.com",
    track: p.track,
  };
}
/** Unsplash guideline: count the "download" when a photo becomes the wallpaper (once per photo). */
export async function trackUnsplash(track: string | undefined) {
  if (!track) return;
  const { vaultFetch } = await import("@/lib/key-vault");
  try {
    await vaultFetch("unsplash", track, {});
  } catch {
    /* never block the wallpaper on tracking */
  }
}

/* ---------- My photos ---------- */
export async function myPhotoIds(): Promise<string[]> {
  try {
    const keys = await tx<IDBValidKey[]>("readonly", (s) => s.getAllKeys());
    return keys.filter((k): k is string => typeof k === "string" && k.startsWith("mine:")).map((k) => k.slice(5)).sort();
  } catch {
    return [];
  }
}
export const loadMyPhoto = (id: string) => tx<Blob | undefined>("readonly", (s) => s.get(`mine:${id}`)).catch(() => undefined);
export const removeMyPhoto = (id: string) => tx("readwrite", (s) => s.delete(`mine:${id}`)).catch(() => undefined);
/** Shrinks big photos (max 2560 px JPEG) and stores them; ids sort by time added. */
export async function addMyPhotos(files: File[]): Promise<number> {
  const have = (await myPhotoIds()).length;
  let n = 0;
  for (const f of files.slice(0, Math.max(0, MAX_MINE - have))) {
    if (!f.type.startsWith("image/")) continue;
    const b = await shrink(f);
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    await tx("readwrite", (s) => s.put(b, `mine:${id}`));
    n++;
  }
  return n;
}
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
    if (s === 1 && file.size < 1.5e6) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? file), "image/jpeg", 0.86));
  } catch {
    return file;
  }
}
/** Which of my photos shows for a slot (same slot, same photo). */
export const myPhotoFor = (ids: string[], slot: string) => (ids.length ? ids[hash(slot) % ids.length] : undefined);
