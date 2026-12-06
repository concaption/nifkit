// Scene wallpapers: full-screen SVG landscapes (1600 x 1000, cropped to fill any screen). Ridges, trees, stars and
// windows come from a seeded generator, so each scene is the same every time and stays a few kilobytes.
import { glow, i, rng, scene, smooth, vgrad } from "./svg";
import type { Entry } from "./types";

const W = 1600;
const H = 1000;

/** A mountain ridge (midpoint displacement) closed down to the bottom edge. */
function ridge(r: () => number, y: number, amp: number, opts: { soft?: boolean; steps?: number; rough?: number } = {}): string {
  let pts = [y + (r() - 0.5) * amp, y + (r() - 0.5) * amp];
  let a = amp;
  for (let k = 0; k < (opts.steps ?? 5); k++) {
    const next: number[] = [];
    for (let j = 0; j < pts.length - 1; j++) next.push(pts[j], (pts[j] + pts[j + 1]) / 2 + (r() - 0.5) * a);
    next.push(pts[pts.length - 1]);
    pts = next;
    a *= opts.rough ?? 0.55;
  }
  const step = W / (pts.length - 1);
  const xy: [number, number][] = pts.map((v, j) => [j * step, v]);
  const top = opts.soft ? smooth(xy) : "M" + xy.map(([x, v]) => `${i(x)} ${i(v)}`).join("L");
  return `${top}L${W} ${H}L0 ${H}Z`;
}
const fill = (d: string, c: string, o?: number) => `<path d='${d}' fill='${c}'${o != null ? ` fill-opacity='${o}'` : ""}/>`;

/** Stars as zero-length round-capped strokes (tiny and cheap): a few sizes and brightnesses. */
function stars(r: () => number, n: number, maxY: number): string {
  let out = "";
  for (const [w, o, share] of [
    [1.6, 0.5, 0.6],
    [2.4, 0.75, 0.3],
    [3.4, 0.95, 0.1],
  ] as const) {
    let d = "";
    for (let k = 0; k < n * share; k++) d += `M${i(r() * W)} ${i(r() * r() * maxY)}h0`;
    out += `<path d='${d}' stroke='#fff' stroke-opacity='${o}' stroke-width='${w}' stroke-linecap='round'/>`;
  }
  return out;
}

/** A row of pine trees standing on a soft ridge. */
function pines(r: () => number, base: number, size: number, c: string): string {
  let d = ridge(r, base, 60, { soft: true, steps: 3 });
  for (let x = -20; x < W + 20; x += size * (0.45 + r() * 0.35)) {
    const h = size * (0.8 + r() * 0.6);
    const y = base + 10 + (r() - 0.5) * 30;
    const w = h * 0.32;
    d += `M${i(x)} ${i(y - h)}L${i(x + w)} ${i(y)}L${i(x - w)} ${i(y)}Z`;
  }
  return fill(d, c);
}

/** Sea surface bands (soft horizontal waves). */
function sea(r: () => number, y: number, c: string, o?: number): string {
  const pts: [number, number][] = [];
  for (let x = 0; x <= W; x += 100) pts.push([x, y + Math.sin(x / 90 + r() * 6) * 8]);
  return fill(`${smooth(pts)}L${W} ${H}L0 ${H}Z`, c, o);
}

