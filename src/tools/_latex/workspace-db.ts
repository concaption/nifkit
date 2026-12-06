// LaTeX workspace projects, kept in this browser's IndexedDB ("nifkit-latex-ws"). Never leaves the device.
// Metadata and file contents are separate stores so listing projects does not read every image.
import type { EngineKind } from "./engine";
import { loadProject as loadLegacy } from "./idb";
import type { WsFile } from "./project";

export type ProjectMeta = { id: string; name: string; engine: EngineKind; main: string; created: number; opened: number; updated: number; fileCount: number; bytes: number };
export type ProjectData = { id: string; files: WsFile[]; folders: string[]; active: string };
export type Project = Omit<ProjectMeta, "fileCount" | "bytes"> & Omit<ProjectData, "id">;

const DB = "nifkit-latex-ws";
let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore("meta", { keyPath: "id" });
        r.result.createObjectStore("data", { keyPath: "id" });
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
    });
  return dbp;
}

function req<T>(r: IDBRequest<T>) {
  return new Promise<T>((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

const sizeOf = (fs: WsFile[]) => fs.reduce((n, f) => n + (typeof f.data === "string" ? f.data.length : f.data.byteLength), 0);

/** All projects, most recently opened first. */
export async function listProjects(): Promise<ProjectMeta[]> {
  try {
    const db = await open();
    const all = await req(db.transaction("meta").objectStore("meta").getAll() as IDBRequest<ProjectMeta[]>);
    return all.sort((a, b) => b.opened - a.opened);
  } catch {
    return [];
  }
}

export async function getProject(id: string): Promise<Project | null> {
  try {
    const db = await open();
    const tx = db.transaction(["meta", "data"]);
    const [meta, data] = await Promise.all([req(tx.objectStore("meta").get(id) as IDBRequest<ProjectMeta | undefined>), req(tx.objectStore("data").get(id) as IDBRequest<ProjectData | undefined>)]);
    if (!meta || !data) return null;
    const { fileCount: _n, bytes: _b, ...m } = meta;
    void _n;
    void _b;
    return { ...m, files: data.files, folders: data.folders ?? [], active: data.active };
  } catch {
    return null;
  }
}

export async function putProject(p: Project): Promise<boolean> {
  try {
    const db = await open();
    const tx = db.transaction(["meta", "data"], "readwrite");
    const meta: ProjectMeta = { id: p.id, name: p.name, engine: p.engine, main: p.main, created: p.created, opened: p.opened, updated: p.updated, fileCount: p.files.length, bytes: sizeOf(p.files) };
    tx.objectStore("meta").put(meta);
    tx.objectStore("data").put({ id: p.id, files: p.files, folders: p.folders, active: p.active } satisfies ProjectData);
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

/** Update only metadata fields (rename, last opened). */
export async function patchMeta(id: string, patch: Partial<ProjectMeta>) {
  try {
    const db = await open();
    const st = db.transaction("meta", "readwrite").objectStore("meta");
    const cur = await req(st.get(id) as IDBRequest<ProjectMeta | undefined>);
    if (cur) await req(st.put({ ...cur, ...patch, id }));
  } catch {
    // storage blocked
  }
}

export async function deleteProject(id: string) {
  try {
    const db = await open();
    const tx = db.transaction(["meta", "data"], "readwrite");
    tx.objectStore("meta").delete(id);
    tx.objectStore("data").delete(id);
    await new Promise<void>((res) => {
      tx.oncomplete = tx.onerror = tx.onabort = () => res();
    });
  } catch {
    // ignore
  }
}

/** The single project the earlier editor kept ("nifkit-latex"/current), if any, as a workspace project. Read once. */
export async function legacyProject(): Promise<Project | null> {
  if (typeof localStorage !== "undefined" && localStorage.getItem("nifkit-latex-migrated")) return null;
  const old = await loadLegacy();
  try {
    localStorage.setItem("nifkit-latex-migrated", "1");
  } catch {
    // ignore
  }
  if (!old?.files?.length) return null;
  const now = Date.now();
  return { id: newId(), name: "Project", engine: "pdftex", main: old.main, created: old.updated || now, opened: now, updated: old.updated || now, files: old.files, folders: [], active: old.active };
}
