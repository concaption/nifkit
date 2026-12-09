// Generates the Open Graph / social preview images into public/og/ (gitignored, built before `next build`).
//   home.jpg, c-<category>.jpg, t-<tag>.jpg, <tool-slug>.jpg   (1200x630, English text, shared by all locales)
// Data is read straight from the source files (registries, tool icons, category styles, English strings),
// so this needs no TypeScript runtime. Fonts: scripts/og-fonts (Inter, OFL).
// Run: node scripts/gen-og.mjs [--only <slug>]
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { createElement as h } from "react";
import { createRequire } from "node:module";
import { ImageResponse } from "next/dist/compiled/@vercel/og/index.node.js";
const require = createRequire(import.meta.url);
let sharp;
try {
  sharp = require("sharp");
} catch {
  const v = readdirSync(new URL("../node_modules/.pnpm", import.meta.url).pathname).find((d) => d.startsWith("sharp@"));
  sharp = require(new URL(`../node_modules/.pnpm/${v}/node_modules/sharp`, import.meta.url).pathname);
}

const ROOT = new URL("..", import.meta.url).pathname;
const read = (p) => readFileSync(ROOT + p, "utf8");
const json = (p) => JSON.parse(read(p));
const OUT = ROOT + "public/og/";
mkdirSync(OUT, { recursive: true });

