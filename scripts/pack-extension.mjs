#!/usr/bin/env node
// Zips extension/new-tab/ (the whole Nifkit extension; the folder name predates v2) into public/downloads/nifkit-new-tab.zip (served at /downloads/nifkit-new-tab.zip and
// linked from Settings > Start). The same zip is what you upload to the Chrome Web Store.
// No dependencies: a plain "stored" (uncompressed) zip; the files are a few KB.
// Usage: node scripts/pack-extension.mjs
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "extension/new-tab");
const OUT = join(ROOT, "public/downloads/nifkit-new-tab.zip");
const SKIP = new Set(["README.md", ".DS_Store"]);

// Refresh the bundled tool list first (lib/tools.json), so the zip searches the current tools.
execFileSync(process.execPath, [join(ROOT, "scripts/gen-extension-index.mjs")], { stdio: "inherit" });

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function walk(dir) {
  return readdirSync(dir)
    .sort()
    .flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : SKIP.has(f) ? [] : [p];
    });
}

// Fixed timestamp (2026-01-01 00:00) so the zip is byte-identical when nothing changed.
const DOS_TIME = 0;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

const locals = [];
const centrals = [];
let offset = 0;
for (const file of walk(SRC)) {
  const name = Buffer.from(relative(SRC, file).split("\\").join("/"));
  const data = readFileSync(file);
  const crc = crc32(data);
  const head = Buffer.alloc(30);
  head.writeUInt32LE(0x04034b50, 0);
  head.writeUInt16LE(20, 4);
  head.writeUInt16LE(0x0800, 6); // UTF-8 names
  head.writeUInt16LE(0, 8); // stored
  head.writeUInt16LE(DOS_TIME, 10);
  head.writeUInt16LE(DOS_DATE, 12);
  head.writeUInt32LE(crc, 14);
  head.writeUInt32LE(data.length, 18);
  head.writeUInt32LE(data.length, 22);
  head.writeUInt16LE(name.length, 26);
  locals.push(head, name, data);
  const cen = Buffer.alloc(46);
  cen.writeUInt32LE(0x02014b50, 0);
  cen.writeUInt16LE(20, 4);
  cen.writeUInt16LE(20, 6);
  cen.writeUInt16LE(0x0800, 8);
  cen.writeUInt16LE(0, 10);
  cen.writeUInt16LE(DOS_TIME, 12);
  cen.writeUInt16LE(DOS_DATE, 14);
  cen.writeUInt32LE(crc, 16);
  cen.writeUInt32LE(data.length, 20);
  cen.writeUInt32LE(data.length, 24);
  cen.writeUInt16LE(name.length, 28);
  cen.writeUInt32LE(offset, 42);
  centrals.push(cen, name);
  offset += 30 + name.length + data.length;
}
const cenSize = centrals.reduce((n, b) => n + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(centrals.length / 2, 8);
end.writeUInt16LE(centrals.length / 2, 10);
end.writeUInt32LE(cenSize, 12);
end.writeUInt32LE(offset, 16);

mkdirSync(join(ROOT, "public/downloads"), { recursive: true });
const zip = Buffer.concat([...locals, ...centrals, end]);
writeFileSync(OUT, zip);
const version = JSON.parse(readFileSync(join(SRC, "manifest.json"), "utf8")).version;
console.log(`Wrote ${relative(ROOT, OUT)} (v${version}, ${centrals.length / 2} files, ${zip.length} bytes)`);
