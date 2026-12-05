"use client";
// Bookmarks, stored only in this browser ("nifkit:bookmarks"). Web pages cannot read the browser's own
// bookmarks, so people bring them in with the standard bookmarks HTML file every browser exports
// (Netscape NETSCAPE-Bookmark-file-1) and can export them back the same way.
import { useSyncExternalStore } from "react";

export type Folder = { id: string; name: string; parent: string | null };
export type Bookmark = { id: string; title: string; url: string; folder: string | null; tags: string[]; added: number };
export type BookmarkData = { v: 1; folders: Folder[]; items: Bookmark[]; pins: string[] };

const KEY = "nifkit:bookmarks";
const EVENT = "nifkit:bookmarks";
const EMPTY: BookmarkData = { v: 1, folders: [], items: [], pins: [] };

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function read(): BookmarkData {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!d || !Array.isArray(d.items)) return EMPTY;
    return { v: 1, folders: Array.isArray(d.folders) ? d.folders : [], items: d.items, pins: Array.isArray(d.pins) ? d.pins : [] };
  } catch {
    return EMPTY;
  }
}
let cache: BookmarkData | null = null;
export const getBookmarks = () => (cache ??= read());

/** Replace the whole store. Returns false when the browser refused to save (storage full). */
export function saveBookmarks(next: BookmarkData): boolean {
  const ids = new Set(next.items.map((b) => b.id));
  next = { ...next, pins: next.pins.filter((p, i, a) => ids.has(p) && a.indexOf(p) === i) };
  let ok = true;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    ok = false;
  }
  if (ok) cache = next;
  window.dispatchEvent(new Event(EVENT));
  return ok;
}
const update = (fn: (d: BookmarkData) => BookmarkData) => saveBookmarks(fn(getBookmarks()));

function subscribe(cb: () => void) {
  const on = () => {
    cache = null;
    cb();
  };
  window.addEventListener(EVENT, on);
  window.addEventListener("storage", on);
  return () => {
    window.removeEventListener(EVENT, on);
    window.removeEventListener("storage", on);
  };
}
export function useBookmarks(): BookmarkData {
  return useSyncExternalStore(subscribe, getBookmarks, () => EMPTY);
}

/* ---------- URLs ---------- */

/** Only web links are kept: a javascript: bookmarklet would run inside Nifkit if clicked here. */
export function cleanUrl(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = "https://" + s.replace(/^\/+/, "");
  try {
    const u = new URL(s);
    if (!/^(https?|ftp):$/.test(u.protocol) || !u.hostname) return null;
    return u.href;
  } catch {
    return null;
  }
}

/** For finding duplicates: scheme, "www.", the hash, tracking parameters and a trailing slash are ignored. */
export function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    const params = [...u.searchParams].filter(([k]) => !/^(utm_|fbclid$|gclid$|mc_eid$|ref$)/i.test(k)).sort(([a], [b]) => a.localeCompare(b));
    const q = params.length ? "?" + new URLSearchParams(params).toString() : "";
    return (u.hostname.replace(/^www\./, "") + (u.port ? ":" + u.port : "") + u.pathname.replace(/\/+$/, "") + q).toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}
export function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/* ---------- Edits ---------- */

export function addBookmark(b: { title: string; url: string; folder: string | null; tags?: string[]; pin?: boolean }) {
  const item: Bookmark = { id: uid(), title: b.title.trim() || hostOf(b.url), url: b.url, folder: b.folder, tags: b.tags ?? [], added: Date.now() };
  update((d) => ({ ...d, items: [item, ...d.items], pins: b.pin ? [...d.pins, item.id] : d.pins }));
  return item;
}
export function editBookmark(id: string, patch: Partial<Omit<Bookmark, "id">>) {
  update((d) => ({ ...d, items: d.items.map((b) => (b.id === id ? { ...b, ...patch } : b)) }));
}
export function deleteBookmarks(ids: string[]) {
  const s = new Set(ids);
  update((d) => ({ ...d, items: d.items.filter((b) => !s.has(b.id)) }));
}
export function moveBookmarks(ids: string[], folder: string | null) {
  const s = new Set(ids);
  update((d) => ({ ...d, items: d.items.map((b) => (s.has(b.id) ? { ...b, folder } : b)) }));
}
export function togglePin(id: string) {
  update((d) => ({ ...d, pins: d.pins.includes(id) ? d.pins.filter((p) => p !== id) : [...d.pins, id] }));
}
/** Move a pinned shortcut one place earlier (-1) or later (+1). */
export function movePin(id: string, dir: -1 | 1) {
  update((d) => {
    const pins = [...d.pins];
    const i = pins.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= pins.length) return d;
    [pins[i], pins[j]] = [pins[j], pins[i]];
    return { ...d, pins };
  });
}

