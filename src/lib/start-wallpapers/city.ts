// City wallpapers: original flat and line-art skylines (generic towers, domes, spires, bridges; no real landmarks).
// Buildings come from a seeded generator and stay shorter towards the middle, so the clock sits over calm sky.
import { f, glow, i, rng, scene, vgrad } from "./svg";
import type { Entry } from "./types";

const W = 1600;
const H = 1000;
type B = { x: number; w: number; top: number };

const P = (d: string, c: string, o?: number) => `<path d='${d}' fill='${c}'${o != null ? ` fill-opacity='${o}'` : ""}/>`;
const S = (d: string, c: string, w: number, o?: number) =>
  `<path d='${d}' fill='none' stroke='${c}' stroke-width='${w}' stroke-linecap='round' stroke-linejoin='round'${o != null ? ` stroke-opacity='${o}'` : ""}/>`;
const sky = (stops: [number, string][], defs: string, body: string, base: string) =>
  scene(vgrad("s", stops) + defs, `<rect width='${W}' height='${H}' fill='url(#s)'/>` + body, base);
const sun = (x: number, y: number, rad: number, c: string, halo = 3) => `<circle cx='${x}' cy='${y}' r='${i(rad * halo)}' fill='url(#g)'/><circle cx='${x}' cy='${y}' r='${rad}' fill='${c}'/>`;
function stars(r: () => number, n: number, maxY: number): string {
  let d = "";
  for (let k = 0; k < n; k++) d += `M${i(r() * W)} ${i(r() * r() * maxY)}h0`;
  return S(d, "#fff", 2.2, 0.6);
}

/**
 * A row of buildings standing on `base`. Heights shrink towards the centre (calm behind the clock).
 * Returns the silhouette path (with roofs) and the building boxes for windows.
 */
function row(r: () => number, base: number, minH: number, maxH: number, o: { roofs?: boolean; minW?: number; maxW?: number; gap?: number } = {}) {
  let d = "";
  const bs: B[] = [];
  for (let x = -20 - r() * 40; x < W + 20; ) {
    const w = (o.minW ?? 60) + r() * ((o.maxW ?? 140) - (o.minW ?? 60));
    const edge = 0.32 + 0.68 * Math.min(1, Math.abs(x + w / 2 - 800) / 650) ** 1.5;
    const h = (minH + r() * (maxH - minH)) * edge;
    const top = base - h;
    d += `M${i(x)} ${base + 400}V${i(top)}h${i(w)}V${base + 400}Z`;
    if (o.roofs) {
      const k = r();
      if (k < 0.15) d += `M${i(x + w * 0.3)} ${i(top)}L${i(x + w / 2)} ${i(top - w * 0.9)}L${i(x + w * 0.7)} ${i(top)}Z`;
      else if (k < 0.3) d += `M${i(x + w * 0.12)} ${i(top)}a${i(w * 0.38)} ${i(w * 0.38)} 0 0 1 ${i(w * 0.76)} 0Z`;
      else if (k < 0.48) d += `M${i(x + w * 0.18)} ${i(top)}V${i(top - w * 0.35)}h${i(w * 0.64)}V${i(top)}ZM${i(x + w / 2 - 2)} ${i(top - w * 0.35)}v${i(-w * 0.4)}h4v${i(w * 0.4)}Z`;
      else if (k < 0.58) d += `M${i(x)} ${i(top)}L${i(x + w)} ${i(top - w * 0.4)}V${i(top)}Z`;
    }
    bs.push({ x, w, top });
    x += w + (o.gap ?? 4) + r() * 10;
  }
  return { d, bs };
}
/** Window grid for the buildings: lit share, colour, window size and spacing. */
function windows(r: () => number, bs: B[], base: number, lit: number, ww = 8, wh = 11, sx = 18, sy = 26): string {
  let d = "";
  for (const b of bs)
    for (let y = b.top + 18; y < base - 20; y += sy)
      for (let x = b.x + 10; x < b.x + b.w - ww - 6; x += sx) if (r() < lit) d += `M${i(x)} ${i(y)}h${ww}v${wh}h-${ww}z`;
  return d;
}

/** A tile of windows (some lit) for filling buildings through a <use> of their silhouette. */
function winPat(id: string, seed: number, c: string, lit: number, ww = 8, wh = 11, sx = 18, sy = 26, cols = 7, rows = 5): string {
  const r = rng(seed);
  let d = "";
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (r() < lit) d += `M${x * sx + 5} ${y * sy + 8}h${ww}v${wh}h-${ww}z`;
  return `<pattern id='${id}' width='${sx * cols}' height='${sy * rows}' patternUnits='userSpaceOnUse'><path d='${d}' fill='${c}'/></pattern>`;
}
/** Silhouette defined once, painted twice: body colour, then windows. */
const lit = (id: string, d: string, c: string, pat: string) => `<g fill='${c}'><path id='${id}' d='${d}'/></g><use href='#${id}' fill='url(#${pat})'/>`;

