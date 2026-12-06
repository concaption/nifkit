// Texture wallpapers: small seamless SVG tiles (feTurbulence with stitchTiles, coloured through feColorMatrix and
// feComponentTransfer) that read as surfaces: paper, linen, concrete, film grain, terrazzo, marble, wood, stone.
// Every effect is kept low in contrast so the clock and search stay legible.
import { f, rng, scene, smooth, tile, wrap } from "./svg";
import type { Entry } from "./types";

/** "#rrggbb" to "r g b" as 0..1 fractions, for feColorMatrix. */
const rgb = (hex: string) => [1, 3, 5].map((k) => f(parseInt(hex.slice(k, k + 2), 16) / 255)).join(" ");

type Layer = {
  /** baseFrequency: one number, or "x y" for streaks (small x = long horizontal streaks). */
  fq: string;
  oct?: number;
  seed?: number;
  turb?: boolean;
  /** Dark specks: colour and strength (alpha rises as the noise goes over the midpoint). */
  dk?: [string, number];
  /** Light specks: colour and strength (alpha rises as the noise goes under the midpoint). */
  lt?: [string, number];
  /** Midpoint of the noise (fractal noise centres near 0.5). */
  mid?: number;
  /** Optional alpha table applied after the colour (feComponentTransfer), e.g. for veins and bands. */
  table?: string;
};

/** One noise layer as an SVG filter plus a rect that uses it. */
function layer(id: string, T: number, H: number, L: Layer): string {
  const m = L.mid ?? 0.5;
  const turb = `<feTurbulence type='${L.turb ? "turbulence" : "fractalNoise"}' baseFrequency='${L.fq}' numOctaves='${L.oct ?? 3}' seed='${L.seed ?? 1}' stitchTiles='stitch' result='t'/>`;
  const n = (v: number) => String(Math.round(v * 1000) / 1000);
  const cm = (c: string, s: number, sign: 1 | -1, res: string) => {
    const [r, g, b] = rgb(c).split(" ");
    return `<feColorMatrix in='t' values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} ${n(sign * s)} 0 0 0 ${n(-sign * s * m)}' result='${res}'/>`;
  };
  let body = "";
  const parts: string[] = [];
  if (L.dk) {
    body += cm(L.dk[0], L.dk[1], 1, "d");
    parts.push("d");
  }
  if (L.lt) {
    body += cm(L.lt[0], L.lt[1], -1, "l");
    parts.push("l");
  }
  if (L.table) body += `<feComponentTransfer in='${parts[0]}' result='${parts[0]}'><feFuncA type='table' tableValues='${L.table}'/></feComponentTransfer>`;
  const merge = parts.length > 1 ? `<feMerge>${parts.map((p) => `<feMergeNode in='${p}'/>`).join("")}</feMerge>` : "";
  return `<filter id='${id}' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'>${turb}${body}${merge}</filter><rect width='${T}' height='${H}' filter='url(#${id})'/>`;
}

/** A seamless texture tile: noise layers stacked over a base (colour, or gradients ending in a colour). */
const tex = (T: number, H: number, base: string, ...ls: Layer[]) => tile(T, H, ls.map((L, k) => layer("n" + k, T, H, L)).join(""), base);

/** Grain only: fine noise with dark and light specks. */
const grain = (base: string, s: number, fq = "0.85", oct = 2) =>
  tex(200, 200, base, { fq, oct, seed: 7, dk: ["#000000", s], lt: ["#ffffff", s] });

/** Terrazzo with small angular chips scattered at random, wrapped so the tile is seamless. */
function terrazzo(seed: number, base: string, chips: string[], dk: number) {
  const T = 256;
  const r = rng(seed);
  const by: Record<string, string> = {};
  // A jittered 7 x 7 grid spreads the chips evenly, so the tile does not show clumps and gaps when it repeats.
  for (let k = 0; k < 49; k++) {
    const x = ((k % 7) + 0.15 + r() * 0.7) * (T / 7);
    const y = (Math.floor(k / 7) + 0.15 + r() * 0.7) * (T / 7);
    const big = r() < 0.2;
    const rad = big ? 8 + r() * 5 : 2.5 + r() * 3.5;
    const n = 3 + Math.floor(r() * 3);
    const a0 = r() * 6.28;
    let d = "";
    for (let j = 0; j < n; j++) {
      const t = a0 + (j / n) * 6.28 + (r() - 0.5) * 0.9;
      const rr = rad * (0.55 + r() * 0.6);
      d += `${j ? "L" : "M"}${f(x + Math.cos(t) * rr)} ${f(y + Math.sin(t) * rr)}`;
    }
    // Big chips take the first three (softer) colours so they do not mark the tile repeat.
    const c = chips[Math.floor(r() * (big ? 3 : chips.length))];
    by[c] = (by[c] ?? "") + d + "Z";
  }
  const body = Object.entries(by).map(([c, d]) => `<path fill='${c}' d='${d}'/>`).join("");
  return tile(T, T, layer("g", T, T, { fq: "0.9", oct: 2, seed: 3, dk: ["#000000", dk], lt: ["#ffffff", dk] }) + wrap(body, T), base);
}

