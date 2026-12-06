// Pattern wallpapers: small repeating SVG tiles (or pure CSS gradients) in light and dark colourways.
import { f, i, rng, tile, wrap } from "./svg";
import type { Entry } from "./types";

const dots = (bg: string, c: string, r: number, T: number) =>
  tile(T, T, `<g fill='${c}'><circle cx='${T / 4}' cy='${T / 4}' r='${r}'/><circle cx='${(3 * T) / 4}' cy='${(3 * T) / 4}' r='${r}'/></g>`, bg);

const graph = (bg: string, minor: string, major: string) =>
  tile(100, 100, `<path d='M0 20H100M0 40H100M0 60H100M0 80H100M20 0V100M40 0V100M60 0V100M80 0V100' stroke='${minor}' stroke-width='.7'/><path d='M0 .5H100M.5 0V100' stroke='${major}' stroke-width='1.2'/>`, bg);

const waves = (bg: string, c: string) =>
  tile(80, 40, `<path d='M0 10Q20 0 40 10T80 10M-20 30Q0 20 20 30T60 30T100 30' fill='none' stroke='${c}' stroke-width='2.2' stroke-linecap='round'/>`, bg);

/** A closed smooth loop through points (quadratic curves through midpoints). */
function loop(pts: [number, number][]): string {
  const mid = (a: [number, number], b: [number, number]) => `${i((a[0] + b[0]) / 2)} ${i((a[1] + b[1]) / 2)}`;
  let d = `M${mid(pts[pts.length - 1], pts[0])}`;
  for (let k = 0; k < pts.length; k++) d += `Q${i(pts[k][0])} ${i(pts[k][1])} ${mid(pts[k], pts[(k + 1) % pts.length])}`;
  return d + "Z";
}

/** Contour lines around a few hills, like a topographic map. */
function topo(seed: number, bg: string, c: string) {
  const T = 360;
  const r = rng(seed);
  let d = "";
  const hills: [number, number, number][] = [
    [T * 0.25, T * 0.3, 7],
    [T * 0.75, T * 0.75, 7],
    [T * 0.82, T * 0.15, 3],
    [T * 0.15, T * 0.85, 2],
  ];
  for (const [hx, hy, rings] of hills) {
    const cx = hx + (r() - 0.5) * 30;
    const cy = hy + (r() - 0.5) * 30;
    const p1 = r() * 6.28;
    const p2 = r() * 6.28;
    const a1 = 0.12 + r() * 0.1;
    const a2 = 0.05 + r() * 0.06;
    for (let j = 1; j <= rings; j++) {
      const rad = j * 13 + r() * 3;
      const pts: [number, number][] = [];
      for (let k = 0; k < 14; k++) {
        const t = (k / 14) * Math.PI * 2;
        const rr = rad * (1 + a1 * Math.sin(3 * t + p1) + a2 * Math.sin(5 * t + p2 + j * 0.3));
        pts.push([cx + Math.cos(t) * rr, cy + Math.sin(t) * rr]);
      }
      d += loop(pts);
    }
  }
  return tile(T, T, `<g fill='none' stroke='${c}' stroke-width='1.1'>${wrap(`<path d='${d}'/>`, T)}</g>`, bg);
}

/** Pointy-top hexagons. */
function honeycomb(bg: string, c: string, w = 1.4) {
  const hx = (x: number, y: number) => `M${x} ${y - 20}l17.5 10v20l-17.5 10l-17.5-10v-20z`;
  const d = [hx(0, 0), hx(35, 0), hx(17.5, 30), hx(0, 60), hx(35, 60)].join("");
  return tile(35, 60, `<path d='${d}' fill='none' stroke='${c}' stroke-width='${w}'/>`, bg);
}