function day() {
  const r = rng(3101);
  const a = row(r, 880, 120, 360, { roofs: true });
  const b = row(r, 980, 90, 300, { minW: 70, maxW: 160 });
  return sky(
    [[0, "#bfe1f6"], [1, "#f2faff"]],
    glow("g", "#fffbe6", 0.9) + winPat("w", 1, "#c4d7e7", 0.95, 10, 6, 20, 18),
    sun(1250, 220, 50, "#fff6cf") + P(a.d, "#b8cde0") + lit("b", b.d, "#8aaac4", "w"),
    "#8aaac4",
  );
}
function sunset() {
  const r = rng(3102);
  const a = row(r, 900, 140, 360, { roofs: true });
  const b = row(r, 990, 80, 280, { minW: 70, maxW: 150 });
  return sky(
    [[0, "#fbe3c4"], [0.55, "#f7b98e"], [1, "#e9877a"]],
    glow("g", "#fff0c8", 0.9),
    sun(1060, 760, 130, "#ffe2a6", 2.4) + P(a.d, "#c9768a") + P(b.d, "#7d3f62"),
    "#7d3f62",
  );
}
function nightLit() {
  const r = rng(3103);
  const a = row(r, 880, 160, 420, { roofs: true });
  const b = row(r, 990, 100, 330, { minW: 70, maxW: 150 });
  return sky(
    [[0, "#060b22"], [0.7, "#141f48"], [1, "#22336a"]],
    winPat("v", 2, "#7f9fe0", 0.25, 6, 8, 16, 22, 9, 6) + winPat("w", 3, "#ffd27a", 0.35, 8, 11, 18, 26, 9, 6),
    stars(r, 90, 520) + lit("a", a.d, "#18234a", "v") + lit("b", b.d, "#0b1129", "w"),
    "#0b1129",
  );
}
function rain() {
  const r = rng(3104);
  const a = row(r, 830, 140, 380, { roofs: true });
  const b = row(r, 870, 90, 280, { minW: 70, maxW: 150 });
  let drops = "";
  for (let k = 0; k < 160; k++) {
    const x = r() * 1700;
    const y = r() * r() * 900;
    drops += `M${i(x)} ${i(y)}l-12 34`;
  }
  let refl = "";
  for (const bb of b.bs) if (r() < 0.6) refl += `M${i(bb.x + 10)} ${i(880 + r() * 20)}h${i(bb.w - 20)}v${i(40 + r() * 80)}h${i(-(bb.w - 20))}z`;
  return sky(
    [[0, "#18304f"], [0.6, "#35577f"], [1, "#5b7fa6"]],
    "",
    S(drops, "#cfe0f5", 2, 0.25) + P(a.d, "#2c4a70") + P(b.d, "#1a3050") + P(windows(r, b.bs, 870, 0.25), "#ffd89a", 0.75) +
      `<rect y='870' width='${W}' height='130' fill='#203a5c'/>` + P(refl, "#ffd89a", 0.12) + S("M100 920h260M620 950h340M1150 915h300", "#9fbfe0", 3, 0.3),
    "#203a5c",
  );
}
function iso() {
  const r = rng(3105);
  const a = 66;
  const q = 50;
  const hs = [0, 30, 60, 95, 135, 180];
  // One cube per height, drawn from its bottom-front corner region (origin = centre of the footprint).
  let defs = "";
  hs.forEach((h, k) => {
    defs += h
      ? `<g id='c${k}'><path d='M${-q} ${-h}l${q} ${q / 2}v${h}l${-q} ${-q / 2}z' fill='#b9c7de'/><path d='M0 ${q / 2 - h}l${q} ${-q / 2}v${h}l${-q} ${q / 2}z' fill='#8ea3c6'/><path d='M0 ${-q / 2 - h}l${q} ${q / 2}l${-q} ${q / 2}l${-q} ${-q / 2}z' fill='#f4f6fb'/></g>`
      : `<path id='c0' d='M0 ${-a / 2}l${a} ${a / 2}l${-a} ${a / 2}l${-a} ${-a / 2}z' fill='#d6e6cc'/>`;
  });
  let body = "";
  for (let s = 0; s < 14; s++)
    for (let gx = 0; gx <= s; gx++) {
      const gy = s - gx;
      if (gx > 8 || gy > 8) continue;
      const k = r() < 0.2 ? 0 : Math.min(5, 1 + Math.floor(r() * (s < 3 ? 1 : 2) + s / 3.5));
      body += `<use href='#c${k}' x='${800 + (gx - gy) * a}' y='${i(780 + (gx + gy) * a * 0.5)}'/>`;
    }
  return sky([[0, "#f4efe6"], [1, "#ebe4d8"]], defs, body, "#ebe4d8");
}
function lineArt() {
  const r = rng(3106);
  const a = row(r, 920, 120, 380, { roofs: true, gap: 0 });
  return sky(
    [[0, "#f7f4ee"], [1, "#efeae0"]],
    "",
    `<circle cx='1230' cy='250' r='48' fill='none' stroke='#2b3440' stroke-width='3'/>` + S(a.d, "#2b3440", 3) + S(windows(r, a.bs, 920, 0.18, 8, 0, 20, 30), "#2b3440", 3) + S("M0 920H1600", "#2b3440", 3),
    "#efeae0",
  );
}
function harbour() {
  const r = rng(3107);
  const base = 780;
  const a = row(r, base, 110, 300, { roofs: true });
  let hang = "";
  for (let x = 110; x < 400; x += 24) {
    const t = (x - 90) / 310;
    hang += `M${x} ${i(575 + 4 * 120 * t * (1 - t))}V706`;
  }
  const city = `<path d='${a.d}' fill='#5f8fa6'/><path d='${a.d}' fill='url(#w)'/>`;
  const bridge =
    P("M-10 700h480v10h-480zM84 560h12v190h-12zM394 560h12v190h-12z", "#d96f4f") + S("M-20 640Q40 640 90 564Q245 820 400 564Q440 640 480 660" + hang, "#d96f4f", 3);
  return sky(
    [[0, "#a9d9ec"], [1, "#eef8fb"]],
    glow("g", "#fffbe6", 0.9) + winPat("w", 4, "#a9cddb", 0.7, 9, 6, 20, 20) + `<clipPath id='k'><rect y='${base}' width='${W}' height='300'/></clipPath>`,
    sun(1300, 220, 46, "#fff5cf") + city + bridge + `<rect y='${base}' width='${W}' height='300' fill='#3f8fa8'/>` +
      `<g clip-path='url(#k)' opacity='.3'><g transform='matrix(1 0 0 -.7 0 ${base * 1.7})'>${city}${bridge}</g></g>` + S("M560 800h220M940 850h300M200 900h260M1150 930h250", "#fff", 3, 0.5),
    "#3f8fa8",
  );
}
function calmNight() {
  const r = rng(3108);
  const a = row(r, 920, 120, 320, { roofs: true });
  const b = row(r, 995, 70, 230, { minW: 80, maxW: 170 });
  return sky(
    [[0, "#1b1733"], [0.7, "#3a2f55"], [1, "#56456e"]],
    glow("g", "#f6efe0", 0.3),
    stars(r, 70, 480) + sun(380, 230, 40, "#f6efdc", 4) + P(a.d, "#2d2547") + P(b.d, "#1c1730") + P(windows(r, b.bs, 990, 0.07), "#f3c98b", 0.85),
    "#1c1730",
  );
}
function snow() {
  const r = rng(3109);
  const a = row(r, 900, 120, 340, { roofs: false });
  const b = row(r, 975, 80, 260, { minW: 80, maxW: 160 });
  const caps = (bs: B[]) => bs.map((x) => `M${i(x.x - 3)} ${i(x.top + 8)}q${i(x.w / 2 + 3)} -18 ${i(x.w + 6)} 0z`).join("");
  let flakes = "";
  for (let k = 0; k < 140; k++) flakes += `M${i(r() * W)} ${i(r() * 1000)}h0`;
  return sky(
    [[0, "#c6d3e1"], [1, "#eef2f6"]],
    "",
    P(a.d, "#a9b8ca") + P(caps(a.bs), "#f4f7fa") + P(b.d, "#7f93ab") + P(caps(b.bs), "#ffffff") + P(windows(r, b.bs, 975, 0.2), "#f6dca6", 0.8) +
      `<path d='M0 960Q400 930 800 955T1600 945V1000H0Z' fill='#fbfcfe'/>` + S(flakes, "#ffffff", 5, 0.8),
    "#fbfcfe",
  );
}
function silhouette() {
  const r = rng(3110);
  const a = row(r, 960, 110, 380, { roofs: true, gap: 0 });
  return sky([[0, "#e6f4ef"], [1, "#bfe2d6"]], "", P(a.d, "#1f4b4a"), "#1f4b4a");
}

