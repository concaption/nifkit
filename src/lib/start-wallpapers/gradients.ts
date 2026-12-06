// Gradient wallpapers: named, hand-picked palettes (linear, radial, conic and four-corner mesh), plus a few that
// follow the user's accent colour through the --fx-brand-* CSS variables.
import type { Entry } from "./types";

const L = (a: number, ...c: string[]) => `linear-gradient(${a}deg, ${c.join(", ")})`;
const R = (at: string, c: string, s = "60% 60%") => `radial-gradient(${s} at ${at}, ${c}, transparent 70%)`;
/** Soft blobs of colour over a base (the base can itself be a gradient). */
const M = (base: string, ...blobs: [string, string][]) => [...blobs.map(([at, c]) => R(at, c)), base].join(", ");
const C = (from: number, at: string, ...c: string[]) => `conic-gradient(from ${from}deg at ${at}, ${c.join(", ")})`;
/** Accent colours, as set by the site palette (also in dark mode). */
const A = (a: number) => `rgb(var(--fx-brand-primary) / ${a})`;
const H = (a: number) => `rgb(var(--fx-brand-primary-hover) / ${a})`;
const S = (a: number) => `rgb(var(--fx-brand-primary-strong) / ${a})`;
const VIGNETTE = "radial-gradient(120% 90% at 50% 45%, transparent 40%, rgb(0 0 0 / 0.45))";

