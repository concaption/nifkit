"use client";
// Undo/redo history for editor state (design-kit, 2026-12-06). Re-exported from ./kit.
import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react";

export type UndoOptions = {
  /** Most past states kept (default 100). */
  limit?: number;
  /** Bind Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl+Y on the window (default true). Ignored while typing in a field. */
  keyboard?: boolean;
  /** Consecutive `set` calls with the same `merge` key within this many ms replace one entry (default 1000). */
  mergeMs?: number;
};

export type UndoCtl<T> = {
  /** The current state. */
  state: T;
  /**
   * Set the state and push the previous one to the history. Pass a `merge` key for continuous edits (a drag, a slider)
   * so the whole gesture becomes one undo step. `{ history: false }` changes the state without an undo entry.
   */
  set: (next: SetStateAction<T>, opts?: { merge?: string; history?: false }) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** Replace the state and clear the history (load a file, apply a URL). */
  reset: (next: T) => void;
  /** Ends a merge run, so the next `set` with the same key starts a new step (call on pointer up). */
  commit: () => void;
};

type H<T> = { past: T[]; present: T; future: T[] };

/** Undo/redo stack for one editor state value. Shortcut labels for tooltips: "Ctrl+Z" / "Ctrl+Shift+Z" (Cmd on Mac). */
export function useUndo<T>(initial: T | (() => T), { limit = 100, keyboard = true, mergeMs = 1000 }: UndoOptions = {}): UndoCtl<T> {
  const [h, setH] = useState<H<T>>(() => ({ past: [], present: typeof initial === "function" ? (initial as () => T)() : initial, future: [] }));
  const lastMerge = useRef<{ key: string; at: number } | null>(null);

  const set = useCallback<UndoCtl<T>["set"]>(
    (next, opts) => {
      const now = Date.now();
      const lm = lastMerge.current;
      const merging = !!opts?.merge && !!lm && lm.key === opts.merge && now - lm.at < mergeMs;
      lastMerge.current = opts?.merge ? { key: opts.merge, at: now } : null;
      setH((cur) => {
        const value = typeof next === "function" ? (next as (p: T) => T)(cur.present) : next;
        if (Object.is(value, cur.present)) return cur;
        if (opts?.history === false || merging) return { ...cur, present: value, future: opts?.history === false ? cur.future : [] };
        const past = [...cur.past, cur.present];
        if (past.length > limit) past.splice(0, past.length - limit);
        return { past, present: value, future: [] };
      });
    },
    [limit, mergeMs],
  );
  const undo = useCallback(() => {
    lastMerge.current = null;
    setH((cur) => (cur.past.length ? { past: cur.past.slice(0, -1), present: cur.past[cur.past.length - 1], future: [cur.present, ...cur.future] } : cur));
  }, []);
  const redo = useCallback(() => {
    lastMerge.current = null;
    setH((cur) => (cur.future.length ? { past: [...cur.past, cur.present], present: cur.future[0], future: cur.future.slice(1) } : cur));
  }, []);
  const reset = useCallback((next: T) => {
    lastMerge.current = null;
    setH({ past: [], present: next, future: [] });
  }, []);
  const commit = useCallback(() => {
    lastMerge.current = null;
  }, []);

  useEffect(() => {
    if (!keyboard) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=''], [contenteditable=true]")) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((k === "z" && e.shiftKey) || (k === "y" && !e.metaKey)) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyboard, undo, redo]);

  return { state: h.present, set, undo, redo, canUndo: h.past.length > 0, canRedo: h.future.length > 0, reset, commit };
}

/** "Ctrl" or "⌘" for shortcut hints, decided on the client. */
export function modKey(): string {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl";
}
