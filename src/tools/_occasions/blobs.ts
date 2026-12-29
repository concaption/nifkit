// Photos used by the occasions tools, kept in this browser's IndexedDB ("nifkit-occasions"). Nothing is uploaded.
// Every call fails soft: with storage blocked the photos simply last until the tab closes.
const DB = "nifkit-occasions";
const STORE = "photos";
let dbp: Promise<IDBDatabase> | null = null;

function open() {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("no-idb"));
  dbp ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => {
      const db = r.result;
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
  });
  return dbp;
}

async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const r = f((await open()).transaction(STORE, mode).objectStore(STORE));
    return await new Promise<T>((res, rej) => {
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  } catch {
    return undefined;
  }
}

export const putPhoto = (id: string, b: Blob) => run("readwrite", (s) => s.put(b, id)).then((k) => k !== undefined);
export const getPhoto = (id: string) => run<Blob>("readonly", (s) => s.get(id));

/** Delete stored photos with this prefix that are no longer used. */
export async function prunePhotos(prefix: string, keep: Set<string>) {
  const keys = (await run<IDBValidKey[]>("readonly", (s) => s.getAllKeys())) ?? [];
  for (const k of keys) if (typeof k === "string" && k.startsWith(prefix) && !keep.has(k)) await run("readwrite", (s) => s.delete(k));
}
