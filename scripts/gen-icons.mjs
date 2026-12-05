// Generates the favicon set from the Nifkit mark (src/lib/brand-mark.json).
// Run: node scripts/gen-icons.mjs  (writes src/app/icon.svg, favicon.ico, apple-icon.png and public/icons/*)
import { createRequire } from "node:module";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
let sharp;
try {
  sharp = require("sharp");
} catch {
  const v = readdirSync("node_modules/.pnpm").find((d) => d.startsWith("sharp@"));
  sharp = require(`${process.cwd()}/node_modules/.pnpm/${v}/node_modules/sharp`);
}

const ORANGE = "#ea580c";
const INK = "#1f1f1f";
const PEACH = "#ffd8bf";
// The mark: src/lib/brand-mark.json (a lowercase n from three kit pieces, on a 48-unit grid).
const M = JSON.parse(readFileSync("src/lib/brand-mark.json", "utf8"));
const mark = (ink, accent) => `<path d="${M.stem}" fill="${ink}"/><path d="${M.shoulder}" fill="${accent}"/><path d="${M.leg}" fill="${ink}"/>`;
// Place the mark's viewBox inside a square box at (o, o) with side `side`.
const [vx, vy, vw] = M.viewBox.split(" ").map(Number);
const place = (o, side, inner) => `<g transform="translate(${o} ${o}) scale(${side / vw}) translate(${-vx} ${-vy})">${inner}</g>`;

// Browser tab icon: transparent, ink follows the tab strip's colour scheme.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${M.viewBox}">
  <style>.i{fill:${INK}}@media (prefers-color-scheme:dark){.i{fill:#f2f0ee}}</style>
  <path class="i" d="${M.stem}"/><path d="${M.shoulder}" fill="${ORANGE}"/><path class="i" d="${M.leg}"/>
</svg>
`;
writeFileSync("src/app/icon.svg", svg);

// App icons: brand-orange tile, white stem and leg, peach shoulder. `pad` is the share of each side left empty.
const tile = (size, pad, radius) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${radius}" fill="${ORANGE}"/>
  ${place(size * pad, size * (1 - 2 * pad), mark("#ffffff", PEACH))}
</svg>`);
const png = (buf) => sharp(buf).png({ compressionLevel: 9 }).toBuffer();

writeFileSync("src/app/apple-icon.png", await png(tile(180, 0.2, 0))); // iOS rounds the corners itself
writeFileSync("public/icons/icon-192.png", await png(tile(192, 0.2, 42)));
writeFileSync("public/icons/icon-512.png", await png(tile(512, 0.2, 112)));
writeFileSync("public/icons/maskable-512.png", await png(tile(512, 0.28, 0))); // safe zone for any mask shape

// favicon.ico for old browsers and crawlers: 16, 32 and 48 px PNGs inside one ICO container.
const transparent = (size) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${M.viewBox}">${mark(INK, ORANGE)}</svg>`);
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((s) => png(transparent(s))));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  head.writeUInt8(s, e);
  head.writeUInt8(s, e + 1);
  head.writeUInt16LE(1, e + 4);
  head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(pngs[i].length, e + 8);
  head.writeUInt32LE(offset, e + 12);
  offset += pngs[i].length;
});
writeFileSync("src/app/favicon.ico", Buffer.concat([head, ...pngs]));
console.log("icons written");
