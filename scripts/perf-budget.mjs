// Page-weight budget for a built site: stops pages from quietly getting heavier release after release.
// Usage:
//   node scripts/perf-budget.mjs [outDir]            check out/ against perf-budget.json (exit 1 on any breach)
//   node scripts/perf-budget.mjs [outDir] --record   write the current sizes as the new baseline (after a deliberate change)
// For each sample page it measures, gzip-compressed: the HTML, the inline script payload inside it,
// every JS file the page loads up front, and every stylesheet. A page breaches when a metric exceeds
// its baseline by more than `tolerance` (default 5%) or an absolute `max` set in the budget file.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const args = process.argv.slice(2);
const OUT = args.find((a) => !a.startsWith("--")) || "out";
const RECORD = args.includes("--record");
const BUDGET = new URL("../perf-budget.json", import.meta.url).pathname;

const PAGES = ["en/index.html", "en/c/developer/index.html", "en/word-counter/index.html", "en/merge-pdf/index.html", "en/image-compressor/index.html", "en/start/index.html", "ar/json-formatter/index.html", "en/settings/index.html"];

const gz = (buf) => gzipSync(buf, { level: 9 }).length;
const kb = (n) => Math.round(n / 102.4) / 10;
const fileCache = new Map();
function assetSize(src) {
  const path = join(OUT, src.split("?")[0].replace(/^\//, ""));
  if (!fileCache.has(path)) fileCache.set(path, existsSync(path) ? gz(readFileSync(path)) : 0);
  return fileCache.get(path);
}

function measure(page) {
  const html = readFileSync(join(OUT, page));
  const text = html.toString("utf8");
  const js = new Set([...text.matchAll(/<script[^>]+src="([^"]+\.js[^"]*)"/g)].map((m) => m[1]).filter((s) => s.startsWith("/")));
  const css = new Set([...text.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"|<link[^>]+href="([^"]+\.css[^"]*)"[^>]+rel="stylesheet"/g)].map((m) => m[1] || m[2]));
  const inline = [...text.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("");
  return {
    html: gz(html),
    inline: gz(Buffer.from(inline)),
    js: [...js].reduce((s, f) => s + assetSize(f), 0),
    jsFiles: js.size,
    css: [...css].reduce((s, f) => s + assetSize(f), 0),
  };
}

const now = Object.fromEntries(PAGES.filter((p) => existsSync(join(OUT, p))).map((p) => [p, measure(p)]));
const prev = existsSync(BUDGET) ? JSON.parse(readFileSync(BUDGET, "utf8")) : { tolerance: 0.05, max: {}, pages: {} };

if (RECORD || !Object.keys(prev.pages || {}).length) {
  writeFileSync(BUDGET, JSON.stringify({ ...prev, tolerance: prev.tolerance ?? 0.05, max: prev.max ?? {}, recorded: new Date().toISOString().slice(0, 10), pages: now }, null, 2) + "\n");
  console.log(`perf-budget: baseline recorded for ${Object.keys(now).length} pages`);
  for (const [p, m] of Object.entries(now)) console.log(`  ${p}: html ${kb(m.html)} KB, inline ${kb(m.inline)} KB, js ${kb(m.js)} KB (${m.jsFiles} files), css ${kb(m.css)} KB`);
  process.exit(0);
}

const tol = prev.tolerance ?? 0.05;
const breaches = [];
for (const [p, m] of Object.entries(now)) {
  const base = prev.pages[p];
  const line = [];
  for (const k of ["html", "inline", "js", "css"]) {
    const limit = Math.max(base ? base[k] * (1 + tol) + 1024 : Infinity, 0);
    const abs = prev.max?.[k];
    const delta = base ? m[k] - base[k] : 0;
    line.push(`${k} ${kb(m[k])} KB${base ? ` (${delta >= 0 ? "+" : ""}${kb(delta)})` : ""}`);
    if (m[k] > limit) breaches.push(`${p}: ${k} ${kb(m[k])} KB > baseline ${kb(base[k])} KB + ${tol * 100}%`);
    if (abs && m[k] > abs * 1024) breaches.push(`${p}: ${k} ${kb(m[k])} KB > hard max ${abs} KB`);
  }
  console.log(`  ${p}: ${line.join(", ")}`);
}
if (breaches.length) {
  console.error(`perf-budget: ${breaches.length} breach(es)\n  ` + breaches.join("\n  "));
  console.error("If the growth is deliberate, re-run with --record and say why in the changelog.");
  process.exit(1);
}
console.log("perf-budget: OK");
