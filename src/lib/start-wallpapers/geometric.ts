// Geometric wallpapers: isometric blocks, low-poly facets, Bauhaus and Memphis compositions, op-art, contour maps,
// line art, perspective grids and paper-cut shapes. Full-screen SVG scenes (1600 x 1000) or pure CSS gradients,
// drawn from seeded generators so each one is identical every time. The centre band (clock and search) stays calm.
import { glow, i, rng, scene, tile, vgrad, wrap } from "./svg";
import type { Entry } from "./types";

const W = 1600;
const H = 1000;
type Pt = [number, number];

const hx2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
/** Blend two #rrggbb colours. */
function mix(a: string, b: string, t: number): string {
  const p = (c: string, k: number) => parseInt(c.slice(1 + 2 * k, 3 + 2 * k), 16);
  return "#" + [0, 1, 2].map((k) => hx2(p(a, k) + (p(b, k) - p(a, k)) * t)).join("");
}
const pt = ([x, y]: Pt) => `${i(x)} ${i(y)}`;
const poly = (pts: Pt[]) => "M" + pts.map(pt).join("L") + "Z";
const full = (fill: string) => `<rect width='${W}' height='${H}' fill='${fill}'/>`;
/** Elliptical distance from the screen centre (1 = touching the edge midpoints). */
const ell = (x: number, y: number) => Math.hypot((x - 800) / 800, (y - 500) / 500);
/** Rotate a point around a centre (degrees). */
function rot([x, y]: Pt, [cx, cy]: Pt, deg: number): Pt {
  const a = (deg * Math.PI) / 180;
  const dx = x - cx;
  const dy = y - cy;
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
}
/** A closed smooth loop through points. */
function loop(pts: Pt[]): string {
  const mid = (a: Pt, b: Pt) => `${i((a[0] + b[0]) / 2)} ${i((a[1] + b[1]) / 2)}`;
  let d = `M${mid(pts[pts.length - 1], pts[0])}`;
  for (let k = 0; k < pts.length; k++) d += `Q${pt(pts[k])} ${mid(pts[k], pts[(k + 1) % pts.length])}`;
  return d + "Z";
}

// ---------- Isometric ----------

/** Iso columns h1..hN (anchor = bottom front corner) in three face colours: a unit cube stacked by reuse. */
function isoCols(s: number, n: number, [t, l, r]: string[], pre = "h") {
  const dx = s * 0.866;
  const dy = s / 2;
  let d = `<g id='${pre}1'><path d='${poly([[0, -s], [dx, -s - dy], [0, -s - 2 * dy], [-dx, -s - dy]])}' fill='${t}'/><path d='${poly([[0, -s], [-dx, -s - dy], [-dx, -dy], [0, 0]])}' fill='${l}'/><path d='${poly([[0, -s], [dx, -s - dy], [dx, -dy], [0, 0]])}' fill='${r}'/></g>`;
  for (let h = 2; h <= n; h++) d += `<g id='${pre}${h}'><use href='#${pre}${h - 1}'/><use href='#${pre}1' y='${i(-(h - 1) * s)}'/></g>`;
  return d;
}
/**
 * Walk the iso floor back to front. `hf` gives [def prefix, height] per cell (height 0 = empty floor). Cells that sit
 * below the screen or are fully hidden behind taller neighbours in front are skipped, which keeps the SVG small.
 */
function isoWalk(s: number, maxH: number, hf: (x: number, y: number) => [string, number], flatTop = false): string {
  const dx = s * 0.866;
  const dy = s / 2;
  const um = Math.ceil(800 / dx) + 1;
  const vm = Math.ceil((H + maxH * s + dy) / dy);
  const g = new Map<string, [string, number]>();
  for (let v = 0; v <= vm + 2; v++) for (let u = -um - 1; u <= um + 1; u++) if (!((u + v) % 2)) g.set(u + "," + v, hf(800 + u * dx, v * dy));
  const ht = (u: number, v: number) => g.get(u + "," + v)?.[1] ?? 0;
  let out = "";
  for (let v = 0; v <= vm; v++) {
    let row = "";
    const y = v * dy;
    for (let u = -um; u <= um; u++) {
      if ((u + v) % 2) continue;
      const [pre, h] = g.get(u + "," + v)!;
      if (!h || y - h * s - 2 * dy > H) continue;
      const sides = ht(u - 1, v + 1) >= h && ht(u + 1, v + 1) >= h;
      if (sides && ht(u, v + 2) > h) continue;
      // Top drawn in the floor colour: a cell with both sides hidden and nothing taller behind it shows nothing.
      if (flatTop && sides && ht(u - 1, v - 1) <= h && ht(u + 1, v - 1) <= h && ht(u, v - 2) <= h) continue;
      row += `<use href='#${pre}${h}' x='${i(800 + u * dx)}'/>`;
    }
    if (row) out += `<g transform='translate(0 ${i(y)})'>${row}</g>`;
  }
  return out;
}

/** Terraced amphitheatre: steps rise toward the edges, flat floor in the middle. */
function isoStairs() {
  const s = 96;
  const cols = ["#f4e8da", "#e6ceb6", "#d2ae8e"];
  const body = isoWalk(s, 4, (x, y) => {
    const e = ell(x, y - 40);
    return ["h", Math.max(0, Math.min(4, Math.floor((e - 0.78) / 0.15) + 1))];
  }, true);
  return scene(isoCols(s, 4, cols), full("#f4e8da") + body, "#f4e8da");
}

