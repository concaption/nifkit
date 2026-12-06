// IndexedDB persistence for the workspace, history and open tabs. Every call is wrapped so the client keeps
// working (in memory only) when storage is blocked, full or missing.
const DB = "nifkit-api-client";
const STORE = "kv";

let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => {
        const d = r.result;
        // Let another tab (or Erase everything) upgrade or delete the database.
        d.onversionchange = () => {
          d.close();
          dbp = null;
        };
        res(d);
      };
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error("blocked"));
    });
  dbp.catch(() => (dbp = null));
  return dbp;
}

export async function load<T>(key: string): Promise<T | undefined> {
  try {
    const db = await open();
    return await new Promise<T | undefined>((res, rej) => {
      const q = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
      q.onsuccess = () => res(q.result as T | undefined);
      q.onerror = () => rej(q.error);
    });
  } catch {
    return undefined;
  }
}

export async function save(key: string, value: unknown): Promise<boolean> {
  try {
    const db = await open();
    return await new Promise<boolean>((res, rej) => {
      const t = db.transaction(STORE, "readwrite");
      t.objectStore(STORE).put(value, key);
      t.oncomplete = () => res(true);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  } catch {
    return false;
  }
}

export const HISTORY_CAP = 200;
/** Response bodies larger than this are not kept in history. */
export const HISTORY_BODY_MAX = 1024 * 1024;
/** Total response bytes kept across the whole history; older entries beyond it keep only status, size and timing. */
export const HISTORY_BYTES_MAX = 24 * 1024 * 1024;
