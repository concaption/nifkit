// Writes public/icons/categories.svg: one <symbol> per category icon (from CATEGORY_STYLE in src/lib/categories.ts),
// drawn like createIcon's default (1.45 px screen-constant line, round caps). The site footer, which is on every
// page, references it with <use href="/icons/categories.svg#<category>"/>, so the icon paths are downloaded and
// cached once instead of being inlined into every page's HTML and RSC payload.
// Re-run when a category or its icon changes: node scripts/gen-cat-sprite.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname;
const cats = [...readFileSync(root + "src/lib/categories.ts", "utf8").matchAll(/^\s*"?([a-z-]+)"?: \{ icon: "([A-Za-z0-9]+)"/gm)].map((m) => [m[1], m[2]]);
const gen = readFileSync(root + "src/components/icons/icons.generated.ts", "utf8");

const symbols = cats.map(([cat, name]) => {
  // Follow aliases such as `export const Table2 = Table`.
  let icon = name;
  for (let a; (a = gen.match(new RegExp(`export const ${icon} = ([A-Za-z0-9]+)\\s*$`, "m"))); ) icon = a[1];
  const m = gen.match(new RegExp(`export const ${icon} = /\\*#__PURE__\\*/ createIcon\\("[^"]+", (\\[[^\\]]*\\])\\)`));
  if (!m) throw new Error(`no stroke glyph for ${icon} (${cat})`);
  const paths = JSON.parse(m[1]).map((d) => `<path d="${d}"/>`).join("");
  return `<symbol id="${cat}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">${paths.replace(/<path /g, '<path vector-effect="non-scaling-stroke" ')}</symbol>`;
});
mkdirSync(root + "public/icons", { recursive: true });
writeFileSync(root + "public/icons/categories.svg", `<svg xmlns="http://www.w3.org/2000/svg">${symbols.join("")}</svg>\n`);
console.log(`gen-cat-sprite: ${symbols.length} category icons`);