/** Night city: random towers that grow toward the edges. */
function isoCity() {
  const s = 100;
  const r = rng(812);
  const defs = isoCols(s, 6, ["#465a94", "#2b3768", "#1d2650"]) + isoCols(s, 6, ["#f0a35e", "#b8673f", "#8c4a30"], "w") + vgrad("g", [[0, "#0d1230"], [1, "#1b2350"]]);
  const body = isoWalk(s, 6, (x, y) => {
    const e = ell(x, Math.min(y, 940) - 60);
    const h = Math.min(6, Math.max(0, Math.round((e - 0.72) * 6 + (r() - 0.5) * 3)));
    const pre = r() < 0.08 ? "w" : "h";
    return e < 0.97 || r() < 0.3 ? ["h", 0] : [pre, h];
  });
  return scene(defs, full("url(#g)") + body, "#141a3d");
}

/** Pyramid columns p1..pN on a sandy floor. */
function isoPyramids() {
  const s = 116;
  const dx = s * 0.866;
  const dy = s / 2;
  let defs = "";
  for (let h = 1; h <= 4; h++) {
    const a: Pt = [0, -dy - h * s * 0.62];
    defs += `<g id='p${h}'><path d='${poly([[-dx, -dy], [0, 0], a])}' fill='#efd9bb'/><path d='${poly([[0, 0], [dx, -dy], a])}' fill='#d2ad84'/></g>`;
  }
  const r = rng(77);
  const body = isoWalk(s, 3, (x, y) => {
    const e = ell(x, y);
    const h = Math.max(0, Math.min(4, Math.floor((e - 0.74) * 4.2 + r() * 1.2)));
    return ["p", r() > 0.12 ? h : 0];
  });
  return scene(defs + vgrad("g", [[0, "#fbefdc"], [1, "#f3dfc4"]]), full("url(#g)") + body, "#f3dfc4");
}

/** A tiled field of separate cubes with floor shadows, faded behind the clock. */
function isoCubes(bg: string, cols: string[], shade: string) {
  const dx = 78;
  const dy = 45;
  const k = 0.55;
  const z = 90 * k;
  const cube = (x: number, y: number) => {
    const q = (a: number, b: number): Pt => [x + a, y + b];
    return (
      `<path d='${poly([q(0, 0), q(dx * k * 1.9, -dy * k * 0.1), q(dx * k * 1.9, -dy * k * 1.1), q(dx * k, -dy * k)])}' fill='${shade}'/>` +
      `<path d='${poly([q(0, -z), q(dx * k, -z - dy * k), q(0, -z - 2 * dy * k), q(-dx * k, -z - dy * k)])}' fill='${cols[0]}'/>` +
      `<path d='${poly([q(0, -z), q(-dx * k, -z - dy * k), q(-dx * k, -dy * k), q(0, 0)])}' fill='${cols[1]}'/>` +
      `<path d='${poly([q(0, -z), q(dx * k, -z - dy * k), q(dx * k, -dy * k), q(0, 0)])}' fill='${cols[2]}'/>`
    );
  };
  const T = tile(2 * dx, 2 * dy, wrap(cube(dx, 2 * dy * 0.86) + cube(0, dy * 0.86), 2 * dx, 2 * dy), bg);
  return `radial-gradient(ellipse 42% 40% at 50% 50%, ${bg} 45%, ${bg}00 100%), ${T}`;
}

// ---------- Low poly ----------

/** Faceted mountain range: triangles shaded lit or shadow by which side of the nearest peak they sit on. */
function lowRange(r: () => number, base: number, amp: (x: number) => number, cols: number, rows: number, dark: string, light: string, lv = 7) {
  const step = (W + 200) / cols;
  const g: Pt[][] = [];
  const peaks: number[] = [];
  for (let y = 0; y <= rows; y++) {
    const row: Pt[] = [];
    for (let c = 0; c <= cols; c++) {
      const x = -100 + c * step + (y && c && c < cols ? (r() - 0.5) * step * 0.5 : 0);
      if (!y) {
        const peak = c % 2 === 0;
        const yy = base - amp(x) * (peak ? 0.75 + r() * 0.5 : 0.15 + r() * 0.3);
        if (peak) peaks.push(x);
        row.push([x, yy]);
      } else {
        const top = g[0][c][1];
        row.push([x, top + ((H + 10 - top) * (y / rows) ** 1.2) + (y < rows ? (r() - 0.5) * 30 : 0)]);
      }
    }
    g.push(row);
  }
  const buckets: string[] = Array(lv + 1).fill("");
  const tri = (a: Pt, b: Pt, c: Pt, y: number) => {
    const cx = (a[0] + b[0] + c[0]) / 3;
    let near = peaks[0];
    for (const p of peaks) if (Math.abs(p - cx) < Math.abs(near - cx)) near = p;
    const lit = cx < near ? 0.75 : 0.3;
    const v = Math.max(0, Math.min(1, lit - (y / rows) * 0.35 + (r() - 0.5) * 0.22));
    buckets[Math.round(v * lv)] += poly([a, b, c]);
  };
  for (let y = 0; y < rows; y++)
    for (let c = 0; c < cols; c++) {
      const [a, b, d, e] = [g[y][c], g[y][c + 1], g[y + 1][c], g[y + 1][c + 1]];
      tri(a, b, d, y);
      tri(b, e, d, y);
    }
  return buckets.map((d, k) => (d ? `<path d='${d}' fill='${mix(dark, light, k / lv)}'/>` : "")).join("");
}

