"use client";
// Start page and launch settings, stored only in this browser ("nifkit:start").
// The root page's inline script (src/app/(root)/page.tsx) reads `open`, `openTool`, `newtab` and `newtabTool`
// from the same key, so keep those names and values stable.
import { useSyncExternalStore } from "react";

/** The built-in widgets (each has its own component). */
export type BaseWidgetId =
  | "clock"
  | "search"
  | "onething"
  | "pomodoro"
  | "sounds"
  | "stats"
  | "worldclocks"
  | "countdowns"
  | "shortcuts"
  | "favourites"
  | "recent"
  | "note"
  | "todo"
  | "quote"
  | "breathing"
  | "habits"
  | "flashcards"
  | "news"
  | "radio"
  | "dock";
/**
 * Any widget: a built-in one, or (2026-12-06, "Start OS") a generic tool widget built from the search index:
 * `tool:<slug>` (an app icon at size S, a card at M and L), `cat:<category>` (a category section),
 * `folder:<id>` (an app folder holding `tools`). The dock is a built-in (`dock`, optional `tools`).
 */
export type WidgetId = BaseWidgetId | `tool:${string}` | `cat:${string}` | `folder:${string}`;
/** How wide a widget is in the grid: one column, two columns, or the whole row. */
export type WidgetSize = "s" | "m" | "l";
/** Where a widget shows: everywhere, only on wide screens (768 px and up) or only on narrow ones. */
export type WidgetShow = "all" | "desktop" | "mobile";
export type WidgetSlot = { id: WidgetId; on: boolean; size?: WidgetSize; show?: WidgetShow; /** Folder name. */ name?: string; /** Tool slugs of a folder or the dock. */ tools?: string[] };
/** Default width per widget (the hero widgets take the whole row). */
export const DEFAULT_SIZE: Partial<Record<BaseWidgetId, WidgetSize>> = { clock: "l", search: "l", shortcuts: "l", news: "m", favourites: "m", recent: "m", dock: "l" };
export const sizeOf = (w: WidgetSlot): WidgetSize => w.size ?? DEFAULT_SIZE[w.id as BaseWidgetId] ?? (w.id.startsWith("cat:") ? "m" : "s");
/** Tool slugs and category ids look like this (same rule as the launch settings). */
export const SLUG_RE = /^[a-z0-9-]{1,80}$/;
export const FOLDER_RE = /^folder:[a-z0-9]{1,12}$/;
/** Generic (tool / category / folder) widgets one mode may hold. */
export const MAX_EXTRA = 80;
export const MAX_FOLDER_TOOLS = 24;
export const MAX_DOCK_TOOLS = 10;
export const isBase = (id: string): id is BaseWidgetId => (WIDGETS as string[]).includes(id);
export const toolOf = (id: string) => (id.startsWith("tool:") ? id.slice(5) : "");
export const catOf = (id: string) => (id.startsWith("cat:") ? id.slice(4) : "");
/** Is this a well-formed widget id? Unknown slugs pass here and are dropped where the index says they do not exist. */
export function validId(id: unknown): id is WidgetId {
  if (typeof id !== "string") return false;
  if (isBase(id)) return true;
  if (id.startsWith("tool:")) return SLUG_RE.test(id.slice(5));
  if (id.startsWith("cat:")) return SLUG_RE.test(id.slice(4));
  return FOLDER_RE.test(id);
}
const cleanTools = (v: unknown, max: number) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && SLUG_RE.test(x)))].slice(0, max) : undefined);
const SIZES: WidgetSize[] = ["s", "m", "l"];
const SHOWS: WidgetShow[] = ["all", "desktop", "mobile"];
export type Engine = "duckduckgo" | "google" | "bing" | "brave" | "startpage";
export type Target = "home" | "start" | "bookmarks" | "favourites" | "last" | "tool";

export type StartPrefs = {
  widgets: WidgetSlot[];
  engine: Engine;
  clock: "auto" | "12" | "24";
  icons: boolean;
  /** Show the site header and footer on the Start page. Off by default so it looks like a browser new tab. */
  chrome: boolean;
  bg: "plain" | "gradient" | "image";
  dim: number;
  density: "comfortable" | "compact";
  /** Optional name for the greeting. */
  name: string;
  open: Target;
  openTool: string;
  newtab: Target;
  newtabTool: string;
};

