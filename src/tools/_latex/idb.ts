// The LaTeX editor's project, kept in this browser's IndexedDB so it survives reloads. Never leaves the device.
export type StoredFile = { path: string; data: string | Uint8Array };
export type StoredProject = { files: StoredFile[]; main: string; active: string; updated: number };

const DB = "nifkit-latex";
const STORE = "projects";
const KEY = "current";

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function loadProject(): Promise<StoredProject | null> {
  try {
    const db = await open();
    try {
      return await new Promise((res) => {
        const q = db.transaction(STORE).objectStore(STORE).get(KEY);
        q.onsuccess = () => res((q.result as StoredProject) ?? null);
        q.onerror = () => res(null);
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function saveProject(p: StoredProject) {
  try {
    const db = await open();
    try {
      await new Promise<void>((res) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(p, KEY);
        tx.oncomplete = tx.onerror = tx.onabort = () => res();
      });
    } finally {
      db.close();
    }
  } catch {
    // Private mode or storage blocked: the editor still works, it just will not remember.
  }
}
