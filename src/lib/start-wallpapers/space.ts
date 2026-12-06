// Space wallpapers: flat planets, nebulae (soft radial gradients), starfields, a galaxy, moon phases, a comet and an
// eclipse. Stars repeat through small SVG patterns of different sizes, so dense skies stay a few kilobytes.
// Big bodies sit at the edges or low on the screen; the middle stays quiet for the clock.
import { f, glow, i, rng, scene, vgrad } from "./svg";
import type { Entry } from "./types";

const W = 1600;
const H = 1000;

const S = (d: string, c: string, w: number, o?: number) =>
  `<path d='${d}' fill='none' stroke='${c}' stroke-width='${w}' stroke-linecap='round'${o != null ? ` stroke-opacity='${o}'` : ""}/>`;
const sky = (stops: [number, string][], defs: string, body: string, base: string) =>
  scene(vgrad("s", stops) + defs, `<rect width='${W}' height='${H}' fill='url(#s)'/>` + body, base);
const rect = (fill: string, o?: number) => `<rect width='${W}' height='${H}' fill='${fill}'${o != null ? ` opacity='${o}'` : ""}/>`;
/** A star pattern tile (n dots of a few sizes); stacked tiles of different sizes hide the repeat. */
function starPat(id: string, size: number, n: number, seed: number, big = 3, c = "#fff"): string {
  const r = rng(seed);
  let a = "";
  let b = "";
  for (let k = 0; k < n; k++) {
    const p = `M${i(r() * size)} ${i(r() * size)}h0`;
    if (r() < 0.8) a += p;
    else b += p;
  }
  return `<pattern id='${id}' width='${size}' height='${size}' patternUnits='userSpaceOnUse'>${S(a, c, 1.6, 0.55)}${S(b, c, big, 0.9)}</pattern>`;
}
/** Free stars (not tiled) for sparse skies. */
function stars(r: () => number, n: number, maxY = H, w = 2.2, o = 0.7): string {
  let d = "";
  for (let k = 0; k < n; k++) d += `M${i(r() * W)} ${i(r() * maxY)}h0`;
  return S(d, "#fff", w, o);
}
/** Radial glow defined with a centre colour and opacity. */
const rg = (id: string, c: string, a: number) => glow(id, c, a);
/** An ellipse of soft glow (for nebulae). */
const blob = (id: string, x: number, y: number, rx: number, ry: number, rot = 0) =>
  `<ellipse cx='${x}' cy='${y}' rx='${rx}' ry='${ry}' fill='url(#${id})'${rot ? ` transform='rotate(${rot} ${x} ${y})'` : ""}/>`;
/** Shade overlay for a sphere (light from the upper left). */
const shade = `<radialGradient id='sh' cx='.35' cy='.3' r='.75'><stop offset='.45' stop-color='#000' stop-opacity='0'/><stop offset='1' stop-color='#000' stop-opacity='.5'/></radialGradient>`;
/** A banded planet: base colour, stripe colours, clipped and shaded. */
function planet(id: string, x: number, y: number, rad: number, base: string, bands: [number, number, string][]): string {
  let b = "";
  for (const [dy, h, c] of bands) b += `<rect x='${x - rad}' y='${i(y + dy * rad)}' width='${rad * 2}' height='${i(h * rad)}' fill='${c}'/>`;
  return `<clipPath id='${id}'><circle cx='${x}' cy='${y}' r='${rad}'/></clipPath><g clip-path='url(#${id})'><circle cx='${x}' cy='${y}' r='${rad}' fill='${base}'/>${b}<circle cx='${x}' cy='${y}' r='${rad}' fill='url(#sh)'/></g>`;
}
/** Lit part of a moon for phase p in [0, 1) (0 new, 0.5 full), lit side on the right while waxing. */
function phase(x: number, y: number, rad: number, p: number): string {
  const lit = p <= 0.5 ? 1 : -1;
  const k = Math.cos(p * 2 * Math.PI);
  const rx = Math.abs(k) * rad;
  const sw = (k > 0) === (lit > 0) ? 0 : 1;
  return `M${x} ${y - rad}A${rad} ${rad} 0 0 ${lit > 0 ? 1 : 0} ${x} ${y + rad}A${f(rx)} ${rad} 0 0 ${sw} ${x} ${y - rad}Z`;
}

