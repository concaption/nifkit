// Gradient builder model (gradient-generator, design-kit 2026-12-06): stops, interpolation in sRGB / OKLab / OKLCH,
// repeating, CSS with fallback, Tailwind v4, SVG, canvas drawing, URL codec, presets. Pure logic, no React.
import { hex, oklabToRgb, parseColor, rgbToOklab, type RGB } from "./color";
import { esc, grain, meshCss, meshSvg, svgUri, wrap, type MeshPoint } from "./c-art";

export type Kind = "linear" | "radial" | "conic" | "mesh";
export type Space = "srgb" | "oklab" | "oklch";
export type Stop = { c: string; p: number };
export type GState = {
  kind: Kind;
  angle: number;
  /** Centre of radial and conic, percent of the box. */
  cx: number;
  cy: number;
  shape: "circle" | "ellipse";
  repeat: boolean;
  stops: Stop[];
  space: Space;
  /** Grain overlay 0..1. */
  grain: number;
  mesh: MeshPoint[];
  meshBg: string;
  /** Mesh softness 0..100. */
  blur: number;
};

export const KINDS: Kind[] = ["linear", "radial", "conic", "mesh"];
export const SPACES: Space[] = ["srgb", "oklab", "oklch"];

const rgbOf = (c: string): RGB => parseColor(c) ?? { r: 0, g: 0, b: 0, a: 1 };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Colour between a and b at t in the given space, as "#rrggbb". */
export function mixIn(a: string, b: string, t: number, space: Space): string {
  const A = rgbOf(a), B = rgbOf(b);
  if (space === "srgb") return hex({ r: lerp(A.r, B.r, t), g: lerp(A.g, B.g, t), b: lerp(A.b, B.b, t), a: 1 });
  const x = rgbToOklab(A), y = rgbToOklab(B);
  if (space === "oklab") return hex({ ...oklabToRgb(lerp(x.L, y.L, t), lerp(x.A, y.A, t), lerp(x.B, y.B, t)), a: 1 });
  // OKLCH, shorter hue arc; a grey end takes the other end's hue (as CSS does with "none" hue).
  const c1 = Math.hypot(x.A, x.B), c2 = Math.hypot(y.A, y.B);
  let h1 = (Math.atan2(x.B, x.A) * 180) / Math.PI, h2 = (Math.atan2(y.B, y.A) * 180) / Math.PI;
  if (c1 < 0.002) h1 = h2;
  if (c2 < 0.002) h2 = h1;
  let dh = h2 - h1;
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  const h = ((h1 + dh * t) * Math.PI) / 180, C = lerp(c1, c2, t);
  return hex({ ...oklabToRgb(lerp(x.L, y.L, t), C * Math.cos(h), C * Math.sin(h)), a: 1 });
}

export const sorted = (stops: Stop[]) => [...stops].sort((a, b) => a.p - b.p);

/** Colour of the (non-repeating) gradient at position p (0..100). */
export function colorAt(stops: Stop[], p: number, space: Space): string {
  const s = sorted(stops);
  if (!s.length) return "#000000";
  if (p <= s[0].p) return hex(rgbOf(s[0].c));
  for (let i = 0; i < s.length - 1; i++) {
    const a = s[i], b = s[i + 1];
    if (p <= b.p) return b.p === a.p ? hex(rgbOf(b.c)) : mixIn(a.c, b.c, (p - a.p) / (b.p - a.p), space);
  }
  return hex(rgbOf(s[s.length - 1].c));
}

/** Repeat the stop pattern across 0..100 (CSS repeating-*), clipped at both ends. */
export function tileStops(stops: Stop[], space: Space): Stop[] {
  const s = sorted(stops);
  const p0 = s[0].p, period = s[s.length - 1].p - p0;
  if (period < 0.5) return s;
  const out: Stop[] = [];
  const k0 = Math.floor((0 - p0) / period), k1 = Math.ceil((100 - p0) / period);
  for (let k = k0; k <= k1; k++) for (const x of s) out.push({ c: x.c, p: x.p + k * period });
  const at = (p: number) => {
    const local = ((((p - p0) % period) + period) % period) + p0;
    return colorAt(s, local, space);
  };
  const inner = out.filter((x) => x.p > 0 && x.p < 100);
  return [{ c: at(0), p: 0 }, ...inner, { c: at(100), p: 100 }];
}

