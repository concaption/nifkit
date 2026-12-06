// Colour maths for the tk-dev-design pack (Tailwind shades, colour mixer) and the colour converter.
// Unclamped float conversions so OKLCH colours can be gamut-mapped into sRGB, plus CSS Color 4 spaces
// (HWB, CIE Lab/LCH with a D50 white, OKLab/OKLCH) and a parser for all of them.
import { parseColor as designParse, type RGB } from "../_design/color";

export type { RGB };
export type Lab = { L: number; a: number; b: number };
export type Lch = { L: number; C: number; H: number };

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.sign(v) * Math.abs(v) ** (1 / 2.4) - 0.055);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const round = (v: number, d: number) => +v.toFixed(d);

/** sRGB 0..255 -> linear 0..1 triple. */
export function rgbToLinear(c: RGB): [number, number, number] {
  return [lin(c.r / 255), lin(c.g / 255), lin(c.b / 255)];
}
/** Linear 0..1 triple -> RGB 0..255 (clamped, rounded). */
export function linearToRgb([r, g, b]: [number, number, number], a = 1): RGB {
  const f = (v: number) => Math.round(clamp01(gam(v)) * 255);
  return { r: f(r), g: f(g), b: f(b), a };
}

/* ------------------------------------------------------------------ OKLab / OKLCH */

export function linearToOklab([R, G, B]: [number, number, number]): Lab {
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s };
}
export function oklabToLinear({ L, a, b }: Lab): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
export const rgbToOklab = (c: RGB) => linearToOklab(rgbToLinear(c));
export function labToLch({ L, a, b }: Lab): Lch {
  const C = Math.hypot(a, b);
  let H = (Math.atan2(b, a) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { L, C, H };
}
export function lchToLab({ L, C, H }: Lch): Lab {
  const h = (H * Math.PI) / 180;
  return { L, a: C * Math.cos(h), b: C * Math.sin(h) };
}
export const rgbToOklch = (c: RGB) => labToLch(rgbToOklab(c));

const EPS = 0.0005;
export const inGamut = (v: [number, number, number]) => v.every((x) => x >= -EPS && x <= 1 + EPS);

/** OKLCH -> sRGB, reducing chroma (binary search) until the colour fits the sRGB gamut. Hue and lightness are kept. */
export function oklchToRgbMapped({ L, C, H }: Lch): { rgb: RGB; C: number; clipped: boolean } {
  L = clamp01(L);
  let v = oklabToLinear(lchToLab({ L, C, H }));
  if (inGamut(v)) return { rgb: linearToRgb(v), C, clipped: false };
  let lo = 0,
    hi = C;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklabToLinear(lchToLab({ L, C: mid, H })))) lo = mid;
    else hi = mid;
  }
  v = oklabToLinear(lchToLab({ L, C: lo, H }));
  return { rgb: linearToRgb(v), C: lo, clipped: true };
}

/* ------------------------------------------------------------------ CIE Lab / LCH (D50, as CSS lab()/lch()) */

const D50 = [0.3457 / 0.3585, 1, (1 - 0.3457 - 0.3585) / 0.3585];
function linearToXyzD50([r, g, b]: [number, number, number]): [number, number, number] {
  // sRGB linear -> XYZ D65 -> Bradford -> D50 (CSS Color 4 matrices, combined)
  const x = 0.4360747 * r + 0.3850649 * g + 0.1430804 * b;
  const y = 0.2225045 * r + 0.7168786 * g + 0.0606169 * b;
  const z = 0.0139322 * r + 0.0971045 * g + 0.7141733 * b;
  return [x, y, z];
}
function xyzD50ToLinear([x, y, z]: [number, number, number]): [number, number, number] {
  return [3.1338561 * x - 1.6168667 * y - 0.4906146 * z, -0.9787684 * x + 1.9161415 * y + 0.033454 * z, 0.0719453 * x - 0.2289914 * y + 1.4052427 * z];
}
const K = 24389 / 27,
  E = 216 / 24389;
export function rgbToLab(c: RGB): Lab {
  const [x, y, z] = linearToXyzD50(rgbToLinear(c)).map((v, i) => v / D50[i]);
  const f = (t: number) => (t > E ? Math.cbrt(t) : (K * t + 16) / 116);
  const fx = f(x),
    fy = f(y),
    fz = f(z);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}
export function labToRgb({ L, a, b }: Lab, alpha = 1): RGB {
  const fy = (L + 16) / 116,
    fx = fy + a / 500,
    fz = fy - b / 200;
  const inv = (t: number) => (t ** 3 > E ? t ** 3 : (116 * t - 16) / K);
  const xyz: [number, number, number] = [inv(fx) * D50[0], (L > K * E ? fy ** 3 : L / K) * D50[1], inv(fz) * D50[2]];
  return linearToRgb(xyzD50ToLinear(xyz), alpha);
}