function lowPeaksNight() {
  const r = rng(4021);
  const sideAmp = (x: number) => 140 + 260 * (Math.abs(x - 800) / 800) ** 1.4;
  const moon: Pt[] = Array.from({ length: 8 }, (_, k) => [1260 + 70 * Math.cos((k * Math.PI) / 4 + 0.4), 210 + 70 * Math.sin((k * Math.PI) / 4 + 0.4)] as Pt);
  return scene(
    vgrad("s", [[0, "#0b1026"], [1, "#25305e"]]) + glow("m", "#c9d4ff", 0.35),
    full("url(#s)") + `<circle cx='1260' cy='210' r='190' fill='url(#m)'/><path d='${poly(moon)}' fill='#e8ecff'/>` +
      lowRange(r, 760, sideAmp, 12, 3, "#1a2147", "#5a6aa8") + lowRange(r, 890, (x) => sideAmp(x) * 0.55, 10, 2, "#0d1230", "#2f3a72"),
    "#0d1230",
  );
}

function lowDawn() {
  const r = rng(733);
  const sideAmp = (x: number) => 120 + 300 * (Math.abs(x - 800) / 800) ** 1.3;
  return scene(
    vgrad("s", [[0, "#fde8dc"], [0.6, "#f9d9cf"], [1, "#f3cfd6"]]) + glow("g", "#fff4dc", 0.95),
    full("url(#s)") + `<circle cx='330' cy='300' r='230' fill='url(#g)'/>` +
      lowRange(r, 740, sideAmp, 12, 3, "#c99aac", "#f6dccf") + lowRange(r, 880, (x) => sideAmp(x) * 0.6, 10, 2, "#9b7089", "#d8aab4"),
    "#9b7089",
  );
}

/** Full-screen crystal facets: a jittered triangle mesh in a two-colour sweep, calmer toward the centre. */
function crystal() {
  const r = rng(9090);
  const cols = 11;
  const rows = 7;
  const sx = W / cols;
  const sy = H / rows;
  const g: Pt[][] = [];
  for (let y = 0; y <= rows; y++) {
    const row: Pt[] = [];
    for (let x = 0; x <= cols; x++) {
      const edge = x === 0 || x === cols || y === 0 || y === rows;
      row.push([x * sx + (edge ? 0 : (r() - 0.5) * sx * 0.7), y * sy + (edge ? 0 : (r() - 0.5) * sy * 0.7)]);
    }
    g.push(row);
  }
  const buckets = new Map<string, string>();
  const tri = (a: Pt, b: Pt, c: Pt) => {
    const cx = (a[0] + b[0] + c[0]) / 3;
    const cy = (a[1] + b[1] + c[1]) / 3;
    const t = Math.round(((cx / W) * 0.6 + (cy / H) * 0.4) * 6) / 6;
    const e = Math.min(1, ell(cx, cy));
    const j = Math.round((r() - 0.5) * 4 * e) / 4;
    const col = j >= 0 ? mix(mix("#1b2a52", "#3c1f4f", t), "#7b8fd0", j * 0.55) : mix(mix("#1b2a52", "#3c1f4f", t), "#070a18", -j * 0.7);
    buckets.set(col, (buckets.get(col) ?? "") + poly([a, b, c]));
  };
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const [a, b, d, e] = [g[y][x], g[y][x + 1], g[y + 1][x], g[y + 1][x + 1]];
      if ((x + y) % 2) {
        tri(a, b, e);
        tri(a, e, d);
      } else {
        tri(a, b, d);
        tri(b, e, d);
      }
    }
  let body = "";
  for (const [c, d] of buckets) body += `<path d='${d}' fill='${c}'/>`;
  return scene("", body, "#1b2a52");
}

// ---------- Bauhaus ----------

function bauhaus(bg: string, [a, b, c, d]: string[], ink: string) {
  return scene(
    "",
    full(bg) +
      `<circle cx='170' cy='170' r='270' fill='${a}'/>` +
      `<path d='M0 330A300 300 0 0 1 0 930Z' fill='${d}'/>` +
      `<path d='M1600 0V320A320 320 0 0 1 1280 0Z' fill='${c}'/>` +
      `<path d='M900 1000A290 290 0 0 1 1480 1000Z' fill='${b}'/>` +
      `<circle cx='1190' cy='820' r='120' fill='none' stroke='${ink}' stroke-width='6'/>` +
      `<rect x='1430' y='420' width='26' height='330' fill='${ink}'/>` +
      `<path d='M260 1000L430 760L600 1000Z' fill='${a}'/>` +
      `<circle cx='470' cy='150' r='46' fill='${ink}'/>` +
      `<path d='M150 760H330M150 784H330M150 808H330' stroke='${ink}' stroke-width='6'/>` +
      `<path d='M1500 900A100 100 0 0 1 1600 800V900Z' fill='${d}'/>`,
    bg,
  );
}

// ---------- Memphis (full-screen composition) ----------

