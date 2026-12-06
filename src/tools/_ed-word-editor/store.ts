// Recovery copy in IndexedDB. Every call is best effort: private windows or blocked storage just mean no recovery.
import type { PageSettings } from "./dom";

export type Recovery = { html: string; page: PageSettings; name: string; savedAt: number };
const DB = "nifkit-word-editor";
const STORE = "recovery";
const KEY = "last";

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    } catch (e) {
      rej(e);
    }
  });
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  try {
    const db = await open();
    return await new Promise<T | null>((res) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      req.onsuccess = () => res(req.result ?? null);
      req.onerror = () => res(null);
      tx.oncomplete = tx.onabort = () => db.close();
    });
  } catch {
    return null;
  }
}
export const saveRecovery = (r: Recovery) => run("readwrite", (s) => s.put(r, KEY)).then((x) => x !== null);
export const loadRecovery = () => run<Recovery>("readonly", (s) => s.get(KEY) as IDBRequest<Recovery>);
export const clearRecovery = () => run("readwrite", (s) => s.delete(KEY));
