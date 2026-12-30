// Nifkit service worker: makes the site work offline.
// - Hashed build assets (/_next/static/), icons, workers and pinned CDN packages: cache first (they never change).
// - Pages, RSC payloads, search index and tool strings: network first with a short timeout, falling back to the cache.
// - A page that was never saved falls back to the offline shell (/<lang>/offline/), which can render any tool
//   whose code is cached. The shell is saved in the background on the first visit.
// - Offline mode (Settings): downloads every asset listed in /offline.json so all tools work offline, keeps
//   them in sync with new deploys, and prunes old build files.
// - Housekeeping keeps the caches bounded for regular visitors: saved pages are capped (most recently fetched kept,
//   plus open tabs and offline mode's essentials), RSC payloads are saved under one key per page (no ?_rsc= copies),
//   cross-origin files are capped, and build files no longer in the current build are dropped (via /offline.json).
// Bump VERSION to drop the static and page caches on the next visit (offline mode settings are kept).
const VERSION = "v5";
const STATIC = `static-${VERSION}`;
const PAGES = `pages-${VERSION}`;
const META = "meta";
const CONFIG = "/__offline/config";
const PRECACHE = ["/icons/icon-192.png", "/icons/icon-512.png", "/icon.svg"];
const LOCALES = ["en", "ar", "bho", "de", "es", "fr", "hi", "ja", "kn", "ko", "mai", "pl", "pt", "skr", "ta", "te", "ur", "vi", "zh"];
const CHECK_EVERY = 60 * 60 * 1000; // look for a new deploy at most hourly
const MAX_PAGES = 120; // saved pages and RSC payloads outside offline mode's essentials
const MAX_FOREIGN = 40; // cross-origin files (pinned CDN packages) in the static cache
const MAX_BUILD_FILES = 300; // /_next/static files before an out-of-mode visitor's cache is checked against the build
const PRUNE_EVERY = 6 * 60 * 60 * 1000;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      // Only this worker's own old versions: other caches (e.g. "transformers-cache" with downloaded AI models)
      // belong to the pages and must survive a service worker update.
      .then((keys) => Promise.all(keys.filter((k) => /^(?:static|pages)-v\d+$/.test(k) && ![STATIC, PAGES].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(async () => {
        // A version bump emptied the caches: put offline mode's files back.
        const cfg = await readConfig();
        if (cfg.enabled) runSync({ ...cfg, v: "" });
      }),
  );
});

const immutable = (url) =>
  (url.origin === location.origin &&
    (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || /\.(?:mjs|wasm|woff2?)$/.test(url.pathname) ||
      // Ambient recordings carry a content hash in the name (name.<hash>.webm|mp3), so they never change.
      /^\/sounds\/ambient\/[\w-]+\.[0-9a-f]{8}\.(?:webm|mp3)$/.test(url.pathname))) ||
  // Version-pinned packages (e.g. ffmpeg core) are as immutable as hashed assets.
  (url.hostname === "cdn.jsdelivr.net" && /@\d+\.\d+\.\d+/.test(url.pathname));

const langOf = (url) => {
  const seg = new URL(url, location.origin).pathname.split("/")[1];
  return LOCALES.includes(seg) ? seg : "en";
};

/**
 * Fetch a build file, trying again when the request itself fails (a network switch, a dropped connection). Without
 * this, one lost request left the page without a script: a dead page, or "this tool isn't saved on this device".
 */
async function fetchAgain(req, waits = [150, 600, 1500]) {
  for (let i = 0; ; i++) {
    try {
      return await fetch(req);
    } catch (err) {
      if (i >= waits.length || !self.navigator.onLine) throw err;
      await new Promise((r) => setTimeout(r, waits[i]));
    }
  }
}

async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  let res = await fetchAgain(req);
  // The browser may have stored a "not found" for a file that is back now (2026-12-29 outage): ask the server itself.
  if (!res.ok && url(req).origin === location.origin) res = await fetch(req.url, { cache: "reload" });
  // Opaque responses count as several MB each against the storage quota and cannot be checked: only cross-origin
  // pinned packages get here, and those are capped by trimStatic().
  if (res.ok || res.type === "opaque") {
    (await caches.open(STATIC)).put(req, res.clone()).then(() => url(req).origin !== location.origin && scheduleTrim()).catch(() => {});
  }
  return res;
}

