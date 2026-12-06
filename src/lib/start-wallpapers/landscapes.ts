// Landscape wallpapers: flat and line-art scenes (mountains, dunes, sea, forests, lakes, aurora, clouds, fields).
// Each is one full-screen SVG (1600 x 1000) built from a seeded generator, so it is the same every time and small.
// The clock sits in the middle, so the busy parts (ridges, trees, rows) stay low, high or at the edges.
import { f, glow, i, rng, scene, smooth, vgrad } from "./svg";
import type { Entry } from "./types";

const W = 1600;
const H = 1000;
type Pt = [number, number];

/** Ridge points by midpoint displacement. */
function pts(r: () => number, y: number, amp: number, steps = 5, rough = 0.55): Pt[] {
  let p = [y + (r() - 0.5) * amp, y + (r() - 0.5) * amp];
  let a = amp;
  for (let k = 0; k < steps; k++) {
    const n: number[] = [];
    for (let j = 0; j < p.length - 1; j++) n.push(p[j], (p[j] + p[j + 1]) / 2 + (r() - 0.5) * a);
    n.push(p[p.length - 1]);
    p = n;
    a *= rough;
  }
  const s = W / (p.length - 1);
  return p.map((v, j) => [j * s, v]);
}
const line = (p: Pt[]) => "M" + p.map(([x, y]) => `${i(x)} ${i(y)}`).join("L");
const close = (top: string) => `${top}L${W} ${H}L0 ${H}Z`;
const ridge = (r: () => number, y: number, amp: number, soft = false, steps = 5, rough = 0.55) => {
  const p = pts(r, y, amp, steps, rough);
  return close(soft ? smooth(p) : line(p));
};
const P = (d: string, c: string, o?: number) => `<path d='${d}' fill='${c}'${o != null ? ` fill-opacity='${o}'` : ""}/>`;
const S = (d: string, c: string, w: number, o?: number) =>
  `<path d='${d}' fill='none' stroke='${c}' stroke-width='${w}' stroke-linecap='round' stroke-linejoin='round'${o != null ? ` stroke-opacity='${o}'` : ""}/>`;
/** Sky gradient + body. */
const sky = (stops: [number, string][], defs: string, body: string, base: string) =>
  scene(vgrad("s", stops) + defs, `<rect width='${W}' height='${H}' fill='url(#s)'/>` + body, base);
/** A sun or moon disc with a soft glow (needs glow id g in defs). */
const sun = (x: number, y: number, rad: number, c: string, halo = 3.2) => `<circle cx='${x}' cy='${y}' r='${i(rad * halo)}' fill='url(#g)'/><circle cx='${x}' cy='${y}' r='${rad}' fill='${c}'/>`;
/** Stars as round dots of three sizes. */
function stars(r: () => number, n: number, maxY: number, c = "#fff"): string {
  let out = "";
  for (const [w, o, share] of [[1.6, 0.45, 0.6], [2.4, 0.7, 0.3], [3.4, 0.95, 0.1]] as const) {
    let d = "";
    for (let k = 0; k < n * share; k++) d += `M${i(r() * W)} ${i(r() * r() * maxY)}h0`;
    out += S(d, c, w, o);
  }
  return out;
}
/** A circle as a path segment (so many share one path). */
const dot = (x: number, y: number, rad: number) => `M${f(x - rad)} ${f(y)}a${f(rad)} ${f(rad)} 0 1 0 ${f(rad * 2)} 0a${f(rad)} ${f(rad)} 0 1 0 ${f(-rad * 2)} 0`;
/** Two-tier flat pine trees along a soft hill line. */
function pines(r: () => number, base: number, size: number, c: string, gap = 0.55, from = -20, to = W + 20): string {
  let d = ridge(r, base, 50, true, 3);
  for (let x = from; x < to; x += size * (gap + r() * 0.3)) {
    const h = size * (0.75 + r() * 0.6);
    const y = base + 12 + (r() - 0.5) * 24;
    const w = h * 0.3;
    d += `M${i(x)} ${i(y - h)}L${i(x + w)} ${i(y - h * 0.35)}L${i(x - w)} ${i(y - h * 0.35)}ZM${i(x)} ${i(y - h * 0.7)}L${i(x + w * 1.25)} ${i(y)}L${i(x - w * 1.25)} ${i(y)}Z`;
  }
  return P(d, c);
}
/** Scalloped wave band (row of arcs) closed down below the bottom edge. */
function waves(y: number, rad: number, shift: number, c: string, foam: string, fw = 5): string {
  let d = `M${i(-rad * 2 - shift)} ${y}`;
  for (let x = -rad * 2 - shift; x < W + rad * 2; x += rad * 2) d += `a${rad} ${i(rad * 0.7)} 0 0 1 ${rad * 2} 0`;
  d += `L${W + 200} 1100L-200 1100Z`;
  return `<path d='${d}' fill='${c}' stroke='${foam}' stroke-width='${fw}'/>`;
}
/** Rows of a field in perspective: strips from a horizon to the bottom edge. */
function rows(hz: number, n: number, cols: string[], gap: string, spread = 5200): string {
  let out = `<rect y='${hz}' width='${W}' height='${H - hz}' fill='${gap}'/>`;
  const by: Record<string, string> = {};
  const step = spread / n;
  for (let k = 0; k < n; k++) {
    const x0 = 800 - spread / 2 + k * step;
    const x1 = x0 + step * 0.62;
    const t = (x: number) => 800 + (x - 800) * 0.04;
    const c = cols[k % cols.length];
    by[c] = (by[c] ?? "") + `M${f(t(x0))} ${hz}L${f(t(x1))} ${hz}L${i(x1)} ${H}L${i(x0)} ${H}Z`;
  }
  for (const c in by) out += P(by[c], c);
  return out;
}

