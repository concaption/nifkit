"use client";
// Undo/redo over project snapshots. Snapshots share structure, so they are cheap; the audio they
// reference (sources) is freed once no snapshot, redo step or the clipboard uses it, and the oldest
// undo steps are dropped when they alone hold more than a memory budget of audio.

import { useCallback, useRef, useState } from "react";
import { emptyProject, usedSources, type Board, type Project } from "./model";
import { sourceBytes, type Source } from "./sources";

export type Entry = { p: Project; label: string };
const MAX_STEPS = 200;
const BUDGET = 768 * 1024 * 1024; // bytes of audio kept alive only for undo

export function useHistory(rate: number) {
  const [state, setState] = useState<{ cur: Entry; past: Entry[]; future: Entry[] }>({ cur: { p: emptyProject(rate), label: "" }, past: [], future: [] });
  const sources = useRef(new Map<string, Source>());
  const board = useRef<Board | null>(null);
  const [srcTick, setSrcTick] = useState(0);

  const prune = useCallback((cur: Entry, past: Entry[], future: Entry[]) => {
    const keep = usedSources(cur.p, ...future.map((e) => e.p));
    if (board.current) for (const t of board.current.tracks) for (const c of t) keep.add(c.src);
    let bytes = 0;
    const undoOnly = new Set<string>();
    for (const e of past) for (const id of usedSources(e.p)) if (!keep.has(id)) undoOnly.add(id);
    for (const id of undoOnly) {
      const s = sources.current.get(id);
      if (s) bytes += sourceBytes(s);
    }
    let drop = Math.max(0, past.length - MAX_STEPS);
    // Drop oldest steps while the audio only they hold exceeds the budget.
    while (bytes > BUDGET && drop < past.length) {
      const still = usedSources(...past.slice(drop + 1).map((e) => e.p));
      for (const id of usedSources(past[drop].p))
        if (!keep.has(id) && !still.has(id) && undoOnly.has(id)) {
          undoOnly.delete(id);
          const s = sources.current.get(id);
          if (s) bytes -= sourceBytes(s);
        }
      drop++;
    }
    const kept = past.slice(drop);
    const all = usedSources(cur.p, ...kept.map((e) => e.p), ...future.map((e) => e.p));
    if (board.current) for (const t of board.current.tracks) for (const c of t) all.add(c.src);
    for (const id of [...sources.current.keys()]) if (!all.has(id)) sources.current.delete(id);
    return kept;
  }, []);

  /** New history step. `from` replaces the current snapshot as the undo target (after live, uncommitted changes). */
  const commit = useCallback(
    (p: Project, label: string, from?: Project) =>
      setState((s) => {
        if (p === s.cur.p && !from) return s;
        const past = prune({ p, label }, [...s.past, from ? { p: from, label: s.cur.label } : s.cur], []);
        return { cur: { p, label }, past, future: [] };
      }),
    [prune],
  );
  /** Replace the current snapshot without a history step (live fader moves). */
  const replace = useCallback((p: Project) => setState((s) => ({ ...s, cur: { ...s.cur, p } })), []);
  const undo = useCallback(
    () =>
      setState((s) => {
        if (!s.past.length) return s;
        const prev = s.past[s.past.length - 1];
        return { cur: prev, past: s.past.slice(0, -1), future: [s.cur, ...s.future] };
      }),
    [],
  );
  const redo = useCallback(
    () =>
      setState((s) => {
        if (!s.future.length) return s;
        return { cur: s.future[0], past: [...s.past, s.cur], future: s.future.slice(1) };
      }),
    [],
  );
  /** Jump to a step in the list (index into past, or past.length for current). */
  const jump = useCallback(
    (i: number) =>
      setState((s) => {
        const all = [...s.past, s.cur, ...s.future];
        if (i < 0 || i >= all.length) return s;
        return { cur: all[i], past: all.slice(0, i), future: all.slice(i + 1) };
      }),
    [],
  );
  /** Start over with a fresh project (no undo back into the old one). */
  const reset = useCallback((p: Project, label: string) => {
    sources.current = new Map([...sources.current].filter(([id]) => usedSources(p).has(id)));
    board.current = null;
    setState({ cur: { p, label }, past: [], future: [] });
  }, []);
  const addSource = useCallback((s: Source) => {
    sources.current.set(s.id, s);
    setSrcTick((n) => n + 1);
  }, []);

  return { ...state, project: state.cur.p, commit, replace, undo, redo, jump, reset, sources, board, addSource, srcTick };
}