/** Isometric cubes, three tones (top, left, right). */
function cubes(top: string, left: string, right: string) {
  const W = 52;
  const s = 30;
  const h = W / 2;
  const cube = (cx: number, cy: number) =>
    `<path fill='${top}' stroke='${top}' stroke-width='.6' d='M${cx} ${cy - s}l${h} ${s / 2}l-${h} ${s / 2}l-${h} -${s / 2}z'/>` +
    `<path fill='${left}' stroke='${left}' stroke-width='.6' d='M${cx - h} ${cy - s / 2}l${h} ${s / 2}v${s}l-${h} -${s / 2}z'/>` +
    `<path fill='${right}' stroke='${right}' stroke-width='.6' d='M${cx} ${cy}l${h} -${s / 2}v${s}l-${h} ${s / 2}z'/>`;
  return tile(W, 3 * s, [cube(0, 0), cube(W, 0), cube(h, 1.5 * s), cube(0, 3 * s), cube(W, 3 * s)].join(""), left);
}

/** Japanese wave scales. */
function seigaiha(bg: string, c: string) {
  const scale = (x: number, y: number) => [38, 29, 20, 11].map((r) => `<circle cx='${x}' cy='${y}' r='${r}'/>`).join("");
  return tile(80, 40, `<g fill='${bg}' stroke='${c}' stroke-width='2'>${scale(40, -20)}${scale(0, 0)}${scale(80, 0)}${scale(40, 20)}${scale(0, 40)}${scale(80, 40)}</g>`, bg);
}

/** Small shapes scattered on a jittered grid, never crossing the tile edge. */
function scatter(seed: number, T: number, n: number, jitter: number, shape: (r: () => number, x: number, y: number, k: number) => string) {
  const r = rng(seed);
  const cell = T / n;
  let out = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out += shape(r, (x + 0.5) * cell + (r() - 0.5) * jitter, (y + 0.5) * cell + (r() - 0.5) * jitter, y * n + x);
  return out;
}
const rot = (x: number, y: number, a: number) => `transform='translate(${f(x)} ${f(y)}) rotate(${i(a)})'`;

function confetti(seed: number, bg: string, colours: string[]) {
  const body = scatter(seed, 240, 6, 14, (r, x, y, k) => {
    const c = colours[Math.floor(r() * colours.length)];
    const a = r() * 360;
    switch (k % 4) {
      case 0:
        return `<rect x='-1.8' y='-5' width='3.6' height='10' rx='1' fill='${c}' ${rot(x, y, a)}/>`;
      case 1:
        return `<circle cx='${f(x)}' cy='${f(y)}' r='3' fill='${c}'/>`;
      case 2:
        return `<path d='M-7 0q3.5-4 7 0t7 0' fill='none' stroke='${c}' stroke-width='2.2' stroke-linecap='round' ${rot(x, y, a)}/>`;
      default:
        return `<path d='M0-4.5L4 3H-4Z' fill='${c}' ${rot(x, y, a)}/>`;
    }
  });
  return tile(240, 240, body, bg);
}

function terrazzo(seed: number, bg: string, colours: string[], speck: string) {
  let body = scatter(seed, 240, 6, 12, (r, x, y) => {
    const n = 5 + Math.floor(r() * 3);
    const rad = 4 + r() * 7;
    const a0 = r() * 6.28;
    let d = "";
    for (let k = 0; k < n; k++) {
      const t = a0 + (k / n) * 6.28 + (r() - 0.5) * 0.6;
      const rr = rad * (0.6 + r() * 0.5);
      d += `${k ? "L" : "M"}${f(x + Math.cos(t) * rr)} ${f(y + Math.sin(t) * rr)}`;
    }
    return `<path d='${d}Z' fill='${colours[Math.floor(r() * colours.length)]}'/>`;
  });
  body += `<path d='${scatter(seed + 1, 240, 7, 30, (r, x, y) => `M${i(x)} ${i(y)}h0`)}' stroke='${speck}' stroke-width='2.4' stroke-linecap='round'/>`;
  return tile(240, 240, body, bg);
}