function ringed() {
  const x = 1280;
  const y = 800;
  const R = 250;
  const ring = (half: string) => `<g transform='rotate(-14 ${x} ${y})'><path d='${half}' fill='none' stroke='#e9b7a6' stroke-width='26'/><path d='${half}' fill='none' stroke='#fbe1d2' stroke-width='8'/></g>`;
  return sky(
    [[0, "#e7e3fa"], [0.6, "#f7e3ea"], [1, "#fde9d9"]],
    shade + starPat("t", 300, 18, 41, 3, "#8b7fb8"),
    rect("url(#t)", 0.6) + ring(`M${x - 460} ${y}A460 110 0 0 1 ${x + 460} ${y}`) +
      planet("p", x, y, R, "#f2a98f", [[-0.7, 0.18, "#f5bfa6"], [-0.35, 0.12, "#e48f7a"], [0.05, 0.22, "#f6c7ae"], [0.45, 0.1, "#df8670"]]) +
      ring(`M${x - 460} ${y}A460 110 0 0 0 ${x + 460} ${y}`) + `<circle cx='260' cy='220' r='34' fill='#c9b8ec'/><circle cx='250' cy='210' r='34' fill='url(#sh)' opacity='.4'/>`,
    "#fde9d9",
  );
}
function twoMoons() {
  return sky(
    [[0, "#04121c"], [1, "#0d2e3a"]],
    shade + starPat("t", 320, 50, 42) + starPat("u", 470, 30, 43),
    rect("url(#t)") + rect("url(#u)") + planet("p", 180, 900, 360, "#2f8c8a", [[-0.75, 0.14, "#3fa59c"], [-0.4, 0.2, "#26787a"], [0.05, 0.14, "#46b0a3"], [0.35, 0.3, "#226c70"]]) +
      planet("a", 1300, 230, 70, "#d9d4c6", []) + planet("b", 1440, 360, 34, "#c7b39a", []),
    "#0d2e3a",
  );
}
function horizon() {
  return sky(
    [[0, "#02040c"], [1, "#0b1630"]],
    starPat("t", 340, 50, 44) + `<radialGradient id='a' cx='800' cy='2350' r='1640' gradientUnits='userSpaceOnUse'><stop offset='.9' stop-color='#6ec3ff' stop-opacity='.7'/><stop offset='1' stop-color='#6ec3ff' stop-opacity='0'/></radialGradient>` +
      `<radialGradient id='e' cx='.5' cy='0' r='.7'><stop offset='0' stop-color='#2a6fb0'/><stop offset='1' stop-color='#0a1d3b'/></radialGradient>` + glow("g", "#fff4d8", 0.9),
    rect("url(#t)") + `<circle cx='800' cy='2350' r='1640' fill='url(#a)'/><circle cx='800' cy='2350' r='1500' fill='url(#e)'/>` +
      `<ellipse cx='1340' cy='858' rx='260' ry='40' fill='url(#g)'/><circle cx='1340' cy='856' r='9' fill='#fffaf0'/>`,
    "#0a1d3b",
  );
}
function nebula(seed: number, base: [string, string], cols: [string, string, string]) {
  const r = rng(seed);
  let blobs = "";
  const spots: [number, number][] = [[260, 200], [1350, 180], [1250, 820], [300, 860], [800, 980], [1500, 520], [80, 520]];
  spots.forEach(([x, y], k) => (blobs += blob("n" + (k % 3), x + (r() - 0.5) * 120, y + (r() - 0.5) * 80, 380 + r() * 260, 180 + r() * 160, Math.round(r() * 180))));
  return sky(
    [[0, base[0]], [1, base[1]]],
    rg("n0", cols[0], 0.55) + rg("n1", cols[1], 0.45) + rg("n2", cols[2], 0.4) + starPat("t", 330, 60, seed + 1) + starPat("u", 510, 22, seed + 2, 4),
    blobs + rect("url(#t)") + rect("url(#u)"),
    base[1],
  );
}
function dense() {
  return sky(
    [[0, "#03050d"], [1, "#0c1226"]],
    rg("m", "#9fb4ff", 0.22) + starPat("t", 211, 40, 51) + starPat("u", 307, 50, 52) + starPat("v", 419, 40, 53, 4),
    blob("m", 800, 500, 1100, 220, -28) + rect("url(#t)") + rect("url(#u)") + rect("url(#v)"),
    "#0c1226",
  );
}
function sparse() {
  const r = rng(61);
  let sp = "";
  for (const [x, y, s] of [[230, 170, 18], [1390, 260, 24], [1330, 860, 14], [380, 790, 12]])
    sp += `M${x - s} ${y}h${s * 2}M${x} ${y - s}v${s * 2}`;
  return sky(
    [[0, "#000006"], [1, "#0b0f22"]],
    "",
    stars(r, 70, H, 2, 0.6) + stars(r, 14, H, 3.4, 0.9) + S(sp, "#fff", 2, 0.8),
    "#0b0f22",
  );
}
function galaxy() {
  const r = rng(71);
  const x0 = 1330;
  const y0 = 760;
  let d = "";
  let e = "";
  for (let arm = 0; arm < 2; arm++)
    for (let k = 0; k < 150; k++) {
      const t = k / 150;
      const a = arm * Math.PI + t * 3.6 * Math.PI;
      const rad = 18 + t * 380 + (r() - 0.5) * 30;
      const px = x0 + Math.cos(a) * rad + (r() - 0.5) * 24;
      const py = y0 + Math.sin(a) * rad * 0.42 + (r() - 0.5) * 12;
      (r() < 0.75 ? (d += `M${i(px)} ${i(py)}h0`) : (e += `M${i(px)} ${i(py)}h0`));
    }
  return sky(
    [[0, "#050616"], [1, "#120e2c"]],
    rg("c", "#ffe6c4", 0.9) + rg("h", "#8f7cff", 0.35) + starPat("t", 360, 40, 72),
    rect("url(#t)") + `<g transform='rotate(-18 ${x0} ${y0})'>${blob("h", x0, y0, 520, 220)}${S(d, "#cfc6ff", 3, 0.7)}${S(e, "#fff", 5, 0.9)}${blob("c", x0, y0, 130, 70)}</g>`,
    "#120e2c",
  );
}
function moonPhases() {
  let lit = "";
  let ring = "";
  for (let k = 0; k < 8; k++) {
    const x = 240 + k * 160;
    ring += `M${x - 44} 190a44 44 0 1 0 88 0a44 44 0 1 0 -88 0`;
    if (k) lit += phase(x, 190, 44, k / 8);
  }
  return sky(
    [[0, "#f6f1e7"], [1, "#efe7d8"]],
    "",
    `<path d='${ring}' fill='#2f3550'/><path d='${lit}' fill='#f3ead6'/><path d='${ring}' fill='none' stroke='#2f3550' stroke-width='3'/>`,
    "#efe7d8",
  );
}
function crescent() {
  return sky(
    [[0, "#060b1e"], [1, "#16244a"]],
    glow("g", "#fff1cf", 0.35) + starPat("t", 330, 45, 81),
    rect("url(#t)") + `<circle cx='320' cy='460' r='470' fill='url(#g)'/><path d='M320 210a250 250 0 1 0 0 500a200 250 0 1 1 0 -500z' fill='#fbeccb'/>`,
    "#16244a",
  );
}
function moonClouds() {
  const r = rng(91);
  const band = (y: number, c: string, size: number) => {
    let d = `M-60 ${y}`;
    for (let x = -60; x < W + 60; ) {
      const w = size * (0.8 + r() * 1.2);
      d += `a${i(w / 2)} ${i(w / 2.4)} 0 0 1 ${i(w)} 0`;
      x += w;
    }
    return `<path d='${d}L1800 1100L-60 1100Z' fill='${c}' stroke='#b9c8e6' stroke-opacity='.35' stroke-width='3'/>`;
  };
  return sky(
    [[0, "#0a1430"], [1, "#253a68"]],
    glow("g", "#eef3ff", 0.45) + starPat("t", 340, 35, 92),
    rect("url(#t)") + `<circle cx='1230' cy='260' r='300' fill='url(#g)'/><circle cx='1230' cy='260' r='96' fill='#f1f4ff'/><circle cx='1200' cy='240' r='18' fill='#dde3f2'/><circle cx='1262' cy='292' r='12' fill='#dde3f2'/><circle cx='1250' cy='215' r='9' fill='#dde3f2'/>` +
      band(780, "#2a3f6e", 110) + band(860, "#1d305a", 130) + band(940, "#142347", 150),
    "#142347",
  );
}
function bluePlanet() {
  const r = rng(101);
  let cr = "";
  for (let k = 0; k < 9; k++) {
    const x = r() * W;
    const y = 900 + r() * 90;
    const rx = 20 + r() * 50;
    cr += `<ellipse cx='${i(x)}' cy='${i(y)}' rx='${i(rx)}' ry='${i(rx * 0.3)}' fill='#7c7f88'/>`;
  }
  return sky(
    [[0, "#000004"], [1, "#05060f"]],
    shade + starPat("t", 330, 40, 102) + `<clipPath id='e'><circle cx='1330' cy='240' r='130'/></clipPath>`,
    rect("url(#t)") + `<circle cx='1330' cy='240' r='140' fill='#3d7fe0' opacity='.25'/><circle cx='1330' cy='240' r='130' fill='#2f6fd1'/><g clip-path='url(#e)'><path d='M1210 170q70 -30 130 0t110 10M1220 290q60 20 150 -10M1270 350q50 15 110 -15' stroke='#fff' stroke-width='10' stroke-linecap='round' fill='none' opacity='.55'/><path d='M1290 190q50 10 40 60t50 40q-40 40 -90 0q-30 -50 0 -100z' fill='#5fa566'/><circle cx='1330' cy='240' r='130' fill='url(#sh)'/></g>` +
      `<path d='M0 880Q200 850 420 870T860 860T1300 880T1600 860V1000H0Z' fill='#a3a6ae'/>` + cr,
    "#a3a6ae",
  );
}
function comet() {
  return sky(
    [[0, "#060818"], [1, "#151b3d"]],
    starPat("t", 330, 45, 111) + `<linearGradient id='c' x1='1' y1='1' x2='0' y2='0'><stop offset='0' stop-color='#d8f2ff' stop-opacity='.9'/><stop offset='1' stop-color='#7ab8ff' stop-opacity='0'/></linearGradient>` + glow("g", "#e9f7ff", 0.9),
    rect("url(#t)") + `<path d='M430 260L-60 -40L-60 30Z' fill='url(#c)'/><path d='M430 260L-40 -60L60 -60Z' fill='url(#c)' opacity='.5'/><circle cx='432' cy='262' r='60' fill='url(#g)'/><circle cx='432' cy='262' r='12' fill='#fff'/>`,
    "#151b3d",
  );
}
function eclipse() {
  const r = rng(121);
  let rays = "";
  for (let k = 0; k < 36; k++) {
    const a = (k / 36) * Math.PI * 2 + r() * 0.1;
    const l = 120 + r() * 110;
    rays += `M${f(1220 + Math.cos(a) * 92)} ${f(270 + Math.sin(a) * 92)}L${f(1220 + Math.cos(a) * l)} ${f(270 + Math.sin(a) * l)}`;
  }
  return sky(
    [[0, "#03040a"], [1, "#0d0f1f"]],
    glow("g", "#ffe7b8", 0.7) + starPat("t", 360, 30, 122),
    rect("url(#t)") + `<circle cx='1220' cy='270' r='280' fill='url(#g)'/>` + S(rays, "#fff3d6", 2, 0.35) + `<circle cx='1220' cy='270' r='94' fill='#fff6e0'/><circle cx='1220' cy='270' r='90' fill='#05060d'/>`,
    "#0d0f1f",
  );
}

