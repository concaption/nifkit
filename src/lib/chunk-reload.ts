// A tab (or a saved copy of a page) from an older build can ask for a code file the newer deploy no longer has.
// Next then shows "Application error". When that happens, reload once to pick up the current build.
// Guarded so a real outage cannot cause a reload loop: at most one reload per page per two minutes.
const KEY = "nifkit:chunk-reload";
const STALE = /ChunkLoadError|Loading (?:CSS )?chunk [\w-]+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i;

function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 120_000) return;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return;
  }
  location.reload();
}

let wired = false;
export function wireChunkReload() {
  if (wired) return;
  wired = true;
  const check = (v: unknown) => {
    const e = v as { name?: string; message?: string } | null;
    if (e && (e.name === "ChunkLoadError" || STALE.test(`${e.name ?? ""} ${e.message ?? String(v)}`))) reloadOnce();
  };
  window.addEventListener("error", (e) => check(e.error ?? e.message));
  window.addEventListener("unhandledrejection", (e) => check(e.reason));
}