/**
 * The stops to hand to a renderer that only interpolates in sRGB (canvas, SVG, the CSS fallback): tiled when
 * repeating (for canvas and SVG), and each segment split into `steps` sRGB pieces when the space is not sRGB.
 */
export function resolvedStops(g: Pick<GState, "stops" | "space" | "repeat">, { tile = true, steps = 8 } = {}): Stop[] {
  const base = g.repeat && tile ? tileStops(g.stops, g.space) : sorted(g.stops);
  if (g.space === "srgb") return base.map((x) => ({ c: hex(rgbOf(x.c)), p: x.p }));
  const out: Stop[] = [];
  for (let i = 0; i < base.length; i++) {
    const a = base[i];
    out.push({ c: hex(rgbOf(a.c)), p: a.p });
    const b = base[i + 1];
    if (!b || b.p - a.p < 0.01) continue;
    for (let k = 1; k < steps; k++) out.push({ c: mixIn(a.c, b.c, k / steps, g.space), p: +(a.p + ((b.p - a.p) * k) / steps).toFixed(2) });
  }
  return out;
}

const r2 = (n: number) => +n.toFixed(2);
const stopList = (stops: Stop[]) => stops.map((x) => `${x.c} ${r2(x.p)}%`).join(", ");

function head(g: GState, space: string) {
  const sp = space ? ` in ${space}` : "";
  const at = `at ${r2(g.cx)}% ${r2(g.cy)}%`;
  if (g.kind === "linear") return `${g.angle}deg${sp}`;
  if (g.kind === "radial") return `${g.shape} ${at}${sp}`;
  return `from ${g.angle}deg ${at}${sp}`;
}

/** One CSS gradient image. `modern` = with `in <space>` (exact), else expanded sRGB stops (works everywhere). */
export function gradientImage(g: GState, modern: boolean): string {
  if (g.kind === "mesh") return meshImages(g);
  const fn = `${g.repeat ? "repeating-" : ""}${g.kind}-gradient`;
  if (modern && g.space !== "srgb") return `${fn}(${head(g, g.space)}, ${stopList(sorted(g.stops).map((x) => ({ c: hex(rgbOf(x.c)), p: x.p })))})`;
  return `${fn}(${head(g, "")}, ${stopList(resolvedStops(g, { tile: false }))})`;
}

const meshImages = (g: GState) => g.mesh.map((p) => `radial-gradient(circle at ${p.x}% ${p.y}%, ${p.color} 0%, transparent ${Math.round(p.r)}%)`).join(", ");

/** Inline style for a live preview (exact `in` syntax where the browser supports it). */
export function previewStyle(g: GState, supportsIn: boolean): { background: string } {
  if (g.kind === "mesh") return { background: `${meshImages(g)}, ${g.meshBg}` };
  return { background: gradientImage(g, supportsIn) };
}

/** CSS declarations: solid fallback, then sRGB-expanded fallback, then the exact `in <space>` version. */
export function cssCode(g: GState, note: { fallback: string; meshNote: string; grainNote: string }): string {
  if (g.kind === "mesh") return `/* ${note.meshNote} */\n${meshCss(g.meshBg, g.mesh)}`;
  const first = hex(rgbOf(sorted(g.stops)[0]?.c ?? "#000"));
  const lines = [`background: ${first};`, `background: ${gradientImage(g, false)};`];
  if (g.space !== "srgb") lines.splice(1, 0, `/* ${note.fallback} */`), lines.push(`background: ${gradientImage(g, true)};`);
  if (g.grain > 0) lines.push(`/* ${note.grainNote} */`);
  return lines.join("\n");
}

