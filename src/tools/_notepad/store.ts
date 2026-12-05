// Notepad storage, all in this browser's localStorage:
//   nifkit:notes          Note[]  (rich HTML + plain text; older plain-text notes are migrated on load)
//   nifkit:notes-opts     Opts    (theme, font, size, width, spell check)
//   nifkit:notes-history  { [noteId]: Version[] }  saved versions, newest first
//   nifkit:notes-trash    Trashed[]  recently deleted notes, newest first
import { textToHtml } from "../_ed-word-editor/io";

export type Note = { id: string; html: string; text: string; updated: number; created: number };
export type Version = { t: number; html: string; text: string };
export type Trashed = { note: Note; at: number };
export type ThemeId = "default" | "paper" | "sepia" | "mint" | "night" | "ink";
export type Opts = { theme: ThemeId; font: "sans" | "serif" | "mono"; size: "s" | "m" | "l"; wide: boolean; spell: boolean };

const KEY = "nifkit:notes";
const OPTS_KEY = "nifkit:notes-opts";
const HIST_KEY = "nifkit:notes-history";
const TRASH_KEY = "nifkit:notes-trash";
export const DEFAULT_OPTS: Opts = { theme: "default", font: "sans", size: "m", wide: false, spell: true };

/** A new version is kept when the last one is older than this. */
const VERSION_EVERY = 5 * 60 * 1000;
const MAX_VERSIONS = 40;
const MAX_HISTORY_CHARS = 1_500_000;
const MAX_TRASH = 20;

const get = <T,>(k: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};
const put = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
};

export const newId = () => Math.random().toString(36).slice(2, 10);
export const newNote = (html = "<p><br></p>", text = ""): Note => ({ id: newId(), html, text, updated: Date.now(), created: Date.now() });

export function loadNotes(): Note[] {
  const raw = get<unknown[]>(KEY, []);
  if (!Array.isArray(raw) || !raw.length) return [newNote()];
  return raw.map((n) => {
    const o = n as Partial<Note> & { body?: string };
    if (typeof o.html === "string") return { id: o.id || newId(), html: o.html, text: o.text ?? "", updated: o.updated ?? Date.now(), created: o.created ?? o.updated ?? Date.now() };
    // Version 1 notes were plain text in `body`.
    const body = o.body ?? "";
    return { id: o.id || newId(), html: body ? textToHtml(body) : "<p><br></p>", text: body, updated: o.updated ?? Date.now(), created: o.updated ?? Date.now() };
  });
}
export const saveNotes = (notes: Note[]) => put(KEY, notes);

export const loadOpts = (): Opts => ({ ...DEFAULT_OPTS, ...get<Partial<Opts>>(OPTS_KEY, {}) });
export const saveOpts = (o: Opts) => put(OPTS_KEY, o);

// ---- history -----------------------------------------------------------------------------------------
type History = Record<string, Version[]>;
const loadHistory = () => get<History>(HIST_KEY, {});
function saveHistory(h: History) {
  // Keep the whole history under a size budget: drop the oldest versions across all notes first.
  let size = JSON.stringify(h).length;
  while (size > MAX_HISTORY_CHARS) {
    let oldest: [string, number] | null = null;
    for (const [id, list] of Object.entries(h)) {
      const last = list[list.length - 1];
      if (last && (!oldest || last.t < oldest[1])) oldest = [id, last.t];
    }
    if (!oldest) break;
    const list = h[oldest[0]];
    const gone = list.pop()!;
    if (!list.length) delete h[oldest[0]];
    size -= JSON.stringify(gone).length;
  }
  put(HIST_KEY, h);
}

export const versionsOf = (id: string): Version[] => loadHistory()[id] ?? [];

/** Keep a version of this note if enough time has passed since the last one (or `force`). Skips unchanged text. */
export function recordVersion(note: Note, force = false) {
  if (!note.text.trim()) return;
  const h = loadHistory();
  const list = h[note.id] ?? [];
  const last = list[0];
  if (last && last.html === note.html) return;
  // Automatic versions wait a few minutes, also for a brand-new note (no half-typed first version).
  if (!force && Date.now() - (last ? last.t : note.created) < VERSION_EVERY) return;
  h[note.id] = [{ t: Date.now(), html: note.html, text: note.text }, ...list].slice(0, MAX_VERSIONS);
  saveHistory(h);
}

export function clearVersions(id: string) {
  const h = loadHistory();
  delete h[id];
  put(HIST_KEY, h);
}

// ---- trash -------------------------------------------------------------------------------------------
export const loadTrash = () => get<Trashed[]>(TRASH_KEY, []);
export function trashNote(note: Note) {
  if (!note.text.trim()) return;
  put(TRASH_KEY, [{ note, at: Date.now() }, ...loadTrash().filter((x) => x.note.id !== note.id)].slice(0, MAX_TRASH));
}
export function untrash(id: string): Note | null {
  const list = loadTrash();
  const hit = list.find((x) => x.note.id === id);
  put(TRASH_KEY, list.filter((x) => x.note.id !== id));
  return hit ? { ...hit.note, updated: Date.now() } : null;
}
export function emptyTrash() {
  for (const x of loadTrash()) clearVersions(x.note.id);
  put(TRASH_KEY, []);
}

// ---- helpers -----------------------------------------------------------------------------------------
export const titleOf = (text: string, untitled: string) => text.trim().split("\n")[0].slice(0, 60).trim() || untitled;
const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "word" }) : null;
export const countWords = (s: string) => (s.trim() ? (seg ? [...seg.segment(s)].filter((x) => x.isWordLike).length : s.trim().split(/\s+/).length) : 0);

/** "5 min ago", "yesterday", or a date, in the page's language. */
export function ago(t: number, lang: string) {
  const s = Math.round((t - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  const abs = Math.abs(s);
  if (abs < 45) return rtf.format(0, "second");
  if (abs < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(s / 3600), "hour");
  if (abs < 7 * 86400) return rtf.format(Math.round(s / 86400), "day");
  return new Date(t).toLocaleDateString(lang, { day: "numeric", month: "short", year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}
