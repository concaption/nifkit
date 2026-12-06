// Festive wallpapers: seasonal and holiday scenes (Ramadan, Eid, Diwali, Holi, Christmas, Lunar New Year, Nowruz,
// Hanukkah, the four seasons, New Year). Flat illustration, no people, no text, no scripture. The drama sits at the
// edges, top or bottom so the clock in the middle stays readable. Another module picks these ids by date.
import { glow, i, rng, scene, smooth, tile, vgrad, wrap } from "./svg";
import type { Entry } from "./types";

const W = 1600;
const H = 1000;
const TAU = Math.PI * 2;
const s2 = (v: number) => String(Math.round(v * 100) / 100);
const rect = (c: string) => `<rect width='${W}' height='${H}' fill='${c}'/>`;
const P = (d: string, c: string, x = "") => `<path d='${d}' fill='${c}'${x}/>`;

/** `<use>` of a def at (x, y), rotated a degrees and scaled s, with an optional fill. */
const use = (id: string, x: number, y: number, s = 1, a = 0, c?: string) =>
  `<use href='#${id}' transform='translate(${i(x)} ${i(y)})${a ? ` rotate(${i(a)})` : ""}${s !== 1 ? ` scale(${s2(s)})` : ""}'${c ? ` fill='${c}'` : ""}/>`;

/** A random point outside the calm centre ellipse (where the clock and search sit). */
function away(r: () => number, rx = 470, ry = 290, cy = 480): [number, number] {
  for (;;) {
    const x = r() * W;
    const y = r() * H;
    const dx = (x - 800) / rx;
    const dy = (y - cy) / ry;
    if (dx * dx + dy * dy > 1) return [x, y];
  }
}

/** Stars as zero-length round-capped strokes in three sizes. */
function stars(r: () => number, n: number, maxY: number, c = "#fff"): string {
  let out = "";
  for (const [w, o, share] of [
    [1.6, 0.45, 0.6],
    [2.4, 0.7, 0.3],
    [3.4, 0.9, 0.1],
  ] as const) {
    let d = "";
    for (let k = 0; k < n * share; k++) d += `M${i(r() * W)} ${i(r() * r() * maxY)}h0`;
    out += `<path d='${d}' stroke='${c}' stroke-opacity='${o}' stroke-width='${w}' stroke-linecap='round'/>`;
  }
  return out;
}

/** A crescent opening to the right. */
const crescent = (cx: number, cy: number, R: number, k = 1.25) =>
  `M${i(cx)} ${i(cy - R)}A${i(R)} ${i(R)} 0 1 0 ${i(cx)} ${i(cy + R)}A${i(R * k)} ${i(R * k)} 0 0 1 ${i(cx)} ${i(cy - R)}Z`;

/** An n-point star polygon. */
function star(n: number, R: number, r: number, cx = 0, cy = 0): string {
  let d = "";
  for (let k = 0; k < n * 2; k++) {
    const a = (k / (n * 2)) * TAU - Math.PI / 2;
    const rr = k % 2 ? r : R;
    d += `${k ? "L" : "M"}${s2(cx + Math.cos(a) * rr)} ${s2(cy + Math.sin(a) * rr)}`;
  }
  return d + "Z";
}

/** A closed smooth loop through points. */
function loop(pts: [number, number][]): string {
  const mid = (a: [number, number], b: [number, number]) => `${i((a[0] + b[0]) / 2)} ${i((a[1] + b[1]) / 2)}`;
  let d = `M${mid(pts[pts.length - 1], pts[0])}`;
  for (let k = 0; k < pts.length; k++) d += `Q${i(pts[k][0])} ${i(pts[k][1])} ${mid(pts[k], pts[(k + 1) % pts.length])}`;
  return d + "Z";
}

/** An irregular soft blob (paint splash when `spike` is set). */
function blob(r: () => number, cx: number, cy: number, rad: number, n = 12, spike = 0): string {
  const pts: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU + r() * 0.25;
    const rr = rad * (0.82 + r() * 0.3) * (spike && r() < spike ? 1.45 + r() * 0.4 : 1);
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return loop(pts);
}

/** A soft hill line across the width, closed to the bottom. */
function hill(r: () => number, y: number, amp: number, step = 200): string {
  const pts: [number, number][] = [];
  const ph = r() * TAU;
  for (let x = -100; x <= W + 100; x += step) pts.push([x, y + Math.sin(x / 260 + ph) * amp + (r() - 0.5) * amp * 0.6]);
  return `${smooth(pts)}L${W + 100} ${H}L-100 ${H}Z`;
}

/** A tiered pine at (x, y) (base centre), height h. */
function pine(x: number, y: number, h: number): string {
  const w = h * 0.5;
  const X = (v: number) => i(x + v * w);
  const Y = (v: number) => i(y - v * h);
  return `M${X(0)} ${Y(1)}L${X(0.3)} ${Y(0.62)}H${X(0.18)}L${X(0.42)} ${Y(0.3)}H${X(0.28)}L${X(0.5)} ${i(y)}H${X(-0.5)}L${X(-0.28)} ${Y(0.3)}H${X(-0.42)}L${X(-0.18)} ${Y(0.62)}H${X(-0.3)}Z`;
}

/** A row of pines along a hill line. */
function pineRow(r: () => number, base: number, size: number, gap = 0.5, skipMid = false): string {
  let d = "";
  for (let x = -30; x < W + 30; x += size * (gap + r() * 0.35)) {
    if (skipMid && x > 560 && x < 1040 && r() < 0.8) continue;
    const h = size * (0.75 + r() * 0.6);
    d += pine(x, base + 12 + (r() - 0.5) * 24, h);
  }
  return d;
}

/** True when (x, y) is inside the calm centre ellipse. */
const calm = (x: number, y: number, rx = 430, ry = 270) => ((x - 800) / rx) ** 2 + ((y - 480) / ry) ** 2 < 1;

/** A blossom branch (recursive): path data per depth level (one stroke width each) and flower spots. */
function branch(r: () => number, x: number, y: number, a: number, len: number, d: number, segs: string[], spots: [number, number][]): void {
  const x2 = x + Math.cos(a) * len;
  const y2 = y + Math.sin(a) * len;
  if (calm(x2, y2)) return;
  const bend = (r() - 0.5) * len * 0.35;
  const mx = (x + x2) / 2 - Math.sin(a) * bend;
  const my = (y + y2) / 2 + Math.cos(a) * bend;
  segs[d] = (segs[d] ?? "") + `M${i(x)} ${i(y)}Q${i(mx)} ${i(my)} ${i(x2)} ${i(y2)}`;
  if (d < 3) spots.push([mx, my]);
  if (d <= 0) {
    spots.push([x2, y2]);
    return;
  }
  branch(r, x2, y2, a + (r() - 0.5) * 0.5, len * 0.78, d - 1, segs, spots);
  if (r() < 0.8) branch(r, x2, y2, a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.4), len * 0.62, d - 1, segs, spots);
}