/** Tailwind v4 classes: native utilities when they can say it, else an arbitrary value. */
export function tailwindCode(g: GState): string {
  if (g.kind === "mesh") return `bg-[${meshImages(g).replace(/\s+/g, "_")}] bg-[${g.meshBg}]`.replace(/,_/g, ",");
  const s = sorted(g.stops).map((x) => ({ c: hex(rgbOf(x.c)), p: r2(x.p) }));
  const mod = g.space === "srgb" ? "/srgb" : `/${g.space}`;
  if (!g.repeat && s.length >= 2 && s.length <= 3 && (g.kind === "linear" || g.kind === "conic") && g.cx === 50 && g.cy === 50) {
    const [a, b, c] = s;
    const via = c ? ` via-[${b.c}] via-${b.p}%` : "";
    const to = c ?? b;
    const head = g.kind === "linear" ? `bg-linear-${g.angle}${mod}` : `bg-conic-${g.angle}${mod}`;
    return `${head} from-[${a.c}] from-${a.p}%${via} to-[${to.c}] to-${to.p}%`;
  }
  return `bg-[${gradientImage(g, true).replace(/\s+/g, "_").replace(/,_/g, ",")}]`;
}

/** A style object for React. */
export function reactCode(g: GState): string {
  const bg = g.kind === "mesh" ? `${meshImages(g)}, ${g.meshBg}` : gradientImage(g, true);
  return `const style = {\n  background: ${JSON.stringify(bg)},\n};\n\n<div style={style} />`;
}

/* ---------------------------------------------------------------- geometry */

/** Linear gradient line for a w x h box (CSS angle: 0 = to top, clockwise). */
export function linearLine(angle: number, w: number, h: number) {
  const t = (angle * Math.PI) / 180;
  const dx = Math.sin(t), dy = -Math.cos(t);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  return { x1: w / 2 - dx * half, y1: h / 2 - dy * half, x2: w / 2 + dx * half, y2: h / 2 + dy * half };
}

/** Radial ending shape (farthest-corner) radii for a w x h box. */
export function radialRadii(g: Pick<GState, "cx" | "cy" | "shape">, w: number, h: number) {
  const cx = (g.cx / 100) * w, cy = (g.cy / 100) * h;
  const corners = [
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
  ].map(([x, y]) => [Math.abs(x - cx), Math.abs(y - cy)]);
  if (g.shape === "circle") {
    const r = Math.max(...corners.map(([dx, dy]) => Math.hypot(dx, dy)));
    return { cx, cy, rx: r, ry: r };
  }
  const fx = Math.max(cx, w - cx) || 1, fy = Math.max(cy, h - cy) || 1;
  const s = Math.max(...corners.map(([dx, dy]) => Math.hypot(dx / fx, dy / fy)));
  return { cx, cy, rx: fx * s, ry: fy * s };
}

/* ---------------------------------------------------------------- canvas */

let noiseTile: HTMLCanvasElement | null = null;
function noise(): HTMLCanvasElement {
  if (noiseTile) return noiseTile;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(256, 256);
  let seed = 12345;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const v = seed % 256;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return (noiseTile = cv);
}

/** Draw the gradient (and grain) on a canvas of w x h. Mesh is drawn by rasterising its SVG instead (see meshSvgOf). */
export function drawGradient(ctx: CanvasRenderingContext2D, g: GState, w: number, h: number) {
  const stops = resolvedStops(g);
  let grad: CanvasGradient;
  ctx.save();
  if (g.kind === "linear") {
    const l = linearLine(g.angle, w, h);
    grad = ctx.createLinearGradient(l.x1, l.y1, l.x2, l.y2);
  } else if (g.kind === "radial") {
    const { cx, cy, rx, ry } = radialRadii(g, w, h);
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  } else {
    grad = ctx.createConicGradient(((g.angle - 90) * Math.PI) / 180, (g.cx / 100) * w, (g.cy / 100) * h);
  }
  for (const s of stops) grad.addColorStop(Math.min(1, Math.max(0, s.p / 100)), s.c);
  ctx.fillStyle = grad;
  if (g.kind === "radial") {
    const { cx, cy, rx, ry } = radialRadii(g, w, h);
    ctx.fillRect(-cx, -cy * (rx / ry), w, h * (rx / ry));
  } else ctx.fillRect(0, 0, w, h);
  ctx.restore();
  if (g.grain > 0) drawGrain(ctx, w, h, g.grain);
}

