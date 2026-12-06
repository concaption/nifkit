"use client";
// The light half of the command palette: the shared search-index loader, "open the palette" and the recent-tools list.
// Pages and widgets import these from here, so none of them pulls the palette itself (CommandPalette.tsx, loaded on
// first use) into its bundle.
import type { Category } from "@/lib/tools";
import type { PairEntry } from "@/lib/pair-index";
import { getPrefs } from "@/lib/prefs";

// tools: [slug, category, name, desc, English name, tag indexes into `tags`, keywords?] (see search.json/route.ts).
export type SearchIndex = { tools: [string, Category, string, string, string, number[]?, string?][]; categories: [Category, string, string?, number?][]; tags?: [string, string, string, number?][]; pairs?: PairEntry[] };

const indexCache = new Map<string, Promise<SearchIndex>>();
/** The locale's search index (static JSON), fetched once and shared by the palette, the home shelf and the directory. */
export function loadIndex(locale: string): Promise<SearchIndex> {
  let p = indexCache.get(locale);
  if (!p) {
    p = fetch(`/${locale}/search.json`).then((r) => r.json() as Promise<SearchIndex>);
    p.catch(() => indexCache.delete(locale));
    indexCache.set(locale, p);
  }
  return p;
}

export const OPEN_EVENT = "toolkit:cmdk";
export type OpenDetail = { voice?: boolean; tags?: string[] };
/** Open the command palette from anywhere (e.g. the home hero search). */
export const openPalette = (opts?: OpenDetail) => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: opts ?? {} }));

export const RECENT_KEY = "toolkit:recent";
/** Remember a tool visit (called from tool pages). */
export function rememberTool(slug: string) {
  if (!getPrefs().recentTools) return;
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]") as string[];
    localStorage.setItem(RECENT_KEY, JSON.stringify([slug, ...list.filter((s) => s !== slug)].slice(0, 6)));
  } catch {}
}
export function readRecentTools(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(v) ? v.filter((s) => typeof s === "string") : [];
  } catch {
    return [];
  }
}