/* ------------------------------------------------------------------ HWB */

export function rgbToHwb({ r, g, b }: RGB) {
  const R = r / 255,
    G = g / 255,
    B = b / 255;
  const max = Math.max(R, G, B),
    min = Math.min(R, G, B),
    d = max - min;
  let h = 0;
  if (d) h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: Math.round(h * 60) % 360, w: Math.round(min * 100), b: Math.round((1 - max) * 100) };
}
export function hwbToRgb(h: number, w: number, bl: number, a = 1): RGB {
  w /= 100;
  bl /= 100;
  if (w + bl >= 1) {
    const g = Math.round((w / (w + bl)) * 255);
    return { r: g, g, b: g, a };
  }
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const v = 0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); // hsl(h 100% 50%) channel
    return Math.round((v * (1 - w - bl) + w) * 255);
  };
  return { r: f(0), g: f(8), b: f(4), a };
}

/* ------------------------------------------------------------------ Parsing */

const num = String.raw`(-?[\d.]+(?:e-?\d+)?)`;
const pct = (s: string, full = 1) => (s.endsWith("%") ? (parseFloat(s) / 100) * full : parseFloat(s));
const alphaOf = (s?: string) => (s === undefined || s === "" ? 1 : s.endsWith("%") ? parseFloat(s) / 100 : +s);
function fn(s: string, name: string): string[] | null {
  const m = s.match(new RegExp(`^${name}\\(\\s*(.+?)\\s*\\)$`));
  if (!m) return null;
  const [main, al] = m[1].split("/").map((x) => x.trim());
  const parts = main.split(/[\s,]+/).filter(Boolean);
  if (parts.length === 4 && al === undefined) return parts; // legacy comma alpha
  return al !== undefined ? [...parts, al] : parts;
}
const deg = (s: string) => {
  const v = parseFloat(s);
  if (s.endsWith("turn")) return v * 360;
  if (s.endsWith("rad")) return (v * 180) / Math.PI;
  return v;
};

/**
 * Parse any common colour: HEX, rgb(), hsl(), hsv(), hwb(), lab(), lch(), oklab(), oklch(), cmyk(), CSS names,
 * and bare "r, g, b" triples. Returns null when it cannot be read.
 */
export function parseAny(input: string): RGB | null {
  const s = input.trim().toLowerCase().replace(/;$/, "");
  if (!s) return null;
  let p = fn(s, "hwb");
  if (p && p.length >= 3) return hwbToRgb(deg(p[0]), parseFloat(p[1]), parseFloat(p[2]), alphaOf(p[3]));
  p = fn(s, "lab");
  if (p && p.length >= 3) return labToRgb({ L: pct(p[0], 100), a: pct(p[1], 125), b: pct(p[2], 125) }, alphaOf(p[3]));
  p = fn(s, "lch");
  if (p && p.length >= 3) return labToRgb(lchToLab({ L: pct(p[0], 100), C: pct(p[1], 150), H: deg(p[2]) }), alphaOf(p[3]));
  p = fn(s, "oklab");
  if (p && p.length >= 3) return { ...linearToRgb(oklabToLinear({ L: pct(p[0]), a: pct(p[1], 0.4), b: pct(p[2], 0.4) })), a: alphaOf(p[3]) };
  p = fn(s, "oklch");
  if (p && p.length >= 3) return { ...linearToRgb(oklabToLinear(lchToLab({ L: pct(p[0]), C: pct(p[1], 0.4), H: deg(p[2]) }))), a: alphaOf(p[3]) };
  p = fn(s, "device-cmyk") ?? fn(s, "cmyk");
  if (p && p.length >= 4) {
    const [c, m, y, k] = p.slice(0, 4).map((x) => (x.endsWith("%") ? parseFloat(x) / 100 : parseFloat(x) > 1 ? parseFloat(x) / 100 : parseFloat(x)));
    const f = (x: number) => Math.round(255 * (1 - x) * (1 - k));
    return { r: f(c), g: f(m), b: f(y), a: 1 };
  }
  const d = designParse(s);
  if (d) return d;
  const t = s.match(new RegExp(`^${num}[\\s,]+${num}[\\s,]+${num}$`));
  if (t) {
    const v = [+t[1], +t[2], +t[3]];
    if (v.every((x) => x >= 0 && x <= 255)) return { r: Math.round(v[0]), g: Math.round(v[1]), b: Math.round(v[2]), a: 1 };
  }
  return null;
}