const url = (r) => new URL(typeof r === "string" ? r : r.url, location.origin);
/** One cache key per page: the RSC payload query (?_rsc=...) changes per navigation but not the file. */
const pageKey = (req) => {
  const u = url(req);
  return u.origin + u.pathname;
};

async function networkFirst(req, wait = 4000) {
  const cache = await caches.open(PAGES);
  const net = fetch(req).then((res) => {
    if (res.ok) cache.put(pageKey(req), res.clone()).then(scheduleTrim, () => {});
    return res;
  });
  try {
    return await Promise.race([net, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), wait))]);
  } catch (err) {
    const hit = (await cache.match(req, { ignoreSearch: true })) || (await caches.match(req, { ignoreSearch: true }));
    if (hit) {
      net.catch(() => {});
      return hit;
    }
    // Slow but online and nothing saved yet: keep waiting for the network rather than failing.
    if (err?.message === "timeout") {
      try {
        return await net;
      } catch {}
    }
    if (req.mode === "navigate") {
      // Never saved: the offline shell renders any tool whose code is cached, else explains what is missing.
      const lang = langOf(req.url);
      const page = (await cache.match(`/${lang}/offline/`)) || (await cache.match("/en/offline/")) || (await cache.match(`/${lang}/`)) || (await cache.match("/en/"));
      if (page) return page;
    }
    throw err;
  }
}

