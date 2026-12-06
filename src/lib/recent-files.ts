"use client";
// Recent files: what was opened in which tool, kept only in this browser.
// - The list (name, size, type, tool, time and a small preview for images) lives in localStorage.
// - With "keep copies" on, the file itself (up to 25 MB) is saved in IndexedDB so it reopens with one click.
// Recorded by FileDrop in src/tools/kit.tsx; shown on the home page and inside each tool's drop zone.
import { intlLocale } from "@/lib/i18n";
import { useSyncExternalStore } from "react";
import { KEYS, getPrefs } from "@/lib/prefs";
import { fileBitmap } from "@/lib/image-bitmap";

export type RecentFile = { id: string; name: string; size: number; type: string; tool: string; at: number; thumb?: string; stored?: boolean };

const MAX = 20;
export const MAX_COPY_BYTES = 25 * 1024 * 1024;
const EVENT = "nifkit:recent-files";

// ---- IndexedDB (copies) ----
const DB = "nifkit";
const STORE = "files";
// One connection, reused (a new one per call stayed open for the life of the page).
let opening: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  return (opening ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => {
      const d = r.result;
      // "Erase everything" or another tab upgrading: let go so the delete is not blocked; the next call reopens.
      d.onversionchange = () => {
        d.close();
        opening = null;
      };
      d.onclose = () => (opening = null);
      res(d);
    };
    r.onerror = () => {
      opening = null;
      rej(r.error);
    };
  }));
}
async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const req = run(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

// ---- list ----
function read(): RecentFile[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEYS.recentFiles) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function write(list: RecentFile[]) {
  try {
    localStorage.setItem(KEYS.recentFiles, JSON.stringify(list));
  } catch {
    // Quota: drop previews and try once more.
    try {
      localStorage.setItem(KEYS.recentFiles, JSON.stringify(list.map(({ thumb, ...r }) => r)));
    } catch {}
  }
  cache = null;
  window.dispatchEvent(new Event(EVENT));
}

async function thumbOf(f: File): Promise<string | undefined> {
  if (!f.type.startsWith("image/") || f.size > 40 * 1024 * 1024) return;
  try {
    const bmp = await fileBitmap(f, { fallbackSize: 96 });
    const s = 96 / Math.max(bmp.width, bmp.height);
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * s));
    c.height = Math.max(1, Math.round(bmp.height * s));
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return c.toDataURL("image/jpeg", 0.7);
  } catch {
    return;
  }
}

/** Remember files opened in a tool (respects the Settings switches). */
export async function recordFiles(files: File[], tool: string) {
  const prefs = getPrefs();
  if (!prefs.recentFiles || !tool) return;
  let list = read();
  for (const f of files.slice(0, 5)) {
    const dup = list.find((r) => r.name === f.name && r.size === f.size && r.tool === tool);
    const id = dup?.id ?? crypto.randomUUID();
    const entry: RecentFile = { id, name: f.name, size: f.size, type: f.type, tool, at: Date.now(), thumb: dup?.thumb ?? (await thumbOf(f)), stored: dup?.stored };
    if (prefs.keepCopies && f.size <= MAX_COPY_BYTES && !dup?.stored) {
      try {
        await tx("readwrite", (s) => s.put(f, id));
        entry.stored = true;
      } catch {}
    }
    list = [entry, ...list.filter((r) => r.id !== id)];
  }
  const drop = list.slice(MAX);
  write(list.slice(0, MAX));
  for (const r of drop) if (r.stored) tx("readwrite", (s) => s.delete(r.id)).catch(() => {});
  if (prefs.keepCopies) sweepCopies().catch(() => {});
}

/** Copies whose list entry is gone (cleared list, another tab, an old version): delete them. */
async function sweepCopies() {
  const keys = await tx<IDBValidKey[]>("readonly", (s) => s.getAllKeys());
  const live = new Set(read().filter((r) => r.stored).map((r) => r.id));
  for (const k of keys ?? []) if (typeof k === "string" && !live.has(k)) await tx("readwrite", (s) => s.delete(k)).catch(() => {});
}

/** The saved copy of a recent file, or null if none was kept. */
export async function getCopy(id: string): Promise<File | null> {
  const r = read().find((x) => x.id === id);
  if (!r?.stored) return null;
  try {
    const blob = await tx<Blob | File | undefined>("readonly", (s) => s.get(id));
    if (!blob) return null;
    return blob instanceof File ? blob : new File([blob], r.name, { type: r.type, lastModified: r.at });
  } catch {
    return null;
  }
}

/**
 * "Remember my inputs after reload": the saved copies of the files this tool had open last (the newest drop, up to 5
 * files), but only when this page was itself reloaded (or reached with Back/Forward) and the setting and copies are on.
 * Used by FileDrop in src/tools/kit.tsx. Tool options and typed text are not restored.
 */
export async function restorableFiles(tool: string, accept?: string): Promise<File[]> {
  const prefs = getPrefs();
  if (!tool || !prefs.restoreInputs || !prefs.keepCopies) return [];
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (!nav || (nav.type !== "reload" && nav.type !== "back_forward")) return [];
    // A reload of another page followed by an in-app link must not restore here.
    if (new URL(nav.name).pathname !== location.pathname) return [];
  } catch {
    return [];
  }
  const mine = read().filter((r) => r.tool === tool && r.stored && accepts(accept, r));
  if (!mine.length) return [];
  const newest = Math.max(...mine.map((r) => r.at));
  // One drop records its files a moment apart (previews are made one by one).
  const last = mine.filter((r) => newest - r.at < 10_000).sort((a, b) => a.at - b.at);
  const files = await Promise.all(last.map((r) => getCopy(r.id)));
  return files.filter((f): f is File => !!f);
}

export async function clearCopies() {
  try {
    await tx("readwrite", (s) => s.clear());
  } catch {}
  write(read().map((r) => ({ ...r, stored: false })));
}
export async function clearRecentFiles() {
  await clearCopies();
  write([]);
}
export async function copiesSize(): Promise<number> {
  return read().filter((r) => r.stored).reduce((n, r) => n + r.size, 0);
}

let cache: RecentFile[] | null = null;
const snapshot = () => (cache ??= read());
const EMPTY: RecentFile[] = [];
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
export function useRecentFiles(): RecentFile[] {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY);
}

/** Does a file type match an <input accept> string? */
export function accepts(accept: string | undefined, r: Pick<RecentFile, "name" | "type">) {
  if (!accept) return true;
  const name = r.name.toLowerCase();
  return accept.split(",").some((a) => {
    a = a.trim().toLowerCase();
    if (!a) return false;
    if (a.startsWith(".")) return name.endsWith(a);
    if (a.endsWith("/*")) return r.type.startsWith(a.slice(0, -1));
    return r.type === a;
  });
}

/** Format bytes for display, e.g. 1.2 MB. On RTL pages it is wrapped in LTR isolates so it never reads "MB 1.2". */
export function fmtBytes(n: number, locale?: string) {
  const u = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) (n /= 1024), i++;
  const out = `${new Intl.NumberFormat(locale && intlLocale(locale), { maximumFractionDigits: i ? 1 : 0 }).format(n)} ${u[i]}`;
  return typeof document !== "undefined" && document.documentElement.dir === "rtl" ? `\u2066${out}\u2069` : out;
}
