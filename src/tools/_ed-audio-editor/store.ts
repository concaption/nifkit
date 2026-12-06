// Recovery copy in IndexedDB. Sources are immutable, so each one is written once; after that a save
// only writes the small project document. Every call is wrapped: the editor works without storage.

import type { Marker, Project } from "./model";
import type { Source } from "./sources";

const DB = "nifkit-audio-editor";
const META = "meta";
const SRC = "src";

export type Session = { project: Project; name: string; savedAt: number; sources: { id: string; name: string }[]; markers?: Marker[] };

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore(META);
        r.result.createObjectStore(SRC);
      };
      r.onsuccess = () => {
        const d = r.result;
        // Let another tab (or Erase everything) upgrade or delete the database.
        d.onversionchange = () => {
          d.close();
          dbp = null;
          written.clear();
        };
        res(d);
      };
      r.onerror = () => rej(r.error);
    });
  dbp.catch(() => (dbp = null));
  return dbp;
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

const written = new Set<string>();

/** Save the session. Returns false when storage is unavailable or full. */
export async function saveSession(name: string, project: Project, sources: Map<string, Source>): Promise<boolean> {
  try {
    const d = await db();
    const used = [...new Set(project.clips.map((c) => c.src))].map((id) => sources.get(id)).filter((s): s is Source => !!s);
    for (const s of used) {
      if (written.has(s.id)) continue;
      const tx = d.transaction(SRC, "readwrite");
      tx.objectStore(SRC).put({ rate: s.rate, ch: s.ch }, s.id);
      await new Promise<void>((res, rej) => {
        tx.oncomplete = () => res();
        tx.onerror = tx.onabort = () => rej(tx.error);
      });
      written.add(s.id);
    }
    const session: Session = { project, name, savedAt: Date.now(), sources: used.map((s) => ({ id: s.id, name: s.name })) };
    const tx = d.transaction([META, SRC], "readwrite");
    tx.objectStore(META).put(session, "session");
    // Drop sources the project no longer uses.
    const keep = new Set(used.map((s) => s.id));
    const keys = (await req(tx.objectStore(SRC).getAllKeys())) as string[];
    for (const k of keys)
      if (!keep.has(k)) {
        tx.objectStore(SRC).delete(k);
        written.delete(k);
      }
    await new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
    return true;
  } catch {
    return false;
  }
}

export async function peekSession(): Promise<Session | null> {
  try {
    const d = await db();
    const s = (await req(d.transaction(META).objectStore(META).get("session"))) as Session | undefined;
    return s && s.project?.clips?.length ? s : null;
  } catch {
    return null;
  }
}

/** Load the stored samples of a session's sources. */
export async function loadSources(s: Session): Promise<Map<string, { name: string; rate: number; ch: Float32Array[] }>> {
  const d = await db();
  const out = new Map<string, { name: string; rate: number; ch: Float32Array[] }>();
  for (const m of s.sources) {
    const v = (await req(d.transaction(SRC).objectStore(SRC).get(m.id))) as { rate: number; ch: Float32Array[] } | undefined;
    if (v) {
      out.set(m.id, { name: m.name, rate: v.rate, ch: v.ch });
      written.add(m.id);
    }
  }
  return out;
}

export async function clearSession() {
  try {
    const d = await db();
    const tx = d.transaction([META, SRC], "readwrite");
    tx.objectStore(META).clear();
    tx.objectStore(SRC).clear();
    written.clear();
    await new Promise<void>((res) => {
      tx.oncomplete = () => res();
      tx.onerror = tx.onabort = () => res();
    });
  } catch {
    /* no storage */
  }
}