/** Save this language's offline shell once, so the first offline visit to an unsaved page still gets a real page. */
async function saveShell(lang) {
  const cache = await caches.open(PAGES);
  const url = `/${lang}/offline/`;
  if (await cache.match(url)) return;
  try {
    const res = await fetch(url);
    if (!res.ok) return;
    const html = await res.clone().text();
    await cache.put(url, res);
    // The shell also needs its own scripts and styles, which a visitor may never have loaded.
    const statics = await caches.open(STATIC);
    const refs = new Set([...html.matchAll(/(\/_next\/static\/[^"'\s\\)]+)/g)].map((m) => encodeURI(decodeURI(m[1]))));
    await Promise.all([...refs].map(async (u) => (await statics.match(u)) || fetch(u).then((r) => r.ok && statics.put(u, r)).catch(() => {})));
  } catch {}
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (immutable(url)) return e.respondWith(cacheFirst(req));
  if (url.origin !== location.origin) return;
  if (url.pathname === "/offline.json") return; // always fresh, never cached
  // A failed client navigation offline makes Next fall back to a full load of the RSC file's URL
  // (/x/index.txt); send it to the page instead.
  if (req.mode === "navigate" && url.pathname.endsWith("/index.txt")) return e.respondWith(Response.redirect(url.pathname.slice(0, -"index.txt".length), 302));
  // Pages, RSC payloads for client navigation, the search index and tool strings.
  if (req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith(".txt") || url.pathname.endsWith(".json")) {
    // The Start page is a new tab, opened constantly: give the network only a moment before using the saved copy
    // (the fetch still finishes in the background and refreshes the cache for next time).
    const start = req.mode === "navigate" && /^\/[a-z]{2,3}\/start\/$/.test(url.pathname);
    e.respondWith(networkFirst(req, start ? 1200 : 4000));
    if (req.mode === "navigate") e.waitUntil(saveShell(langOf(req.url)));
  }
});

// ---- housekeeping ---------------------------------------------------------------------------------------
/**
 * Which saved pages to drop: everything past the newest `max`, except the kept paths. `paths` is in cache order,
 * oldest first (a re-saved page moves to the end, so this is least recently fetched first).
 */
function pagesToDrop(paths, keep, max) {
  const candidates = paths.filter((p) => !keep.has(p));
  return candidates.slice(0, Math.max(0, candidates.length - max));
}
/** Cross-origin entries past the newest `max` (cache order, oldest first). */
function foreignToDrop(urls, origin, max) {
  const foreign = urls.filter((u) => new URL(u).origin !== origin);
  return foreign.slice(0, Math.max(0, foreign.length - max));
}
/** Build files not in the current build's asset list. Other static files (icons, workers, wasm, sounds) are kept. */
function buildFilesToDrop(paths, assets) {
  return paths.filter((p) => p.startsWith("/_next/static/") && !assets.has(p));
}

function essentials(cfg) {
  const keep = new Set();
  for (const l of cfg.enabled ? cfg.locales || [] : []) for (const p of [`/${l}/`, `/${l}/offline/`, `/${l}/start/`, `/${l}/bookmarks/`, `/${l}/search.json`]) keep.add(p);
  // Every language's offline shell that was saved (saveShell) stays, it is the fallback for unsaved pages.
  for (const l of LOCALES) keep.add(`/${l}/offline/`);
  return keep;
}

let trimTimer = 0;
function scheduleTrim() {
  if (trimTimer) return;
  trimTimer = setTimeout(() => {
    trimTimer = 0;
    trimPages().catch(() => {});
    trimStatic().catch(() => {});
  }, 5000);
}

async function trimPages() {
  const cfg = await readConfig();
  const cache = await caches.open(PAGES);
  const reqs = await cache.keys();
  const keep = essentials(cfg);
  // Pages open in a tab stay, with their RSC payloads.
  for (const c of await self.clients.matchAll({ type: "window" })) {
    const p = url(c.url).pathname;
    keep.add(p);
    keep.add(p + "index.txt");
  }
  // Unique paths in cache order, each at its most recent position.
  const order = new Map();
  for (const r of reqs) {
    const p = url(r).pathname;
    order.delete(p);
    order.set(p, 1);
  }
  // In offline mode the tool string packs are part of the download and stay.
  const paths = [...order.keys()].filter((p) => !(cfg.enabled && p.includes("/strings/")));
  const drop = new Set(pagesToDrop(paths, keep, MAX_PAGES));
  // Old ?_rsc= copies saved before pageKey(): one per page is enough.
  const seen = new Set();
  for (let i = reqs.length - 1; i >= 0; i--) {
    const u = url(reqs[i]);
    if (u.search && seen.has(u.pathname)) await cache.delete(reqs[i]);
    else if (drop.has(u.pathname)) await cache.delete(reqs[i]);
    seen.add(u.pathname);
  }
}

async function trimStatic() {
  const cache = await caches.open(STATIC);
  const reqs = await cache.keys();
  for (const u of foreignToDrop(reqs.map((r) => r.url), location.origin, MAX_FOREIGN)) await cache.delete(u);
}

/** Out of offline mode, drop build files of older deploys once enough have piled up (offline mode's sync does its own). */
async function pruneBuildFiles(cfg) {
  if (cfg.enabled || syncing || Date.now() - (cfg.pruned || 0) < PRUNE_EVERY) return;
  const statics = await caches.open(STATIC);
  const reqs = await statics.keys();
  const paths = reqs.map((r) => url(r).pathname);
  await writeConfig({ ...cfg, pruned: Date.now() });
  if (paths.filter((p) => p.startsWith("/_next/static/")).length <= MAX_BUILD_FILES) return;
  const man = await (await fetch("/offline.json", { cache: "no-store" })).json();
  for (const p of buildFilesToDrop(paths, new Set(man.assets))) await statics.delete(p);
}

// ---- offline mode ---------------------------------------------------------------------------------------
// Config lives in its own cache so a VERSION bump keeps the user's choice.
async function readConfig() {
  try {
    const r = await (await caches.open(META)).match(CONFIG);
    if (r) return await r.json();
  } catch {}
  return { enabled: false, video: false, locales: [], v: "", checked: 0 };
}
async function writeConfig(cfg) {
  await (await caches.open(META)).put(CONFIG, new Response(JSON.stringify(cfg), { headers: { "content-type": "application/json" } }));
}

let state = { busy: false, done: 0, total: 0, error: "" };
let syncing = null;

async function broadcast() {
  const cfg = await readConfig();
  const msg = { type: "offline-state", enabled: cfg.enabled, video: cfg.video, v: cfg.v, ...state };
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg);
}

function runSync(cfg) {
  if (!syncing) syncing = sync(cfg).finally(() => (syncing = null));
  return syncing;
}

async function sync(cfg) {
  let last = 0;
  const tick = () => {
    if (Date.now() - last > 250 || state.done === state.total) {
      last = Date.now();
      broadcast();
    }
  };
  try {
    const man = await (await fetch("/offline.json", { cache: "no-store" })).json();
    const fresh = man.v !== cfg.v; // new deploy: re-fetch the per-language files, their content may have changed
    const statics = await caches.open(STATIC);
    const pages = await caches.open(PAGES);
    const jobs = [];
    for (const u of [...man.assets, ...(cfg.video ? man.video : [])]) jobs.push([statics, u, false]);
    for (const l of cfg.locales)
      for (const u of [`/${l}/`, `/${l}/offline/`, `/${l}/start/`, `/${l}/bookmarks/`, `/${l}/search.json`, ...man.packs.map((p) => `/${l}/strings/${p}.json`)]) jobs.push([pages, u, fresh]);
    state = { busy: true, done: 0, total: jobs.length, error: "" };
    tick();
    let failed = 0;
    let i = 0;
    const worker = async () => {
      while (i < jobs.length) {
        const [cache, u, force] = jobs[i++];
        try {
          if (force || !(await cache.match(u))) {
            const res = await fetch(u, { cache: "no-cache" });
            if (res.ok) await cache.put(u, res);
            else failed++;
          }
        } catch {
          failed++;
        }
        state.done++;
        tick();
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (failed) throw new Error(`${failed} files did not download`);
    // Drop build files from older deploys, and saved pages that point at them (the shell replaces those).
    const keep = new Set(man.assets);
    for (const req of await statics.keys()) {
      const p = new URL(req.url).pathname;
      if (p.startsWith("/_next/static/") && !keep.has(p)) await statics.delete(req);
    }
    if (fresh && cfg.v) {
      const essentials = new Set(cfg.locales.flatMap((l) => [`/${l}/`, `/${l}/offline/`, `/${l}/start/`, `/${l}/bookmarks/`, `/${l}/search.json`]));
      for (const req of await pages.keys()) {
        const p = new URL(req.url).pathname;
        if (!essentials.has(p) && !p.includes("/strings/")) await pages.delete(req);
      }
    }
    await writeConfig({ ...(await readConfig()), v: man.v, checked: Date.now() });
    state = { busy: false, done: state.total, total: state.total, error: "" };
  } catch (err) {
    state = { ...state, busy: false, error: String(err?.message || err) };
  }
  await broadcast();
}

self.addEventListener("message", (e) => {
  const d = e.data || {};
  if (d.type === "offline-get") return e.waitUntil(broadcast());
  if (d.type === "offline-enable") {
    e.waitUntil(
      (async () => {
        const cfg = await readConfig();
        const locales = [...new Set([...(cfg.locales || []), d.locale || "en"])];
        const next = { ...cfg, enabled: true, video: !!d.video, locales };
        await writeConfig(next);
        await runSync(next);
      })(),
    );
  }
  if (d.type === "offline-disable") {
    e.waitUntil(
      (async () => {
        await writeConfig({ enabled: false, video: false, locales: [], v: "", checked: 0, pruned: 0 });
        state = { busy: false, done: 0, total: 0, error: "" };
        await broadcast();
      })(),
    );
  }
  // Sent on every page load: keep offline mode current with the latest deploy (at most hourly).
  if (d.type === "offline-sync") {
    e.waitUntil(
      (async () => {
        const cfg = await readConfig();
        scheduleTrim();
        if (!cfg.enabled) return pruneBuildFiles(cfg).catch(() => {});
        if (syncing || Date.now() - (cfg.checked || 0) < CHECK_EVERY) return;
        const locales = d.locale && !cfg.locales.includes(d.locale) ? [...cfg.locales, d.locale] : cfg.locales;
        if (locales !== cfg.locales) await writeConfig({ ...cfg, locales });
        await runSync({ ...cfg, locales });
      })(),
    );
  }
});