export function drawGrain(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number) {
  ctx.save();
  ctx.globalAlpha = Math.min(1, amount);
  ctx.globalCompositeOperation = "overlay";
  const pat = ctx.createPattern(noise(), "repeat");
  if (pat) {
    // Grain size stays about the same on screen at any export scale.
    const k = Math.max(1, Math.round(Math.max(w, h) / 1600));
    pat.setTransform(new DOMMatrix().scale(k, k));
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

/* ---------------------------------------------------------------- SVG */

/** The gradient as SVG at w x h. Conic has no SVG primitive, so it is embedded as a PNG (`conicPng`). */
export function gradientSvg(g: GState, w: number, h: number, conicPng?: string): string {
  if (g.kind === "mesh") return meshSvg(w, h, g.meshBg, g.mesh, g.blur, g.grain);
  const gr = grain(w, h, g.grain);
  const st = resolvedStops(g)
    .map((s) => `<stop offset="${r2(s.p / 100)}" stop-color="${esc(s.c)}"/>`)
    .join("");
  if (g.kind === "conic") return wrap(w, h, gr.defs, `<image width="${w}" height="${h}" href="${conicPng ?? ""}" preserveAspectRatio="none"/>${gr.body}`);
  let def: string;
  if (g.kind === "linear") {
    const l = linearLine(g.angle, w, h);
    def = `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${r2(l.x1)}" y1="${r2(l.y1)}" x2="${r2(l.x2)}" y2="${r2(l.y2)}">${st}</linearGradient>`;
  } else {
    const { cx, cy, rx, ry } = radialRadii(g, w, h);
    const tf = rx === ry ? "" : ` gradientTransform="translate(${r2(cx)} ${r2(cy)}) scale(1 ${+(ry / rx).toFixed(5)}) translate(${r2(-cx)} ${r2(-cy)})"`;
    def = `<radialGradient id="g" gradientUnits="userSpaceOnUse" cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(rx)}"${tf}>${st}</radialGradient>`;
  }
  return wrap(w, h, def + gr.defs, `<rect width="${w}" height="${h}" fill="url(#g)"/>${gr.body}`);
}

export const meshSvgOf = (g: GState, w: number, h: number) => meshSvg(w, h, g.meshBg, g.mesh, g.blur, g.grain);
export { svgUri };

/** Grain overlay tile for previews (an SVG data URI used as a CSS background). */
export const GRAIN_TILE = `url("${svgUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="200" height="200" filter="url(#n)"/></svg>`,
)}")`;

/* ---------------------------------------------------------------- URL codec */

const H6 = /^[0-9a-f]{6}$/i;
export const encStops = (s: Stop[]) => sorted(s).map((x) => `${hex(rgbOf(x.c)).slice(1)}-${r2(x.p)}`).join("_");
export function decStops(raw: string): Stop[] | null {
  const out: Stop[] = [];
  for (const part of raw.split("_").slice(0, 12)) {
    const [c, p] = part.split("-");
    const n = Number(p);
    if (!H6.test(c ?? "") || !Number.isFinite(n)) return null;
    out.push({ c: `#${c.toLowerCase()}`, p: Math.min(100, Math.max(0, n)) });
  }
  return out.length >= 2 ? out : null;
}
export const encMesh = (m: MeshPoint[]) => m.map((p) => `${p.x}-${p.y}-${p.r}-${p.color.replace("#", "")}`).join("_");
export function decMesh(raw: string): MeshPoint[] | null {
  const out: MeshPoint[] = [];
  for (const part of raw.split("_").slice(0, 10)) {
    const [x, y, r, c] = part.split("-");
    if (!H6.test(c ?? "") || ![x, y, r].every((v) => Number.isFinite(Number(v)))) return null;
    out.push({ x: Math.min(100, Math.max(0, +x)), y: Math.min(100, Math.max(0, +y)), r: Math.min(100, Math.max(5, +r)), color: `#${c.toLowerCase()}` });
  }
  return out.length ? out : null;
}