// Layered mountains

function peaksDawn() {
  const r = rng(2101);
  return sky(
    [[0, "#f6d6d9"], [0.55, "#fbe3d2"], [1, "#fff1dc"]],
    glow("g", "#fff4d6", 0.9),
    sun(1180, 600, 60, "#fff0cf") +
      P(ridge(r, 600, 260), "#e9bfc8") + P(ridge(r, 690, 200), "#d79fb2") + P(ridge(r, 780, 160), "#b97f9c") + P(ridge(r, 880, 110, true), "#8e5f80"),
    "#8e5f80",
  );
}
function peaksNoon() {
  const r = rng(2102);
  const m = line(pts(r, 620, 380, 5, 0.5));
  const snow: Pt[] = [];
  for (let x = -100; x <= W + 100; x += 100) snow.push([x, 575 + Math.sin(x / 70) * 14 + (r() - 0.5) * 30]);
  return sky(
    [[0, "#5aa2e6"], [1, "#d6ecff"]],
    `<clipPath id='k'><path d='${smooth(snow)}L${W + 100} 0L-100 0Z'/></clipPath><path id='m' d='${close(m)}'/>`,
    `<use href='#m' fill='#8fb1cf'/><use href='#m' fill='#f4f8fc' clip-path='url(#k)'/>` +
      P(ridge(r, 740, 200), "#5d8fa8") + P(ridge(r, 800, 140, true, 4), "#3f7c6e") + P(ridge(r, 900, 90, true, 4), "#2c5f4f"),
    "#2c5f4f",
  );
}
function peaksDusk() {
  const r = rng(2103);
  return sky(
    [[0, "#1d3b4f"], [0.5, "#3f6b73"], [0.82, "#e0a35e"], [1, "#f3c77a"]],
    glow("g", "#ffd28a", 0.8),
    sun(300, 720, 70, "#ffd99a") +
      P(ridge(r, 690, 240), "#2f5560") + P(ridge(r, 780, 190), "#22424d") + P(ridge(r, 870, 130), "#17303a") + P(ridge(r, 950, 70, true), "#0e2028"),
    "#0e2028",
  );
}
function peaksNight() {
  const r = rng(2104);
  return sky(
    [[0, "#060b1d"], [0.7, "#121c3c"], [1, "#1d2c55"]],
    glow("g", "#e9eefc", 0.35),
    stars(r, 170, 820) + sun(1290, 190, 46, "#eef2ff", 4) + `<circle cx='1310' cy='178' r='42' fill='#0b1430'/>` +
      P(ridge(r, 700, 300, false, 5, 0.5), "#1a2650") + P(ridge(r, 790, 220), "#121b3d") + P(ridge(r, 900, 120, true), "#0a1129"),
    "#0a1129",
  );
}
function peaksBlue() {
  const r = rng(2105);
  return sky(
    [[0, "#0d2a4a"], [1, "#2f6a9e"]],
    "",
    P(ridge(r, 560, 300), "#3d78ab") + P(ridge(r, 650, 260), "#2d6190") + P(ridge(r, 740, 220), "#204c76") + P(ridge(r, 830, 170), "#16395c") + P(ridge(r, 920, 110, true), "#0c2742"),
    "#0c2742",
  );
}
function peaksLine() {
  const r = rng(2106);
  let d = "";
  for (const [y, a] of [[690, 220], [760, 180], [840, 140], [920, 90]]) d += line(pts(r, y, a, 5, 0.52));
  return sky([[0, "#f7f3ea"], [1, "#efe8da"]], "", `<circle cx='1220' cy='250' r='54' fill='none' stroke='#2f3b48' stroke-width='3'/>` + S(d, "#2f3b48", 3), "#efe8da");
}

