"use client";
// "Erase everything": wipes every kind of storage this origin uses (localStorage, sessionStorage, IndexedDB, Cache Storage).
// Used by the Settings and Privacy pages. The caller reloads the page afterwards.
export async function eraseAllLocalData() {
  try {
    // Keep an analytics opt-out: erasing data should never switch tracking back on.
    const optOut = localStorage.getItem("nifkit:analytics");
    localStorage.clear();
    if (optOut) localStorage.setItem("nifkit:analytics", optOut);
    sessionStorage.clear();
  } catch {}
  try {
    const dbs = (await indexedDB.databases?.()) ?? [{ name: "nifkit" }, { name: "nifkit-start" }, { name: "nifkit-focus" }, { name: "nifkit-vault" }, { name: "nifkit-ai" }];
    await Promise.all(
      dbs.map(
        (d) =>
          d.name &&
          new Promise((res) => {
            const r = indexedDB.deleteDatabase(d.name!);
            r.onsuccess = r.onerror = r.onblocked = res;
          }),
      ),
    );
  } catch {}
  try {
    for (const k of await caches.keys()) await caches.delete(k);
  } catch {}
}
