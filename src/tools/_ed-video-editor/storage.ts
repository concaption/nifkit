// Recovery copy of the project JSON (never the media) in IndexedDB. Every call is guarded: the
// editor works without storage (private windows, blocked site data).
import { isProject, type Project } from "./model";

const DB = "nifkit-video-editor";
const STORE = "kv";
const KEY = "recovery";

export type Recovery = { project: Project; savedAt: number };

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
      const r = fn(db.transaction(STORE, mode).objectStore(STORE));
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  } finally {
    db.close();
  }
}

export async function saveRecovery(project: Project): Promise<boolean> {
  try {
    await tx("readwrite", (s) => s.put({ project, savedAt: Date.now() } satisfies Recovery, KEY));
    return true;
  } catch {
    return false;
  }
}

export async function loadRecovery(): Promise<Recovery | null> {
  try {
    const r = (await tx("readonly", (s) => s.get(KEY))) as Recovery | undefined;
    return r && isProject(r.project) ? r : null;
  } catch {
    return null;
  }
}

export async function clearRecovery() {
  try {
    await tx("readwrite", (s) => s.delete(KEY));
  } catch {
    /* storage unavailable */
  }
}