function memphisScene() {
  const r = rng(615);
  const pal = ["#ff8fab", "#ffc857", "#5ec2d6", "#7a6ff0", "#4fbf8f"];
  const ink = "#24212b";
  let out = "";
  const spots: Pt[] = [];
  let tries = 0;
  while (spots.length < 30 && tries++ < 500) {
    const p: Pt = [r() * W, r() * H];
    if (ell(p[0], p[1]) < 0.78) continue;
    if (spots.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 120)) continue;
    spots.push(p);
  }
  spots.forEach(([x, y], k) => {
    const c = pal[k % pal.length];
    const a = Math.round(r() * 360);
    const tr = `transform='translate(${i(x)} ${i(y)}) rotate(${a})'`;
    switch (k % 6) {
      case 0:
        out += `<path ${tr} d='M-60 0l20-16l20 16l20-16l20 16l20-16l20 16' fill='none' stroke='${ink}' stroke-width='7' stroke-linejoin='round' stroke-linecap='round'/>`;
        break;
      case 1:
        out += `<path ${tr} d='M-30 26L0-26L30 26Z' fill='${c}' stroke='${ink}' stroke-width='5' stroke-linejoin='round'/>`;
        break;
      case 2:
        out += `<circle cx='${i(x)}' cy='${i(y)}' r='${i(22 + r() * 30)}' fill='${c}'/>`;
        break;
      case 3:
        out += `<rect ${tr} x='-8' y='-26' width='16' height='52' rx='3' fill='${c}'/>`;
        break;
      case 4:
        out += `<path ${tr} d='M-40 0A40 40 0 0 1 40 0Z' fill='${c}'/><path ${tr} d='M-40 12H40' stroke='${ink}' stroke-width='5'/>`;
        break;
      default:
        out += `<path ${tr} d='M-50 0q12.5-24 25 0t25 0t25 0t25 0' fill='none' stroke='${c}' stroke-width='9' stroke-linecap='round'/>`;
    }
  });
  const dots = `<pattern id='d' width='22' height='22' patternUnits='userSpaceOnUse'><circle cx='11' cy='11' r='3.2' fill='${ink}'/></pattern>`;
  return scene(
    dots,
    full("#fdf6ec") + `<circle cx='-40' cy='1040' r='300' fill='#ffd9cf'/><circle cx='1650' cy='-60' r='280' fill='#d8f0f3'/><rect x='1180' y='740' width='230' height='160' fill='url(#d)' opacity='.8'/><rect x='120' y='70' width='200' height='140' fill='url(#d)' opacity='.8'/>` + out,
    "#fdf6ec",
  );
}

// ---------- Op art ----------

/** Two families of concentric rings from opposite corners: moire where they cross, plain in the middle. */
const opRings = (bg: string, a: string, b: string) =>
  `radial-gradient(ellipse 36% 34% at 50% 50%, ${bg} 30%, ${bg}00 100%), repeating-radial-gradient(circle at 0% 100%, ${a} 0 2.5px, ${a}00 3px 18px), repeating-radial-gradient(circle at 100% 0%, ${b} 0 2.5px, ${b}00 3px 18px), ${bg}`;

/** Thick horizontal stripes warped by sine waves that grow toward the top and bottom. */
function opWarp() {
  let d = "";
  const L = 320;
  for (let y = -20; y <= H + 20; y += 28) {
    const k = Math.abs(y - 500) / 520;
    const A = 6 + 70 * k ** 1.6;
    const x0 = -L - L * 0.5 * (1 + Math.sin(y / 130));
    d += `M${i(x0)} ${y}q${L / 4} ${i(-2 * A)} ${L / 2} 0` + `t${L / 2} 0`.repeat(13);
  }
  const fade = `<linearGradient id='f' x1='0' y1='0' x2='0' y2='${H}' gradientUnits='userSpaceOnUse'><stop offset='0' stop-color='#e9c46a'/><stop offset='.36' stop-color='#e9c46a' stop-opacity='.16'/><stop offset='.64' stop-color='#e9c46a' stop-opacity='.16'/><stop offset='1' stop-color='#e9c46a'/></linearGradient>`;
  return scene(fade, full("#171a26") + `<path d='${d}' fill='none' stroke='url(#f)' stroke-width='12'/>`, "#171a26");
}

/** Checkerboard bulged by two soft lenses near the corners. */
function opBulge() {
  const lens: [number, number, number, number][] = [
    [1260, 790, 560, 0.7],
    [260, 180, 420, 0.6],
  ];
  const warp = (x: number, y: number): Pt => {
    for (const [cx, cy, R, k] of lens) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < R) {
        const m = 1 + k * (1 - d / R) ** 2;
        x = cx + (x - cx) * m;
        y = cy + (y - cy) * m;
      }
    }
    return [x, y];
  };
  const S = 100;
  let d = "";
  for (let y = -S; y < H + S; y += S)
    for (let x = -S; x < W + S; x += S) {
      if (((x + y) / S) % 2) continue;
      const inLens = lens.some(([cx, cy, R]) => Math.hypot(x + S / 2 - cx, y + S / 2 - cy) < R + S);
      const c: Pt[] = inLens
        ? [[x, y], [x + S / 2, y], [x + S, y], [x + S, y + S / 2], [x + S, y + S], [x + S / 2, y + S], [x, y + S], [x, y + S / 2]]
        : [[x, y], [x + S, y], [x + S, y + S], [x, y + S]];
      d += poly(c.map(([a, b]) => warp(a, b)));
    }
  return scene("", full("#f3efe8") + `<path d='${d}' fill='#e3dccf'/>`, "#f3efe8");
}

// ---------- Contours ----------

function contours(seed: number, bg: string, c: string, peaks: [number, number, number][]) {
  const r = rng(seed);
  let thin = "";
  let bold = "";
  for (const [cx, cy, n] of peaks) {
    const ph = [r() * 6.3, r() * 6.3, r() * 6.3];
    for (let j = 1; j <= n; j++) {
      const rad = 18 + j * 34 + r() * 6;
      const g = Math.min(1, j / 4);
      const pts: Pt[] = [];
      for (let k = 0; k < 12; k++) {
        const t = (k / 12) * Math.PI * 2;
        const rr = rad * (1 + g * (0.16 * Math.sin(2 * t + ph[0]) + 0.08 * Math.sin(3 * t + ph[1] + j * 0.12) + 0.04 * Math.sin(5 * t + ph[2])));
        pts.push([cx + Math.cos(t) * rr * 1.15, cy + Math.sin(t) * rr]);
      }
      if (j % 5 === 0) bold += loop(pts);
      else thin += loop(pts);
    }
  }
  return scene("", full(bg) + `<g fill='none' stroke='${c}'><path d='${thin}' stroke-width='1.4' stroke-opacity='.7'/><path d='${bold}' stroke-width='2.6'/></g>`, bg);
}