/** Marble: a few long hand-drawn veins kept to the corners (one full-screen drawing) over a soft clouded tile. */
function marble(seed: number, base: string, vein: string, cloud: string, a: number) {
  const r = rng(seed);
  let d = "";
  // Each vein runs across a corner: from one edge to the other, bending as it goes.
  const corners: [number, number, number, number][] = [[-60, 380, 620, -60], [1000, 1060, 1660, 560], [1180, -60, 1660, 300], [-60, 760, 360, 1060]];
  let thin = "";
  for (const [x0, y0, x1, y1] of corners) {
    for (let v = 0; v < 2; v++) {
      const pts: [number, number][] = [];
      const off = v ? 60 + r() * 120 : 0;
      const n = v ? 6 : 12;
      for (let k = 0; k <= n; k++) {
        const t = v ? 0.15 + (k / n) * 0.55 : k / n;
        const j = Math.sin(t * Math.PI) * off;
        pts.push([x0 + (x1 - x0) * t + j + (r() - 0.5) * 50, y0 + (y1 - y0) * t + j * 0.7 + (r() - 0.5) * 50]);
      }
      if (v) thin += smooth(pts);
      else d += smooth(pts);
    }
  }
  const veins = `<g fill='none' stroke='${vein}' stroke-linecap='round'><path d='${d}' stroke-width='10' stroke-opacity='${f(a * 0.12)}'/><path d='${d}' stroke-width='1.8' stroke-opacity='${f(a)}'/><path d='${thin}' stroke-width='.9' stroke-opacity='${f(a * 0.7)}'/></g>`;
  const clouds = tex(256, 256, base, { fq: "0.04", oct: 4, seed: 2, dk: [cloud, a * 0.5], lt: ["#ffffff", base === "#1b1b1d" ? 0.04 : a * 0.5] });
  return scene("", veins, clouds);
}