export function addFolder(name: string, parent: string | null) {
  const f: Folder = { id: uid(), name: name.trim(), parent };
  update((d) => ({ ...d, folders: [...d.folders, f] }));
  return f;
}
export function renameFolder(id: string, name: string) {
  update((d) => ({ ...d, folders: d.folders.map((f) => (f.id === id ? { ...f, name: name.trim() } : f)) }));
}
/** Deleting a folder keeps its bookmarks: they move up to the parent folder (or to "No folder"). */
export function deleteFolder(id: string) {
  update((d) => {
    const f = d.folders.find((x) => x.id === id);
    if (!f) return d;
    const gone = new Set([id, ...d.folders.filter((x) => x.parent === id).map((x) => x.id)]);
    return {
      ...d,
      folders: d.folders.filter((x) => !gone.has(x.id)),
      items: d.items.map((b) => (b.folder && gone.has(b.folder) ? { ...b, folder: f.parent } : b)),
    };
  });
}

/* ---------- Duplicates ---------- */

export function findDuplicates(items: Bookmark[]): Bookmark[][] {
  const by = new Map<string, Bookmark[]>();
  for (const b of items) {
    const k = normalizeUrl(b.url);
    const g = by.get(k);
    if (g) g.push(b);
    else by.set(k, [b]);
  }
  return [...by.values()].filter((g) => g.length > 1);
}
/** Keep the oldest bookmark of each group, merge the tags, keep it pinned if any copy was pinned, delete the rest. */
export function mergeDuplicates(groups: Bookmark[][]) {
  update((d) => {
    const drop = new Set<string>();
    const keep = new Map<string, Bookmark>();
    let pins = [...d.pins];
    for (const g of groups) {
      const sorted = [...g].sort((a, b) => a.added - b.added);
      const k = sorted[0];
      keep.set(k.id, { ...k, tags: [...new Set(sorted.flatMap((b) => b.tags))] });
      for (const b of sorted.slice(1)) {
        drop.add(b.id);
        const i = pins.indexOf(b.id);
        if (i >= 0) pins[i] = pins.includes(k.id) ? "" : k.id;
      }
    }
    pins = pins.filter(Boolean);
    return { ...d, pins, items: d.items.filter((b) => !drop.has(b.id)).map((b) => keep.get(b.id) ?? b) };
  });
}

/* ---------- Import ---------- */

export type ParsedBookmark = { title: string; url: string; path: string[]; tags: string[]; added: number };
export type ParseResult = { items: ParsedBookmark[]; folders: number; skipped: number };