// ---------- Wave lines ----------

/** A bundle of parallel flowing lines (one curve reused with y offsets), coloured across a ramp. */
function flowLines() {
  const curve = (seed: number, y0: number, amp: number) => {
    const r = rng(seed);
    const p1 = r() * 6;
    const p2 = r() * 6;
    const pts: Pt[] = [];
    for (let x = -150; x <= W + 150; x += 110) pts.push([x, y0 + amp * Math.sin(x / 260 + p1) + amp * 0.5 * Math.sin(x / 140 + p2)]);
    let d = `M${pt(pts[0])}`;
    for (let k = 1; k < pts.length - 1; k++) d += `Q${pt(pts[k])} ${i((pts[k][0] + pts[k + 1][0]) / 2)} ${i((pts[k][1] + pts[k + 1][1]) / 2)}`;
    return d;
  };
  const bundle = (id: string, n: number, gap: number, a: string, b: string) => {
    let s = "";
    for (let k = 0; k < n; k++) s += `<use href='#${id}' y='${k * gap}' stroke='${mix(a, b, k / (n - 1))}'/>`;
    return s;
  };
  return scene(
    `<path id='a' d='${curve(5, 40, 70)}'/><path id='b' d='${curve(12, 700, 80)}'/>`,
    full("#f6f3ee") + `<g fill='none' stroke-width='2.4'>${bundle("a", 16, 12, "#e07a5f", "#f2cc8f")}${bundle("b", 22, 12, "#81b29a", "#3d5a80")}</g>`,
    "#f6f3ee",
  );
}

/** Stacked filled sine bands rising from the bottom. */
function sineBands() {
  const pal = ["#3a2f6b", "#55367a", "#7a3f82", "#a24a7f", "#c85d74", "#e57f6a", "#f4a76a"];
  let out = "";
  pal.forEach((c, k) => {
    const y = 600 + k * 52;
    const L = 520 - k * 30;
    const A = 26 + k * 3;
    const x0 = -L + ((k * 137) % L);
    out += `<path d='M${i(x0 - L)} ${y}q${f1(L / 4)} ${-2 * A} ${f1(L / 2)} 0${`t${f1(L / 2)} 0`.repeat(Math.ceil((W + 2 * L) / (L / 2)))}V${H}H${i(x0 - L)}Z' fill='${c}'/>`;
  });
  return scene(vgrad("s", [[0, "#120f2a"], [1, "#2a1f55"]]), full("url(#s)") + out, "#f4a76a");
}
const f1 = (v: number) => String(Math.round(v * 10) / 10);

// ---------- Grids ----------

function synthwave() {
  const hz = 680;
  let v = "";
  for (let k = -22; k <= 22; k++) v += `M${800 + k * 18} ${hz}L${800 + k * 170} ${H}`;
  let h = "";
  for (let k = 0, y = 6; hz + y < H; k++, y *= 1.42) h += `M0 ${i(hz + y)}H${W}`;
  let slits = "";
  for (let k = 0; k < 6; k++) slits += `<rect x='1180' y='${610 + k * 13}' width='380' height='${2 + k * 1.2}' fill='#1a0a33'/>`;
  return scene(
    vgrad("s", [[0, "#07061a"], [0.55, "#1a0a33"], [1, "#3a0f4f"]]) + vgrad("u", [[0, "#ffd36e"], [1, "#ff4f9a"]]) + vgrad("g", [[0, "#ff3fa4"], [1, "#ff3fa400"]]),
    full("url(#s)") +
      `<path d='M80 110h0M260 60h0M420 210h0M610 90h0M1000 150h0M1460 80h0M1530 300h0M140 380h0M330 300h0M1380 420h0M760 40h0' stroke='#fff' stroke-opacity='.7' stroke-width='3' stroke-linecap='round'/>` +
      `<circle cx='1330' cy='${hz}' r='130' fill='url(#u)'/>${slits}` +
      `<rect y='${hz}' width='${W}' height='${H - hz}' fill='#12061f'/><rect y='${hz - 2}' width='${W}' height='60' fill='url(#g)' opacity='.35'/>` +
      `<path d='${v}${h}' stroke='#ff3fa4' stroke-opacity='.75' stroke-width='2'/>`,
    "#12061f",
  );
}

function blueprint() {
  const hz = 560;
  const L: Pt = [-900, hz];
  const R: Pt = [2500, hz];
  let d = "";
  for (let k = 0; k <= 26; k++) {
    const x = -600 + k * 130;
    d += `M${pt(L)}L${i(x)} ${H}M${pt(R)}L${i(W - x)} ${H}`;
  }
  return scene(
    `<pattern id='p' width='40' height='40' patternUnits='userSpaceOnUse'><path d='M40 0H0V40' fill='none' stroke='#fff' stroke-opacity='.08'/></pattern>` +
      vgrad("m", [[0, "#1a4b8c"], [1, "#1a4b8c00"]]) +
      `<clipPath id='c'><rect y='${hz}' width='${W}' height='${H - hz}'/></clipPath>`,
    full("#1a4b8c") + full("url(#p)") +
      `<g clip-path='url(#c)'><path d='${d}' stroke='#d7e8ff' stroke-opacity='.4' stroke-width='1.4'/><rect y='${hz}' width='${W}' height='160' fill='url(#m)'/></g>` +
      `<path d='M0 ${hz}H${W}' stroke='#d7e8ff' stroke-opacity='.35' stroke-width='1.4' stroke-dasharray='14 8'/>`,
    "#1a4b8c",
  );
}

