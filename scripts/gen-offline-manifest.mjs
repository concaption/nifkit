// Writes out/offline.json after `next build`: everything the service worker needs to make every tool work offline.
//   v        build id (the worker re-syncs when it changes)
//   assets   every hashed JS/CSS/font file under /_next/static plus the shared files in public/
//   bytes    their total size, shown in Settings before downloading
//   packs    tool string packs; the worker fetches /<locale>/strings/<pack>.json for the user's language
//   video    the ffmpeg core (optional, large), read from src/tools/_media/ffmpeg.ts
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const OUT = join(ROOT, "out");
if (!existsSync(join(OUT, "_next/static"))) {
  console.error("offline manifest: out/_next/static is missing, run next build first");
  process.exit(1);
}

function walk(dir, base, list) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, `${base}/${name}`, list);
    else if (!name.endsWith(".map")) list.push([`${base}/${name}`, s.size]);
  }
  return list;
}

const files = walk(join(OUT, "_next/static"), "/_next/static", []);
for (const f of ["icon.svg", "pdf.worker.min.mjs", "icons/icon-192.png", "icons/icon-512.png", "manifest.webmanifest"])
  if (existsSync(join(OUT, f))) files.push([`/${f}`, statSync(join(OUT, f)).size]);

const packs = [...readFileSync(join(ROOT, "src/lib/tools.ts"), "utf8").matchAll(/\{ pack: "([^"]+)"/g)].map((m) => m[1]);
const ff = readFileSync(join(ROOT, "src/tools/_media/ffmpeg.ts"), "utf8");
const core = ff.match(/const CORE = "([^"]+)"/)?.[1];
const coreMb = Number(ff.match(/CORE_SIZE_MB = (\d+)/)?.[1] ?? 32);
const id = readFileSync(join(ROOT, ".next/BUILD_ID"), "utf8").trim();

const manifest = {
  v: id,
  // Encoded the way browsers request them ("[locale]" becomes "%5Blocale%5D"), so cache lookups match.
  assets: files.map(([p]) => encodeURI(p)),
  bytes: files.reduce((n, [, s]) => n + s, 0),
  packs,
  video: core ? [`${core}/ffmpeg-core.js`, `${core}/ffmpeg-core.wasm`] : [],
  videoBytes: coreMb * 1_000_000,
};
writeFileSync(join(OUT, "offline.json"), JSON.stringify(manifest));
console.log(`offline manifest: ${files.length} files, ${(manifest.bytes / 1e6).toFixed(1)} MB, ${packs.length} string packs`);