function mountainsSunset() {
  const r = rng(101);
  return scene(
    vgrad("s", [[0, "#2d1b4e"], [0.45, "#8b3a62"], [0.72, "#f08a5d"], [1, "#fcd581"]]) + glow("g", "#ffe29a", 0.8),
    `<rect width='${W}' height='${H}' fill='url(#s)'/><circle cx='800' cy='500' r='280' fill='url(#g)'/><circle cx='800' cy='500' r='90' fill='#ffe7a8'/>` +
      fill(ridge(r, 600, 300), "#a2466a") + fill(ridge(r, 680, 240), "#74345f") + fill(ridge(r, 770, 180), "#4a2450") + fill(ridge(r, 860, 120, { soft: true }), "#29163a"),
    "#29163a",
  );
}
function nightSky() {
  const r = rng(202);
  return scene(
    vgrad("s", [[0, "#050a1f"], [0.7, "#14224d"], [1, "#24366b"]]) + glow("g", "#f4f1de", 0.35),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>${stars(r, 160, 750)}<circle cx='1180' cy='240' r='220' fill='url(#g)'/><circle cx='1180' cy='240' r='62' fill='#f4f1de'/><circle cx='1160' cy='228' r='10' fill='#ddd8c0'/><circle cx='1200' cy='262' r='7' fill='#ddd8c0'/>` +
      fill(ridge(r, 800, 120, { soft: true, steps: 4 }), "#0f1a3d") + fill(ridge(r, 880, 80, { soft: true, steps: 4 }), "#070d24"),
    "#070d24",
  );
}
function oceanWaves() {
  const r = rng(303);
  return scene(
    vgrad("s", [[0, "#bfe6ff"], [0.6, "#e8f4fb"], [1, "#fef3e2"]]) + glow("g", "#fff6d5", 0.9),
    `<rect width='${W}' height='${H}' fill='url(#s)'/><circle cx='1150' cy='520' r='240' fill='url(#g)'/><circle cx='1150' cy='520' r='70' fill='#fff2c2'/>` +
      sea(r, 560, "#9fd3ea") + sea(r, 640, "#6cb6db") + sea(r, 740, "#3e93c4") + sea(r, 850, "#226f9f"),
    "#226f9f",
  );
}
function dunes() {
  const r = rng(404);
  return scene(
    vgrad("s", [[0, "#fde7c8"], [1, "#f6bf91"]]) + glow("g", "#fffbe8", 0.9),
    `<rect width='${W}' height='${H}' fill='url(#s)'/><circle cx='420' cy='330' r='200' fill='url(#g)'/><circle cx='420' cy='330' r='60' fill='#fff7dc'/>` +
      fill(ridge(r, 600, 200, { soft: true, steps: 3 }), "#f1b47c") + fill(ridge(r, 700, 220, { soft: true, steps: 3 }), "#e3965c") + fill(ridge(r, 800, 200, { soft: true, steps: 3 }), "#cd7a44") + fill(ridge(r, 900, 140, { soft: true, steps: 3 }), "#b05f30"),
    "#b05f30",
  );
}
function forestMist() {
  const r = rng(505);
  return scene(
    vgrad("s", [[0, "#e9f0ea"], [1, "#cddbd2"]]) + vgrad("m", [[0, "#ffffff00"], [1, "#eef3ef"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>` +
      pines(r, 560, 90, "#aec3b7") + `<rect y='480' width='${W}' height='160' fill='url(#m)'/>` +
      pines(r, 680, 120, "#83a191") + `<rect y='620' width='${W}' height='120' fill='url(#m)' opacity='.6'/>` +
      pines(r, 820, 160, "#557a69") + pines(r, 960, 200, "#2f5446"),
    "#2f5446",
  );
}
function cityDusk() {
  const r = rng(606);
  const block = (base: number, minH: number, maxH: number, c: string, lit: number) => {
    let d = "";
    let win = "";
    for (let x = -10; x < W; ) {
      const w = 50 + r() * 90;
      const h = minH + r() * (maxH - minH);
      d += `M${i(x)} ${H}V${i(base - h)}h${i(w)}V${H}Z`;
      if (lit)
        for (let wy = base - h + 18; wy < base - 20; wy += 26)
          for (let wx = x + 10; wx < x + w - 14; wx += 18) if (r() < lit) win += `M${i(wx)} ${i(wy)}h7v10h-7z`;
      x += w + 4 + r() * 10;
    }
    return fill(d, c) + (win ? fill(win, "#ffd98a", 0.85) : "");
  };
  return scene(
    vgrad("s", [[0, "#1a1036"], [0.55, "#5b2a6e"], [0.85, "#e2685a"], [1, "#f7a76c"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>${stars(r, 50, 380)}<circle cx='1260' cy='560' r='70' fill='#ffc98f' fill-opacity='.9'/>` + block(860, 140, 380, "#3a2350", 0) + block(1000, 90, 320, "#1a1029", 0.18),
    "#1a1029",
  );
}
function auroraHills() {
  const r = rng(707);
  const band = (y: number, amp: number, id: string, o: number) => {
    const pts: [number, number][] = [];
    for (let x = -100; x <= W + 100; x += 200) pts.push([x, y + (r() - 0.5) * amp]);
    return `<path d='${smooth(pts)}L${W + 100} ${y + 260}L-100 ${y + 260}Z' fill='url(#${id})' opacity='${o}'/>`;
  };
  return scene(
    vgrad("s", [[0, "#020617"], [1, "#0f1f33"]]) +
      vgrad("a", [[0, "#34d399"], [0.5, "#34d39955"], [1, "#34d39900"]]) +
      vgrad("b", [[0, "#a78bfa"], [0.6, "#a78bfa33"], [1, "#a78bfa00"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>${stars(r, 120, 700)}` + band(180, 220, "b", 0.55) + band(260, 260, "a", 0.7) + band(360, 200, "a", 0.45) +
      fill(ridge(r, 780, 160, { soft: true, steps: 4 }), "#0a1a2a") + fill(ridge(r, 880, 100, { soft: true, steps: 4 }), "#050d18"),
    "#050d18",
  );
}
function mistyLake() {
  const r = rng(808);
  const back = ridge(r, 470, 220);
  const front = ridge(r, 540, 160);
  return scene(
    vgrad("s", [[0, "#dfe7ee"], [1, "#f4f1ec"]]) + vgrad("w", [[0, "#c6d3dd"], [1, "#e9edf0"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>` + fill(back, "#b9c6d1") + fill(front, "#97a8b8") +
      `<rect y='620' width='${W}' height='380' fill='url(#w)'/><g transform='matrix(1 0 0 -.45 0 900)' opacity='.35'>${fill(front, "#97a8b8")}</g>` +
      `<path d='M200 700h260M900 740h380M420 800h300M1050 860h260M120 900h220' stroke='#ffffff' stroke-opacity='.6' stroke-width='3' stroke-linecap='round'/>`,
    "#e9edf0",
  );
}
function rollingHills() {
  const r = rng(909);
  return scene(
    vgrad("s", [[0, "#a9d6fb"], [1, "#eaf6ff"]]) + glow("g", "#fffbe0", 0.9),
    `<rect width='${W}' height='${H}' fill='url(#s)'/><circle cx='1250' cy='230' r='180' fill='url(#g)'/><circle cx='1250' cy='230' r='55' fill='#fff6c8'/>` +
      fill(ridge(r, 620, 160, { soft: true, steps: 3 }), "#b5e48c") + fill(ridge(r, 710, 160, { soft: true, steps: 3 }), "#99d98c") + fill(ridge(r, 810, 150, { soft: true, steps: 3 }), "#76c893") + fill(ridge(r, 910, 110, { soft: true, steps: 3 }), "#52b69a"),
    "#52b69a",
  );
}
function snowPeaks() {
  const r = rng(1010);
  return scene(
    vgrad("s", [[0, "#9dbde8"], [1, "#e8f1fb"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>` + fill(ridge(r, 480, 420, { rough: 0.5 }), "#f7fbff") + fill(ridge(r, 600, 300, { rough: 0.5 }), "#d9e6f4") + fill(ridge(r, 740, 200), "#b4c8e0") + fill(ridge(r, 860, 120, { soft: true }), "#8aa6c9"),
    "#8aa6c9",
  );
}
function canyon() {
  const r = rng(1111);
  return scene(
    vgrad("s", [[0, "#f8dcb4"], [1, "#f3a26b"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>` + fill(ridge(r, 520, 260, { rough: 0.45 }), "#d9744f") + fill(ridge(r, 640, 220, { rough: 0.45 }), "#b9553a") + fill(ridge(r, 770, 180, { rough: 0.45 }), "#8f3a26") + fill(ridge(r, 890, 120, { rough: 0.45 }), "#5c2216"),
    "#5c2216",
  );
}
function beachSunset() {
  const r = rng(1212);
  let lines = "";
  for (let y = 660; y < 1000; y += 22) {
    const w = 40 + (y - 640) * 0.9 * (0.5 + r() * 0.5);
    lines += `M${i(800 - w / 2 + (r() - 0.5) * 30)} ${y}h${i(w)}`;
  }
  return scene(
    vgrad("s", [[0, "#2b2a5a"], [0.5, "#b54b6f"], [0.8, "#f0846a"], [1, "#f9b16e"]]) + vgrad("w", [[0, "#5a3f70"], [1, "#1f1d42"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/><circle cx='800' cy='640' r='130' fill='#ffd08a'/><rect y='640' width='${W}' height='360' fill='url(#w)'/><path d='${lines}' stroke='#ffc98a' stroke-opacity='.6' stroke-width='4' stroke-linecap='round'/>`,
    "#1f1d42",
  );
}
function starryMountains() {
  const r = rng(1313);
  return scene(
    vgrad("s", [[0, "#140b2e"], [0.7, "#3d1f63"], [1, "#6b2f7a"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>${stars(r, 180, 700)}` + fill(ridge(r, 650, 300), "#2a1a4d") + fill(ridge(r, 760, 220), "#1d1238") + fill(ridge(r, 880, 140, { soft: true }), "#110a22"),
    "#110a22",
  );
}
function clouds() {
  const r = rng(1414);
  let g = "";
  for (let k = 0; k < 7; k++) {
    const x = r() * W;
    const y = 140 + r() * 640;
    const s = 1.3 + r() * 1.3;
    let c = "";
    for (let j = 0; j < 5; j++) c += `<circle cx='${i((j - 2) * 55 * s + (r() - 0.5) * 20)}' cy='${i(-Math.abs(j - 2) * -12 * s - (j % 2 ? 30 : 0) * s)}' r='${i((48 - Math.abs(j - 2) * 10) * s)}'/>`;
    g += `<g transform='translate(${i(x)} ${i(y)})' fill-opacity='${(0.6 + r() * 0.35).toFixed(2)}'>${c}<rect x='${i(-130 * s)}' y='0' width='${i(260 * s)}' height='${i(30 * s)}' rx='${i(15 * s)}'/></g>`;
  }
  return scene(vgrad("s", [[0, "#7fb6f2"], [1, "#e3f1ff"]]), `<rect width='${W}' height='${H}' fill='url(#s)'/><g fill='#ffffff'>${g}</g>`, "#bcdcfb");
}
function moonSea() {
  const r = rng(1515);
  let lines = "";
  for (let y = 640; y < 1000; y += 18) {
    const w = 30 + r() * 140;
    lines += `M${i(1100 - w / 2 + (r() - 0.5) * 60)} ${y}h${i(w)}`;
  }
  return scene(
    vgrad("s", [[0, "#07111f"], [0.8, "#183a5a"], [1, "#24527a"]]) + glow("g", "#e8f1ff", 0.4),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>${stars(r, 110, 600)}<circle cx='1100' cy='300' r='260' fill='url(#g)'/><circle cx='1100' cy='300' r='80' fill='#eef4ff'/><rect y='630' width='${W}' height='370' fill='#0a1627'/><path d='${lines}' stroke='#cfe0ff' stroke-opacity='.5' stroke-width='3' stroke-linecap='round'/>`,
    "#0a1627",
  );
}

export const SCENES: Entry[] = [
  ["mountain-sunset", 1, mountainsSunset],
  ["night-sky", 1, nightSky],
  ["ocean-waves", 0, oceanWaves],
  ["dunes", 0, dunes],
  ["forest-mist", 0, forestMist],
  ["city-dusk", 1, cityDusk],
  ["aurora-hills", 1, auroraHills],
  ["misty-lake", 0, mistyLake],
  ["rolling-hills", 0, rollingHills],
  ["snow-peaks", 0, snowPeaks],
  ["canyon", 0, canyon],
  ["beach-sunset", 1, beachSunset],
  ["starry-mountains", 1, starryMountains],
  ["clouds", 0, clouds],
  ["moon-sea", 1, moonSea],
];