// ---- data -------------------------------------------------------------------------------------------
const toolsTs = read("src/lib/tools.ts");
const packs = [...toolsTs.matchAll(/\{ pack: "([^"]+)", category: "([^"]+)"/g)].map(([, pack, category]) => ({ pack, category }));
const tools = packs.flatMap(({ pack, category }) =>
  [...read(`src/lib/registry/${pack}.ts`).split("=")[1].matchAll(/"([a-z0-9-]+)"/g)].map(([, slug]) => ({ slug, pack, category })),
);
const toolIcon = {};
for (const f of readdirSync(ROOT + "src/lib/tool-icons").filter((f) => !["index.ts", "types.ts"].includes(f)))
  for (const [, slug, icon] of read(`src/lib/tool-icons/${f}`).matchAll(/"([a-z0-9-]+)":\s*"([A-Za-z0-9]+)"/g)) toolIcon[slug] = icon;
const catStyle = {};
for (const [, c, icon, color, color2] of read("src/lib/categories.ts").matchAll(/(\w+): \{ icon: "(\w+)", color: "(#[0-9a-f]+)", color2: "(#[0-9a-f]+)" \}/g))
  catStyle[c] = { icon, color, color2 };
const iconPaths = {};
const glyphSrc = [read("src/components/icons/icons.generated.ts"), ...readdirSync(ROOT + "src/components/icons/tool-glyphs").filter((f) => f !== "index.ts").map((f) => read(`src/components/icons/tool-glyphs/${f}`))].join("\n");
for (const [, name, arr] of glyphSrc.matchAll(/export const (\w+) = \/\*#__PURE__\*\/ createIcon\("[^"]+", (\[[^\]]*\])/g))
  iconPaths[name] = JSON.parse(arr);
const en = json("src/messages/en.json");
const toolStr = {};
for (const { pack } of packs) Object.assign(toolStr, json(`src/messages/tools/${pack}/en.json`));
const count = tools.length;

// ---- drawing ----------------------------------------------------------------------------------------
const fonts = [
  { name: "Inter", data: readFileSync(ROOT + "scripts/og-fonts/Inter-400.ttf"), weight: 400, style: "normal" },
  { name: "Inter", data: readFileSync(ROOT + "scripts/og-fonts/Inter-600.ttf"), weight: 600, style: "normal" },
];
const INK = "#1f1f1f";
const MUTED = "#5c5c5c";
const ORANGE = "#ea580c";
// Only Inter is bundled: anything outside Latin, Latin Extended, general punctuation and currency would make satori
// try to download a fallback font (and fail offline), so map arrows to text and drop the rest.
const safe = (s) =>
  s
    .replace(/\s*[\u21c4\u21c6\u2194\u27f7]\s*/g, " / ")
    .replace(/\s*[\u2192\u27f6\u21d2]\s*/g, " to ")
    .replace(/[^\u0000-\u024f\u2000-\u206f\u20a0-\u20cf]/g, "");
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/[\s,.;:]+\S*$/, "") + "..." : s);

const Icon = (name, size, color) =>
  h(
    "svg",
    { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: color, strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" },
    ...(iconPaths[name] ?? iconPaths.Wrench).map((d, i) => h("path", { key: i, d })),
  );

const MARK = json("src/lib/brand-mark.json");
const Logo = () =>
  h(
    "div",
    { style: { display: "flex", alignItems: "center", gap: 14 } },
    h(
      "svg",
      { width: 42, height: 42, viewBox: MARK.viewBox },
      h("path", { d: MARK.stem, fill: INK }),
      h("path", { d: MARK.shoulder, fill: ORANGE }),
      h("path", { d: MARK.leg, fill: INK }),
    ),
    h("div", { style: { fontSize: 32, fontWeight: 600, color: INK, letterSpacing: -0.5 } }, "Nifkit"),
  );

const Chip = (text, color) =>
  h(
    "div",
    {
      style: {
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "8px 16px",
        borderRadius: 999,
        border: `1.5px solid ${color ? color + "55" : "#e4e4e4"}`,
        background: color ? color + "14" : "#ffffff",
        color: color ?? MUTED,
        fontSize: 22,
        fontWeight: 600,
      },
    },
    text,
  );

/** Shared frame: tinted glow in the accent colours, a big icon tile, a title, a description and chips. */
function Card({ accent, accent2, icon, art, eyebrow, title, desc, chips }) {
  return h(
    "div",
    {
      style: {
        width: 1200,
        height: 630,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "60px 72px",
        background: "#ffffff",
        backgroundImage: `radial-gradient(circle at 100% 0%, ${accent}2e 0%, ${accent}00 45%), radial-gradient(circle at 80% 110%, ${accent2}24 0%, ${accent2}00 40%)`,
        fontFamily: "Inter",
      },
    },
    h(
      "div",
      { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
      Logo(),
      h("div", { style: { fontSize: 22, color: MUTED } }, "nifkit.com"),
    ),
    h(
      "div",
      { style: { display: "flex", alignItems: "center", gap: 48 } },
      h(
        "div",
        { style: { display: "flex", flexDirection: "column", flex: 1, minWidth: 0 } },
        eyebrow ? h("div", { style: { fontSize: 26, fontWeight: 600, color: accent, marginBottom: 12 } }, eyebrow) : null,
        h("div", { style: { fontSize: title.length > 28 ? 64 : 76, fontWeight: 600, color: INK, lineHeight: 1.08, letterSpacing: -2 } }, title),
        desc ? h("div", { style: { fontSize: 30, color: MUTED, lineHeight: 1.4, marginTop: 22 } }, clip(desc, 120)) : null,
      ),
      art ??
      (icon
        ? h(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 220,
                height: 220,
                flexShrink: 0,
                borderRadius: 52,
                background: `linear-gradient(135deg, ${accent}, ${accent2})`,
                boxShadow: `0 24px 60px ${accent}40`,
              },
            },
            Icon(icon, 124, "#ffffff"),
          )
        : null),
    ),
    h("div", { style: { display: "flex", gap: 12 } }, ...chips.map(([t, c]) => Chip(t, c))),
  );
}

const baseChips = [[en.ui.perkFree], ["Runs in your browser"], [en.ui.perkNoSignup]];

/** Home art: a 3x3 mosaic of category tiles. */
const Mosaic = () =>
  h(
    "div",
    { style: { display: "flex", flexWrap: "wrap", width: 330, gap: 15, flexShrink: 0 } },
    ...Object.values(catStyle)
      .slice(0, 9)
      .map((s, i) =>
        h(
          "div",
          { key: i, style: { display: "flex", alignItems: "center", justifyContent: "center", width: 100, height: 100, borderRadius: 26, background: `linear-gradient(135deg, ${s.color}, ${s.color2})`, boxShadow: `0 10px 24px ${s.color}33` } },
          Icon(s.icon, 52, "#ffffff"),
        ),
      ),
  );

// JPEG keeps each image around 40 KB (the PNGs from satori are about 150 KB).
async function render(file, el) {
  const res = new ImageResponse(el, { width: 1200, height: 630, fonts });
  const jpg = await sharp(Buffer.from(await res.arrayBuffer())).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  writeFileSync(OUT + file, jpg);
}

// ---- jobs -------------------------------------------------------------------------------------------
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
const jobs = [];
jobs.push([
  "home.jpg",
  () =>
    Card({
      accent: ORANGE,
      accent2: "#0ea5e9",
      art: Mosaic(),
      eyebrow: `${count} free tools`,
      title: en.ui.heroTitle,
      desc: "PDFs, images, text, data and code. Nothing is uploaded.",
      chips: baseChips,
    }),
]);
for (const [c, s] of Object.entries(catStyle)) {
  const n = tools.filter((t) => t.category === c).length;
  jobs.push([
    `c-${c}.jpg`,
    () => Card({ accent: s.color, accent2: s.color2, icon: s.icon, eyebrow: `${n} free tools`, title: en.ui.categoryTitle.replace("{name}", en.categories[c].name), desc: en.categories[c].desc, chips: baseChips }),
  ]);
}
for (const [id, name] of Object.entries(en.tags)) {
  jobs.push([`t-${id}.jpg`, () => Card({ accent: ORANGE, accent2: "#8e4ec6", icon: "Tag", eyebrow: "Tools tagged", title: `#${name}`, desc: null, chips: baseChips })]);
}
for (const t of tools) {
  const s = catStyle[t.category];
  const m = toolStr[t.slug];
  if (!m) continue;
  const icon = iconPaths[toolIcon[t.slug]] ? toolIcon[t.slug] : s.icon; // brand logos fall back to the category icon
  jobs.push([
    `${t.slug}.jpg`,
    () => Card({ accent: s.color, accent2: s.color2, icon, eyebrow: en.categories[t.category].name, title: safe(m.name), desc: safe(m.desc), chips: [[en.ui.perkFree], ["Runs in your browser"], [en.ui.perkNoSignup]] }),
  ]);
}

// Skip images that are already up to date. public/og/.manifest.json maps each image to a hash of exactly
// what it draws (its element tree) plus this script and the fonts. A changed tool redraws only its own image,
// and the check works after a fresh checkout too, where every file looks new. Images missing from the
// manifest fall back to the old rule (image newer than every input) and are then recorded.
const MANIFEST = OUT + ".manifest.json";
let manifest = {};
try {
  manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
} catch {}
const base = createHash("sha1");
base.update(read("scripts/gen-og.mjs"));
for (const f of readdirSync(ROOT + "scripts/og-fonts").sort()) base.update(readFileSync(ROOT + "scripts/og-fonts/" + f));
const baseHash = base.digest("hex");
const treeHash = (el) =>
  createHash("sha1")
    .update(baseHash)
    .update(JSON.stringify(el, (k, v) => (k.startsWith("_") ? undefined : typeof v === "function" ? `fn:${v.name}` : v)))
    .digest("hex");
const inputs = ["scripts/gen-og.mjs", "src/lib/brand-mark.json", "src/components/icons/tool-glyphs/index.ts", "src/messages/en.json", "src/lib/categories.ts", "src/components/icons/icons.generated.ts"];
const stamp = Math.max(...inputs.map((p) => statSync(ROOT + p).mtimeMs));
const extra = {};
for (const t of tools) {
  const files = [`src/messages/tools/${t.pack}/en.json`, `src/lib/tool-icons/${t.pack}.ts`].filter((p) => existsSync(ROOT + p));
  extra[`${t.slug}.jpg`] = Math.max(...files.map((p) => statSync(ROOT + p).mtimeMs));
}
let made = 0;
const t0 = Date.now();
const next = {};
for (const [file, make] of jobs) {
  if (only && file !== `${only}.jpg`) {
    if (manifest[file]) next[file] = manifest[file];
    continue;
  }
  const el = make();
  const key = treeHash(el);
  const exists = existsSync(OUT + file);
  const current = exists && (manifest[file] ? manifest[file] === key : statSync(OUT + file).mtimeMs > Math.max(stamp, extra[file] ?? 0));
  if (!only && current) {
    next[file] = key;
    continue;
  }
  await render(file, el);
  next[file] = key;
  made++;
}
writeFileSync(MANIFEST, JSON.stringify(next));
console.log(`og: ${made} images written, ${jobs.length - made} up to date (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
