// Diagram look: colour palettes and a resolved theme (hex colours, so an exported SVG is self-contained).
// "auto" follows the site: light or dark mode and the user's brand colour. Pure apart from readSiteTheme().

export type Surface = "auto" | "light" | "dark" | "transparent";

export type PaletteId = "site" | "classic" | "safe" | "pastel" | "ocean" | "sunset" | "forest" | "mono";

/** Base palettes (light backgrounds). Dark backgrounds get a lighter version via `forDark`. */
export const PALETTES: Record<Exclude<PaletteId, "site" | "mono">, string[]> = {
  classic: ["#2563eb", "#f97316", "#10b981", "#ef4444", "#8b5cf6", "#06b6d4", "#eab308", "#ec4899", "#64748b", "#84cc16"],
  // Okabe-Ito: distinguishable with the common colour-vision deficiencies.
  safe: ["#0072b2", "#e69f00", "#009e73", "#d55e00", "#cc79a7", "#56b4e9", "#f0e442", "#333333"],
  pastel: ["#7aa6f0", "#f6a96c", "#7fd1ae", "#f08c8c", "#b69cf0", "#76d0e0", "#f2d16b", "#f2a0c8", "#a3aec0", "#b5de7c"],
  ocean: ["#0b3c5d", "#1d6fa3", "#3fa7d6", "#59c3c3", "#8fd694", "#2a9d8f", "#264653", "#90e0ef"],
  sunset: ["#7b2cbf", "#c0398f", "#ef476f", "#f78c6b", "#ffd166", "#e76f51", "#9d4edd", "#f4a261"],
  forest: ["#2d6a4f", "#52b788", "#95d5b2", "#b08968", "#7f5539", "#606c38", "#dda15e", "#40916c"],
};

export const PALETTE_IDS: PaletteId[] = ["site", "classic", "safe", "pastel", "ocean", "sunset", "forest", "mono"];

export type DiagramTheme = {
  dark: boolean;
  /** Page background behind the diagram, or null for transparent. */
  bg: string | null;
  /** Main text. */
  fg: string;
  /** Secondary text (subtitles, axis titles). */
  sub: string;
  /** Tick labels and notes. */
  muted: string;
  /** Gridlines. */
  grid: string;
  /** Axis lines and borders. */
  axis: string;
  /** Fill of boxes and cards inside the diagram. */
  card: string;
  /** Accent (the site's brand colour in "auto"). */
  accent: string;
  font: string;
  palette: string[];
};

export const FONT_STACK = "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif";
export const FONTS = {
  sans: FONT_STACK,
  serif: "Charter, 'Iowan Old Style', Georgia, Cambria, 'Noto Serif', serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  rounded: "ui-rounded, 'SF Pro Rounded', Nunito, 'Arial Rounded MT Bold', sans-serif",
} as const;
export type FontId = keyof typeof FONTS;

/* ---------------------------------------------------------------- colour maths */

export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace("#", "").trim();
  if (h.length === 3) h = h.replace(/./g, (x) => x + x);
  const n = parseInt(h.slice(0, 6), 16);
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [0, 0, 0];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0");
  return "#" + c(r) + c(g) + c(b);
}

/** Linear mix of two hex colours (t = 0 gives a, 1 gives b). */
export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

/** WCAG relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Black or white, whichever reads better on `bg`. */
export function inkOn(bg: string): string {
  return luminance(bg) > 0.4 ? "#1f2328" : "#ffffff";
}

/** A slightly lighter version of a palette colour, for dark backgrounds. */
export function forDark(hex: string): string {
  return luminance(hex) < 0.12 ? mix(hex, "#ffffff", 0.35) : mix(hex, "#ffffff", 0.12);
}

/** `n` colours: the palette, then the same hues lightened for further series. */
export function paletteColors(id: PaletteId, accent: string, dark: boolean, fg: string): string[] {
  let base: string[];
  // "site": the brand colour first, then the classic hues minus any that look like it.
  if (id === "site") base = [accent, ...PALETTES.classic.filter((c) => distance(c, accent) > 60)].slice(0, 10);
  else if (id === "mono") base = [0, 0.18, 0.34, 0.48, 0.6, 0.7, 0.78].map((t) => mix(fg, dark ? "#1b1b1f" : "#ffffff", t));
  else base = PALETTES[id];
  return dark && id !== "mono" ? base.map(forDark) : base;
}

function distance(a: string, b: string) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

/** The i-th series colour; past the palette's end it cycles with a lighter tint. */
export function seriesColor(palette: string[], i: number, dark: boolean): string {
  const n = palette.length || 1;
  const c = palette[i % n] ?? "#888888";
  const round = Math.floor(i / n);
  return round ? mix(c, dark ? "#000000" : "#ffffff", Math.min(0.6, 0.3 * round)) : c;
}

/** Resolve the theme to concrete colours. `site` is what readSiteTheme() returned (dark mode and brand hex). */
export function resolveTheme(surface: Surface, palette: PaletteId, site: { dark: boolean; accent: string }, font: FontId = "sans"): DiagramTheme {
  const dark = surface === "dark" || ((surface === "auto" || surface === "transparent") && site.dark);
  const fg = dark ? "#ececef" : "#1f2328";
  return {
    dark,
    bg: surface === "transparent" ? null : dark ? "#18181b" : "#ffffff",
    fg,
    sub: dark ? "#b4b4bb" : "#57606a",
    muted: dark ? "#8b8b94" : "#6e7781",
    grid: dark ? "#2e2e34" : "#e8e8ea",
    axis: dark ? "#4a4a52" : "#c4c4c8",
    card: dark ? "#232328" : "#ffffff",
    accent: dark ? forDark(site.accent) : site.accent,
    font: FONTS[font] ?? FONT_STACK,
    palette: paletteColors(palette, site.accent, dark, fg),
  };
}

/** Read the site's mode and brand colour from the document (browser only). */
export function readSiteTheme(): { dark: boolean; accent: string } {
  if (typeof document === "undefined") return { dark: false, accent: "#ea580c" };
  const root = document.documentElement;
  const dark = root.classList.contains("dark");
  const raw = getComputedStyle(root).getPropertyValue("--fx-brand-primary").trim();
  const parts = raw.split(/[\s,]+/).map(Number);
  const accent = parts.length >= 3 && parts.every((x) => Number.isFinite(x)) ? rgbToHex(parts[0], parts[1], parts[2]) : "#ea580c";
  return { dark, accent };
}