// Dunes

function dune(r: () => number, y: number, lit: string, shade: string): string {
  const cx = r() * W;
  const h = 120 + r() * 90;
  const w = 700 + r() * 500;
  const top = `M${i(cx - w)} ${y + 40}Q${i(cx - w * 0.3)} ${i(y - h * 0.6)} ${i(cx)} ${i(y - h)}`;
  return P(`${top}Q${i(cx + w * 0.4)} ${i(y - h * 0.4)} ${i(cx + w)} ${y + 50}L${i(cx + w)} ${H}L${i(cx - w)} ${H}Z`, lit) + P(`M${i(cx)} ${i(y - h)}Q${i(cx + w * 0.1)} ${i(y)} ${i(cx - w * 0.15)} ${H}L${i(cx + w)} ${H}L${i(cx + w)} ${y + 50}Q${i(cx + w * 0.4)} ${i(y - h * 0.4)} ${i(cx)} ${i(y - h)}Z`, shade);
}
function dunesNoon() {
  const r = rng(2201);
  return sky(
    [[0, "#cfe3f0"], [1, "#fbeedd"]],
    glow("g", "#fffaf0", 0.9),
    sun(300, 230, 50, "#fffaf0") + P(ridge(r, 720, 60, true, 3), "#efd2a8") + dune(r, 760, "#f2c98f", "#dca26a") + dune(r, 840, "#eebd7f", "#cf8f55") + dune(r, 930, "#e7ad6a", "#bf7b43"),
    "#bf7b43",
  );
}
function dunesNight() {
  const r = rng(2202);
  return sky(
    [[0, "#0f1230"], [0.7, "#2a2a5c"], [1, "#4a3f78"]],
    glow("g", "#f2eeff", 0.4),
    stars(r, 140, 700) + sun(1250, 230, 54, "#f4f0ff") + P(ridge(r, 740, 50, true, 3), "#3b3366") + dune(r, 790, "#4b3f7c", "#2e2757") + dune(r, 880, "#3e346c", "#241e48") + dune(r, 960, "#332b5e", "#1a1538"),
    "#1a1538",
  );
}

// Ocean waves (stylised bands)

function wavesDay() {
  return sky(
    [[0, "#f8efe0"], [1, "#fbe7cf"]],
    "",
    `<circle cx='1240' cy='260' r='70' fill='#f08a5d'/>` + waves(700, 70, 0, "#9fd0d0", "#f8efe0") + waves(770, 80, 40, "#5fb0b4", "#f8efe0") + waves(845, 90, 10, "#2f8a96", "#f8efe0", 6) + waves(925, 100, 60, "#1c6474", "#f8efe0", 6),
    "#1c6474",
  );
}
function wavesNight() {
  return sky(
    [[0, "#0a1530"], [1, "#1a3258"]],
    glow("g", "#fff3d6", 0.35),
    stars(rng(2302), 90, 560) + sun(380, 220, 48, "#fff1cf") + waves(710, 60, 0, "#203d68", "#4f78a8", 4) + waves(775, 75, 30, "#183259", "#4f78a8", 4) + waves(850, 90, 0, "#11284a", "#4f78a8", 4) + waves(930, 105, 50, "#0a1d39", "#4f78a8", 4),
    "#0a1d39",
  );
}

// Forests

