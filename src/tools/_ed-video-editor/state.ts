"use client";
// Undo/redo history of the project, and a tiny playhead store so only the playhead and clocks re-render per frame.
import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Project } from "./model";

type H = { past: Project[]; present: Project; future: Project[] };
const LIMIT = 200;

export function useHistory(initial: Project) {
  const [h, setH] = useState<H>({ past: [], present: initial, future: [] });
  const ref = useRef(h);
  ref.current = h;
  const last = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  const gesture = useRef<Project | null>(null);

  const set = useCallback((next: H) => {
    ref.current = next;
    setH(next);
  }, []);

  /** Record a change. Changes with the same `key` within 800 ms merge into one undo step (sliders, typing). */
  const commit = useCallback(
    (p: Project, key?: string) => {
      const cur = ref.current;
      if (p === cur.present) return;
      const now = Date.now();
      if (gesture.current) return set({ ...cur, present: p });
      if (key && key === last.current.key && now - last.current.at < 800) {
        last.current.at = now;
        return set({ ...cur, present: p, future: [] });
      }
      last.current = { key: key ?? "", at: now };
      set({ past: [...cur.past, cur.present].slice(-LIMIT), present: p, future: [] });
    },
    [set],
  );

  /** Drags: begin(), then commit() live updates, then end() records one undo step. */
  const begin = useCallback(() => {
    gesture.current = ref.current.present;
  }, []);
  const end = useCallback(() => {
    const base = gesture.current;
    gesture.current = null;
    const cur = ref.current;
    if (base && base !== cur.present) set({ past: [...cur.past, base].slice(-LIMIT), present: cur.present, future: [] });
  }, [set]);
  const cancelGesture = useCallback(() => {
    const base = gesture.current;
    gesture.current = null;
    if (base) set({ ...ref.current, present: base });
  }, [set]);

  const undo = useCallback(() => {
    const cur = ref.current;
    if (!cur.past.length) return;
    last.current.key = "";
    set({ past: cur.past.slice(0, -1), present: cur.past[cur.past.length - 1], future: [cur.present, ...cur.future] });
  }, [set]);
  const redo = useCallback(() => {
    const cur = ref.current;
    if (!cur.future.length) return;
    last.current.key = "";
    set({ past: [...cur.past, cur.present], present: cur.future[0], future: cur.future.slice(1) });
  }, [set]);
  /** Replace everything (open / new project). */
  const reset = useCallback((p: Project) => set({ past: [], present: p, future: [] }), [set]);
  /** Change the present without an undo step (media metadata updates). */
  const silent = useCallback((p: Project) => set({ ...ref.current, present: p }), [set]);

  return useMemo(
    () => ({ project: h.present, canUndo: h.past.length > 0, canRedo: h.future.length > 0, commit, begin, end, cancelGesture, undo, redo, reset, silent, get: () => ref.current.present }),
    [h, commit, begin, end, cancelGesture, undo, redo, reset, silent],
  );
}
export type History = ReturnType<typeof useHistory>;

/** Playhead time, updated every animation frame while playing. */
export function createClock() {
  let t = 0;
  const subs = new Set<() => void>();
  return {
    get: () => t,
    set(v: number) {
      if (v === t) return;
      t = v;
      subs.forEach((f) => f());
    },
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
  };
}
export type Clock = ReturnType<typeof createClock>;

export function useClock(c: Clock) {
  return useSyncExternalStore(c.subscribe, c.get, () => 0);
}

export function fmtTc(s: number) {
  if (!isFinite(s) || s < 0) s = 0;
  const cs = Math.round(s * 100);
  const m = Math.floor(cs / 6000);
  const sec = Math.floor((cs % 6000) / 100);
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}