function memphis(seed: number) {
  const C = ["#ff6b6b", "#ffc93c", "#4d96ff", "#6bcb77", "#222222"];
  const body = scatter(seed, 240, 5, 16, (r, x, y, k) => {
    const c = C[(k + Math.floor(r() * 2)) % C.length];
    const a = r() * 360;
    const s = `fill='none' stroke='${c}' stroke-width='3' stroke-linecap='round' stroke-linejoin='round' ${rot(x, y, a)}`;
    switch (k % 6) {
      case 0:
        return `<path d='M0-11L10 7H-10Z' ${s}/>`;
      case 1:
        return `<path d='M-14 0q3.5-6 7 0t7 0 7 0 7 0' ${s}/>`;
      case 2:
        return `<circle cx='${f(x)}' cy='${f(y)}' r='8' fill='${c}'/>`;
      case 3:
        return `<path d='M-13 4l4.3-8 4.3 8 4.3-8 4.3 8 4.3-8' ${s}/>`;
      case 4:
        return `<path d='M-10 4a10 10 0 0 1 20 0' ${s}/>`;
      default:
        return `<path d='M0-8v16M-8 0h16' ${s}/>`;
    }
  });
  return tile(240, 240, body, "#fff8e7");
}

function triangles(c: [string, string, string, string]) {
  const t = (a: string, col: string) => `<path d='M${a}Z' fill='${col}'/>`;
  const [c1, c2, c3, c4] = c;
  const body =
    t("0 0L30 0L15 26", c1) + t("30 0L60 0L45 26", c2) +
    t("-15 26L15 26L0 0", c3) + t("15 26L45 26L30 0", c4) + t("45 26L75 26L60 0", c3) +
    t("-15 26L15 26L0 52", c2) + t("15 26L45 26L30 52", c1) + t("45 26L75 26L60 52", c2) +
    t("0 52L30 52L15 26", c4) + t("30 52L60 52L45 26", c3);
  return tile(60, 52, body, c1);
}

function starry(seed: number) {
  const r = rng(seed);
  let d = "";
  for (let k = 0; k < 45; k++) d += `M${i(r() * 200)} ${i(r() * 200)}h0`;
  let sp = "";
  for (let k = 0; k < 5; k++) {
    const x = 15 + r() * 170;
    const y = 15 + r() * 170;
    const s = 3 + r() * 3;
    sp += `M${f(x)} ${f(y - s)}Q${f(x)} ${f(y)} ${f(x + s)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y + s)}Q${f(x)} ${f(y)} ${f(x - s)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y - s)}Z`;
  }
  return tile(200, 200, `<path d='${d}' stroke='#ffffff' stroke-opacity='.55' stroke-width='1.8' stroke-linecap='round'/><path d='${sp}' fill='#ffe8a3' fill-opacity='.8'/>`, "#121a33");
}