// New widgets are appended (off) to every saved layout by cleanWidgets, so adding one never resets a user's modes.
export const WIDGETS: BaseWidgetId[] = ["clock", "search", "onething", "pomodoro", "sounds", "stats", "worldclocks", "countdowns", "shortcuts", "favourites", "recent", "note", "todo", "quote", "breathing", "habits", "flashcards", "news", "radio", "dock"];
/** Widgets the original (pre-modes) Start page showed by default. */
export const CLASSIC_ON: BaseWidgetId[] = ["clock", "search", "shortcuts", "favourites", "recent"];
export const ENGINES: { id: Engine; name: string; url: string }[] = [
  { id: "duckduckgo", name: "DuckDuckGo", url: "https://duckduckgo.com/?q=" },
  { id: "google", name: "Google", url: "https://www.google.com/search?q=" },
  { id: "bing", name: "Bing", url: "https://www.bing.com/search?q=" },
  { id: "brave", name: "Brave Search", url: "https://search.brave.com/search?q=" },
  { id: "startpage", name: "Startpage", url: "https://www.startpage.com/sp/search?query=" },
];
export const TARGETS: Target[] = ["home", "start", "bookmarks", "favourites", "last", "tool"];

export const DEFAULT_START: StartPrefs = {
  widgets: WIDGETS.map((id) => ({ id, on: CLASSIC_ON.includes(id) })),
  engine: "duckduckgo",
  clock: "auto",
  icons: false,
  chrome: false,
  bg: "plain",
  dim: 35,
  density: "comfortable",
  name: "",
  open: "home",
  openTool: "",
  newtab: "start",
  newtabTool: "",
};

const KEY = "nifkit:start";
const EVENT = "nifkit:start";
export const NOTE_KEY = "nifkit:start-note";
export const TODO_KEY = "nifkit:start-todo";
export const LAST_KEY = "nifkit:last";
export const LANG_KEY = "nifkit:lang";
export const MODES_KEY = "nifkit:start-modes";
export const CLOCKS_KEY = "nifkit:start-clocks";
export const COUNTDOWNS_KEY = "nifkit:start-countdowns";
export const ONETHING_KEY = "nifkit:start-onething";
/** Has this browser ever saved Start settings? (Used to migrate an existing layout into a mode.) */
export function hasSavedStart() {
  try {
    return localStorage.getItem(KEY) != null;
  } catch {
    return false;
  }
}

/** Keep only well-formed widgets, each once, and append any new built-in ones (so an old saved order keeps working). */
export function cleanWidgets(v: unknown): StartPrefs["widgets"] {
  const out: StartPrefs["widgets"] = [];
  let extra = 0;
  if (Array.isArray(v))
    for (const w of v)
      if (w && validId(w.id) && !out.some((x) => x.id === w.id)) {
        if (!isBase(w.id) && ++extra > MAX_EXTRA) continue;
        const slot: WidgetSlot = { id: w.id, on: !!w.on };
        if (SIZES.includes(w.size)) slot.size = w.size;
        if (SHOWS.includes(w.show) && w.show !== "all") slot.show = w.show;
        if (w.id.startsWith("folder:")) {
          slot.name = typeof w.name === "string" ? w.name.slice(0, 40) : "";
          slot.tools = cleanTools(w.tools, MAX_FOLDER_TOOLS) ?? [];
        } else if (w.id === "dock") {
          const t = cleanTools(w.tools, MAX_DOCK_TOOLS);
          if (t) slot.tools = t;
        }
        out.push(slot);
      }
  for (const d of DEFAULT_START.widgets) if (!out.some((x) => x.id === d.id)) out.push(d);
  return out;
}

let cache: StartPrefs | null = null;
export function getStart(): StartPrefs {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
    cache = { ...DEFAULT_START, ...raw, widgets: cleanWidgets(raw.widgets) };
  } catch {
    cache = { ...DEFAULT_START };
  }
  return cache!;
}

export function setStart(patch: Partial<StartPrefs>) {
  const next = { ...getStart(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  cache = next;
  window.dispatchEvent(new Event(EVENT));
}
export function resetStartLook() {
  const { open, openTool, newtab, newtabTool } = getStart();
  setStart({ ...DEFAULT_START, open, openTool, newtab, newtabTool });
}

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
export function useStart(): StartPrefs {
  return useSyncExternalStore(subscribe, getStart, () => DEFAULT_START);
}

/** Does any launch setting need the last visited page? (Only then is it recorded.) */
export function needsLastPage(p: StartPrefs = getStart()) {
  return p.open === "last" || p.newtab === "last";
}

export function webSearchUrl(engine: Engine, q: string) {
  const e = ENGINES.find((x) => x.id === engine) ?? ENGINES[0];
  return e.url + encodeURIComponent(q);
}

// Background image: a Blob in IndexedDB ("nifkit-start" / "bg"), never uploaded.
const DB = "nifkit-start";
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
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
export const saveBgImage = (b: Blob) => tx("readwrite", (s) => s.put(b, "image"));
export const loadBgImage = () => tx<Blob | undefined>("readonly", (s) => s.get("image")).catch(() => undefined);
export const deleteBgImage = () => tx("readwrite", (s) => s.delete("image")).catch(() => undefined);