function pineFlat() {
  const r = rng(2401);
  return sky(
    [[0, "#fdf0d5"], [1, "#f9d9a8"]],
    glow("g", "#fff6e0", 0.9),
    sun(800, 690, 90, "#fff1cc", 2.8) + pines(r, 760, 60, "#8fb5a5", 0.5) + pines(r, 830, 100, "#5e8f82", 0.55) + pines(r, 920, 150, "#355f5c", 0.6) + pines(r, 1000, 250, "#1f3d40", 0.75),
    "#1f3d40",
  );
}
function autumn() {
  const r = rng(2402);
  const cols = ["#e07a3f", "#c9512c", "#e8a33d", "#a8432a", "#d98b2b"];
  const by: string[] = cols.map(() => "");
  let trunks = "";
  for (const [base, s, gap] of [[820, 28, 60], [895, 44, 95], [985, 70, 140]] as const)
    for (let x = -30 + r() * gap; x < W + 40; x += gap * (0.7 + r() * 0.6)) {
      const y = base + (r() - 0.5) * 30;
      const rad = s * (0.8 + r() * 0.5);
      trunks += `M${i(x - 3 - s / 16)} ${i(y)}V${i(y - rad * 1.4)}h${i(6 + s / 8)}V${i(y)}Z`;
      by[Math.floor(r() * cols.length)] += dot(x, y - rad * 1.6, rad);
    }
  return sky(
    [[0, "#fbf3e6"], [1, "#f6e3c8"]],
    "",
    P(ridge(r, 790, 60, true, 3), "#efd3a8") + P(ridge(r, 860, 60, true, 3), "#e2b980") + P(trunks, "#6b4630") + by.map((d, k) => P(d, cols[k])).join("") + P(ridge(r, 960, 50, true, 3), "#b9814a"),
    "#b9814a",
  );
}
function forestLine() {
  const r = rng(2403);
  let d = line(pts(r, 730, 160, 4, 0.5)) + smooth(pts(r, 850, 50, 3));
  for (let x = 40; x < W; x += 70 + r() * 60) {
    const y = 900 + (r() - 0.5) * 40 + (x % 3) * 25;
    const h = 80 + r() * 90;
    if (r() < 0.5) d += `M${i(x)} ${i(y)}V${i(y - h)}M${i(x - h * 0.22)} ${i(y - h * 0.25)}L${i(x)} ${i(y - h)}L${i(x + h * 0.22)} ${i(y - h * 0.25)}Z`;
    else d += `M${i(x)} ${i(y)}V${i(y - h * 0.5)}` + dot(x, y - h * 0.75, h * 0.25);
  }
  return sky([[0, "#f4f6ef"], [1, "#e9eee2"]], "", S(d, "#2e4a3a", 3), "#e9eee2");
}

// Lakes with reflections

function lake(stops: [number, string][], water: string, layers: [number, number, string][], sunBody: string, seed: number, extra = ""): string {
  const r = rng(seed);
  const hz = 660;
  let m = "";
  for (const [y, a, c] of layers) m += P(ridge(r, y, a), c);
  return sky(
    stops,
    glow("g", "#fff6e0", 0.7) + `<clipPath id='k'><rect y='${hz}' width='${W}' height='${H - hz}'/></clipPath>`,
    extra + sunBody + m + `<rect y='${hz}' width='${W}' height='${H - hz}' fill='${water}'/><g clip-path='url(#k)' opacity='.45'><g transform='matrix(1 0 0 -.8 0 ${hz * 1.8})'>${sunBody}${m}</g></g>` +
      S(`M250 740h300M980 770h360M520 840h260M1100 900h300M160 930h240`, "#fff", 3, 0.35),
    water,
  );
}
const lakeDawn = () =>
  lake([[0, "#cfe0ee"], [1, "#f7e6dc"]], "#c7d6e3", [[560, 260, "#a9bcd2"], [620, 160, "#8aa1bd"], [670, 40, "#6d86a3"]], sun(1150, 560, 46, "#fff3dc"), 2501);
const lakeNight = () =>
  lake([[0, "#08142a"], [1, "#1e3a5c"]], "#0d1d36", [[580, 240, "#1a3150"], [630, 150, "#14273f"], [670, 40, "#0f1e33"]], sun(420, 300, 44, "#f2f0e6"), 2502, stars(rng(9), 120, 560));