/** Rows of dots on a floor and a ceiling, shrinking and fading toward the horizon. */
function dotDepth() {
  let out = "";
  for (let z = 1; z <= 9; z += 0.6) {
    const sp = 150 / z;
    const sw = 13 / z;
    const o = Math.min(0.9, 1.3 / z);
    const x0 = 800 - sp * Math.ceil(900 / sp);
    for (const y of [500 + 430 / z, 500 - 430 / z])
      out += `<path d='M${f1(x0)} ${i(y)}H1700' stroke-dasharray='0 ${f1(sp)}' stroke-width='${f1(sw)}' stroke-opacity='${f1(o)}'/>`;
  }
  return scene("", full("#f2f4f7") + `<g stroke='#4f5f7a' stroke-linecap='round'>${out}</g>`, "#f2f4f7");
}

// ---------- Others ----------

const sunburst = () =>
  scene(
    vgrad("v", [[0, "#fdf1e2"], [0.55, "#fdf1e200"]]),
    `<g fill='#f3d3b0'>${Array.from({ length: 18 }, (_, k) => {
      const a = (Math.PI * (k + 0.25)) / 18;
      const b = (Math.PI * (k + 0.75)) / 18;
      return `<path d='M800 1000L${i(800 - 2000 * Math.cos(a))} ${i(1000 - 2000 * Math.sin(a))}L${i(800 - 2000 * Math.cos(b))} ${i(1000 - 2000 * Math.sin(b))}Z'/>`;
    }).join("")}</g><rect width='${W}' height='${H}' fill='url(#v)'/><circle cx='800' cy='1000' r='190' fill='#f0a868'/><circle cx='800' cy='1000' r='130' fill='#e8875a'/>`,
    "#fbe6cd",
  );

/** Corner stacks of paper discs, each with a soft fake shadow. */
function paperCircles(bg: string, ramp: [string, string], shadow: string) {
  let out = full(bg);
  for (const [cx, cy] of [
    [0, 1000],
    [1600, 0],
  ] as Pt[]) {
    for (let k = 0; k < 6; k++) {
      const rr = 760 - k * 120;
      out += `<circle cx='${cx}' cy='${cy}' r='${rr + 14}' fill='${shadow}' fill-opacity='.07'/><circle cx='${cx}' cy='${cy}' r='${rr + 6}' fill='${shadow}' fill-opacity='.08'/><circle cx='${cx}' cy='${cy}' r='${rr}' fill='${mix(ramp[0], ramp[1], k / 5)}'/>`;
    }
  }
  return scene("", out, bg);
}

/** Rainbow arches (thick concentric half rings) rising from the bottom edge. */
function arches(bg: string, pal: string[]) {
  let out = full(bg);
  for (const [cx, R, n, w] of [
    [270, 430, 5, 58],
    [1340, 330, 4, 52],
    [1520, 120, 2, 34],
  ] as [number, number, number, number][]) {
    for (let k = 0; k < n; k++) out += `<circle cx='${cx}' cy='${H}' r='${R - k * w - w / 2}' fill='none' stroke='${pal[k % pal.length]}' stroke-width='${w - 8}'/>`;
  }
  out += `<circle cx='1260' cy='170' r='56' fill='${pal[0]}'/><circle cx='330' cy='150' r='22' fill='${pal[2]}'/>`;
  return scene("", out, bg);
}

function swiss() {
  let grid = "";
  for (let x = 100; x < W; x += 100) grid += `M${x} 0V${H}`;
  return scene(
    "",
    full("#f1efe9") + `<path d='${grid}' stroke='#d9d5cb' stroke-width='1'/>` +
      `<rect width='400' height='260' fill='#d8432f'/><rect x='400' width='100' height='100' fill='#1b1b1b'/>` +
      `<circle cx='1400' cy='200' r='150' fill='#1b1b1b'/><circle cx='1400' cy='200' r='60' fill='#f1efe9'/>` +
      `<rect y='820' width='${W}' height='6' fill='#1b1b1b'/><rect x='1200' y='826' width='400' height='174' fill='#d8432f'/>` +
      `<rect x='100' y='880' width='300' height='40' fill='#bdb7aa'/><rect x='1500' y='400' width='100' height='300' fill='#bdb7aa'/>` +
      `<rect x='0' y='600' width='100' height='100' fill='#1b1b1b'/>`,
    "#f1efe9",
  );
}

/** Shaded spheres (radial gradients with an offset highlight) floating near the edges, with soft floor shadows. */
function spheres(bg: [string, string], balls: [number, number, number, string, string, string][], shadow: string) {
  let defs = vgrad("s", [[0, bg[0]], [1, bg[1]]]) + `<radialGradient id='z'><stop offset='0' stop-color='${shadow}' stop-opacity='.35'/><stop offset='1' stop-color='${shadow}' stop-opacity='0'/></radialGradient>`;
  let body = full("url(#s)");
  balls.forEach(([x, y, rr, a, b, c], k) => {
    defs += `<radialGradient id='b${k}' cx='.36' cy='.32' r='.75'><stop offset='0' stop-color='${a}'/><stop offset='.55' stop-color='${b}'/><stop offset='1' stop-color='${c}'/></radialGradient>`;
    body += `<ellipse cx='${x + rr * 0.25}' cy='${y + rr * 1.08}' rx='${i(rr * 1.05)}' ry='${i(rr * 0.22)}' fill='url(#z)'/><circle cx='${x}' cy='${y}' r='${rr}' fill='url(#b${k})'/>`;
  });
  return scene(defs, body, bg[1]);
}

