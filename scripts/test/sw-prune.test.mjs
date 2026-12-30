// Unit tests for the cache-pruning helpers in public/sw.js. Run: node --test scripts/test/sw-prune.test.mjs
// The worker is loaded in a vm sandbox with stub globals; only its pure helpers are exercised.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const code = readFileSync(fileURLToPath(new URL("../../public/sw.js", import.meta.url)), "utf8");
const listeners = {};
const ctx = vm.createContext({
  self: { addEventListener: (t, f) => (listeners[t] = f), registration: {}, clients: {}, skipWaiting() {} },
  location: new URL("https://example.test/sw.js"),
  caches: {},
  clients: {},
  URL,
  Response: class {},
  setTimeout,
  clearTimeout,
  console,
});
vm.runInContext(code, ctx);
const { pagesToDrop, foreignToDrop, buildFilesToDrop, essentials } = ctx;

test("worker exposes its helpers and registers its fetch handler", () => {
  for (const f of [pagesToDrop, foreignToDrop, buildFilesToDrop, essentials]) assert.equal(typeof f, "function");
  assert.equal(typeof listeners.fetch, "function");
});

test("a build file is asked for again when the request fails, but not while offline and not forever", async () => {
  const run = async (failures, onLine = true) => {
    let calls = 0;
    ctx.self.navigator = { onLine };
    ctx.fetch = async () => {
      if (++calls <= failures) throw new TypeError("Failed to fetch");
      return "ok";
    };
    const r = await ctx.fetchAgain("x", [1, 1, 1]).catch((e) => e.message);
    return [r, calls];
  };
  assert.deepEqual(await run(0), ["ok", 1]);
  assert.deepEqual(await run(3), ["ok", 4]);
  assert.deepEqual(await run(9), ["Failed to fetch", 4]);
  assert.deepEqual(await run(9, false), ["Failed to fetch", 1]);
});

test("pagesToDrop drops the oldest unkept pages past the cap", () => {
  const paths = ["/en/a/", "/en/", "/en/b/", "/en/c/", "/en/d/"];
  assert.deepEqual(pagesToDrop(paths, new Set(["/en/"]), 2), ["/en/a/", "/en/b/"]);
});

test("pagesToDrop never drops kept pages, even when they alone exceed the cap", () => {
  const keep = new Set(["/en/", "/ar/", "/de/"]);
  assert.deepEqual(pagesToDrop(["/en/", "/ar/", "/de/"], keep, 0), []);
  assert.deepEqual(pagesToDrop([], keep, 0), []);
});

test("pagesToDrop under the cap drops nothing", () => {
  assert.deepEqual(pagesToDrop(["/en/a/", "/en/b/"], new Set(), 120), []);
});

test("foreignToDrop caps only cross-origin entries, oldest first", () => {
  const urls = [
    "https://cdn.test/a.js",
    "https://example.test/_next/static/x.js",
    "https://cdn.test/b.js",
    "https://cdn.test/c.js",
  ];
  assert.deepEqual(foreignToDrop(urls, "https://example.test", 1), ["https://cdn.test/a.js", "https://cdn.test/b.js"]);
  assert.deepEqual(foreignToDrop(urls, "https://example.test", 40), []);
});

test("buildFilesToDrop removes only /_next/static files missing from the build", () => {
  const paths = ["/_next/static/chunks/old.js", "/_next/static/chunks/new.js", "/icons/icon-192.png", "/workers/x.js"];
  const assets = new Set(["/_next/static/chunks/new.js"]);
  assert.deepEqual(buildFilesToDrop(paths, assets), ["/_next/static/chunks/old.js"]);
});

test("essentials keeps offline mode pages and every offline shell", () => {
  const on = essentials({ enabled: true, locales: ["en", "ar"] });
  for (const p of ["/en/", "/en/start/", "/en/bookmarks/", "/en/search.json", "/ar/", "/ar/offline/"]) assert.ok(on.has(p), p);
  assert.ok(!on.has("/de/"), "unsaved language home is not pinned");
  assert.ok(on.has("/de/offline/"), "every offline shell is kept");
  const off = essentials({ enabled: false, locales: ["en"] });
  assert.ok(!off.has("/en/"));
  assert.ok(off.has("/en/offline/"));
});
