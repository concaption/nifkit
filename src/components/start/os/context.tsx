"use client";
// "Start OS" context: what the generic tool widgets (icons, cards, category sections, folders, dock) and the
// launcher surfaces (app drawer, widget gallery, tool panel) share. The search index is the only data source
// for tool names, descriptions and categories (no tool pack is imported for it).
import { createContext, useContext, useMemo } from "react";
import type { PreparedIndex } from "@/components/CommandPalette";
import type { WidgetSlot } from "@/lib/start";
import type { Ui } from "../widgets/common";

export type IndexTool = PreparedIndex["tools"][number];

export type StartOS = {
  locale: string;
  ui: Ui;
  /** Prepared search index, or null while it loads. */
  ix: PreparedIndex | null;
  /** Ask for the index (loads once). */
  need: () => void;
  tool: (slug: string) => IndexTool | undefined;
  catName: (cat: string) => string;
  /** Name of the active mode (for "Added to {mode}"). */
  modeName: string;
  openPanel: (slug: string) => void;
  openDrawer: () => void;
  openGallery: () => void;
  /** Add a widget to the active mode after the last visible one (turns a hidden built-in on). */
  addWidget: (slot: WidgetSlot) => void;
  updateSlot: (id: string, patch: Partial<WidgetSlot>) => void;
  removeSlot: (id: string) => void;
  hasWidget: (id: string) => boolean;
};

const Ctx = createContext<StartOS | null>(null);
export const OSProvider = Ctx.Provider;
export function useOS() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useOS outside the Start page");
  return v;
}

/** Slug and category lookups over the index. */
export function useLookups(ix: PreparedIndex | null) {
  return useMemo(() => {
    const bySlug = new Map((ix?.tools ?? []).map((t) => [t.slug, t]));
    const cats = new Map<string, string>((ix?.cats ?? []).map(([id, name]) => [id as string, name as string]));
    return { tool: (s: string) => bySlug.get(s), catName: (c: string) => cats.get(c) ?? c, hasCat: (c: string) => cats.has(c) };
  }, [ix]);
}

/** Tools of a category in index order (the registry order, best first). */
export function toolsIn(ix: PreparedIndex | null, cat: string) {
  return ix ? ix.tools.filter((t) => t.category === cat) : [];
}

/** Tools that cannot open in a side panel (full-screen workspaces). */
export const NO_PANEL = (t: IndexTool) => t.category === "editors" || t.slug === "pdf-editor";