/** Read a bookmarks HTML file (Chrome, Edge, Firefox, Safari). Folder paths come from the enclosing <DT><H3> entries. */
export function parseBookmarksHtml(html: string): ParseResult {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const items: ParsedBookmark[] = [];
  const folders = new Set<string>();
  let skipped = 0;
  for (const a of Array.from(doc.querySelectorAll("a[href]"))) {
    const url = cleanUrl(a.getAttribute("href") || "");
    if (!url || /^place:/i.test(a.getAttribute("href") || "")) {
      skipped++;
      continue;
    }
    const path: string[] = [];
    for (let el = a.parentElement; el; el = el.parentElement) {
      if (el.tagName === "DL") {
        // The folder title is the <H3> just before this list (inside the same <DT>, or as the previous sibling).
        let h = el.previousElementSibling;
        while (h && h.tagName === "P") h = h.previousElementSibling;
        if (h?.tagName === "H3") path.unshift((h.textContent || "").trim() || "Folder");
        else if (h?.tagName === "DT" && h.firstElementChild?.tagName === "H3") path.unshift((h.firstElementChild.textContent || "").trim() || "Folder");
      }
    }
    path.forEach((_, i) => folders.add(path.slice(0, i + 1).join("\u0000")));
    const tags = (a.getAttribute("tags") || "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const added = Number(a.getAttribute("add_date")) * 1000 || Date.now();
    items.push({ title: (a.textContent || "").trim(), url, path, tags, added });
  }
  return { items, folders: folders.size, skipped };
}

/** How many of the parsed bookmarks will be skipped: already saved, or listed twice in the file (same normalized URL)? */
export function countExisting(parsed: ParsedBookmark[]) {
  const have = new Set(getBookmarks().items.map((b) => normalizeUrl(b.url)));
  let n = 0;
  for (const p of parsed) {
    const k = normalizeUrl(p.url);
    if (have.has(k)) n++;
    else have.add(k);
  }
  return n;
}

/**
 * Merge parsed bookmarks into the store, keeping folders (one level of nesting: deeper folders are joined
 * into the second level as "A / B"). Links already saved are skipped. Returns the number added, or -1 if storage is full.
 */
export function importParsed(parsed: ParsedBookmark[], into: string | null = null): number {
  const d = getBookmarks();
  const folders = [...d.folders];
  const have = new Set(d.items.map((b) => normalizeUrl(b.url)));
  const findOrMake = (name: string, parent: string | null) => {
    let f = folders.find((x) => x.parent === parent && x.name === name);
    if (!f) folders.push((f = { id: uid(), name, parent }));
    return f.id;
  };
  const added: Bookmark[] = [];
  for (const p of parsed) {
    const k = normalizeUrl(p.url);
    if (have.has(k)) continue;
    have.add(k);
    let folder = into;
    if (p.path.length) {
      // Inside a chosen folder there is only one level left.
      const top = into ? null : findOrMake(p.path[0], null);
      const rest = into ? p.path.join(" / ") : p.path.slice(1).join(" / ");
      folder = top ?? into;
      if (rest) folder = findOrMake(rest, folder);
    }
    added.push({ id: uid(), title: p.title || hostOf(p.url), url: p.url, folder, tags: p.tags, added: p.added });
  }
  if (!added.length) return 0;
  return saveBookmarks({ ...d, folders, items: [...added, ...d.items] }) ? added.length : -1;
}

/* ---------- Export ---------- */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function toBookmarksHtml(d: BookmarkData): string {
  const line = (b: Bookmark, pad: string) =>
    `${pad}<DT><A HREF="${esc(b.url)}" ADD_DATE="${Math.floor(b.added / 1000)}"${b.tags.length ? ` TAGS="${esc(b.tags.join(","))}"` : ""}>${esc(b.title)}</A>`;
  const out = ["<!DOCTYPE NETSCAPE-Bookmark-file-1>", "<!-- This is an automatically generated file.", "     It will be read and overwritten.", "     DO NOT EDIT! -->", '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">', "<TITLE>Bookmarks</TITLE>", "<H1>Bookmarks</H1>", "<DL><p>"];
  const folder = (f: Folder, pad: string) => {
    out.push(`${pad}<DT><H3>${esc(f.name)}</H3>`, `${pad}<DL><p>`);
    for (const sub of d.folders.filter((x) => x.parent === f.id)) folder(sub, pad + "    ");
    for (const b of d.items.filter((x) => x.folder === f.id)) out.push(line(b, pad + "    "));
    out.push(`${pad}</DL><p>`);
  };
  for (const f of d.folders.filter((x) => !x.parent)) folder(f, "    ");
  const known = new Set(d.folders.map((f) => f.id));
  for (const b of d.items.filter((x) => !x.folder || !known.has(x.folder))) out.push(line(b, "    "));
  out.push("</DL><p>", "");
  return out.join("\n");
}