/** [id, dark, css] */
export const GRADIENTS: Entry[] = [
  ["sunrise", 0, L(170, "#fde2c4", "#f9b9a7 45%", "#d9a7e0")],
  ["lagoon", 0, L(135, "#c6f6ee", "#94dcf2 50%", "#8fb1f7")],
  ["peach", 0, M("#fff3ea", ["10% 10%", "#ffc9b0"], ["90% 20%", "#ffb8c6"], ["80% 90%", "#ffe0a8"], ["15% 85%", "#ffd3c2"])],
  ["mint", 0, L(150, "#ecfbf3", "#c3f0da 50%", "#9fe2cf")],
  ["lavender", 0, M("#f5f1ff", ["0% 0%", "#dcd0ff"], ["100% 30%", "#f3d1f4"], ["30% 100%", "#c9d8ff"])],
  ["cotton-candy", 0, L(120, "#fbc8ec", "#c4d0f4 55%", "#a8d8f0")],
  ["citrus", 0, L(135, "#fff7c2", "#ffd8a8 50%", "#ffb199")],
  ["sky", 0, L(180, "#9fc5fb", "#cbe7fb 60%", "#eef7ff")],
  ["rose-gold", 0, L(135, "#f8e1d6", "#ecbfbf 50%", "#d7a6ac")],
  ["sage", 0, L(160, "#eef1e6", "#d3dcc8 50%", "#b2c2a8")],
  ["sand", 0, M("#f6eee2", ["20% 0%", "#f0d9b5"], ["100% 60%", "#ead2c0"], ["0% 100%", "#e8e0cc"])],
  ["seafoam", 0, M("#eafaf6", ["50% 0%", "#b5ecdf"], ["0% 100%", "#bde3f2"], ["100% 100%", "#d1f2c9"])],
  ["dawn", 0, `radial-gradient(90% 70% at 50% 110%, rgb(255 255 255 / 0.5), transparent 70%), ${C(200, "50% 120%", "#ffd3b6", "#ffaaa5", "#dcc6f5", "#b8e0f6", "#ffd3b6")}`],
  ["mist", 0, L(180, "#eef2f3", "#dfe4ec 60%", "#cfd6e4")],
  ["bloom", 0, M("#fff6f8", ["0% 20%", "#ffc4d6"], ["70% 0%", "#ffe6a7"], ["100% 80%", "#ffb3c1"], ["20% 100%", "#fde2e4"])],
  ["pastel-rainbow", 0, M("#fffdf9", ["0% 0%", "#ffd6e0"], ["50% 0%", "#ffefc2"], ["100% 20%", "#d6f5d6"], ["100% 100%", "#cde7ff"], ["30% 100%", "#e6d6ff"])],
  ["iris", 0, L(135, "#e0c3fc", "#b8c6fb 50%", "#8ec5fc")],
  ["paper", 0, "radial-gradient(120% 90% at 50% 40%, #fbf8f2 55%, #ece4d6)"],
  ["coral", 0, L(135, "#ffd0a8", "#ff9f80 55%", "#ff7e6b")],
  ["tropical", 0, `radial-gradient(70% 60% at 30% 30%, rgb(255 255 255 / 0.35), transparent 70%), ${C(200, "-15% 115%", "#ffd36e", "#ff8a65 20deg", "#ff6f9c 45deg", "#ffb347 75deg", "#ffd36e 100deg")}`],
  ["holo", 0, L(115, "#d9f3ff", "#e8d9ff 30%", "#ffd9ef 55%", "#fff1cc 80%", "#d9fff0")],
  ["morning", 0, L(200, "#fef9e7", "#fde4c3 50%", "#f9c9b6")],
  ["ocean-deep", 1, L(160, "#0f2027", "#203a43 50%", "#2c5364")],
  ["midnight", 1, M(L(180, "#0a0f2c", "#1b1f4b"), ["80% 0%", "rgb(99 102 241 / 0.35)"], ["10% 100%", "rgb(56 189 248 / 0.2)"])],
  ["northern", 1, M("#06141f", ["20% 20%", "rgb(45 212 191 / 0.45)"], ["80% 30%", "rgb(129 140 248 / 0.4)"], ["50% 100%", "rgb(16 185 129 / 0.35)"])],
  ["ember", 1, M("#160b07", ["50% 110%", "rgb(249 115 22 / 0.6)"], ["10% 0%", "rgb(220 38 38 / 0.3)"], ["90% 20%", "rgb(245 158 11 / 0.25)"])],
  ["forest", 1, L(160, "#0f2a22", "#1c4a3a 50%", "#2f6a4f")],
  ["grape", 1, L(135, "#3a1c71", "#a2477f 55%", "#e8826f")],
  ["sunset", 1, L(200, "#ff5f3a", "#e1306c 50%", "#7b2ff7")],
  ["cosmic", 1, M("#0b0820", ["30% 30%", "rgb(168 85 247 / 0.45)"], ["70% 70%", "rgb(59 130 246 / 0.4)"], ["90% 10%", "rgb(236 72 153 / 0.3)"])],
  ["neon", 1, M("#0d0221", ["0% 0%", "rgb(255 0 128 / 0.45)"], ["100% 100%", "rgb(0 229 255 / 0.4)"], ["100% 0%", "rgb(120 60 255 / 0.35)"])],
  ["berry", 1, L(135, "#6a11cb", "#4a2ad8 50%", "#2575fc")],
  ["velvet", 1, "radial-gradient(120% 80% at 50% 0%, #6b1530, #2a0712 60%, #12030a)"],
  ["slate", 1, L(160, "#1e293b", "#334155 55%", "#475569")],
  ["polar-night", 1, M(L(180, "#071420", "#0d1b33"), ["15% 85%", "rgb(19 78 74 / 0.75)"], ["55% 70%", "rgb(30 58 138 / 0.7)"], ["90% 40%", "rgb(76 29 149 / 0.6)"])],
  ["dusk-glow", 1, L(180, "#2c3e50", "#6a4c6b 55%", "#fd746c")],
  ["charcoal", 1, "radial-gradient(120% 90% at 50% 30%, #2b2d31, #151619)"],
  ["deep-sea", 1, L(180, "#03203c", "#014f86 60%", "#2a6f97")],
  // Follow the accent colour.
  ["accent-wash", 0, M("#fbfaf8", ["0% 0%", A(0.28)], ["100% 100%", S(0.18)])],
  ["accent-spot", 0, `radial-gradient(80% 60% at 50% 0%, ${A(0.32)}, transparent 70%), #faf9f7`],
  ["accent-fade", 0, `${L(180, A(0.3), A(0) + " 75%")}, #ffffff`],
  ["accent-mesh", 0, M("#fdfcfb", ["0% 0%", A(0.3)], ["100% 0%", H(0.25)], ["100% 100%", S(0.22)], ["0% 100%", A(0.12)])],
  ["accent-stripes", 0, `repeating-linear-gradient(135deg, ${A(0.09)} 0 18px, transparent 18px 36px), radial-gradient(70% 50% at 50% 0%, ${A(0.18)}, transparent 70%), #fbfaf8`],
  ["accent-glow", 1, M("#0c0b10", ["50% 0%", A(0.45)], ["100% 100%", S(0.3)])],
  ["accent-deep", 1, `${L(160, "#0b0b12 20%", S(1) + " 140%")}, #0b0b12`],
  ["accent-conic", 1, `${VIGNETTE}, ${C(110, "50% -25%", S(1), A(1) + " 40deg", H(1) + " 70deg", A(1) + " 100deg", S(1) + " 140deg")}`],
];