/** A five-petal flower def (petal colour from the `<use>` fill), with a centre. */
const flower = (id: string, centre: string, pr = 9) => {
  let p = "";
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU - Math.PI / 2;
    p += `<circle cx='${s2(Math.cos(a) * pr)}' cy='${s2(Math.sin(a) * pr)}' r='${s2(pr * 0.82)}'/>`;
  }
  return `<g id='${id}'>${p}<circle r='${s2(pr * 0.42)}' fill='${centre}'/></g>`;
};

/** A blossom branch scene layer: branches from (x, y) toward angle a, flowers in the given colours. */
function blossom(seed: number, x: number, y: number, a: number, len: number, wood: string, petals: string[], fid: string, extra = 2): string {
  const r = rng(seed);
  const segs: string[] = [];
  const spots: [number, number][] = [];
  branch(r, x, y, a, len, 4, segs, spots);
  for (let k = 0; k < extra; k++) branch(r, x, y, a + (k ? 0.5 : -0.45), len * 0.7, 3, segs, spots);
  const fl = petals.map(() => "");
  for (const [fx, fy] of spots) {
    if (r() < 0.2) continue;
    const k = Math.floor(r() * petals.length);
    const x2 = fx + (r() - 0.5) * 20;
    const y2 = fy + (r() - 0.5) * 20;
    fl[k] += r() < 0.25 ? `<circle cx='${i(x2)}' cy='${i(y2)}' r='${i(4 + r() * 3)}'/>` : use(fid, x2, y2, Math.round(10 + r() * 9) / 10);
  }
  const wood_ = segs.map((d, k) => (d ? `<path d='${d}' stroke-width='${s2(4 + 18 * 0.62 ** (4 - k))}'/>` : "")).join("");
  return `<g fill='none' stroke='${wood}' stroke-linecap='round'>${wood_}</g>` + fl.map((g, k) => `<g fill='${petals[k]}'>${g}</g>`).join("");
}

// Ramadan and Eid.

/** A hanging lantern (fanous) def, origin at its ring, about 160 tall. */
const LANTERN = `<g id='L'><circle cy='-10' r='7' fill='none' stroke='#d9b25a' stroke-width='3'/><path d='M-20 30L-9 4h18L20 30Z' fill='#b8862f'/><path d='M-26 30h52l9 40-9 50h-52l-9-50Z' fill='#ffd57e'/><path d='M-26 30h52l9 40-9 50h-52l-9-50ZM-9 30v90M9 30v90M-35 70h70' fill='none' stroke='#8f6224' stroke-width='3'/><path d='M-26 120h52l-14 18h-24Z' fill='#b8862f'/><path d='M0 138v16' stroke='#b8862f' stroke-width='4' stroke-linecap='round'/></g>`;

/** Faint eight-point star lattice tile (Islamic-style geometry), stroke only. */
function starLattice(c: string, o: number, T = 96): string {
  const h = T / 2;
  const sq = (rot: number) => `<rect x='${-h * 0.42}' y='${-h * 0.42}' width='${h * 0.84}' height='${h * 0.84}' transform='rotate(${rot})'/>`;
  const body = `<g id='S' transform='translate(${h} ${h})'>${sq(0)}${sq(45)}</g><use href='#S' x='${-h}' y='${-h}'/><use href='#S' x='${h}' y='${-h}'/><use href='#S' x='${-h}' y='${h}'/><use href='#S' x='${h}' y='${h}'/>`;
  return `<g fill='none' stroke='${c}' stroke-opacity='${o}' stroke-width='1.5'>${body}<path d='M0 ${h}H${T}M${h} 0V${T}'/></g>`;
}

function ramadanLanterns() {
  const r = rng(1101);
  let body = "";
  for (const [x, len, s] of [
    [150, 210, 1],
    [300, 90, 0.8],
    [420, 300, 0.62],
    [1180, 260, 0.66],
    [1310, 120, 0.85],
    [1460, 250, 1.05],
  ] as const) {
    body += `<path d='M${x} 0V${len}' stroke='#d9b25a' stroke-opacity='.6' stroke-width='2'/><circle cx='${x}' cy='${i(len + 85 * s)}' r='${i(150 * s)}' fill='url(#g)'/>` + use("L", x, len + 10 * s, s);
  }
  return scene(
    LANTERN + glow("g", "#ffc861", 0.5),
    stars(r, 70, 700) + P(crescent(1000, 150, 46, 1.2), "#f5e3b3") + body,
    tile(96, 96, starLattice("#c9d6ff", 0.07), "linear-gradient(#0b1530, #172a56 70%, #213a6b), #0b1530"),
  );
}

