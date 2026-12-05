"use client";
// Undo/redo history for the deck, and the IndexedDB recovery copy.
import { useCallback, useRef, useState } from "react";
import type { Deck } from "./model";

const LIMIT = 120;

export type History = {
  deck: Deck | null;
  canUndo: boolean;
  canRedo: boolean;
  dirty: boolean;
  /** Replace the deck and push the previous one to history. A `key` merges quick repeats (typing in a field). */
  set: (next: Deck | ((d: Deck) => Deck), key?: string) => void;
  /** Change without a history entry (during a drag). Call `commit` when the gesture ends. */
  live: (next: (d: Deck) => Deck) => void;
  commit: () => void;
  undo: () => void;
  redo: () => void;
  /** Load a new document (clears history). */
  load: (d: Deck | null, dirty?: boolean) => void;
  markSaved: () => void;
};

export function useHistory(): History {
  const [deck, setDeck] = useState<Deck | null>(null);
  const [, force] = useState(0);
  const past = useRef<Deck[]>([]);
  const future = useRef<Deck[]>([]);
  const cur = useRef<Deck | null>(null);
  const pending = useRef<Deck | null>(null);
  const lastKey = useRef<{ key: string; at: number } | null>(null);
  const saved = useRef<Deck | null>(null);

  const apply = (d: Deck | null) => {
    cur.current = d;
    setDeck(d);
  };

  const set = useCallback((next: Deck | ((d: Deck) => Deck), key?: string) => {
    const d = cur.current;
    if (!d) return;
    const n = typeof next === "function" ? next(d) : next;
    if (n === d) return;
    const now = Date.now();
    const merge = key && lastKey.current && lastKey.current.key === key && now - lastKey.current.at < 1200;
    if (pending.current) {
      past.current.push(pending.current);
      pending.current = null;
    } else if (!merge) past.current.push(d);
    if (past.current.length > LIMIT) past.current.shift();
    future.current = [];
    lastKey.current = key ? { key, at: now } : null;
    apply(n);
  }, []);

  const live = useCallback((next: (d: Deck) => Deck) => {
    const d = cur.current;
    if (!d) return;
    if (!pending.current) pending.current = d;
    apply(next(d));
  }, []);

  const commit = useCallback(() => {
    if (!pending.current) return;
    if (pending.current !== cur.current) {
      past.current.push(pending.current);
      if (past.current.length > LIMIT) past.current.shift();
      future.current = [];
    }
    pending.current = null;
    lastKey.current = null;
    force((x) => x + 1);
  }, []);

  const undo = useCallback(() => {
    if (pending.current) {
      apply(pending.current);
      pending.current = null;
      return;
    }
    const p = past.current.pop();
    if (!p || !cur.current) return;
    future.current.push(cur.current);
    lastKey.current = null;
    apply(p);
  }, []);

  const redo = useCallback(() => {
    const n = future.current.pop();
    if (!n || !cur.current) return;
    past.current.push(cur.current);
    lastKey.current = null;
    apply(n);
  }, []);

  const load = useCallback((d: Deck | null, dirty = false) => {
    past.current = [];
    future.current = [];
    pending.current = null;
    lastKey.current = null;
    saved.current = dirty ? null : d;
    apply(d);
  }, []);

  const markSaved = useCallback(() => {
    saved.current = cur.current;
    force((x) => x + 1);
  }, []);

  return { deck, canUndo: past.current.length > 0 || !!pending.current, canRedo: future.current.length > 0, dirty: !!deck && deck !== saved.current, set, live, commit, undo, redo, load, markSaved };
}

// ---------- recovery copy (IndexedDB) ----------

const DB = "nifkit-slides-editor";
const STORE = "kv";

function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export type Recovery = { deck: Deck; name: string; savedAt: number };

export async function saveRecovery(v: Recovery) {
  try {
    const d = await db();
    await new Promise<void>((res, rej) => {
      const tx = d.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(v, "recovery");
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    d.close();
    return true;
  } catch {
    return false;
  }
}

export async function loadRecovery(): Promise<Recovery | null> {
  try {
    const d = await db();
    const v = await new Promise<Recovery | null>((res) => {
      const tx = d.transaction(STORE, "readonly");
      const r = tx.objectStore(STORE).get("recovery");
      r.onsuccess = () => res((r.result as Recovery) ?? null);
      r.onerror = () => res(null);
    });
    d.close();
    return v && v.deck && Array.isArray(v.deck.slides) ? v : null;
  } catch {
    return null;
  }
}

export async function clearRecovery() {
  try {
    const d = await db();
    await new Promise<void>((res) => {
      const tx = d.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete("recovery");
      tx.oncomplete = () => res();
      tx.onerror = () => res();
    });
    d.close();
  } catch {
    /* storage unavailable */
  }
}
