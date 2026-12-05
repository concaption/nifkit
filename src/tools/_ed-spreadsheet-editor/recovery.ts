// Autosaved recovery copy in IndexedDB. Every call is wrapped: the editor works without storage.
import type { BookData } from "./types";

const DB = "nifkit-spreadsheet-editor";
const STORE = "recovery";
const KEY = "last";

export type Recovery = { book: BookData; name: string; savedAt: number; active: number };

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((res, rej) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => res(req.result);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  } finally {
    db.close();
  }
}

export async function saveRecovery(r: Recovery): Promise<boolean> {
  try {
    await tx("readwrite", (s) => s.put(r, KEY));
    return true;
  } catch {
    return false;
  }
}

export async function loadRecovery(): Promise<Recovery | null> {
  try {
    const r = await tx<Recovery | undefined>("readonly", (s) => s.get(KEY) as IDBRequest<Recovery | undefined>);
    return r && r.book && Array.isArray(r.book.sheets) ? r : null;
  } catch {
    return null;
  }
}

export async function clearRecovery(): Promise<void> {
  try {
    await tx("readwrite", (s) => s.delete(KEY));
  } catch {
    /* storage unavailable */
  }
}
