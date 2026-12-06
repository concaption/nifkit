// Recovery copy of the last session in IndexedDB. Every call is wrapped: the editor works without storage.
const DB = "nifkit-svg-editor";
const STORE = "kv";
const KEY = "recovery";

export type Recovery = { svg: string; name: string; at: number };

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    } catch (e) {
      rej(e);
    }
  });
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await open();
    return await new Promise<T | undefined>((res, rej) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
      tx.oncomplete = tx.onabort = () => db.close();
    });
  } catch {
    return undefined;
  }
}
export const saveRecovery = async (r: Recovery) => (await run("readwrite", (s) => s.put(r, KEY))) !== undefined;
export const loadRecovery = async () => (await run<Recovery>("readonly", (s) => s.get(KEY))) ?? null;
export const clearRecovery = () => run("readwrite", (s) => s.delete(KEY));
