"use client";
// Tiny IndexedDB helper for the focus suite's local data (habits, flashcards). Each database has a fixed set of
// object stores with a keyPath; writes broadcast a change event in this tab and to other tabs. Never uploaded.

export type IdbStore = ReturnType<typeof idbStore>;

export function idbStore(name: string, stores: Record<string, string>) {
  const EVENT = `nifkit:idb:${name}`;
  let opening: Promise<IDBDatabase> | null = null;
  const open = () =>
    (opening ??= new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => {
        for (const [s, keyPath] of Object.entries(stores)) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath });
      };
      r.onsuccess = () => {
        const d = r.result;
        // Another tab upgrading or the user erasing data: drop the handle so the next call reopens.
        d.onversionchange = () => {
          d.close();
          opening = null;
        };
        res(d);
      };
      r.onerror = () => {
        opening = null;
        rej(r.error);
      };
    }));

  function changed() {
    window.dispatchEvent(new Event(EVENT));
    try {
      const bc = new BroadcastChannel(EVENT);
      bc.postMessage(1);
      bc.close();
    } catch {}
  }

  async function all<T>(store: string): Promise<T[]> {
    const d = await open();
    return new Promise((res, rej) => {
      const r = d.transaction(store, "readonly").objectStore(store).getAll();
      r.onsuccess = () => res(r.result as T[]);
      r.onerror = () => rej(r.error);
    });
  }

  /** Run several writes in one transaction over `names`, then broadcast. */
  async function write(names: string[], fn: (get: (store: string) => IDBObjectStore) => void) {
    const d = await open();
    await new Promise<void>((res, rej) => {
      const tx = d.transaction(names, "readwrite");
      fn((s) => tx.objectStore(s));
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error);
    });
    changed();
  }

  function onChange(cb: () => void) {
    window.addEventListener(EVENT, cb);
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(EVENT);
      bc.onmessage = cb;
    } catch {}
    return () => {
      window.removeEventListener(EVENT, cb);
      bc?.close();
    };
  }

  return { all, write, onChange };
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Local "YYYY-MM-DD". */
export function dayOf(t: number | Date = new Date()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function parseDay(k: string) {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(k: string, n: number) {
  const d = parseDay(k);
  d.setDate(d.getDate() + n);
  return dayOf(d);
}
/** Monday of the week containing day `k`. */
export function weekStart(k: string) {
  const d = parseDay(k);
  return addDays(k, -((d.getDay() + 6) % 7));
}

/** Save text as a file. */
export function saveFile(text: string, filename: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