function ramadanNight() {
  const r = rng(1202);
  // Skyline of domes and slim towers along the bottom.
  let d = `M0 ${H}V880`;
  let x = 0;
  const win: string[] = [];
  const fin: string[] = [];
  while (x < W) {
    const kind = r();
    const w = 60 + r() * 120;
    const base = 860 + r() * 30;
    if (kind < 0.45) {
      const rr = w / 2;
      d += `H${i(x)}V${i(base)}A${i(rr)} ${i(rr * 0.95)} 0 0 1 ${i(x + w)} ${i(base)}`;
      if (r() < 0.6) fin.push(`M${i(x + rr)} ${i(base - rr * 0.95)}v-18`);
    } else if (kind < 0.62) {
      const tw = 14 + r() * 6;
      const th = 110 + r() * 80;
      d += `H${i(x)}V${i(base - th)}l${i(tw / 2)}-${i(tw * 1.6)}l${i(tw / 2)} ${i(tw * 1.6)}V${i(base)}`;
      win.push(`M${i(x + tw / 2)} ${i(base - th + 30)}v6`);
    } else {
      d += `H${i(x)}V${i(base - 30 - r() * 40)}H${i(x + w)}V${i(base)}`;
      win.push(`M${i(x + w * 0.3)} ${i(base - 15)}h0M${i(x + w * 0.7)} ${i(base - 15)}h0`);
    }
    x += w;
  }
  d += `H${W}V${H}Z`;
  return scene(
    vgrad("s", [[0, "#060d22"], [0.6, "#122450"], [1, "#2a3f70"]]) + glow("g", "#f7e7b8", 0.32),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>${stars(r, 160, 760)}<circle cx='330' cy='220' r='230' fill='url(#g)'/>` +
      P(crescent(330, 220, 78), "#f7e7b8") +
      P(d, "#050b1c") +
      `<path d='${fin.join("")}' stroke='#050b1c' stroke-width='4'/>` +
      `<path d='${win.join("")}' stroke='#ffcf70' stroke-width='5' stroke-linecap='round'/>`,
    "#050b1c",
  );
}

function eidCrescent() {
  const r = rng(1303);
  let hang = "";
  for (const [x, len, s] of [
    [1060, 300, 0.7],
    [1150, 180, 1],
    [1420, 420, 0.8],
    [1530, 230, 0.6],
    [140, 160, 0.8],
    [250, 330, 0.6],
    [370, 120, 0.5],
  ] as const) hang += `<path d='M${x} 0V${len - 20 * s}' stroke='#c9963e' stroke-opacity='.55' stroke-width='1.5'/>` + use("T", x, len, s);
  let spark = "";
  for (let k = 0; k < 26; k++) {
    const [x, y] = away(r);
    spark += use("K", x, y, 0.4 + r() * 0.6);
  }
  // A band of pointed arches along the bottom.
  let arches = "";
  for (let x = -40; x < W + 80; x += 160) arches += `M${x} ${H}V860Q${x} 780 ${x + 70} 750Q${x + 140} 780 ${x + 140} 860V${H}`;
  return scene(
    vgrad("s", [[0, "#fff6e8"], [1, "#f6dcc0"]]) + `<path id='T' d='${star(5, 26, 11)}'/><path id='K' d='M0-12L3-3 12 0 3 3 0 12-3 3-12 0-3-3Z'/>`,
    `<rect width='${W}' height='${H}' fill='url(#s)'/>` +
      P(crescent(1290, 250, 130, 1.22), "#d9a441") +
      `<g fill='#d9a441'>${hang}</g><g fill='#e3b766' fill-opacity='.7'>${spark}</g>` +
      `<path d='${arches}' fill='none' stroke='#e2bf93' stroke-width='3'/>`,
    "#f6dcc0",
  );
}

function eidGeometric() {
  const T = 120;
  const h = T / 2;
  const s8 = (cx: number, cy: number, rr: number) => {
    const a = rr * 0.71;
    return `<rect x='${cx - a}' y='${cy - a}' width='${a * 2}' height='${a * 2}'/><rect x='${cx - a}' y='${cy - a}' width='${a * 2}' height='${a * 2}' transform='rotate(45 ${cx} ${cy})'/>`;
  };
  const body =
    `<g fill='#0e5a54'>${s8(h, h, 46)}</g><g fill='#1b3f78'>${s8(h, h, 26)}</g><circle cx='${h}' cy='${h}' r='8' fill='#d8a943'/>` +
    `<g fill='#5b2a6e'>${s8(0, 0, 22)}${s8(T, 0, 22)}${s8(0, T, 22)}${s8(T, T, 22)}</g>` +
    `<path d='M0 ${h}H${T}M${h} 0V${T}' stroke='#d8a943' stroke-opacity='.5' stroke-width='1.5'/>` +
    `<g fill='none' stroke='#d8a943' stroke-width='1.6'>${s8(h, h, 46)}${s8(0, 0, 22)}${s8(T, 0, 22)}${s8(0, T, 22)}${s8(T, T, 22)}</g>`;
  return (
    "radial-gradient(ellipse 50% 44% at 50% 48%, #0a2233f5, #0a2233e0 45%, #0a223300), " +
    tile(T, T, body, "#0a2233")
  );
}

// Diwali.

function diwaliDiyas() {
  const r = rng(1404);
  let diyas = "";
  let k = 0;
  for (let x = 60; x < W; x += 118 + r() * 20, k++) {
    const y = 880 + (k % 2) * 34;
    const s = 0.8 + r() * 0.35;
    diyas += `<circle cx='${i(x)}' cy='${i(y - 30 * s)}' r='${i(80 * s)}' fill='url(#g)'/>` + use("D", x, y, s);
  }
  // Marigold garlands swagging across the top.
  let g1 = "";
  let g2 = "";
  for (const [x0, x1, sag] of [
    [-40, 520, 120],
    [520, 1080, 70],
    [1080, 1640, 120],
  ] as const) {
    for (let t = 0; t <= 1.0001; t += 0.04) {
      const x = x0 + (x1 - x0) * t;
      const y = 20 + sag * 4 * t * (1 - t);
      const dot = `M${i(x)} ${i(y)}h0`;
      if (Math.round(t * 25) % 2) g1 += dot;
      else g2 += dot;
    }
  }
  return scene(
    vgrad("s", [[0, "#190a2c"], [0.65, "#36123d"], [1, "#4f1a35"]]) +
      glow("g", "#ffb648", 0.45) +
      `<g id='D'><path d='M-44-14Q0 40 44-14Z' fill='#b4532a'/><path d='M-44-14Q0 2 44-14' fill='none' stroke='#e07a3c' stroke-width='4'/><path d='M-30-10Q0 24 30-10' fill='none' stroke='#f2b04a' stroke-width='2.5' stroke-dasharray='2 7' stroke-linecap='round'/><path d='M0-64Q15-36 0-18Q-15-36 0-64Z' fill='#ffcf5c'/><path d='M0-50Q7-34 0-24Q-7-34 0-50Z' fill='#fff3c4'/></g>`,
    `<rect width='${W}' height='${H}' fill='url(#s)'/>${stars(r, 40, 500, "#ffd9a0")}` +
      `<path d='M0 ${H}V930Q800 900 ${W} 930V${H}Z' fill='#2a0e22'/>` +
      `<g stroke-linecap='round' stroke-width='20'><path d='${g1}' stroke='#f59f1b'/><path d='${g2}' stroke='#ffd043'/></g>` +
      diyas,
    "#2a0e22",
  );
}

/** A rangoli mandala def (rings of petals and dots), radius about 400: one eighth drawn, then rotated 8 times. */
function mandala(): string {
  const rings: [number, number, number, number, string][] = [
    // [count, ring radius, petal length, petal width, colour]
    [8, 40, 40, 16, "#d6336c"],
    [16, 110, 48, 18, "#f59f00"],
    [16, 110, 26, 9, "#ffe066"],
    [24, 190, 54, 18, "#0c8599"],
    [32, 270, 52, 15, "#7048e8"],
    [40, 350, 50, 13, "#e8590c"],
  ];
  let sec = "";
  rings.forEach(([n, rad, len, wd, c], k) => {
    for (let j = 0; j < n / 8; j++) {
      const a = (j + (k % 2) * 0.5) * (360 / n);
      sec += `<ellipse cy='${-rad}' rx='${wd / 2}' ry='${len / 2}' fill='${c}' transform='rotate(${s2(a)})'/>`;
    }
  });
  let dots = "";
  for (const [n, rad] of [
    [24, 150],
    [48, 312],
    [64, 395],
  ] as const)
    for (let j = 0; j < n / 8; j++) {
      const a = (j / n) * TAU - Math.PI / 2 + 0.05;
      dots += `M${s2(Math.cos(a) * rad)} ${s2(Math.sin(a) * rad)}h0`;
    }
  sec += `<path d='${dots}' stroke='#5c3c2e' stroke-width='9' stroke-linecap='round'/>`;
  let rot = "";
  for (let k = 1; k < 8; k++) rot += `<use href='#m' transform='rotate(${k * 45})'/>`;
  return `<g id='M'><g id='m'>${sec}</g>${rot}<circle r='30' fill='#fcc419'/><circle r='230' fill='none' stroke='#d6336c' stroke-width='4'/></g>`;
}

function diwaliRangoli() {
  const r = rng(1505);
  let dots = "";
  for (let k = 0; k < 60; k++) {
    const [x, y] = away(r, 560, 340);
    dots += `M${i(x)} ${i(y)}h0`;
  }
  return scene(
    mandala(),
    use("M", 60, 1000, 1.05) + use("M", 1560, 40, 0.95, 15) + use("M", 1580, 1000, 0.4) + use("M", 40, 40, 0.35) +
      `<path d='${dots}' stroke='#e8a33d' stroke-opacity='.6' stroke-width='8' stroke-linecap='round'/>`,
    "#fbf1e2",
  );
}

// Holi.

function holiColours() {
  const blobs: [number, number, string, number][] = [
    [6, 12, "#ff4f9a", 40],
    [30, 104, "#ffcf33", 42],
    [96, 8, "#22c3e6", 40],
    [104, 78, "#8a5cff", 42],
    [-4, 70, "#3ddc84", 34],
    [62, -12, "#ff8a3d", 30],
    [72, 112, "#ff4f9a", 34],
  ];
  return (
    blobs.map(([x, y, c, s]) => `radial-gradient(circle at ${x}% ${y}%, ${c}d0, ${c}66 ${Math.round(s * 0.45)}%, ${c}00 ${s}%)`).join(", ") +
    ", radial-gradient(ellipse at 50% 50%, #2a1748, #160c2c 80%), #160c2c"
  );
}

function holiSplash() {
  const r = rng(1606);
  const cols = ["#ff4f9a", "#ffc72c", "#22b8e6", "#38c976", "#8a5cff", "#ff7a3d"];
  let out = "";
  const spots: [number, number, number][] = [
    [80, 110, 150],
    [380, 60, 90],
    [1500, 140, 170],
    [1220, 70, 80],
    [1540, 860, 160],
    [1200, 960, 110],
    [120, 880, 170],
    [450, 980, 90],
    [1590, 520, 80],
    [10, 520, 80],
  ];
  spots.forEach(([x, y, s], k) => {
    const c = cols[k % cols.length];
    let drops = "";
    for (let j = 0; j < 7; j++) {
      const a = r() * TAU;
      const d = s * (1.25 + r() * 0.9);
      drops += `<circle cx='${i(x + Math.cos(a) * d)}' cy='${i(y + Math.sin(a) * d)}' r='${i(3 + r() * s * 0.08)}'/>`;
    }
    out += `<g fill='${c}' fill-opacity='.88'>${P(blob(r, x, y, s, 16, 0.35), c)}${drops}</g>`;
  });
  return scene("", out, "#fffcf7");
}

// Christmas.

function christmasPines() {
  const r = rng(1707);
  let snow = "";
  for (let k = 0; k < 26; k++) snow += `M${i(r() * 220)} ${i(r() * 220)}h0`;
  return (
    tile(220, 220, wrap(`<path d='${snow}' stroke='#fff' stroke-opacity='.4' stroke-width='4' stroke-linecap='round'/>`, 220), "#0000").replace(/, #0000$/, "") +
    ", " +
    scene(
      vgrad("s", [[0, "#0a1630"], [0.55, "#1b345c"], [1, "#3d5f86"]]),
      `<rect width='${W}' height='${H}' fill='url(#s)'/>${stars(r, 90, 520)}` +
        P(hill(r, 790, 22), "#4f6f95") +
        P(pineRow(r, 800, 90, 0.4, true), "#2a4a6c") +
        P(hill(r, 850, 18), "#9db3cc") +
        P(pineRow(r, 870, 150, 0.6, true), "#14304b") +
        P(hill(r, 920, 14), "#e4edf6"),
      "#0a1630",
    )
  );
}

function christmasBaubles() {
  const r = rng(1808);
  const cols = ["#b3263a", "#1f6f50", "#d4a537", "#b3263a", "#2b5c8a"];
  let b = "";
  const pos: [number, number, number][] = [
    [110, 250, 62],
    [250, 160, 44],
    [360, 330, 54],
    [470, 120, 34],
    [1140, 140, 36],
    [1250, 300, 56],
    [1380, 180, 46],
    [1500, 360, 64],
  ];
  pos.forEach(([x, y, s], k) => {
    const c = cols[k % cols.length];
    b +=
      `<path d='M${x} 30V${y - s - 10}' stroke='#9a7b4f' stroke-width='2'/><rect x='${x - s * 0.25}' y='${y - s - 12}' width='${i(s * 0.5)}' height='14' rx='3' fill='#c8a45a'/>` +
      `<circle cx='${x}' cy='${y}' r='${s}' fill='${c}'/><circle cx='${x}' cy='${y}' r='${s}' fill='url(#h)'/>` +
      (k % 3 === 0 ? `<path d='M${x - s} ${y}Q${x} ${y + s * 0.35} ${x + s} ${y}' fill='none' stroke='#fff' stroke-opacity='.45' stroke-width='3'/>` : "");
  });
  // A pine garland along the top edge.
  let needles = "";
  for (let x = -10; x < W + 10; x += 9) {
    const y = 18 + Math.sin(x / 70) * 6;
    needles += `M${x} ${i(y)}l${i(-8 + r() * 16)} ${i(16 + r() * 22)}`;
  }
  return scene(
    `<radialGradient id='h' cx='.35' cy='.3' r='.7'><stop offset='0' stop-color='#fff' stop-opacity='.55'/><stop offset='.5' stop-color='#fff' stop-opacity='0'/><stop offset='1' stop-color='#000' stop-opacity='.25'/></radialGradient>`,
    `<path d='${needles}' stroke='#2f6b4a' stroke-width='4' stroke-linecap='round'/><path d='M0 24Q400 40 800 24T${W} 24' fill='none' stroke='#b3263a' stroke-width='5'/>` +
      b +
      `<path d='M0 ${H}V940Q400 905 800 940T${W} 930V${H}Z' fill='#efe4d3'/>`,
    "#f8f2e9",
  );
}

// Lunar New Year.

function lunarLanterns() {
  let L = "";
  for (const [x, len, s] of [
    [130, 120, 1.05],
    [300, 260, 0.8],
    [440, 90, 0.6],
    [1160, 110, 0.65],
    [1300, 270, 0.85],
    [1470, 140, 1.1],
  ] as const) L += `<path d='M${x} 0V${len}' stroke='#e9b949' stroke-width='2'/><circle cx='${x}' cy='${i(len + 70 * s)}' r='${i(160 * s)}' fill='url(#g)'/>` + use("N", x, len, s);
  // Faint auspicious clouds (simple curls) low on the screen.
  const curl = `<g id='C' fill='none' stroke='#f2c46b' stroke-opacity='.22' stroke-width='5' stroke-linecap='round'><path d='M0 0a40 40 0 1 1 40 40a25 25 0 1 1 25-25M40 40h120a30 30 0 1 0-30-30'/></g>`;
  return scene(
    vgrad("s", [[0, "#7c1218"], [1, "#4e0a10"]]) +
      glow("g", "#ff6a3d", 0.35) +
      curl +
      `<g id='N'><rect x='-16' y='0' width='32' height='12' rx='3' fill='#e9b949'/><ellipse cy='72' rx='70' ry='62' fill='#d8232c'/><ellipse cy='72' rx='38' ry='62' fill='none' stroke='#a8121c' stroke-width='3'/><path d='M0 10V134' stroke='#a8121c' stroke-width='3'/><rect x='-16' y='128' width='32' height='12' rx='3' fill='#e9b949'/><path d='M0 140V190M-6 150V184M6 150V184' stroke='#e9b949' stroke-width='3' stroke-linecap='round'/></g>`,
    `<rect width='${W}' height='${H}' fill='url(#s)'/>` + use("C", 140, 820, 1.4) + use("C", 1200, 760, 1.1) + use("C", 640, 900, 0.9) + L,
    "#4e0a10",
  );
}

function lunarBlossom() {
  return scene(
    flower("F", "#f6c453", 9) + vgrad("s", [[0, "#fbf4e8"], [1, "#f3e4cf"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/><circle cx='1320' cy='230' r='110' fill='#e8553f' fill-opacity='.9'/>` +
      blossom(1909, -30, 40, 0.3, 260, "#3e2a24", ["#d93a5a", "#e8627c", "#c42848"], "F", 1) +
      blossom(1910, 1630, 1010, Math.PI + 0.5, 210, "#3e2a24", ["#d93a5a", "#e8627c"], "F", 1),
    "#f3e4cf",
  );
}

