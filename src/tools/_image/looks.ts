// Ready-made looks per effect (design-adopt, 2026-12-06): partial parameter sets shown as a thumbnail gallery,
// rendered from the user's own photo. The first look of each list is the effect's defaults (so "back to default" is
// one click). Missing keys keep the effect default. Labels are built from the tool's own parameter strings.
import { EFFECTS, defaults, type Values } from "./effects";

const L: Record<string, Values[]> = {
  grayscale: [{ method: "luminance" }, { method: "average" }, { method: "red" }, { method: "blue" }, { amount: 60 }, { amount: 30 }],
  sepia: [{ amount: 100 }, { amount: 70 }, { amount: 40 }, { amount: 20 }],
  invert: [{ amount: 100 }, { amount: 75 }, { amount: 50 }, { amount: 25 }],
  duotone: [
    { dark: "#1e1b4b", light: "#fb7185" },
    { dark: "#0f172a", light: "#38bdf8" },
    { dark: "#3b0764", light: "#fde047" },
    { dark: "#052e16", light: "#bef264" },
    { dark: "#7f1d1d", light: "#fed7aa" },
    { dark: "#111111", light: "#f5f5f4" },
    { dark: "#172554", light: "#f472b6" },
    { dark: "#1c1917", light: "#fbbf24" },
  ],
  posterize: [{ levels: 4 }, { levels: 2 }, { levels: 3 }, { levels: 6 }, { levels: 3, mono: true }, { levels: 8 }],
  threshold: [{ threshold: 128 }, { threshold: 96 }, { threshold: 160 }, { dark: "#1e3a8a", light: "#fef3c7" }, { dark: "#7c2d12", light: "#ffedd5" }, { invert: true }],
  emboss: [{ strength: 2 }, { strength: 4 }, { direction: "t" }, { color: true }],
  edges: [{ strength: 100 }, { invert: false }, { color: true, invert: false }, { threshold: 40 }, { strength: 250 }],
  sketch: [{ radius: 10, darkness: 60 }, { radius: 4, darkness: 90 }, { radius: 20, darkness: 40 }, { radius: 14, darkness: 110 }, { color: true }, { radius: 6, darkness: 60, color: true }],
  halftone: [
    { size: 10, angle: 45 },
    { size: 6, angle: 15 },
    { size: 14, shape: "square" },
    { size: 8, shape: "line", angle: 0 },
    { size: 8, mode: "color" },
    { ink: "#1d4ed8", paper: "#fef9c3" },
    { ink: "#be123c", paper: "#fff1f2", size: 7 },
    { size: 20, angle: 30 },
  ],
  pixelate: [{ size: 12 }, { size: 6 }, { size: 24 }, { size: 10, levels: 4 }, { size: 16, grid: true }, { size: 40 }],
  colorize: [{ color: "#ea580c" }, { color: "#2563eb" }, { color: "#16a34a" }, { color: "#db2777" }, { color: "#7c3aed", mode: "wash" }, { color: "#ca8a04", amount: 45 }],
  vignette: [{ amount: 60 }, { amount: 90, size: 30 }, { amount: 40, softness: 100 }, { color: "#ffffff", amount: 70 }, { color: "#2b1a0a", amount: 55 }],
  grain: [{ amount: 25, size: 1 }, { amount: 12, size: 1 }, { amount: 45, size: 2 }, { amount: 70, size: 3 }, { amount: 30, mono: false }, { amount: 55, size: 1.5, mono: false }],
  blur: [{ radius: 8 }, { radius: 3 }, { radius: 20 }, { radius: 45 }],
  sharpen: [{ amount: 80 }, { amount: 150 }, { amount: 50, radius: 2 }, { amount: 250, radius: 1.5 }],
  gamma: [{ gamma: 1.4 }, { gamma: 0.7 }, { gamma: 2.2 }, { gamma: 1.6, channel: "blue" }, { gamma: 1.6, channel: "red" }],
  solarize: [{ threshold: 128 }, { threshold: 64 }, { threshold: 192 }],
  hueShift: [{ hue: 90 }, { hue: 180 }, { hue: -60 }, { hue: 30, saturation: 150 }, { hue: 0, saturation: 40 }],
  dither: [{ method: "floyd" }, { method: "atkinson" }, { method: "bayer" }, { palette: "color", levels: 4 }, { palette: "color", method: "bayer", levels: 3 }],
  rgbSplit: [{ offset: 8, angle: 0 }, { offset: 16, angle: 45 }, { offset: 4, angle: 90 }, { offset: 30, angle: 0 }],
};

/** Full value sets for an effect's looks (defaults merged in). */
export function looksOf(id: string): { look: Values; values: Values }[] {
  const fx = EFFECTS[id];
  if (!fx) return [];
  const base = defaults(fx);
  return (L[id] ?? []).map((look) => ({ look, values: { ...base, ...look } }));
}

/** Index of the look whose values equal `v`, or -1. */
export function lookIndex(id: string, v: Values) {
  return looksOf(id).findIndex((l) => Object.keys(l.values).every((k) => l.values[k] === v[k]));
}
