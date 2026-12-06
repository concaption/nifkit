"use client";
// Undo/redo history for the whole document state, and the recovery copy kept in IndexedDB.
import { useCallback, useRef, useState } from "react";
import type { DocState } from "./model";

export function useHistory(initial: DocState) {
  const [state, setState] = useState(initial);
  const past = useRef<DocState[]>([]);
  const future = useRef<DocState[]>([]);
  const pending = useRef<DocState | null>(null); // snapshot at the start of a gesture
  const cur = useRef(state);
  cur.current = state;
  const [, bump] = useState(0);

  /** Replace the state. `record` false = part of a gesture started with begin(). */
  const set = useCallback((next: DocState | ((s: DocState) => DocState), record = true) => {
    const n = typeof next === "function" ? next(cur.current) : next;
    if (n === cur.current) return;
    if (record && !pending.current) {
      past.current = [...past.current.slice(-199), cur.current];
      future.current = [];
    }
    cur.current = n;
    setState(n);
  }, []);
  const begin = useCallback(() => {
    pending.current ??= cur.current;
  }, []);
  const commit = useCallback(() => {
    const p = pending.current;
    pending.current = null;
    if (p && p !== cur.current) {
      past.current = [...past.current.slice(-199), p];
      future.current = [];
      bump((x) => x + 1);
    }
  }, []);
  const undo = useCallback(() => {
    const p = past.current.pop();
    if (!p) return;
    future.current.push(cur.current);
    cur.current = p;
    setState(p);
  }, []);
  const redo = useCallback(() => {
    const f = future.current.pop();
    if (!f) return;
    past.current.push(cur.current);
    cur.current = f;
    setState(f);
  }, []);
  const reset = useCallback((s: DocState) => {
    past.current = [];
    future.current = [];
    pending.current = null;
    cur.current = s;
    setState(s);
  }, []);
  return { state, set, begin, commit, undo, redo, reset, canUndo: past.current.length > 0, canRedo: future.current.length > 0, get: () => cur.current };
}

// ---- Recovery copy ----
// The session document ("last") holds the edit state and the ids of its source PDFs; each source's bytes are stored
// once under "src:<id>" and not rewritten on every autosave. Sessions saved by the earlier version (bytes inline in
// "last") still load as they are.

export type Session = { name: string; sources: { name: string; bytes: Uint8Array }[]; state: DocState; savedAt: number };
type Stored = { v: 2; name: string; state: DocState; savedAt: number; src: { id: string; name: string }[] };

const DB = "nifkit-pdf-editor";
const STORE = "session";
const SRC = "src:";
/** Source bytes already in the store, and their ids (same Uint8Array = same file). */
const srcIds = new WeakMap<Uint8Array, string>();
const stored = new Set<string>();

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

const newSrcId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export async function saveSession(s: Session) {
  try {
    const db = await open();
    try {
      await new Promise<void>((res, rej) => {
        const tx = db.transaction(STORE, "readwrite");
        const st = tx.objectStore(STORE);
        const src = s.sources.map((x) => {
          let id = srcIds.get(x.bytes);
          if (!id) srcIds.set(x.bytes, (id = newSrcId()));
          if (!stored.has(id)) st.put(x.bytes, SRC + id);
          return { id, name: x.name };
        });
        st.put({ v: 2, name: s.name, state: s.state, savedAt: s.savedAt, src } satisfies Stored, "last");
        // Drop sources this session no longer uses (and a pre-split session's inline copy is replaced above).
        const keep = new Set(src.map((x) => SRC + x.id));
        const keys = st.getAllKeys(IDBKeyRange.bound(SRC, SRC + "\uffff"));
        keys.onsuccess = () => {
          for (const k of keys.result as string[]) if (!keep.has(k)) st.delete(k);
        };
        tx.oncomplete = () => {
          stored.clear();
          for (const x of src) stored.add(x.id);
          res();
        };
        tx.onerror = () => rej(tx.error);
        tx.onabort = () => rej(tx.error);
      });
    } finally {
      db.close();
    }
    return true;
  } catch {
    stored.clear();
    return false;
  }
}

export async function loadSession(): Promise<Session | null> {
  try {
    const db = await open();
    try {
      return await new Promise<Session | null>((res) => {
        const tx = db.transaction(STORE);
        const st = tx.objectStore(STORE);
        const r = st.get("last");
        r.onerror = () => res(null);
        r.onsuccess = () => {
          const v = r.result as Session | Stored | undefined;
          if (!v) return res(null);
          if (!("v" in v) || v.v !== 2) return res(v as Session);
          const sources: Session["sources"] = [];
          let left = v.src.length;
          let ok = true;
          const done = () => {
            if (ok) for (let i = 0; i < sources.length; i++) (srcIds.set(sources[i].bytes, v.src[i].id), stored.add(v.src[i].id));
            res(ok ? { name: v.name, state: v.state, savedAt: v.savedAt, sources } : null);
          };
          if (!left) return done();
          v.src.forEach((m, i) => {
            const q = st.get(SRC + m.id);
            q.onsuccess = () => {
              if (q.result instanceof Uint8Array) sources[i] = { name: m.name, bytes: q.result };
              else ok = false;
              if (--left === 0) done();
            };
            q.onerror = () => {
              ok = false;
              if (--left === 0) done();
            };
          });
        };
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function clearSession() {
  try {
    const db = await open();
    try {
      await new Promise<void>((res) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).clear();
        tx.oncomplete = tx.onerror = tx.onabort = () => res();
      });
    } finally {
      db.close();
    }
  } catch {
    /* storage blocked */
  }
  stored.clear();
}

export function pref(key: string, fallback: boolean) {
  try {
    const v = localStorage.getItem(`nifkit-pdfed-${key}`);
    return v === null ? fallback : v === "1";
  } catch {
    return fallback;
  }
}
export function setPref(key: string, v: boolean) {
  try {
    localStorage.setItem(`nifkit-pdfed-${key}`, v ? "1" : "0");
  } catch {
    /* ignore */
  }
}