/** Folded paper ribbons: zigzag bands whose segments alternate lit and shaded. */
function ribbons() {
  const band = (pts: Pt[], w: number, a: string, b: string) => {
    let lit = "";
    let sh = "";
    for (let k = 0; k < pts.length - 1; k++) {
      const [p, q] = [pts[k], pts[k + 1]];
      const d = poly([p, q, [q[0], q[1] + w], [p[0], p[1] + w]]);
      if (k % 2) sh += d;
      else lit += d;
    }
    return `<path d='${lit}' fill='${a}'/><path d='${sh}' fill='${b}'/>`;
  };
  return scene(
    vgrad("s", [[0, "#151a2e"], [1, "#0e1222"]]),
    full("url(#s)") +
      band([[-60, 760], [180, 900], [380, 700], [620, 880], [860, 760], [1080, 940], [1300, 800], [1500, 930], [1700, 820]], 70, "#f28b74", "#b9574d") +
      band([[-80, 60], [140, 200], [330, 40], [520, 170], [700, 30]], 56, "#f2c46d", "#b98a3c") +
      band([[1100, -20], [1260, 120], [1420, 20], [1560, 170], [1720, 90]], 50, "#6cc3b5", "#3b8579"),
    "#0e1222",
  );
}

/** Concentric twisted hexagons: a tunnel that darkens toward the middle. */
function hexTunnel() {
  let out = full("#0b0f1e");
  for (let k = 0; k < 16; k++) {
    const rr = 1250 * 0.84 ** k;
    const a = k * 5;
    const pts: Pt[] = Array.from({ length: 6 }, (_, j) => rot([800 + rr * Math.cos((j * Math.PI) / 3), 500 + rr * Math.sin((j * Math.PI) / 3)], [800, 500], a));
    out += `<path d='${poly(pts)}' fill='${mix("#2c3e78", "#0b0f1e", k / 15)}' stroke='#8fb0ff' stroke-opacity='${f1(Math.max(0.04, 0.45 - k * 0.04))}' stroke-width='2'/>`;
  }
  return scene("", out, "#0b0f1e");
}

/** Tangram: one assembled square and one exploded set. */
function tangram() {
  const pieces: [Pt[], string][] = [
    [[[0, 0], [1, 0], [0.5, 0.5]], "#e76f51"],
    [[[0, 0], [0.5, 0.5], [0, 1]], "#f2b45a"],
    [[[1, 0.5], [1, 1], [0.5, 1]], "#2a9d8f"],
    [[[0.5, 0.5], [0.75, 0.25], [0.75, 0.75]], "#e9c46a"],
    [[[0, 1], [0.25, 0.75], [0.5, 1]], "#8ab17d"],
    [[[0.5, 0.5], [0.75, 0.75], [0.5, 1], [0.25, 0.75]], "#f4a261"],
    [[[1, 0], [1, 0.5], [0.75, 0.75], [0.75, 0.25]], "#e5dccb"],
  ];
  const set = (ox: number, oy: number, s: number, deg: number, spread: number) =>
    pieces
      .map(([ps, c]) => {
        const cx = ps.reduce((a, p) => a + p[0], 0) / ps.length - 0.5;
        const cy = ps.reduce((a, p) => a + p[1], 0) / ps.length - 0.5;
        return `<path d='${poly(ps.map(([x, y]) => rot([ox + (x - 0.5 + cx * spread) * s, oy + (y - 0.5 + cy * spread) * s], [ox, oy], deg)))}' fill='${c}'/>`;
      })
      .join("");
  return scene("", full("#10292e") + set(230, 800, 380, 12, 0.06) + set(1370, 210, 330, -20, 0.55) + set(1450, 870, 120, 30, 0.1), "#10292e");
}