export const CITY: Entry[] = [
  ["city-day", 0, day, "city skyline day sunny buildings flat"],
  ["city-sunset", 0, sunset, "city skyline sunset warm buildings flat"],
  ["city-night-lit", 1, nightLit, "city skyline night windows lights flat"],
  ["city-rain", 1, rain, "city rain blue hour wet street flat"],
  ["city-iso", 0, iso, "city isometric blocks cubes minimal"],
  ["city-line", 0, lineArt, "city skyline line art outline minimal"],
  ["city-harbour", 0, harbour, "city harbour bridge water reflection flat"],
  ["city-calm-night", 1, calmNight, "city night moon calm quiet flat"],
  ["city-snow", 0, snow, "city snow winter rooftops flat"],
  ["city-silhouette", 0, silhouette, "city skyline silhouette minimal"],
];

export const CITY_NAMES: Record<string, string> = {
  "city-day": "City day",
  "city-sunset": "City sunset",
  "city-night-lit": "Lit windows",
  "city-rain": "Rainy blue hour",
  "city-iso": "Isometric blocks",
  "city-line": "Skyline lines",
  "city-harbour": "Harbour city",
  "city-calm-night": "Quiet night",
  "city-snow": "Snowy city",
  "city-silhouette": "City silhouette",
};
