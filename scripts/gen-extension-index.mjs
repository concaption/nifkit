#!/usr/bin/env node
// Writes extension/new-tab/lib/tools.json: a compact copy of the English tool index the extension searches
// offline (no network, no host permission). Reads out/en/search.json after a build, else the live site.
// Row: [slug, category, name, description, keywords]. Categories: { id: name }.
// Usage: node scripts/gen-extension-index.mjs   (pack-extension.mjs runs it first)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const LOCAL = join(ROOT, "out/en/search.json");
const OUT = join(ROOT, "extension/new-tab/lib/tools.json");

let data;
if (existsSync(LOCAL)) data = JSON.parse(readFileSync(LOCAL, "utf8"));
else {
  const res = await fetch("https://nifkit.com/en/search.json");
  if (!res.ok) throw new Error(`search.json: HTTP ${res.status}`);
  data = await res.json();
}
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s);
const tools = data.tools.map((t) => [t[0], t[1], t[2], clip(t[3] || "", 110), (t[6] || "").slice(0, 80)]);
const categories = Object.fromEntries(data.categories.map((c) => [c[0], c[1]]));
writeFileSync(OUT, JSON.stringify({ v: 1, tools, categories }));
console.log(`extension index: ${tools.length} tools -> ${OUT.replace(ROOT, "")}`);