/** [id, dark, css or maker, tags] */
export const GEOMETRIC: Entry[] = [
  ["geo-iso-stairs", 0, isoStairs, "isometric stairs terraces blocks 3d architecture calm"],
  ["geo-iso-city", 1, isoCity, "isometric city towers blocks 3d night urban"],
  ["geo-iso-pyramids", 0, isoPyramids, "isometric pyramids desert 3d sand warm"],
  ["geo-iso-cubes", 0, () => isoCubes("#f1ece4", ["#faf6f0", "#e1d7c9", "#cdbfab"], "#e6dfd4"), "isometric cubes grid 3d blocks neutral"],
  ["geo-iso-cubes-night", 1, () => isoCubes("#151b2e", ["#3d4d7a", "#26315a", "#1b2342"], "#10152a"), "isometric cubes grid 3d blocks night"],
  ["geo-lowpoly-peaks", 1, lowPeaksNight, "low poly mountains moon night facets 3d"],
  ["geo-lowpoly-dawn", 0, lowDawn, "low poly mountains dawn sunrise pastel facets 3d"],
  ["geo-crystal", 1, crystal, "low poly crystal facets triangles mesh deep"],
  ["geo-bauhaus", 0, () => bauhaus("#f2ebdd", ["#e3a72f", "#c8553d", "#24406b", "#3b7d74"], "#1f1f1f"), "bauhaus circles modernist shapes retro bold"],
  ["geo-bauhaus-night", 1, () => bauhaus("#1c1f2a", ["#d9a441", "#c4553f", "#5f80ad", "#3f8a80"], "#e9e2d0"), "bauhaus circles modernist shapes retro night"],
  ["geo-memphis-scene", 0, memphisScene, "memphis 80s squiggles confetti shapes playful fun"],
  ["geo-op-rings", 0, () => opRings("#f4f1ea", "#7f97b3", "#d98a76"), "op art rings moire concentric circles optical"],
  ["geo-op-warp", 1, opWarp, "op art stripes warp waves optical retro"],
  ["geo-op-bulge", 0, opBulge, "op art checker bulge sphere optical illusion"],
  ["geo-contours", 0, () => contours(31, "#f3f5f1", "#8ea596", [[160, 860, 10], [1440, 160, 9], [1400, 900, 5], [200, 110, 4]]), "topographic contour map lines terrain hiking"],
  ["geo-contours-night", 1, () => contours(57, "#0e1a24", "#3f8f9a", [[1450, 830, 10], [150, 150, 9], [120, 920, 4], [1490, 110, 4]]), "topographic contour map lines terrain night"],
  ["geo-flow-lines", 0, flowLines, "line art flowing lines waves parallel calm"],
  ["geo-sine-bands", 1, sineBands, "sine waves bands layered sunset retro"],
  ["geo-synthwave", 1, synthwave, "synthwave retrowave grid horizon sun 80s neon"],
  ["geo-blueprint-grid", 1, blueprint, "blueprint perspective grid technical drawing"],
  ["geo-dot-depth", 0, dotDepth, "dots grid perspective depth minimal tunnel"],
  ["geo-sunburst", 0, sunburst, "sunburst rays retro sun warm"],
  ["geo-paper-circles", 0, () => paperCircles("#f8eadf", ["#f0cdb4", "#b5603f"], "#5a2a14"), "paper cut circles layered shadow craft warm"],
  ["geo-paper-night", 1, () => paperCircles("#0f1528", ["#1c2747", "#5b78b8"], "#000000"), "paper cut circles layered shadow night"],
  ["geo-arches", 0, () => arches("#f5ece0", ["#c96f4a", "#e3a368", "#7f9c8a", "#ead3b2"]), "arches rainbow boho mid century warm"],
  ["geo-arches-night", 1, () => arches("#1d1a24", ["#c46a4b", "#d9a05b", "#5f8a7c", "#8a6f9e"]), "arches rainbow boho mid century night"],
  ["geo-swiss", 0, swiss, "swiss grid international style blocks minimal"],
  [
    "geo-spheres",
    1,
    () =>
      spheres(["#0d1020", "#1d2142"], [
        [230, 790, 200, "#ffd1a8", "#f0776c", "#5b1f45"],
        [1390, 230, 150, "#c8e7ff", "#5b8def", "#1e2a6b"],
        [1260, 860, 80, "#fff0b3", "#f2b84b", "#7a4a12"],
        [430, 170, 54, "#d9fff0", "#55c2a0", "#164f45"],
        [1520, 600, 36, "#ffd6f0", "#d46fb0", "#5a1f4a"],
      ], "#000000"),
    "spheres 3d balls gradient orbs night",
  ],
  [
    "geo-spheres-pastel",
    0,
    () =>
      spheres(["#f4f1f8", "#e8e4f1"], [
        [1330, 760, 210, "#ffffff", "#f7c6c7", "#c98a9a"],
        [260, 230, 150, "#ffffff", "#c4dcf5", "#7f9cc4"],
        [380, 860, 80, "#ffffff", "#c9ecd9", "#82b79c"],
        [1200, 170, 54, "#ffffff", "#fde3b0", "#d6a65d"],
        [90, 600, 36, "#ffffff", "#ddd0f5", "#9d89c9"],
      ], "#6a5f88"),
    "spheres 3d balls gradient orbs pastel soft",
  ],
  ["geo-ribbons", 1, ribbons, "folded ribbons paper zigzag 3d bands"],
  ["geo-hex-tunnel", 1, hexTunnel, "hexagon tunnel depth twisted optical 3d"],
  ["geo-tangram", 1, tangram, "tangram puzzle shapes triangles playful"],
];

/** English display names (merged into en.json ui.wallpapers). */
export const GEOMETRIC_NAMES: Record<string, string> = {
  "geo-iso-stairs": "Iso terraces",
  "geo-iso-city": "Iso night city",
  "geo-iso-pyramids": "Pyramid field",
  "geo-iso-cubes": "Cube field",
  "geo-iso-cubes-night": "Cube field night",
  "geo-lowpoly-peaks": "Low poly peaks",
  "geo-lowpoly-dawn": "Low poly dawn",
  "geo-crystal": "Crystal facets",
  "geo-bauhaus": "Bauhaus",
  "geo-bauhaus-night": "Bauhaus night",
  "geo-memphis-scene": "Memphis party",
  "geo-op-rings": "Moire rings",
  "geo-op-warp": "Warped stripes",
  "geo-op-bulge": "Checker bulge",
  "geo-contours": "Contour map",
  "geo-contours-night": "Contour map night",
  "geo-flow-lines": "Flowing lines",
  "geo-sine-bands": "Sine bands",
  "geo-synthwave": "Synthwave grid",
  "geo-blueprint-grid": "Blueprint floor",
  "geo-dot-depth": "Dot depth",
  "geo-sunburst": "Sunburst",
  "geo-paper-circles": "Paper circles",
  "geo-paper-night": "Paper circles night",
  "geo-arches": "Stacked arches",
  "geo-arches-night": "Stacked arches night",
  "geo-swiss": "Swiss grid",
  "geo-spheres": "Floating spheres",
  "geo-spheres-pastel": "Pastel spheres",
  "geo-ribbons": "Folded ribbons",
  "geo-hex-tunnel": "Hex tunnel",
  "geo-tangram": "Tangram",
};
