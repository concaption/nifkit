// Local collections for the BYOK tools (chat history, prompt stash, webhook drafts), encrypted with the key vault's
// keys. The user picks per collection: off (this tab only), on this device (AES-GCM, device key) or locked with the
// vault passphrase. IndexedDB "nifkit-byok", store "docs", key "<collection>:<id>". Erase everything deletes it.
import { vaultOpenData, vaultSealData, VaultError, type SealedData } from "@/lib/key-vault";

export type SaveMode = "off" | "device" | "passphrase";
type Doc = { key: string; collection: string; id: string; updated: number; sealed?: SealedData; plain?: string };
const DB = "nifkit-byok";

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("docs", { keyPath: "key" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((res, rej) => {
      const t = db.transaction("docs", mode);
      const r = fn(t.objectStore("docs"));
      let out: T | undefined;
      if (r) r.onsuccess = () => (out = r.result as T);
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
    });
  } finally {
    db.close();
  }
}

/** Keys of one collection ("<collection>:<id>"), so a read does not load every other collection's documents. */
const range = (collection: string) => IDBKeyRange.bound(`${collection}:`, `${collection}:\uffff`);

const memory = new Map<string, Map<string, unknown>>();
const mem = (c: string) => memory.get(c) ?? memory.set(c, new Map()).get(c)!;

export function getSaveMode(collection: string, fallback: SaveMode = "device"): SaveMode {
  try {
    const v = localStorage.getItem(`nifkit:byok:${collection}:save`);
    if (v === "off" || v === "device" || v === "passphrase") return v;
  } catch {}
  return fallback;
}
function setSaveModePref(collection: string, m: SaveMode) {
  try {
    localStorage.setItem(`nifkit:byok:${collection}:save`, m);
  } catch {}
}

/** All items of a collection, newest first. `locked` counts items that need the vault passphrase. */
export async function listItems<T extends { id: string; updated: number }>(collection: string): Promise<{ items: T[]; locked: number }> {
  const out = new Map<string, T>();
  let locked = 0;
  try {
    const docs = (await tx<Doc[]>("readonly", (s) => s.getAll(range(collection)))) ?? [];
    for (const d of docs) {
      if (d.collection !== collection) continue;
      try {
        const text = d.sealed ? await vaultOpenData(d.sealed, d.key) : (d.plain ?? "null");
        const v = JSON.parse(text) as T;
        if (v && v.id) out.set(v.id, v);
      } catch (e) {
        if (e instanceof VaultError && e.kind === "locked") locked++;
      }
    }
  } catch {}
  for (const v of mem(collection).values()) out.set((v as T).id, v as T);
  return { items: [...out.values()].sort((a, b) => b.updated - a.updated), locked };
}

/** Save (insert or replace) one item under the collection's current mode. */
export async function putItem<T extends { id: string; updated: number }>(collection: string, item: T): Promise<void> {
  const mode = getSaveMode(collection);
  if (mode === "off") {
    mem(collection).set(item.id, item);
    return;
  }
  const key = `${collection}:${item.id}`;
  const sealed = await vaultSealData(mode, key, JSON.stringify(item));
  const doc: Doc = { key, collection, id: item.id, updated: item.updated, sealed };
  await tx("readwrite", (s) => s.put(doc));
  mem(collection).delete(item.id);
}

export async function removeItem(collection: string, id: string): Promise<void> {
  mem(collection).delete(id);
  try {
    await tx("readwrite", (s) => s.delete(`${collection}:${id}`));
  } catch {}
}

export async function clearItems(collection: string): Promise<void> {
  memory.delete(collection);
  try {
    const docs = (await tx<Doc[]>("readonly", (s) => s.getAll(range(collection)))) ?? [];
    const drop = docs.filter((d) => d.collection === collection).map((d) => d.key);
    if (drop.length) await tx("readwrite", (s) => void drop.forEach((k) => s.delete(k)));
  } catch {}
}

/** Change where a collection is kept; readable items move with it (off = stored copies are deleted). */
export async function setSaveMode(collection: string, mode: SaveMode): Promise<void> {
  const { items } = await listItems<{ id: string; updated: number }>(collection);
  if (mode === "passphrase") await vaultSealData("passphrase", "probe", "x"); // throws "locked" before anything moves
  await clearItems(collection);
  setSaveModePref(collection, mode);
  for (const it of items) await putItem(collection, it);
}

export const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
