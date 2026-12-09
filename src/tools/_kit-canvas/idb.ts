// Local-only storage for the canvas kit (whiteboard boards, animations, logos), in this browser's IndexedDB
// ("nifkit-kit-canvas"). Nothing leaves the device. Every store is a plain key -> value map; values are structured
// clones (Blobs, typed arrays and plain objects are fine). Every call fails soft: storage can be blocked (private
// windows, Safari with full disk) and the tools must keep working without it.

const DB = "nifkit-kit-canvas";
/** Object stores. Add new names at the end and bump VERSION. */
export const STORES = ["boards", "boardData", "anim", "animData", "logos", "misc"] as const;
export type StoreName = (typeof STORES)[number];
const VERSION = 1;

let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("no-idb"));
  if (!dbp)
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, VERSION);
      r.onupgradeneeded = () => {
        for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s);
      };
      r.onsuccess = () => {
        const db = r.result;
        // Another tab (or Settings > Erase everything) wants to upgrade or delete the database: let it.
        db.onversionchange = () => {
          db.close();
          dbp = null;
        };
        res(db);
      };
      r.onerror = () => {
        dbp = null;
        rej(r.error);
      };
      r.onblocked = () => rej(new Error("blocked"));
    });
  return dbp;
}

function req<T>(r: IDBRequest<T>) {
  return new Promise<T>((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

/** A short random id (time-sortable suffix). */
export const newId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36);

export async function kvGet<T>(store: StoreName, key: string): Promise<T | undefined> {
  try {
    const db = await open();
    return (await req(db.transaction(store).objectStore(store).get(key))) as T | undefined;
  } catch {
    return undefined;
  }
}

/** Returns false when the write failed (quota, blocked storage). */
export async function kvSet(store: StoreName, key: string, value: unknown): Promise<boolean> {
  try {
    const db = await open();
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(value, key);
    await new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error);
    });
    return true;
  } catch {
    return false;
  }
}

export async function kvDel(store: StoreName, key: string): Promise<void> {
  try {
    const db = await open();
    await req(db.transaction(store, "readwrite").objectStore(store).delete(key));
  } catch {
    /* ignore */
  }
}

/** Every value in a store (small stores only: metadata lists). */
export async function kvAll<T>(store: StoreName): Promise<T[]> {
  try {
    const db = await open();
    return (await req(db.transaction(store).objectStore(store).getAll())) as T[];
  } catch {
    return [];
  }
}

/** Debounced writer: `save(v)` many times, one write after `ms` of quiet. `flush()` writes now (page hide). */
export function debouncedWriter<T>(write: (v: T) => Promise<unknown>, ms = 600) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { v: T } | null = null;
  const flush = async () => {
    if (timer) clearTimeout(timer);
    timer = null;
    const p = pending;
    pending = null;
    if (p) await write(p.v);
  };
  const save = (v: T) => {
    pending = { v };
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, ms);
  };
  return { save, flush, get dirty() { return pending !== null; } };
}