export const PATTERNS: Entry[] = [
  ["polka", 0, () => dots("#fff6ee", "#f2a490", 3.6, 32)],
  ["dots-night", 1, () => dots("#101828", "rgba(255,255,255,.28)", 1.4, 24)],
  ["graph", 0, () => graph("#f8fbff", "#d6e4f5", "#adc8ec")],
  ["blueprint", 1, () => graph("#1d4e89", "rgba(255,255,255,.14)", "rgba(255,255,255,.32)")],
  ["waves", 0, () => waves("#eefaf8", "#8fd0ca")],
  ["waves-night", 1, () => waves("#0d2333", "#2f6f92")],
  ["topo", 0, () => topo(11, "#f6f0e6", "#cbb894")],
  ["topo-night", 1, () => topo(23, "#0f1f1a", "#2f7a5a")],
  ["honeycomb", 0, () => honeycomb("#fffaf0", "#ecc66e")],
  ["honeycomb-night", 1, () => honeycomb("#18181b", "rgba(240,180,41,.45)", 1.2)],
  ["cubes", 0, () => cubes("#f4f0e8", "#ddd3c2", "#c7bba6")],
  ["cubes-night", 1, () => cubes("#3a4152", "#262b38", "#1b1f29")],
  ["chevron", 0, () => tile(40, 24, `<path d='M-20 6L0 18L20 6L40 18L60 6' fill='none' stroke='#f4a7a0' stroke-width='3.5'/>`, "#fff4f0")],
  ["seigaiha", 0, () => seigaiha("#eef4f9", "#7d9cc0")],
  ["seigaiha-night", 1, () => seigaiha("#16263d", "#4f74a3")],
  ["plus", 0, () => tile(40, 40, `<path d='M20 14v12M14 20h12' stroke='#8fb4cc' stroke-width='2.2' stroke-linecap='round'/>`, "#f2f7fa")],
  ["stripes", 0, "repeating-linear-gradient(45deg, #ffe1d2 0 16px, #fff3ea 16px 32px), #fff3ea"],
  ["confetti", 0, () => confetti(5, "#fffdf8", ["#ff8fa3", "#ffc75f", "#5fb4ff", "#7bd389", "#b28dff"])],
  ["confetti-night", 1, () => confetti(9, "#15122b", ["#ff8fa3", "#ffd166", "#4cc9f0", "#80ed99", "#c77dff"])],
  ["terrazzo", 0, () => terrazzo(3, "#f3eee7", ["#e9a68a", "#7fa99b", "#f2cf9f", "#4f6d7a", "#cdb8ad"], "#b9ada3")],
  ["terrazzo-night", 1, () => terrazzo(7, "#272626", ["#c76b4f", "#4f7d70", "#c9a46b", "#6d8aa0", "#8a7a70"], "#555")],
  ["memphis", 0, () => memphis(17)],
  ["checker", 0, "conic-gradient(#efe9df 25%, #e4dccd 0 50%, #efe9df 0 75%, #e4dccd 0) center / 56px 56px, #efe9df"],
  ["gingham", 0, "linear-gradient(90deg, rgb(214 92 92 / 0.2) 50%, transparent 0) center / 36px 36px, linear-gradient(rgb(214 92 92 / 0.2) 50%, transparent 0) center / 36px 36px, #fffafa"],
  ["bricks", 0, () => tile(64, 32, `<path d='M0 .5H64M0 16.5H64M.5 0V16M32.5 16V32' stroke='#dcc6b1' stroke-width='1.2'/>`, "#f5ebe1")],
  ["triangles", 0, () => triangles(["#dbe9f6", "#c8dcf0", "#e8f1fa", "#b7cfe8"])],
  ["argyle", 1, () => tile(60, 80, `<path d='M30 0L60 40L30 80L0 40Z' fill='#2c3d5c'/><path d='M0 0L60 80M60 0L0 80' stroke='#c9a227' stroke-opacity='.5' stroke-width='1.2' stroke-dasharray='4 4'/>`, "#233049")],
  ["starry", 1, () => starry(29)],
  ["linen", 1, "repeating-linear-gradient(0deg, rgb(255 255 255 / 0.035) 0 1px, transparent 1px 4px), repeating-linear-gradient(90deg, rgb(255 255 255 / 0.035) 0 1px, transparent 1px 4px), radial-gradient(120% 90% at 50% 40%, #35302b, #1f1c19)"],
  ["rings", 0, () => tile(64, 64, `<g fill='none' stroke='#a9cfae' stroke-width='1.6'><circle cx='32' cy='32' r='26'/><circle cx='32' cy='32' r='18'/><circle cx='32' cy='32' r='10'/></g><g fill='#c9e4cc'><circle r='4'/><circle cx='64' r='4'/><circle cy='64' r='4'/><circle cx='64' cy='64' r='4'/></g>`, "#f1f8f1")],
];
