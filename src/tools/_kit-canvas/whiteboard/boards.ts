// Whiteboard boards in IndexedDB: a small metadata record per board ("boards" store, listed for the board strip) and
// the scene itself ("boardData", read only when the board opens). The shared library lives in "misc".
import { kvAll, kvDel, kvGet, kvSet, newId } from "../idb";
import type { XAppState, XElement, XFiles, XLibraryItem } from "./host";

export type BoardMeta = { id: string; name: string; created: number; updated: number; count: number; thumb?: string };
export type BoardData = { elements: XElement[]; appState: XAppState; files: XFiles };

/** App state worth keeping per board (view, background, grid). The rest is session state. */
const KEEP = ["viewBackgroundColor", "gridSize", "gridStep", "gridModeEnabled", "scrollX", "scrollY", "zoom", "currentItemFontFamily", "currentItemStrokeColor", "currentItemBackgroundColor", "currentItemRoughness", "currentItemStrokeWidth", "objectsSnapModeEnabled"];

export function pickAppState(s: XAppState): XAppState {
  const out: XAppState = {};
  for (const k of KEEP) if (k in s) out[k] = s[k];
  return out;
}

/** Only the files that live elements still use. */
export function usedFiles(elements: readonly XElement[], files: XFiles): XFiles {
  const out: XFiles = {};
  for (const el of elements) if (!el.isDeleted && el.fileId && files[el.fileId]) out[el.fileId] = files[el.fileId];
  return out;
}

export async function listBoards(): Promise<BoardMeta[]> {
  return (await kvAll<BoardMeta>("boards")).sort((a, b) => b.updated - a.updated);
}

export const loadBoard = (id: string) => kvGet<BoardData>("boardData", id);

export async function saveBoard(meta: BoardMeta, data?: BoardData): Promise<boolean> {
  const ok = await kvSet("boards", meta.id, meta);
  if (!data) return ok;
  return (await kvSet("boardData", meta.id, data)) && ok;
}

export async function createBoard(name: string, data: BoardData): Promise<BoardMeta> {
  const now = Date.now();
  const meta: BoardMeta = { id: newId(), name, created: now, updated: now, count: data.elements.filter((e) => !e.isDeleted).length };
  await saveBoard(meta, data);
  return meta;
}

export async function deleteBoard(id: string) {
  await kvDel("boards", id);
  await kvDel("boardData", id);
}

export const loadLibrary = () => kvGet<XLibraryItem[]>("misc", "wb-library");
export const saveLibrary = (items: XLibraryItem[]) => kvSet("misc", "wb-library", items);

/** "Board 3" style default names that do not clash with existing ones. */
export function nextName(base: string, taken: string[]): string {
  const set = new Set(taken);
  for (let i = 1; i < 1000; i++) {
    const n = `${base} ${i}`;
    if (!set.has(n)) return n;
  }
  return `${base} ${Date.now()}`;
}