/* ---------------------------------------------------------------- presets */

export const DEFAULT: GState = {
  kind: "linear",
  angle: 135,
  cx: 50,
  cy: 50,
  shape: "circle",
  repeat: false,
  stops: [
    { c: "#2563eb", p: 0 },
    { c: "#a855f7", p: 50 },
    { c: "#f43f5e", p: 100 },
  ],
  space: "oklch",
  grain: 0,
  mesh: [
    { x: 18, y: 22, r: 55, color: "#f97316" },
    { x: 82, y: 18, r: 50, color: "#ec4899" },
    { x: 70, y: 85, r: 60, color: "#8b5cf6" },
    { x: 20, y: 80, r: 45, color: "#06b6d4" },
  ],
  meshBg: "#fde7d9",
  blur: 60,
};

type P = { id: string; g: Partial<GState> };
const st = (...a: [string, number][]) => a.map(([c, p]) => ({ c, p }));
export const PRESETS: P[] = [
  { id: "aurora", g: { kind: "linear", angle: 135, stops: st(["#2563eb", 0], ["#a855f7", 50], ["#f43f5e", 100]), space: "oklch" } },
  { id: "ocean", g: { kind: "linear", angle: 160, stops: st(["#0ea5e9", 0], ["#1e3a8a", 100]), space: "oklab" } },
  { id: "sunset", g: { kind: "linear", angle: 120, stops: st(["#f97316", 0], ["#ec4899", 55], ["#8b5cf6", 100]), space: "oklch" } },
  { id: "mint", g: { kind: "linear", angle: 160, stops: st(["#d9f99d", 0], ["#34d399", 100]), space: "oklab" } },
  { id: "peach", g: { kind: "linear", angle: 45, stops: st(["#fde68a", 0], ["#fca5a5", 100]), space: "oklab", grain: 0.25 } },
  { id: "night", g: { kind: "radial", cx: 30, cy: 20, shape: "circle", stops: st(["#4f46e5", 0], ["#0f172a", 70]), space: "oklab", grain: 0.2 } },
  { id: "glow", g: { kind: "radial", cx: 50, cy: 100, shape: "ellipse", stops: st(["#fef08a", 0], ["#f97316", 35], ["#7c2d12", 100]), space: "oklch" } },
  { id: "rainbow", g: { kind: "conic", angle: 0, cx: 50, cy: 50, stops: st(["#ef4444", 0], ["#eab308", 25], ["#22c55e", 50], ["#3b82f6", 75], ["#ef4444", 100]), space: "oklch" } },
  { id: "stripes", g: { kind: "linear", angle: 45, repeat: true, stops: st(["#0f172a", 0], ["#0f172a", 6], ["#334155", 6], ["#334155", 12]), space: "srgb" } },
  { id: "lime", g: { kind: "mesh", meshBg: "#030712", blur: 70, grain: 0.18, mesh: [{ x: 15, y: 20, r: 45, color: "#a3e635" }, { x: 60, y: 45, r: 40, color: "#4d7c0f" }, { x: 85, y: 80, r: 35, color: "#bef264" }] } },
  { id: "candy", g: { kind: "mesh", meshBg: "#fdf2f8", blur: 60, grain: 0.1, mesh: DEFAULT.mesh } },
  { id: "dusk", g: { kind: "mesh", meshBg: "#1e1b4b", blur: 65, grain: 0.22, mesh: [{ x: 25, y: 30, r: 50, color: "#7c3aed" }, { x: 80, y: 25, r: 45, color: "#db2777" }, { x: 55, y: 85, r: 55, color: "#2563eb" }] } },
];

export const thumbStyle = (g: GState) => previewStyle(g, false);