// Aurora over snow

function aurora(cols: [string, string], seed: number): string {
  const r = rng(seed);
  const ribbon = (y: number, amp: number, h: number, id: string, o: number) => {
    const b: Pt[] = [];
    for (let x = -100; x <= W + 100; x += 200) b.push([x, y + (r() - 0.5) * amp]);
    const top = b.map(([x, v]) => [x, v - h] as Pt).reverse();
    return `<path d='${smooth(b)}L${i(top[0][0])} ${i(top[0][1])}${smooth(top).slice(1).replace(/^[^QL]*/, "")}Z' fill='url(#${id})' opacity='${o}'/>`;
  };
  const g = (id: string, c: string) => `<linearGradient id='${id}' x1='0' y1='1' x2='0' y2='0'><stop offset='0' stop-color='${c}'/><stop offset='.25' stop-color='${c}' stop-opacity='.5'/><stop offset='1' stop-color='${c}' stop-opacity='0'/></linearGradient>`;
  return sky(
    [[0, "#030817"], [0.75, "#0b1a30"], [1, "#152a45"]],
    g("a", cols[0]) + g("b", cols[1]),
    stars(r, 150, 760) + ribbon(250, 200, 230, "b", 0.5) + ribbon(310, 240, 260, "a", 0.75) + ribbon(380, 160, 160, "a", 0.35) +
      P(ridge(r, 790, 90, true, 3), "#c7d6e8") + P(ridge(r, 870, 80, true, 3), "#e3ecf6") + P(ridge(r, 950, 50, true, 3), "#f5f9fd"),
    "#f5f9fd",
  );
}

// Clouds

function cloudBand(r: () => number, y: number, c: string, size: number): string {
  let d = `M-50 ${y + size}`;
  for (let x = -50; x < W + 50; ) {
    const w = size * (0.8 + r() * 1.2);
    const lift = (r() - 0.3) * size * 0.6;
    d += `a${i(w / 2)} ${i(w / 2 - lift / 3)} 0 0 1 ${i(w)} 0`;
    x += w;
  }
  return P(`${d}L${W + 300} ${H + 100}L-50 ${H + 100}Z`, c);
}
function cloudsPastel() {
  const r = rng(2701);
  return sky(
    [[0, "#c9d8f5"], [0.6, "#ead9f0"], [1, "#fbe2e4"]],
    "",
    cloudBand(r, 680, "#f7e4ee", 90) + cloudBand(r, 760, "#f2d3e2", 110) + cloudBand(r, 850, "#e8c3d9", 130) + cloudBand(r, 940, "#dbb3cf", 150),
    "#dbb3cf",
  );
}
function cloudsSunset() {
  const r = rng(2702);
  let bars = "";
  for (const [y, c, o] of [[120, "#7a2f5a", 0.7], [180, "#8d3a5c", 0.6], [820, "#5a234a", 0.8], [880, "#4a1d40", 0.9], [950, "#3a1636", 1]] as const)
    for (let x = -100 + r() * 300; x < W; x += 400 + r() * 300) bars += `<rect x='${i(x)}' y='${i(y + (r() - 0.5) * 30)}' width='${i(200 + r() * 360)}' height='${i(18 + r() * 22)}' rx='16' fill='${c}' fill-opacity='${o}'/>`;
  return sky(
    [[0, "#3b1846"], [0.4, "#a33d5e"], [0.7, "#ee7a52"], [1, "#f9b867"]],
    glow("g", "#ffd38c", 0.8),
    sun(1260, 830, 110, "#ffd690", 2.5) + bars,
    "#3a1636",
  );
}
function cloudsPuffy() {
  const r = rng(2703);
  let puffs = "";
  for (const [x, y, s] of [[230, 170, 1], [1350, 130, 0.8], [1480, 330, 0.6], [120, 420, 0.55]] as const) {
    puffs += dot(x, y, 50 * s) + dot(x + 60 * s, y - 25 * s, 62 * s) + dot(x + 130 * s, y, 46 * s) + `M${i(x - 50 * s)} ${i(y)}h${i(226 * s)}v${i(30 * s)}h${i(-226 * s)}Z`;
  }
  return sky(
    [[0, "#4f97e6"], [1, "#bfe0ff"]],
    "",
    P(puffs, "#fff", 0.95) + cloudBand(r, 760, "#e3f0ff", 120) + cloudBand(r, 840, "#f2f8ff", 140) + cloudBand(r, 930, "#ffffff", 150),
    "#ffffff",
  );
}