/** [id, dark, css or maker, tags] */
export const TEXTURES: Entry[] = [
  // Paper
  ["tex-paper-warm", 0, () => tex(240, 240, "radial-gradient(120% 100% at 50% 40%, #f6f1e7 50%, #e9dfcd), #f3ede2", { fq: "0.7", oct: 4, seed: 2, dk: ["#6b5a44", 0.4], lt: ["#ffffff", 0.4] }, { fq: "0.05 0.9", oct: 1, seed: 5, dk: ["#8a7558", 0.25] }), "texture paper warm natural calm minimal"],
  ["tex-paper-cool", 0, () => tex(240, 240, "radial-gradient(120% 100% at 50% 40%, #f2f4f6 50%, #dfe4ea), #eef1f3", { fq: "0.7", oct: 4, seed: 4, dk: ["#46505c", 0.35], lt: ["#ffffff", 0.4] }, { fq: "0.05 0.9", oct: 1, seed: 8, dk: ["#56606c", 0.2] }), "texture paper cool clean minimal"],
  ["tex-kraft", 0, () => tex(240, 240, "#c8a57a", { fq: "0.75", oct: 4, seed: 6, dk: ["#5a3f22", 0.55], lt: ["#f3dcb8", 0.45] }, { fq: "0.04 0.6", oct: 2, seed: 9, dk: ["#7a5733", 0.45] }), "texture kraft paper cardboard brown natural"],
  // Linen
  ["tex-linen", 0, () => tex(256, 256, "#ece6dc", { fq: "0.02 0.9", oct: 2, seed: 3, dk: ["#7d6d58", 0.55] }, { fq: "0.9 0.02", oct: 2, seed: 11, dk: ["#7d6d58", 0.5], lt: ["#ffffff", 0.4] }), "texture linen fabric woven cloth natural"],
  ["tex-linen-dark", 1, () => tex(256, 256, "#2b2a2e", { fq: "0.02 0.9", oct: 2, seed: 3, lt: ["#d8d2c8", 0.32] }, { fq: "0.9 0.02", oct: 2, seed: 11, lt: ["#d8d2c8", 0.3], dk: ["#000000", 0.5] }), "texture linen fabric woven cloth dark"],
  // Concrete
  ["tex-concrete", 0, () => tex(256, 256, "#d4d3cf", { fq: "0.6", oct: 5, seed: 5, dk: ["#4b4a47", 0.6], lt: ["#ffffff", 0.5] }, { fq: "0.04", oct: 3, seed: 12, dk: ["#8f8d88", 0.45], lt: ["#f2f1ee", 0.4] }), "texture concrete cement stone industrial grey"],
  ["tex-concrete-dark", 1, () => tex(256, 256, "#3b3c3e", { fq: "0.6", oct: 5, seed: 5, dk: ["#000000", 0.7], lt: ["#b9b9b9", 0.35] }, { fq: "0.04", oct: 3, seed: 12, dk: ["#1c1c1d", 0.5], lt: ["#6a6b6e", 0.4] }), "texture concrete cement stone industrial dark"],
  // Film grain over colour
  ["tex-grain-rose", 0, () => grain("radial-gradient(90% 80% at 50% 40%, #f0c9c0, #d9a499), #e3b5ad", 0.55), "texture film grain noise analog soft"],
  ["tex-grain-ochre", 0, () => grain("radial-gradient(90% 80% at 50% 40%, #edc47e, #c9913f), #d8a657", 0.55), "texture film grain noise analog warm"],
  ["tex-grain-teal", 1, () => grain("radial-gradient(90% 80% at 50% 40%, #3a6e73, #22464a), #2f5d62", 0.6), "texture film grain noise analog deep"],
  ["tex-grain-ink", 1, () => grain("radial-gradient(90% 80% at 50% 40%, #283048, #12151f), #1d2230", 0.6), "texture film grain noise analog night"],
  // Fine noise
  ["tex-noise", 0, () => grain("#ebebea", 0.3, "1.1", 1), "texture noise fine grain minimal neutral"],
  ["tex-noise-dark", 1, () => grain("#19191b", 0.32, "1.1", 1), "texture noise fine grain minimal dark"],
  // Terrazzo
  ["tex-terrazzo", 0, () => terrazzo(11, "#ece7df", ["#d9cfc3", "#c7bdb1", "#cdbfae", "#9e948a", "#7e8a86", "#b9a493", "#ffffff"], 0.25), "texture terrazzo stone chips speckled floor"],
  ["tex-terrazzo-dark", 1, () => terrazzo(23, "#2a2a2b", ["#3d3b3a", "#454749", "#4a4643", "#6b6560", "#8a8079", "#575a5d", "#b3aaa0"], 0.35), "texture terrazzo stone chips speckled floor dark"],
  // Marble
  ["tex-marble", 0, () => marble(14, "#f1efec", "#8f8880", "#c9c4bd", 0.5), "texture marble stone veins luxury white"],
  ["tex-marble-black", 1, () => marble(5, "#1b1b1d", "#d9d2c6", "#000000", 0.6), "texture marble stone veins luxury black"],
  // Wood
  ["tex-wood-oak", 0, () => tex(256, 256, "#d9b98f", { fq: "0.004 0.09", oct: 3, seed: 4, dk: ["#8a5d33", 1.1], lt: ["#f1dcbc", 0.9] }, { fq: "0.9", oct: 2, seed: 6, dk: ["#5c3d20", 0.35] }), "texture wood oak grain natural warm"],
  ["tex-wood-walnut", 1, () => tex(256, 256, "#4a3022", { fq: "0.004 0.09", oct: 3, seed: 4, dk: ["#1c100a", 1.1], lt: ["#7a5238", 0.9] }, { fq: "0.9", oct: 2, seed: 6, dk: ["#000000", 0.4] }), "texture wood walnut grain natural dark"],
  // Felt, stone
  ["tex-felt", 1, () => tex(200, 200, "#2f5a45", { fq: "0.35", oct: 4, seed: 9, dk: ["#0f2419", 0.9], lt: ["#5c8a72", 0.7] }, { fq: "1.2", oct: 1, seed: 2, dk: ["#000000", 0.3] }), "texture felt fabric soft green table"],
  ["tex-sandstone", 0, () => tex(256, 256, "#dcc3a4", { fq: "0.012 0.03", oct: 4, seed: 21, dk: ["#a8805c", 0.45], lt: ["#f2dfc6", 0.35] }, { fq: "0.6", oct: 4, seed: 1, dk: ["#5e4630", 0.5], lt: ["#fff6ea", 0.45] }), "texture sandstone stone desert warm layers"],
  ["tex-slate", 1, () => tex(256, 256, "#33383e", { fq: "0.008 0.08", oct: 4, seed: 17, dk: ["#14171a", 0.9], lt: ["#56606a", 0.7] }, { fq: "0.7", oct: 3, seed: 5, dk: ["#000000", 0.35], lt: ["#8a949e", 0.2] }), "texture slate stone dark cool"],
];

/** English display names (merged into en.json ui.wallpapers). */
export const TEXTURES_NAMES: Record<string, string> = {
  "tex-paper-warm": "Warm paper",
  "tex-paper-cool": "Cool paper",
  "tex-kraft": "Kraft paper",
  "tex-linen": "Linen",
  "tex-linen-dark": "Dark linen",
  "tex-concrete": "Concrete",
  "tex-concrete-dark": "Dark concrete",
  "tex-grain-rose": "Rose grain",
  "tex-grain-ochre": "Ochre grain",
  "tex-grain-teal": "Teal grain",
  "tex-grain-ink": "Ink grain",
  "tex-noise": "Fine noise",
  "tex-noise-dark": "Dark noise",
  "tex-terrazzo": "Stone terrazzo",
  "tex-terrazzo-dark": "Dark stone terrazzo",
  "tex-marble": "White marble",
  "tex-marble-black": "Black marble",
  "tex-wood-oak": "Oak",
  "tex-wood-walnut": "Walnut",
  "tex-felt": "Green felt",
  "tex-sandstone": "Sandstone",
  "tex-slate": "Slate stone",
};
