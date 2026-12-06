"use client";
// "Erase everything": wipes every kind of storage this origin uses (localStorage, sessionStorage, IndexedDB, Cache Storage).
// Used by the Settings and Privacy pages. The caller reloads the page afterwards.
// Every database the site or a tool opens. Only used where indexedDB.databases() is missing (older Firefox);
// keep it in sync when a tool adds a store. "keyval-store" is the OCR library's own language cache.
const FALLBACK_DBS = [
  "nifkit", "nifkit-start", "nifkit-focus", "nifkit-habits", "nifkit-cards", "nifkit-vault", "nifkit-ai",
  "nifkit-latex-ws", "nifkit-latex", "nifkit-texlive", "nifkit-spreadsheet-editor", "nifkit-svg-editor",
  "nifkit-video-editor", "toolkit-editors", "nifkit-slides-editor", "nifkit-api-client", "nifkit-audio-editor",
  "nifkit-word-editor", "nifkit-pdf-editor", "nifkit-byok", "nifkit-snippets", "keyval-store",
];

export async function eraseAllLocalData() {
  try {
    // Keep an analytics opt-out: erasing data should never switch tracking back on.
    const optOut = localStorage.getItem("nifkit:analytics");
    localStorage.clear();
    if (optOut) localStorage.setItem("nifkit:analytics", optOut);
    sessionStorage.clear();
  } catch {}
  try {
    const dbs = (await indexedDB.databases?.()) ?? FALLBACK_DBS.map((name) => ({ name }));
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