/* ------------------------------------------------------------------ Formatting */

const a4 = (a: number) => (a < 1 ? ` / ${round(a, 3)}` : "");
export const fmtHwb = (c: RGB) => {
  const h = rgbToHwb(c);
  return `hwb(${h.h} ${h.w}% ${h.b}%${a4(c.a)})`;
};
export const fmtLab = (c: RGB) => {
  const l = rgbToLab(c);
  return `lab(${round(l.L, 2)}% ${round(l.a, 2)} ${round(l.b, 2)}${a4(c.a)})`;
};
export const fmtLch = (c: RGB) => {
  const l = labToLch(rgbToLab(c));
  return `lch(${round(l.L, 2)}% ${round(l.C, 2)} ${l.C < 0.01 ? 0 : round(l.H, 2)}${a4(c.a)})`;
};
export const fmtOklab = (c: RGB) => {
  const o = rgbToOklab(c);
  return `oklab(${round(o.L * 100, 2)}% ${round(o.a, 4)} ${round(o.b, 4)}${a4(c.a)})`;
};
/** Tailwind v4 style: oklch(62.3% 0.214 259.815). */
export const fmtOklch = (o: Lch, alpha = 1) => `oklch(${round(o.L * 100, 1)}% ${round(o.C, 3)} ${o.C < 0.0005 ? 0 : round(o.H, 2)}${a4(alpha)})`;

/* ------------------------------------------------------------------ Mixing */

export type MixSpace = "srgb" | "srgb-linear" | "oklab" | "oklch";
const lerp = (x: number, y: number, t: number) => x + (y - x) * t;

/** Mix a and b in a space; t = share of b (0 gives a, 1 gives b). OKLCH uses the shorter hue arc, like CSS color-mix(). */
export function mix2(a: RGB, b: RGB, t: number, space: MixSpace): RGB {
  if (space === "srgb") return { r: Math.round(lerp(a.r, b.r, t)), g: Math.round(lerp(a.g, b.g, t)), b: Math.round(lerp(a.b, b.b, t)), a: 1 };
  if (space === "srgb-linear") {
    const x = rgbToLinear(a),
      y = rgbToLinear(b);
    return linearToRgb([lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t)]);
  }
  const x = rgbToOklab(a),
    y = rgbToOklab(b);
  if (space === "oklab") return linearToRgb(oklabToLinear({ L: lerp(x.L, y.L, t), a: lerp(x.a, y.a, t), b: lerp(x.b, y.b, t) }));
  const p = labToLch(x),
    q = labToLch(y);
  // Powerless hue: a grey takes the other colour's hue.
  let h1 = p.C < 0.0004 ? q.H : p.H;
  let h2 = q.C < 0.0004 ? p.H : q.H;
  if (h2 - h1 > 180) h1 += 360;
  else if (h1 - h2 > 180) h2 += 360;
  const H = (((lerp(h1, h2, t) % 360) + 360) % 360);
  return oklchToRgbMapped({ L: lerp(p.L, q.L, t), C: lerp(p.C, q.C, t), H }).rgb;
}

/** Weighted mix of many colours, folded pairwise (the same result as nested CSS color-mix()). Weights need not sum to 100. */
export function mixMany(items: { color: RGB; weight: number }[], space: MixSpace): RGB | null {
  const xs = items.filter((x) => x.weight > 0);
  if (!xs.length) return null;
  let acc = xs[0].color,
    w = xs[0].weight;
  for (const x of xs.slice(1)) {
    acc = mix2(acc, x.color, x.weight / (w + x.weight), space);
    w += x.weight;
  }
  return acc;
}

/** CSS for the same mix: nested color-mix() with percentages. */
export function colorMixCss(items: { css: string; weight: number }[], space: MixSpace): string {
  const xs = items.filter((x) => x.weight > 0);
  if (!xs.length) return "";
  if (xs.length === 1) return xs[0].css;
  let acc = xs[0].css,
    w = xs[0].weight;
  for (const x of xs.slice(1)) {
    const total = w + x.weight;
    const p = round((w / total) * 100, 2),
      q = round(100 - p, 2);
    acc = `color-mix(in ${space}, ${acc} ${p}%, ${x.css} ${q}%)`;
    w = total;
  }
  return acc;
}