// Nowruz.

function nowruzBlossom() {
  return scene(
    flower("F", "#d6336c", 10) + vgrad("s", [[0, "#dcebf6"], [1, "#f6eef2"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>` +
      blossom(2011, -20, 1000, -0.75, 260, "#5b4636", ["#ffffff", "#fde4ec", "#f9cfdd"], "F") +
      blossom(2012, 1620, -10, Math.PI - 0.6, 200, "#5b4636", ["#ffffff", "#fde4ec"], "F", 1),
    "#f6eef2",
  );
}

function nowruzSprouts() {
  const r = rng(2113);
  const bowl = (x: number, w: number, h: number) => {
    let g = "";
    for (let k = 0; k < w / 5; k++) {
      const bx = x - w * 0.42 + r() * w * 0.84;
      const bh = h * (0.6 + r() * 0.5);
      g += `M${i(bx)} 822q${i((r() - 0.5) * 22)} ${i(-bh / 2)} ${i((r() - 0.5) * 40)} ${i(-bh)}`;
    }
    return `<path d='${g}' fill='none' stroke='${["#5aa64a", "#7cc35f", "#4a9440"][Math.floor(r() * 3)]}' stroke-width='3.5' stroke-linecap='round'/>` +
      `<path d='M${i(x - w / 2 - 10)} 818h${i(w + 20)}l-${i(w * 0.12)} 70h-${i(w * 0.76)}Z' fill='#7fb4d6'/><path d='M${i(x - w / 2 - 10)} 818h${i(w + 20)}' stroke='#5c93b8' stroke-width='6'/><path d='M${i(x - w * 0.42)} 846h${i(w * 0.84)}' stroke='#e2574c' stroke-width='9'/>`;
  };
  const egg = (x: number, c: string, band: string) =>
    `<ellipse cx='${x}' cy='858' rx='28' ry='36' fill='${c}'/><path d='M${x - 27} 852q27 12 54 0' fill='none' stroke='${band}' stroke-width='5'/><path d='M${x - 12} 838h0M${x} 834h0M${x + 12} 838h0' stroke='${band}' stroke-width='6' stroke-linecap='round'/>`;
  return scene(
    vgrad("s", [[0, "#fdf6ec"], [1, "#f8ead8"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/><path d='M0 ${H}V890H${W}V${H}Z' fill='#efdcc2'/>` +
      bowl(250, 230, 170) + bowl(1350, 260, 190) + bowl(800, 120, 110) +
      egg(480, "#f7b7c8", "#ffffff") + egg(560, "#b9dcf0", "#f6d36b") + egg(1050, "#f8e08e", "#9ac58a") + egg(1130, "#cdb8ec", "#ffffff") +
      `<g fill='#f4b6c8' fill-opacity='.6'>${use("Q", 160, 160)}${use("Q", 1460, 120, 0.7)}</g>`,
    "#efdcc2",
  ).replace("<defs>", `<defs><path id='Q' d='${star(5, 1, 1)}'/>`);
}

// Hanukkah.

function hanukkahCandles() {
  const r = rng(2214);
  let c = "";
  for (let k = 0; k < 9; k++) {
    const x = 520 + k * 70;
    const mid = k === 4;
    const top = mid ? 770 : 815;
    c += `<rect x='${x - 9}' y='${top}' width='18' height='${930 - top}' rx='3' fill='${mid ? "#f2f5fb" : "#cfdcf2"}'/><path d='M${x} ${top}v-8' stroke='#334' stroke-width='2'/>` +
      `<circle cx='${x}' cy='${top - 26}' r='46' fill='url(#g)'/><path d='M${x} ${top - 46}q11 18 0 34q-11-16 0-34Z' fill='#ffc94d'/><path d='M${x} ${top - 34}q5 9 0 18q-5-9 0-18Z' fill='#fff4c8'/>`;
  }
  return scene(
    vgrad("s", [[0, "#081233"], [0.7, "#13265a"], [1, "#1d3470"]]) + glow("g", "#ffcf6a", 0.4),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>${stars(r, 90, 600, "#dfe8ff")}` +
      `<path d='M490 930H1110M800 930V1000' stroke='#b9c6dc' stroke-width='14' stroke-linecap='round'/>` +
      c,
    "#081233",
  );
}

function hanukkahStars() {
  const r = rng(2315);
  const tri = (R: number) => `M0 ${-R}L${s2(R * 0.866)} ${R / 2}H${s2(-R * 0.866)}ZM0 ${R}L${s2(R * 0.866)} ${-R / 2}H${s2(-R * 0.866)}Z`;
  let st = "";
  for (let k = 0; k < 22; k++) {
    const [x, y] = away(r, 520, 320);
    const kind = r();
    st += kind < 0.45 ? use("A", x, y, 0.5 + r() * 0.9, r() * 30, "#2f5fb3") : kind < 0.75 ? use("B", x, y, 0.5 + r() * 0.9, r() * 30) : use("A", x, y, 0.3 + r() * 0.4, 0, "#a9b7cc");
  }
  const dreidel = `<g id='R'><path d='M-6-70h12v24H-6Z' fill='#7d8ca6'/><path d='M-34-46h68v54L0 50-34 8Z' fill='#3b6fc4'/><path d='M0-46v96L34 8v-54Z' fill='#2a539c'/></g>`;
  return scene(
    vgrad("s", [[0, "#f0f4fb"], [1, "#dde7f6"]]) + `<path id='A' d='${tri(40)}'/><path id='B' d='${tri(40)}' fill='none' stroke='#5b7fc0' stroke-width='5' stroke-linejoin='round'/>` + dreidel,
    `<rect width='${W}' height='${H}' fill='url(#s)'/>${st}` + use("R", 210, 820, 1.2, -14) + use("R", 1400, 230, 0.95, 18) + use("R", 1330, 860, 0.7, 6),
    "#dde7f6",
  );
}

// Autumn.

function autumnHarvest() {
  const r = rng(2416);
  const pumpkin = (x: number, y: number, s: number, c: string) =>
    `<g transform='translate(${x} ${y}) scale(${s})'><ellipse cx='-34' rx='42' ry='52' fill='${c}'/><ellipse cx='34' rx='42' ry='52' fill='${c}'/><ellipse rx='44' ry='56' fill='${c}'/><path d='M-30-44q-14 44 0 92M30-44q14 44 0 92M0-56v110' fill='none' stroke='#00000022' stroke-width='4'/><path d='M0-52q-4-20 8-32' fill='none' stroke='#5c4a2a' stroke-width='9' stroke-linecap='round'/></g>`;
  let stems = "";
  let grain = "";
  for (const [x0, n] of [
    [400, 8],
    [1110, 7],
  ] as const) {
    for (let k = 0; k < n; k++) {
      const x = x0 + k * 14 + (r() - 0.5) * 10;
      const lean = (k - n / 2) * 10;
      const top = 700 + r() * 50;
      stems += `M${i(x)} 910Q${i(x)} ${i(top + 70)} ${i(x + lean)} ${i(top)}`;
      for (let j = 0; j < 6; j++) {
        const gx = x + lean * (1 - j * 0.07);
        const gy = top + j * 12;
        grain += `M${i(gx)} ${i(gy + 6)}l-6-10M${i(gx)} ${i(gy + 6)}l6-10`;
      }
    }
  }
  const wheat = `<path d='${stems}' fill='none' stroke='#c99a3e' stroke-width='3'/><path d='${grain}' stroke='#d9a94a' stroke-width='7' stroke-linecap='round'/>`;
  return scene(
    vgrad("s", [[0, "#fcefd9"], [1, "#f4d6ad"]]) + glow("g", "#ffd27a", 0.6),
    `<rect width='${W}' height='${H}' fill='url(#s)'/><circle cx='1240' cy='240' r='260' fill='url(#g)'/>` +
      P(hill(r, 840, 20), "#e8bf83") +
      P(hill(r, 900, 14), "#d9a465") +
      wheat +
      pumpkin(170, 880, 1.25, "#e8772e") + pumpkin(300, 925, 0.8, "#f0a03c") + pumpkin(1380, 890, 1.1, "#d9652a") + pumpkin(1510, 935, 0.75, "#efb54a") + pumpkin(1260, 945, 0.6, "#e8772e"),
    "#d9a465",
  );
}

/** A maple leaf def, about 60 across, stem down. */
function maple(): string {
  const lobes = [-90, -30, -150, 25, 155];
  const pts: [number, number][] = [];
  for (let k = 0; k < 40; k++) {
    const a = (k / 40) * 360 - 90;
    let rr = 12;
    for (const l of lobes) {
      const d = Math.abs(((a - l + 540) % 360) - 180);
      rr = Math.max(rr, (l === -90 ? 30 : l > 0 && l < 180 ? 20 : 27) - d * 0.5);
    }
    if (k % 2) rr *= 0.86;
    const t = (a * Math.PI) / 180;
    pts.push([Math.cos(t) * rr, Math.sin(t) * rr]);
  }
  return `<g id='E'><path d='M${pts.map(([x, y]) => `${s2(x)} ${s2(y)}`).join("L")}Z'/><path d='M0 0v26' stroke='#6b3d1f' stroke-width='2.5'/></g><path id='O' d='M0-26Q16 0 0 26Q-16 0 0-26Z'/>`;
}

function autumnLeaves() {
  const r = rng(2517);
  const cols = ["#e8772e", "#c94a2a", "#e6a93b", "#b5651d", "#d9572f"];
  let lv = "";
  for (let k = 0; k < 46; k++) {
    const [x, y] = away(r, 500, 300);
    lv += use(r() < 0.65 ? "E" : "O", x, y, 0.7 + r() * 1.1, r() * 360, cols[Math.floor(r() * cols.length)]);
  }
  return scene(
    maple() + `<radialGradient id='v' cx='.5' cy='.48' r='.6'><stop offset='0' stop-color='#4a2616'/><stop offset='1' stop-color='#2a140c'/></radialGradient>`,
    `<rect width='${W}' height='${H}' fill='url(#v)'/>${lv}`,
    "#2a140c",
  );
}

// Spring.

function springBlossom() {
  const r = rng(2618);
  let petals = "";
  for (let k = 0; k < 30; k++) {
    const [x, y] = away(r, 480, 280);
    const a = r() * TAU;
    petals += `M${i(x)} ${i(y)}l${i(Math.cos(a) * 6)} ${i(Math.sin(a) * 6)}`;
  }
  return scene(
    flower("F", "#c2185b", 11) + vgrad("s", [[0, "#eaf5ef"], [1, "#f9f1ea"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>` +
      blossom(2619, 1640, 60, Math.PI - 0.25, 320, "#4b3730", ["#f6a5c0", "#f9c4d6", "#ee89aa"], "F") +
      `<path d='${petals}' stroke='#f6a5c0' stroke-opacity='.75' stroke-width='7' stroke-linecap='round'/>`,
    "#f9f1ea",
  );
}

function springMeadow() {
  const r = rng(2720);
  const cloud = (x: number, y: number, s: number) =>
    `<g transform='translate(${x} ${y}) scale(${s})' fill='#fff'><ellipse rx='90' ry='26'/><circle cx='-30' cy='-18' r='34'/><circle cx='24' cy='-26' r='42'/></g>`;
  const cols = ["#ffffff", "#ffd84d", "#ff8fb1", "#b69cff"];
  const byCol = cols.map(() => "");
  for (let k = 0; k < 110; k++) byCol[k % 4] += `M${i(r() * W)} ${i(850 + r() * r() * 150 + (k % 3) * 20)}h0`;
  return scene(
    vgrad("s", [[0, "#bfe0f5"], [1, "#f1f8fb"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>` +
      cloud(240, 170, 1.1) + cloud(1340, 120, 0.9) + cloud(1500, 330, 0.6) +
      P(hill(r, 760, 34), "#b9dd94") +
      P(hill(r, 820, 26), "#8fc76f") +
      P(hill(r, 880, 18), "#6cae55") +
      byCol.map((d, k) => `<path d='${d}' stroke='${cols[k]}' stroke-width='${k ? 9 : 7}' stroke-linecap='round'/>`).join(""),
    "#6cae55",
  );
}

// Summer and winter.

function summerSun() {
  const r = rng(2821);
  let glint = "";
  for (let k = 0; k < 26; k++) {
    const y = 760 + r() * r() * 220;
    const x = r() * W;
    glint += `M${i(x)} ${i(y)}h${i(20 + r() * 70)}`;
  }
  return scene(
    vgrad("s", [[0, "#fde9c8"], [0.7, "#fdf3e1"], [1, "#fef7ea"]]) + glow("g", "#ffb347", 0.55) + vgrad("w", [[0, "#5fbcc9"], [1, "#2f8fa5"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/><circle cx='330' cy='250' r='300' fill='url(#g)'/><circle cx='330' cy='250' r='120' fill='#ffb347'/>` +
      `<path d='M0 ${H}V750H${W}V${H}Z' fill='url(#w)'/><path d='${glint}' stroke='#e9fbff' stroke-opacity='.7' stroke-width='4' stroke-linecap='round'/>` +
      `<path d='M1210 742h120l-14 18h-92Z' fill='#d2603a'/><path d='M1268 736V600L1210 736Z' fill='#fff'/><path d='M1276 736V620L1322 736Z' fill='#f3d1a0'/>` +
      `<path d='M${W} ${H}V880Q1400 860 1180 ${H}Z' fill='#f2d49c'/>`,
    "#2f8fa5",
  );
}

/** A six-arm snowflake def, stroke only. */
const FLAKE = `<g id='F'><path id='f' d='M0 0V-30M0-18l-8-8M0-18l8-8M0-8l-5-5M0-8l5-5'/><use href='#f' transform='rotate(60)'/><use href='#f' transform='rotate(120)'/><use href='#f' transform='rotate(180)'/><use href='#f' transform='rotate(240)'/><use href='#f' transform='rotate(300)'/></g>`;

function winterSnow() {
  const r = rng(2922);
  let fl = "";
  for (let k = 0; k < 28; k++) {
    const [x, y] = away(r, 500, 300);
    fl += use("F", x, y, 0.4 + r() * 0.9, r() * 60);
  }
  return scene(
    vgrad("s", [[0, "#dfeaf5"], [1, "#f5f9fc"]]) + FLAKE,
    `<rect width='${W}' height='${H}' fill='url(#s)'/><g fill='none' stroke='#9fbad6' stroke-width='3' stroke-linecap='round'>${fl}</g>` +
      P(hill(r, 800, 40), "#d2e1ef") +
      P(hill(r, 870, 28), "#e9f1f8") +
      P(hill(r, 930, 16), "#ffffff"),
    "#ffffff",
  );
}

function winterPines() {
  const r = rng(3023);
  return scene(
    vgrad("s", [[0, "#272a5a"], [0.5, "#5b4479"], [0.8, "#b27391"], [1, "#e9a39a"]]) + glow("g", "#fde7d5", 0.4),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>${stars(r, 60, 380)}<circle cx='1250' cy='230' r='160' fill='url(#g)'/><circle cx='1250' cy='230' r='46' fill='#fdeede'/>` +
      P(pineRow(r, 780, 120, 0.35, true), "#7a5585") +
      P(hill(r, 820, 14), "#c9b3d6") +
      P(pineRow(r, 850, 190, 0.55, true), "#3c2c58") +
      P(hill(r, 900, 18), "#ece3f1") +
      P(pineRow(r, 990, 260, 1.3, true), "#241a3c"),
    "#ece3f1",
  );
}

// New Year.

function newYearFireworks() {
  const r = rng(3124);
  const burst = (x: number, y: number, R: number, n: number, c: string) => {
    let d = "";
    let dots = "";
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + r() * 0.1;
      const r1 = R * (0.85 + r() * 0.2);
      d += `M${i(x + Math.cos(a) * R * 0.25)} ${i(y + Math.sin(a) * R * 0.25)}L${i(x + Math.cos(a) * r1)} ${i(y + Math.sin(a) * r1)}`;
      dots += `M${i(x + Math.cos(a) * (r1 + 14))} ${i(y + Math.sin(a) * (r1 + 14))}h0`;
    }
    return `<circle cx='${x}' cy='${y}' r='${i(R * 1.3)}' fill='${c}' fill-opacity='.1'/><path d='${d}' stroke='${c}' stroke-width='3'/><path d='${dots}' stroke='${c}' stroke-width='7'/>`;
  };
  // Skyline.
  let d = `M0 ${H}`;
  let win = "";
  for (let x = 0; x < W; ) {
    const w = 40 + r() * 80;
    const top = 790 + r() * 120 - (r() < 0.15 ? 120 : 0);
    d += `V${i(top)}H${i(x + w)}`;
    for (let wy = top + 16; wy < H - 10; wy += 26) for (let wx = x + 10; wx < x + w - 8; wx += 18) if (r() < 0.13) win += `M${i(wx)} ${i(wy)}h4`;
    x += w;
  }
  d += `V${H}Z`;
  return scene(
    vgrad("s", [[0, "#05081a"], [0.75, "#141a42"], [1, "#2a2660"]]),
    `<rect width='${W}' height='${H}' fill='url(#s)'/>${stars(r, 70, 600)}<g stroke-linecap='round' fill='none'>` +
      burst(260, 260, 150, 24, "#ffcf5a") + burst(1340, 220, 170, 28, "#ff6fa8") + burst(560, 120, 80, 14, "#7fd8ff") + burst(1110, 110, 70, 14, "#b9a2ff") + burst(1500, 560, 90, 16, "#7fd8ff") + burst(110, 600, 70, 14, "#ff6fa8") +
      `</g><path d='M1340 900Q1330 600 1340 400M260 900Q270 600 260 420' stroke='#ffffff' stroke-opacity='.12' stroke-width='3' fill='none' stroke-dasharray='6 10'/>` +
      P(d, "#03050f") + `<path d='${win}' stroke='#ffd98a' stroke-opacity='.8' stroke-width='5'/>`,
    "#03050f",
  );
}

/** [id, dark, css or maker, tags] */
export const FESTIVE: Entry[] = [
  ["ramadan-lanterns", 1, ramadanLanterns, "ramadan lanterns fanous crescent night stars islamic geometric festive holiday calm"],
  ["ramadan-night", 1, ramadanNight, "ramadan night crescent moon stars domes skyline festive holiday calm"],
  ["eid-crescent", 0, eidCrescent, "eid crescent moon stars arches festive holiday celebration warm"],
  ["eid-geometric", 1, eidGeometric, "eid geometric islamic star tessellation pattern jewel festive holiday"],
  ["diwali-diyas", 1, diwaliDiyas, "diwali diyas lamps flames marigold garland festival of lights festive holiday night"],
  ["diwali-rangoli", 0, diwaliRangoli, "diwali rangoli mandala petals dots festive holiday colourful"],
  ["holi-colours", 1, holiColours, "holi colours powder clouds festival spring festive holiday vibrant"],
  ["holi-splash", 0, holiSplash, "holi paint splash colours festival festive holiday playful"],
  ["christmas-pines", 1, christmasPines, "christmas pines forest snow night winter festive holiday calm"],
  ["christmas-baubles", 0, christmasBaubles, "christmas baubles ornaments garland festive holiday cosy"],
  ["lunar-lanterns", 1, lunarLanterns, "lunar new year chinese lanterns tassels clouds festive holiday"],
  ["lunar-blossom", 0, lunarBlossom, "lunar new year plum blossom branch sun festive holiday spring"],
  ["nowruz-blossom", 0, nowruzBlossom, "nowruz persian new year almond blossom branch spring festive holiday"],
  ["nowruz-sprouts", 0, nowruzSprouts, "nowruz sabzeh sprouts bowls painted eggs spring festive holiday"],
  ["hanukkah-candles", 1, hanukkahCandles, "hanukkah candles flames lights night festive holiday calm"],
  ["hanukkah-stars", 0, hanukkahStars, "hanukkah stars dreidel festive holiday winter"],
  ["autumn-harvest", 0, autumnHarvest, "autumn fall harvest pumpkins wheat field seasonal warm cosy"],
  ["autumn-leaves", 1, autumnLeaves, "autumn fall leaves maple seasonal warm cosy"],
  ["spring-blossom", 0, springBlossom, "spring cherry blossom sakura branch petals seasonal fresh"],
  ["spring-meadow", 0, springMeadow, "spring meadow hills flowers clouds sky seasonal fresh"],
  ["summer-sun", 0, summerSun, "summer sun sea beach sailboat seasonal bright warm"],
  ["winter-snow", 0, winterSnow, "winter snow snowflakes hills seasonal calm cold"],
  ["winter-pines", 1, winterPines, "winter pines forest dusk moon snow seasonal calm"],
  ["new-year-fireworks", 1, newYearFireworks, "new year fireworks city skyline night celebration festive holiday"],
];

/** English display names (merged into en.json ui.wallpapers). */
export const FESTIVE_NAMES: Record<string, string> = {
  "ramadan-lanterns": "Ramadan lanterns",
  "ramadan-night": "Ramadan night",
  "eid-crescent": "Eid crescent",
  "eid-geometric": "Eid stars",
  "diwali-diyas": "Diwali diyas",
  "diwali-rangoli": "Diwali rangoli",
  "holi-colours": "Holi colours",
  "holi-splash": "Holi splash",
  "christmas-pines": "Christmas pines",
  "christmas-baubles": "Christmas baubles",
  "lunar-lanterns": "Lunar lanterns",
  "lunar-blossom": "Plum blossom",
  "nowruz-blossom": "Nowruz blossom",
  "nowruz-sprouts": "Nowruz sprouts",
  "hanukkah-candles": "Hanukkah candles",
  "hanukkah-stars": "Hanukkah stars",
  "autumn-harvest": "Autumn harvest",
  "autumn-leaves": "Autumn leaves",
  "spring-blossom": "Cherry blossom",
  "spring-meadow": "Spring meadow",
  "summer-sun": "Summer sun",
  "winter-snow": "Winter snow",
  "winter-pines": "Winter pines",
  "new-year-fireworks": "New Year fireworks",
};
