// Colour maths for the design pack. Builds on the shared ../color helper (read-only).
import { parseColor as baseParse, hslToRgb, rgbToHsl, toHex, toOklch, contrast, luminance, type RGB } from "../color";
export { hslToRgb, rgbToHsl, toHex, toOklch, contrast, luminance, type RGB };

const NAMED: Record<string, string> = {
  black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00", orange: "#ffa500",
  purple: "#800080", pink: "#ffc0cb", gray: "#808080", grey: "#808080", cyan: "#00ffff", magenta: "#ff00ff", transparent: "#00000000",
  navy: "#000080", teal: "#008080", lime: "#00ff00", maroon: "#800000", olive: "#808000", silver: "#c0c0c0", gold: "#ffd700",
  indigo: "#4b0082", violet: "#ee82ee", coral: "#ff7f50", salmon: "#fa8072", tomato: "#ff6347", crimson: "#dc143c", turquoise: "#40e0d0",
  aqua: "#00ffff", fuchsia: "#ff00ff", beige: "#f5f5dc", brown: "#a52a2a", chocolate: "#d2691e", khaki: "#f0e68c", lavender: "#e6e6fa",
  rebeccapurple: "#663399", slategray: "#708090", skyblue: "#87ceeb", steelblue: "#4682b4", tan: "#d2b48c", wheat: "#f5deb3",
};

/** Parse HEX, rgb(), hsl(), hsv(), oklch() or a common CSS colour name. */
export function parseColor(input: string): RGB | null {
  const s = input.trim().toLowerCase();
  if (NAMED[s]) return baseParse(NAMED[s]);
  const base = baseParse(s);
  if (base) return base;
  let m = s.match(/^hsva?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%?[\s,]+([\d.]+)%?(?:[\s,/]+([\d.]+%?))?\s*\)$/);
  if (m) return { ...hsvToRgb(+m[1], +m[2], +m[3]), a: alpha(m[4]) };
  m = s.match(/^oklch\(\s*([\d.]+)(%?)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:deg)?(?:[\s,/]+([\d.]+%?))?\s*\)$/);
  if (m) {
    const L = m[2] ? +m[1] / 100 : +m[1];
    return { ...oklchToRgb(L, +m[3], +m[4]), a: alpha(m[5]) };
  }
  return null;
}
const alpha = (s?: string) => (s === undefined ? 1 : s.endsWith("%") ? parseFloat(s) / 100 : +s);

export const clamp = (v: number, lo = 0, hi = 255) => Math.min(hi, Math.max(lo, v));
export const rgb = (r: number, g: number, b: number, a = 1): RGB => ({ r: clamp(Math.round(r)), g: clamp(Math.round(g)), b: clamp(Math.round(b)), a });
export const hex = (c: RGB) => toHex({ ...c, r: clamp(Math.round(c.r)), g: clamp(Math.round(c.g)), b: clamp(Math.round(c.b)) });
/** Opaque #rrggbb (for <input type=color>). */
export const hex6 = (c: RGB | null) => (c ? hex({ ...c, a: 1 }) : "#000000");
export const fromHex = (h: string): RGB => parseColor(h) ?? { r: 0, g: 0, b: 0, a: 1 };

export function rgbToHsv({ r, g, b }: RGB) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round(h * 60), s: Math.round(max ? (d / max) * 100 : 0), v: Math.round(max * 100) };
}
export function hsvToRgb(h: number, s: number, v: number) {
  s /= 100; v /= 100;
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return { r: Math.round(f(5) * 255), g: Math.round(f(3) * 255), b: Math.round(f(1) * 255) };
}
export function rgbToCmyk({ r, g, b }: RGB) {
  const R = r / 255, G = g / 255, B = b / 255, k = 1 - Math.max(R, G, B);
  if (k >= 1) return { c: 0, m: 0, y: 0, k: 100 };
  const p = (x: number) => Math.round(((1 - x - k) / (1 - k)) * 100);
  return { c: p(R), m: p(G), y: p(B), k: Math.round(k * 100) };
}

const toLin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLin = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
export { toLin, fromLin };

export function rgbToOklab({ r, g, b }: RGB) {
  const [R, G, B] = [toLin(r), toLin(g), toLin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s };
}
export function oklabToRgb(L: number, A: number, Bb: number) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * Bb) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * Bb) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * Bb) ** 3;
  return {
    r: clamp(Math.round(fromLin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s))),
    g: clamp(Math.round(fromLin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s))),
    b: clamp(Math.round(fromLin(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s))),
  };
}
export function oklchToRgb(L: number, C: number, H: number) {
  const h = (H * Math.PI) / 180;
  return oklabToRgb(L, C * Math.cos(h), C * Math.sin(h));
}

/** Mix two colours in OKLab (t = 0 gives a, 1 gives b). */
export function mix(a: RGB, b: RGB, t: number): RGB {
  const x = rgbToOklab(a), y = rgbToOklab(b);
  return { ...oklabToRgb(x.L + (y.L - x.L) * t, x.A + (y.A - x.A) * t, x.B + (y.B - x.B) * t), a: a.a + (b.a - a.a) * t };
}
/** Mix in sRGB. */
export const mixRgb = (a: RGB, b: RGB, t: number): RGB => rgb(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t, a.a + (b.a - a.a) * t);