// Fields

function lavender() {
  const r = rng(2801);
  return sky(
    [[0, "#f6d7c4"], [1, "#fbeadf"]],
    glow("g", "#fff4dc", 0.9),
    sun(1100, 640, 56, "#fff2d6") + P(ridge(r, 650, 40, true, 3), "#b9a7c8") + pines(r, 690, 26, "#6f6286", 0.9, 180, 520) + rows(690, 46, ["#8a6bbf"], "#6e9a5e"),
    "#6e9a5e",
  );
}
function wheat() {
  const r = rng(2802);
  return sky(
    [[0, "#9cc7ec"], [1, "#e8f3fb"]],
    `<pattern id='p' width='22' height='16' patternUnits='userSpaceOnUse'><path d='M3 14l6-10M14 14l6-10' stroke='#c98d2a' stroke-width='3' stroke-linecap='round' opacity='.5'/></pattern>`,
    P(ridge(r, 700, 120, true, 3), "#e9c46a") + P(ridge(r, 780, 140, true, 3), "#e0b04f") + `<path d='${ridge(r, 860, 140, true, 3)}' fill='#d49d3c'/><path d='${ridge(r, 860, 140, true, 3)}' fill='url(#p)'/>`,
    "#d49d3c",
  );
}
function terraces() {
  const cols = ["#9cc96b", "#86ba5a", "#6fa74d", "#5a9441", "#468035", "#356b2b"];
  let out = "";
  for (let k = 0; k < 9; k++) {
    const y = 690 + k * 40 + k * k * 2;
    const p: Pt[] = [];
    for (let x = -200; x <= W + 200; x += 200) p.push([x, y + Math.sin(x / 260 + k * 0.6) * (30 + k * 4)]);
    out += `<path d='${close(smooth(p))}' fill='${cols[Math.min(k, 5)]}' stroke='#d8eec0' stroke-width='4'/>`;
  }
  return sky([[0, "#dcefe6"], [1, "#f4f8ec"]], "", P(ridge(rng(2803), 660, 100, true, 3), "#bcd9c8") + out, "#356b2b");
}
function tulips() {
  return sky(
    [[0, "#a9d2f5"], [1, "#eef7ff"]],
    "",
    `<path d='M0 640Q400 610 800 640T1600 630V720H0Z' fill='#9ec98c'/>` + rows(700, 40, ["#e2475b", "#f6c344", "#f28fb0", "#f08a3c", "#c9459a"], "#5d9a4c"),
    "#5d9a4c",
  );
}

// Hills, valleys, islands, deserts, winter

