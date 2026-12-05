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

export type Session = { name: string; sources: { name: string; bytes: Uint8Array }[]; state: DocState; savedAt: number };

const DB = "nifkit-pdf-editor";
const STORE = "session";

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function saveSession(s: Session) {
  try {
    const db = await open();
    await new Promise<void>((res, rej) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(s, "last");
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function loadSession(): Promise<Session | null> {
  try {
    const db = await open();
    const s = await new Promise<Session | null>((res) => {
      const r = db.transaction(STORE).objectStore(STORE).get("last");
      r.onsuccess = () => res((r.result as Session) ?? null);
      r.onerror = () => res(null);
    });
    db.close();
    return s;
  } catch {
    return null;
  }
}

export async function clearSession() {
  try {
    const db = await open();
    await new Promise<void>((res) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete("last");
      tx.oncomplete = () => res();
      tx.onerror = () => res();
    });
    db.close();
  } catch {
    /* storage blocked */
  }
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