export const SPACE: Entry[] = [
  ["space-ringed", 0, ringed, "planet rings saturn pastel flat soft"],
  ["space-two-moons", 1, twoMoons, "planet moons alien world stars flat"],
  ["space-horizon", 1, horizon, "planet horizon atmosphere orbit sunrise"],
  ["space-nebula-purple", 1, () => nebula(131, ["#0b0620", "#1a0d33"], ["#a855f7", "#ec4899", "#6366f1"]), "nebula galaxy cosmic stars soft"],
  ["space-nebula-teal", 1, () => nebula(141, ["#03131a", "#06222b"], ["#14b8a6", "#38bdf8", "#22c55e"]), "nebula cosmic stars soft calm"],
  ["space-stars-dense", 1, dense, "stars starfield milky way night dense"],
  ["space-stars-sparse", 1, sparse, "stars starfield night minimal sparse"],
  ["space-galaxy", 1, galaxy, "galaxy spiral stars cosmic"],
  ["space-moon-phases", 0, moonPhases, "moon phases lunar line minimal paper"],
  ["space-crescent", 1, crescent, "moon crescent night stars calm"],
  ["space-moon-clouds", 1, moonClouds, "moon full clouds night calm"],
  ["space-blue-planet", 1, bluePlanet, "earth planet rise moon surface blue"],
  ["space-comet", 1, comet, "comet tail stars night"],
  ["space-eclipse", 1, eclipse, "eclipse sun corona dark"],
];

export const SPACE_NAMES: Record<string, string> = {
  "space-ringed": "Ringed planet",
  "space-two-moons": "Two moons",
  "space-horizon": "Planet horizon",
  "space-nebula-purple": "Violet nebula",
  "space-nebula-teal": "Teal nebula",
  "space-stars-dense": "Dense stars",
  "space-stars-sparse": "Sparse stars",
  "space-galaxy": "Spiral galaxy",
  "space-moon-phases": "Moon phases",
  "space-crescent": "Big crescent",
  "space-moon-clouds": "Moon over clouds",
  "space-blue-planet": "Blue planet rise",
  "space-comet": "Comet",
  "space-eclipse": "Eclipse corona",
};