function hillsPath() {
  const r = rng(2901);
  const c: Pt[] = [];
  for (let k = 0; k <= 20; k++) {
    const t = k / 20;
    c.push([820 + Math.sin(t * 7) * 180 * (1 - t) + t * 120, 1000 - t * 330]);
  }
  const wd = (t: number) => 6 + 280 * (1 - t) ** 2;
  const left = c.map(([x, y], k) => `${i(x - wd(k / 20))} ${i(y)}`);
  const right = c.map(([x, y], k) => `${i(x + wd(k / 20))} ${i(y)}`).reverse();
  return sky(
    [[0, "#bfe3f6"], [1, "#f1fafc"]],
    glow("g", "#fffbe6", 0.9),
    sun(320, 220, 48, "#fff8d8") + P(ridge(r, 660, 90, true, 3), "#b8dca4") + P(ridge(r, 720, 120, true, 3), "#9ccf88") + P(ridge(r, 820, 140, true, 3), "#7fbd6e") +
      P("M" + left.join("L") + "L" + right.join("L") + "Z", "#f3e2bd"),
    "#7fbd6e",
  );
}
function waterfall() {
  const r = rng(2902);
  return sky(
    [[0, "#d9efef"], [1, "#f3f8f2"]],
    "",
    P(ridge(r, 600, 220), "#b7d3cf") + P(ridge(r, 680, 160), "#93bcb5") +
      P("M1020 1000V470Q1080 430 1180 440L1180 1000Z", "#4f7f73") + P("M1240 1000V430Q1400 400 1600 420V1000Z", "#4f7f73") + P("M1176 445h68v330h-68Z", "#e8f7fb") +
      S("M1196 470v280M1222 480v290", "#bfe3ee", 4) + P("M0 1000V760Q300 720 520 780Q700 830 900 760Q1050 740 1100 760L1300 780Q1450 760 1600 790V1000Z", "#6e9d6f") +
      P("M1130 780Q1210 760 1290 785Q1100 840 900 900Q700 960 620 1000H980Q1150 900 1290 785Z", "#a9d6e2") + `<ellipse cx='1210' cy='778' rx='90' ry='14' fill='#f4fbfd'/>` + P(ridge(r, 940, 60, true, 3), "#46774f"),
    "#46774f",
  );
}
function island() {
  const palm = (x: number, y: number, h: number, lean: number) => {
    const tx = x + lean;
    const ty = y - h;
    let d = `M${x} ${y}Q${x + lean * 0.2} ${y - h * 0.5} ${tx} ${ty}`;
    let leaves = "";
    for (const [dx, dy] of [[-120, 30], [-80, -40], [0, -60], [90, -30], [130, 40], [40, 60]]) leaves += `M${tx} ${ty}q${dx / 2} ${dy / 2 - 50} ${dx} ${dy}`;
    return S(d, "#5a4632", 12) + S(leaves, "#2f7a5a", 14);
  };
  return sky(
    [[0, "#7ccbe8"], [1, "#e9f8fb"]],
    glow("g", "#fffbe6", 0.9),
    sun(1260, 210, 52, "#fff6cf") + `<rect y='650' width='${W}' height='350' fill='#3fb0c4'/><rect y='650' width='${W}' height='60' fill='#79cfd8'/>` +
      `<ellipse cx='330' cy='860' rx='420' ry='90' fill='#a6e3dc'/><ellipse cx='330' cy='860' rx='330' ry='64' fill='#f4dfae'/><ellipse cx='300' cy='850' rx='190' ry='38' fill='#7bbf6a'/>` +
      palm(260, 840, 260, 70) + palm(400, 850, 200, -60) + S("M700 760h160M1000 820h240M820 900h200M1300 740h160", "#fff", 4, 0.6),
    "#3fb0c4",
  );
}
function mesa() {
  const r = rng(2904);
  const butte = (x: number, w: number, h: number, base: number) => `M${x} ${base}L${x + w * 0.12} ${base - h}L${x + w * 0.88} ${base - h}L${x + w} ${base}Z`;
  return sky(
    [[0, "#1d1640"], [0.5, "#5a2d6a"], [0.85, "#c25a5e"], [1, "#e88b5c"]],
    "",
    stars(r, 90, 420) + P(butte(-40, 420, 170, 760) + butte(1100, 360, 120, 760) + butte(1380, 260, 210, 760), "#6a2c55") + P(butte(260, 220, 90, 790) + butte(900, 300, 60, 790), "#4a1f44") + `<rect y='760' width='${W}' height='240' fill='#3a1838'/>` +
      P(ridge(r, 880, 60, true, 3), "#2a1029"),
    "#2a1029",
  );
}
function winterHills() {
  const r = rng(2905);
  let trees = "";
  for (const [x0, x1, base, s] of [[80, 420, 790, 40], [1150, 1500, 820, 50], [600, 760, 880, 60]] as const)
    for (let x = x0; x < x1; x += s * (0.5 + r() * 0.4)) {
      const h = s * (0.9 + r() * 0.8);
      const y = base + (r() - 0.5) * 20;
      trees += `M${i(x)} ${i(y - h)}L${i(x + h * 0.28)} ${i(y)}L${i(x - h * 0.28)} ${i(y)}Z`;
    }
  return sky(
    [[0, "#c8d9ea"], [1, "#f1f5f9"]],
    glow("g", "#ffffff", 0.9),
    sun(1180, 300, 50, "#fdfbf4") + P(ridge(r, 690, 120, true, 3), "#dfe8f1") + P(ridge(r, 780, 130, true, 3), "#eef3f8") + P(trees, "#5b7189") + P(ridge(r, 880, 110, true, 3), "#f8fafc") + P(ridge(r, 960, 60, true, 3), "#e3ebf3"),
    "#e3ebf3",
  );
}