/** Evenly spaced colours along a path through the given colours (first and last included). */
export function ramp(colors: RGB[], steps: number, space: MixSpace): RGB[] {
  if (colors.length < 2) return colors.slice();
  const n = Math.max(2, steps);
  const segs = colors.length - 1;
  return Array.from({ length: n }, (_, i) => {
    const pos = (i / (n - 1)) * segs;
    const k = Math.min(segs - 1, Math.floor(pos));
    return mix2(colors[k], colors[k + 1], pos - k, space);
  });
}

/* ------------------------------------------------------------------ Tailwind scale */

export const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
export type Step = (typeof STEPS)[number];
/** Lightness and relative chroma per step, read off Tailwind v4's default palette (averaged over the chromatic families). */
const TARGET_L = [0.971, 0.936, 0.885, 0.808, 0.704, 0.637, 0.577, 0.505, 0.444, 0.396, 0.258];
const C_MUL = [0.055, 0.135, 0.26, 0.48, 0.81, 1, 1.03, 0.9, 0.75, 0.6, 0.39];

export type ScaleOpts = { pin: Step | "auto"; hueShift: number; chroma: number };
export type Shade = { step: Step; rgb: RGB; hex: string; oklch: Lch; clipped: boolean; pinned: boolean };

/** Step whose target lightness is closest to the colour's. */
export function nearestStep(c: RGB): Step {
  const L = rgbToOklch(c).L;
  let best = 0;
  TARGET_L.forEach((t, i) => {
    if (Math.abs(t - L) < Math.abs(TARGET_L[best] - L)) best = i;
  });
  return STEPS[best];
}

const hex2 = (c: RGB) => "#" + [c.r, c.g, c.b].map((x) => x.toString(16).padStart(2, "0")).join("");

/**
 * A 50..950 scale around one colour, built in OKLCH. The input sits exactly at the pinned step; lighter steps keep
 * their distance to white in proportion and darker steps their distance to black, so the curve stays smooth.
 * Chroma follows Tailwind's bell curve relative to the input, times `chroma`; out-of-gamut steps lose chroma until
 * they fit sRGB. `hueShift` (degrees) rotates light steps one way and dark steps the other.
 */
export function tailwindScale(base: RGB, o: ScaleOpts): Shade[] {
  const src = rgbToOklch({ ...base, a: 1 });
  const pin = o.pin === "auto" ? nearestStep(base) : o.pin;
  const pi = STEPS.indexOf(pin);
  const tp = TARGET_L[pi];
  const L0 = src.L;
  return STEPS.map((step, i) => {
    if (i === pi) {
      const rgb = { r: base.r, g: base.g, b: base.b, a: 1 };
      return { step, rgb, hex: hex2(rgb), oklch: src, clipped: false, pinned: true };
    }
    const t = TARGET_L[i];
    let L = i < pi ? 1 - (1 - t) * ((1 - L0) / Math.max(1e-6, 1 - tp)) : t * (L0 / Math.max(1e-6, tp));
    L = Math.min(0.995, Math.max(0.05, L));
    const C = (src.C * C_MUL[i] * o.chroma) / C_MUL[pi];
    const H = (((src.H + (o.hueShift * (pi - i)) / 10) % 360) + 360) % 360;
    const m = oklchToRgbMapped({ L, C, H });
    return { step, rgb: m.rgb, hex: hex2(m.rgb), oklch: { L, C: m.C, H }, clipped: m.clipped, pinned: false };
  });
}

/** Tailwind's default palette, the 500 step of each family (v3 hex values), for "closest family". */
export const TW_500: [string, string][] = [
  ["slate", "#64748b"], ["gray", "#6b7280"], ["zinc", "#71717a"], ["neutral", "#737373"], ["stone", "#78716c"],
  ["red", "#ef4444"], ["orange", "#f97316"], ["amber", "#f59e0b"], ["yellow", "#eab308"], ["lime", "#84cc16"],
  ["green", "#22c55e"], ["emerald", "#10b981"], ["teal", "#14b8a6"], ["cyan", "#06b6d4"], ["sky", "#0ea5e9"],
  ["blue", "#3b82f6"], ["indigo", "#6366f1"], ["violet", "#8b5cf6"], ["purple", "#a855f7"], ["fuchsia", "#d946ef"],
  ["pink", "#ec4899"], ["rose", "#f43f5e"],
];
/** Closest Tailwind family by hue and chroma (lightness ignored: any step of a family counts). */
export function closestFamily(c: RGB): string {
  const x = rgbToOklab(c);
  let best = "",
    d = Infinity;
  for (const [name, h] of TW_500) {
    const y = rgbToOklab(designParse(h)!);
    const dd = Math.hypot(x.a - y.a, x.b - y.b);
    if (dd < d) {
      d = dd;
      best = name;
    }
  }
  return best;
}
