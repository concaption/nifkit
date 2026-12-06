// Snippet stash storage: IndexedDB "nifkit-snippets", one record per snippet, encrypted with the key vault's
// device key or passphrase key (src/lib/key-vault.ts), or kept in this tab only. Modelled on _tk-byok/store.ts.
import { vaultOpenData, vaultSealData, VaultError, type SealedData } from "@/lib/key-vault";
import type { Snippet } from "./snippets";

export type StashMode = "off" | "device" | "passphrase";
type Rec = { id: string; updated: number; sealed?: SealedData };
const DB = "nifkit-snippets";
const PREF = "nifkit:snippets:save";
const SEEDED = "nifkit:snippets:seeded";

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    if (typeof indexedDB === "undefined") return rej(new Error("no idb"));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("items", { keyPath: "id" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((res, rej) => {
      const t = db.transaction("items", mode);
      const r = fn(t.objectStore("items"));
      let out: T | undefined;
      if (r) r.onsuccess = () => (out = r.result as T);
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
    });
  } finally {
    db.close();
  }
}

const memory = new Map<string, Snippet>();

export function getStashMode(): StashMode {
  try {
    const v = localStorage.getItem(PREF);
    if (v === "off" || v === "device" || v === "passphrase") return v;
  } catch {}
  return "device";
}
export function wasSeeded(): boolean {
  try {
    return localStorage.getItem(SEEDED) === "1";
  } catch {
    return true;
  }
}
export function markSeeded() {
  try {
    localStorage.setItem(SEEDED, "1");
  } catch {}
}

/** Every readable snippet; `locked` counts records that need the passphrase; `storage` is false when IndexedDB is unavailable. */
export async function loadSnippets(): Promise<{ items: Snippet[]; locked: number; storage: boolean }> {
  const out = new Map<string, Snippet>();
  let locked = 0;
  let storage = true;
  try {
    const recs = (await tx<Rec[]>("readonly", (s) => s.getAll())) ?? [];
    for (const r of recs) {
      if (!r.sealed) continue;
      try {
        const v = JSON.parse(await vaultOpenData(r.sealed, "snippet:" + r.id)) as Snippet;
        if (v && v.id) out.set(v.id, v);
      } catch (e) {
        if (e instanceof VaultError && e.kind === "locked") locked++;
      }
    }
  } catch {
    storage = false;
  }
  for (const v of memory.values()) out.set(v.id, v);
  return { items: [...out.values()], locked, storage };
}

export async function saveSnippet(s: Snippet): Promise<void> {
  const mode = getStashMode();
  if (mode === "off") {
    memory.set(s.id, s);
    return;
  }
  try {
    const sealed = await vaultSealData(mode, "snippet:" + s.id, JSON.stringify(s));
    await tx("readwrite", (st) => st.put({ id: s.id, updated: s.updated, sealed } satisfies Rec));
    memory.delete(s.id);
  } catch (e) {
    // Keep the edit in this tab so nothing typed is lost, then report.
    memory.set(s.id, s);
    throw e;
  }
}

export async function deleteSnippet(id: string): Promise<void> {
  memory.delete(id);
  try {
    await tx("readwrite", (s) => s.delete(id));
  } catch {}
}

export async function deleteAllSnippets(): Promise<void> {
  memory.clear();
  try {
    await tx("readwrite", (s) => s.clear());
  } catch {}
}

/** Move every readable snippet to another storage choice. Throws VaultError("locked") before anything moves. */
export async function setStashMode(mode: StashMode): Promise<void> {
  const { items } = await loadSnippets();
  if (mode === "passphrase") await vaultSealData("passphrase", "probe", "x");
  if (mode === "device") await vaultSealData("device", "probe", "x");
  try {
    localStorage.setItem(PREF, mode);
  } catch {}
  if (mode === "off") {
    for (const s of items) memory.set(s.id, s);
    try {
      // Only drop records we could read; passphrase records stay until unlocked.
      for (const s of items) await tx("readwrite", (st) => st.delete(s.id));
    } catch {}
    return;
  }
  for (const s of items) await saveSnippet(s);
}