export const LANDSCAPES: Entry[] = [
  ["land-peaks-dawn", 0, peaksDawn, "mountains layered dawn soft flat calm"],
  ["land-peaks-noon", 0, peaksNoon, "mountains snow peaks noon day flat alpine"],
  ["land-peaks-dusk", 1, peaksDusk, "mountains layered dusk sunset flat calm"],
  ["land-peaks-night", 1, peaksNight, "mountains night moon stars flat"],
  ["land-peaks-blue", 1, peaksBlue, "mountains monochrome layered flat minimal"],
  ["land-peaks-line", 0, peaksLine, "mountains line art outline minimal sun"],
  ["land-dunes-noon", 0, dunesNoon, "desert dunes sand sun flat warm"],
  ["land-dunes-night", 1, dunesNight, "desert dunes night moon stars flat"],
  ["land-waves-day", 0, wavesDay, "ocean sea waves stylised bands sun flat"],
  ["land-waves-night", 1, wavesNight, "ocean sea waves night moon stylised flat"],
  ["land-pine-flat", 0, pineFlat, "forest pine trees sunset golden flat"],
  ["land-autumn", 0, autumn, "forest trees autumn fall leaves flat warm"],
  ["land-forest-line", 0, forestLine, "forest trees mountains line art minimal"],
  ["land-lake-dawn", 0, lakeDawn, "lake reflection mountains dawn calm flat"],
  ["land-lake-night", 1, lakeNight, "lake reflection mountains night moon flat"],
  ["land-aurora-green", 1, () => aurora(["#3ee6a4", "#5fb9ff"], 2601), "aurora northern lights snow night stars"],
  ["land-aurora-pink", 1, () => aurora(["#f472b6", "#a78bfa"], 2602), "aurora northern lights snow night stars"],
  ["land-clouds-pastel", 0, cloudsPastel, "clouds pastel soft dreamy flat"],
  ["land-clouds-sunset", 1, cloudsSunset, "clouds sunset sun warm flat"],
  ["land-clouds-puffy", 0, cloudsPuffy, "clouds puffy sky day flat cheerful"],
  ["land-lavender", 0, lavender, "lavender field rows countryside flat"],
  ["land-wheat", 0, wheat, "wheat field hills summer countryside flat"],
  ["land-terraces", 0, terraces, "rice terraces fields hills green flat"],
  ["land-tulips", 0, tulips, "tulips field flowers rows spring flat"],
  ["land-hills-path", 0, hillsPath, "hills path countryside green sunny flat"],
  ["land-waterfall", 0, waterfall, "waterfall river valley cliffs nature flat"],
  ["land-island", 0, island, "tropical island palm beach sea sun flat"],
  ["land-mesa", 1, mesa, "desert mesa buttes dusk stars flat"],
  ["land-winter-hills", 0, winterHills, "winter snow hills trees calm flat"],
];

export const LANDSCAPES_NAMES: Record<string, string> = {
  "land-peaks-dawn": "Dawn peaks",
  "land-peaks-noon": "Alpine noon",
  "land-peaks-dusk": "Dusk ridges",
  "land-peaks-night": "Night peaks",
  "land-peaks-blue": "Blue ranges",
  "land-peaks-line": "Mountain lines",
  "land-dunes-noon": "Dunes at noon",
  "land-dunes-night": "Desert night",
  "land-waves-day": "Wave bands",
  "land-waves-night": "Night waves",
  "land-pine-flat": "Golden pines",
  "land-autumn": "Autumn woods",
  "land-forest-line": "Forest lines",
  "land-lake-dawn": "Lake at dawn",
  "land-lake-night": "Lake at night",
  "land-aurora-green": "Green aurora",
  "land-aurora-pink": "Pink aurora",
  "land-clouds-pastel": "Pastel clouds",
  "land-clouds-sunset": "Sunset clouds",
  "land-clouds-puffy": "Puffy clouds",
  "land-lavender": "Lavender rows",
  "land-wheat": "Wheat hills",
  "land-terraces": "Rice terraces",
  "land-tulips": "Tulip fields",
  "land-hills-path": "Hill path",
  "land-waterfall": "Valley falls",
  "land-island": "Palm island",
  "land-mesa": "Mesa dusk",
  "land-winter-hills": "Winter hills",
};