export const rotateHue = (c: RGB, deg: number): RGB => {
  const h = rgbToHsl(c);
  return { ...hslToRgb((((h.h + deg) % 360) + 360) % 360, h.s, h.l), a: c.a };
};
export const setLightness = (c: RGB, l: number): RGB => {
  const h = rgbToHsl(c);
  return { ...hslToRgb(h.h, h.s, clamp(l, 0, 100)), a: c.a };
};
/** Black or white, whichever reads better on c. */
export const readableOn = (c: RGB) => (contrast(c, { r: 0, g: 0, b: 0, a: 1 }) >= contrast(c, { r: 255, g: 255, b: 255, a: 1 }) ? "#000000" : "#ffffff");

export const rgba = (c: RGB, a: number) => `rgb(${c.r} ${c.g} ${c.b} / ${+a.toFixed(3)})`;
export const cssRgb = (c: RGB) => (c.a < 1 ? `rgb(${c.r} ${c.g} ${c.b} / ${+c.a.toFixed(3)})` : `rgb(${c.r} ${c.g} ${c.b})`);

/** Tailwind-like 50..950 scale around a base colour, built in OKLCH. */
export function scale(base: RGB): { step: number; color: RGB }[] {
  const o = toOklch(base);
  const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
  const L = [0.975, 0.94, 0.88, 0.8, 0.71, 0.62, 0.53, 0.45, 0.38, 0.31, 0.22];
  const cMul = [0.15, 0.3, 0.55, 0.8, 0.95, 1, 0.95, 0.85, 0.72, 0.6, 0.45];
  return steps.map((step, i) => ({ step, color: { ...oklchToRgb(L[i], Math.max(0.005, o.c * cMul[i]), o.h), a: 1 } }));
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const randomColor = (r: () => number = Math.random): RGB => ({ ...hslToRgb(Math.floor(r() * 360), 55 + Math.floor(r() * 35), 45 + Math.floor(r() * 20)), a: 1 });

/** Colour-vision-deficiency simulation (Machado 2009, severity 1) in linear RGB. */
export type CVD = "protanopia" | "deuteranopia" | "tritanopia" | "achromatopsia" | "protanomaly" | "deuteranomaly" | "tritanomaly";
const CVD_M: Record<string, number[]> = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
  protanomaly: [0.458064, 0.679578, -0.137642, 0.092785, 0.846313, 0.060902, -0.007494, -0.016807, 1.024301],
  deuteranomaly: [0.547494, 0.607765, -0.155259, 0.181692, 0.781742, 0.036566, -0.01041, 0.027275, 0.983136],
  tritanomaly: [1.017277, 0.027029, -0.044306, -0.006113, 0.958479, 0.047634, 0.006379, 0.248708, 0.744913],
};
/** Returns a function mapping (r,g,b) 0-255 to simulated (r,g,b). Uses a lookup table for speed. */
export function cvdFn(kind: CVD) {
  const lin = new Float32Array(256);
  for (let i = 0; i < 256; i++) lin[i] = toLin(i);
  const out = (v: number) => clamp(Math.round(fromLin(Math.min(1, Math.max(0, v)))));
  if (kind === "achromatopsia")
    return (r: number, g: number, b: number): [number, number, number] => {
      const y = out(0.2126 * lin[r] + 0.7152 * lin[g] + 0.0722 * lin[b]);
      return [y, y, y];
    };
  const m = CVD_M[kind];
  return (r: number, g: number, b: number): [number, number, number] => {
    const R = lin[r], G = lin[g], B = lin[b];
    return [out(m[0] * R + m[1] * G + m[2] * B), out(m[3] * R + m[4] * G + m[5] * B), out(m[6] * R + m[7] * G + m[8] * B)];
  };
}

/** Dominant colours by k-means on a downsampled pixel set. Returns colours sorted by share. */
export function dominantColors(data: Uint8ClampedArray, k: number, seed = 1): { color: RGB; share: number }[] {
  const px: number[][] = [];
  const step = Math.max(1, Math.floor(data.length / 4 / 40000));
  for (let i = 0; i < data.length; i += 4 * step) if (data[i + 3] > 125) px.push([data[i], data[i + 1], data[i + 2]]);
  if (!px.length) return [];
  const r = rng(seed);
  // k-means++ init
  const cents: number[][] = [px[Math.floor(r() * px.length)]];
  const d2 = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  while (cents.length < k) {
    const ds = px.map((p) => Math.min(...cents.map((c) => d2(p, c))));
    const sum = ds.reduce((a, b) => a + b, 0);
    if (!sum) break;
    let x = r() * sum, i = 0;
    while ((x -= ds[i]) > 0 && i < ds.length - 1) i++;
    cents.push(px[i]);
  }
  const assign = new Int32Array(px.length);
  for (let it = 0; it < 12; it++) {
    const acc = cents.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < px.length; i++) {
      let best = 0, bd = Infinity;
      for (let j = 0; j < cents.length; j++) {
        const d = d2(px[i], cents[j]);
        if (d < bd) (bd = d), (best = j);
      }
      assign[i] = best;
      const a = acc[best];
      a[0] += px[i][0]; a[1] += px[i][1]; a[2] += px[i][2]; a[3]++;
    }
    for (let j = 0; j < cents.length; j++) if (acc[j][3]) cents[j] = [acc[j][0] / acc[j][3], acc[j][1] / acc[j][3], acc[j][2] / acc[j][3]];
  }
  const counts = cents.map(() => 0);
  for (let i = 0; i < px.length; i++) counts[assign[i]]++;
  return cents
    .map((c, j) => ({ color: rgb(c[0], c[1], c[2]), share: counts[j] / px.length }))
    .filter((x) => x.share > 0)
    .sort((a, b) => b.share - a.share);
}
