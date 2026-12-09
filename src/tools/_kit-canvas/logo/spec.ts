// Logo state: defaults, validation (for the URL and saved designs), original templates and palettes.
import { fontDef, nearestWeight, type FontId } from "./fonts";
import { LAYOUTS, type LogoSpec } from "./compose";
import { CONTAINERS, LOGO_ICONS, SHAPES } from "./marks";

export const DEFAULT_SPEC: LogoSpec = {
  name: "Northfield",
  tagline: "Design studio",
  font: "montserrat",
  weight: 800,
  tracking: 0,
  textCase: "as",
  mark: "shape",
  icon: "zap",
  shape: "orbit",
  mono: "",
  container: "none",
  layout: "left",
  primary: "#4f46e5",
  text: "#111827",
  accent: "#6b7280",
  bg: "transparent",
  markScale: 100,
  gap: 100,
  stroke: 2,
};

const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const hex = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);

/** Any partial or untrusted object to a complete, valid spec. */
export function sanitize(s: Partial<Record<keyof LogoSpec, unknown>>): LogoSpec {
  const o = { ...DEFAULT_SPEC, ...s } as Record<keyof LogoSpec, unknown>;
  const font = fontDef(String(o.font)).id;
  const icons = LOGO_ICONS.map((i) => i.id);
  return {
    name: String(o.name ?? "").slice(0, 40),
    tagline: String(o.tagline ?? "").slice(0, 60),
    font,
    weight: nearestWeight(font, clamp(o.weight, 100, 900, 700)),
    tracking: Math.round(clamp(o.tracking, -10, 50, 0)),
    textCase: oneOf(o.textCase, ["as", "upper", "lower"] as const, "as"),
    mark: oneOf(o.mark, ["icon", "shape", "mono", "none"] as const, "shape"),
    icon: oneOf(o.icon, icons, icons[0]),
    shape: oneOf(o.shape, SHAPES, "orbit"),
    mono: [...String(o.mono ?? "")].slice(0, 3).join(""),
    container: oneOf(o.container, CONTAINERS, "none"),
    layout: oneOf(o.layout, LAYOUTS, "left"),
    primary: hex(o.primary, DEFAULT_SPEC.primary),
    text: hex(o.text, DEFAULT_SPEC.text),
    accent: hex(o.accent, DEFAULT_SPEC.accent),
    bg: o.bg === "transparent" ? "transparent" : hex(o.bg, "transparent"),
    markScale: Math.round(clamp(o.markScale, 40, 180, 100)),
    gap: Math.round(clamp(o.gap, 0, 300, 100)),
    stroke: clamp(o.stroke, 1, 3, 2),
  };
}

export type Palette = { id: string; primary: string; text: string; accent: string };

/** Original palettes: [mark, name, tagline]. Contrast checked against white. */
export const PALETTES: Palette[] = [
  { id: "indigo", primary: "#4f46e5", text: "#111827", accent: "#6b7280" },
  { id: "teal", primary: "#0f766e", text: "#0f172a", accent: "#5b6b7a" },
  { id: "rose", primary: "#e11d48", text: "#1f1720", accent: "#7a6470" },
  { id: "amber", primary: "#d97706", text: "#1c1917", accent: "#78716c" },
  { id: "forest", primary: "#15803d", text: "#14231a", accent: "#5f6f64" },
  { id: "ocean", primary: "#0369a1", text: "#0b1d2c", accent: "#567084" },
  { id: "violet", primary: "#7c3aed", text: "#1e1533", accent: "#6e6585" },
  { id: "coral", primary: "#ea580c", text: "#2a1609", accent: "#86705f" },
  { id: "navy-gold", primary: "#b08d57", text: "#1e3a5f", accent: "#8a6d3b" },
  { id: "mono", primary: "#18181b", text: "#18181b", accent: "#71717a" },
  { id: "berry", primary: "#be185d", text: "#3b0a22", accent: "#8f5f75" },
  { id: "sky", primary: "#0ea5e9", text: "#0f172a", accent: "#64748b" },
];

export type Template = { id: string; spec: Partial<LogoSpec> };

/** Original starting points (our own combinations of fonts, marks, layouts and palettes). */
export const TEMPLATES: Template[] = [
  { id: "orbit", spec: { font: "montserrat" as FontId, weight: 800, mark: "shape", shape: "orbit", container: "none", layout: "left", primary: "#4f46e5", text: "#111827", accent: "#6b7280", textCase: "as", tracking: 0 } },
  { id: "summit", spec: { font: "montserrat", weight: 800, mark: "shape", shape: "chevrons", container: "none", layout: "top", primary: "#0f766e", text: "#0f172a", accent: "#5b6b7a", textCase: "upper", tracking: 8 } },
  { id: "bloom", spec: { font: "comfortaa", weight: 700, mark: "shape", shape: "petals", container: "none", layout: "left", primary: "#db2777", text: "#3b0a22", accent: "#8f5f75", textCase: "lower", tracking: 0 } },
  { id: "ledger", spec: { font: "playfair-display", weight: 700, mark: "mono", container: "ring", layout: "emblem", primary: "#b08d57", text: "#1e3a5f", accent: "#8a6d3b", textCase: "as", tracking: 2 } },
  { id: "pulse", spec: { font: "space-grotesk", weight: 700, mark: "shape", shape: "wave", container: "squircle", layout: "left", primary: "#2563eb", text: "#0b1d2c", accent: "#567084", textCase: "as", tracking: -2 } },
  { id: "launch", spec: { font: "archivo-black", weight: 400, mark: "icon", icon: "rocket", container: "none", layout: "badge", primary: "#ea580c", text: "#2a1609", accent: "#86705f", textCase: "upper", tracking: 2 } },
  { id: "atelier", spec: { font: "playfair-display", weight: 500, mark: "none", container: "none", layout: "wordmark", primary: "#18181b", text: "#18181b", accent: "#71717a", textCase: "upper", tracking: 14 } },
  { id: "halo", spec: { font: "poppins", weight: 700, mark: "shape", shape: "rings", container: "circle", layout: "top", primary: "#7c3aed", text: "#1e1533", accent: "#6e6585", textCase: "as", tracking: 0 } },
  { id: "grove", spec: { font: "caveat", weight: 700, mark: "shape", shape: "leaf", container: "none", layout: "left", primary: "#15803d", text: "#14231a", accent: "#5f6f64", textCase: "as", tracking: 0 } },
  { id: "signal", spec: { font: "jetbrains-mono", weight: 700, mark: "icon", icon: "terminal", container: "rounded", layout: "left", primary: "#0ea5e9", text: "#0f172a", accent: "#64748b", textCase: "lower", tracking: -4 } },
  { id: "arcade", spec: { font: "righteous", weight: 400, mark: "shape", shape: "blocks", container: "hexagon", layout: "top", primary: "#e11d48", text: "#1f1720", accent: "#7a6470", textCase: "as", tracking: 2 } },
  { id: "tide", spec: { font: "pacifico", weight: 400, mark: "shape", shape: "drop", container: "none", layout: "left", primary: "#0891b2", text: "#0b2530", accent: "#5a7680", textCase: "as", tracking: 0 } },
  { id: "guard", spec: { font: "bebas-neue", weight: 400, mark: "icon", icon: "shield-check", container: "none", layout: "left", primary: "#b91c1c", text: "#1c1917", accent: "#78716c", textCase: "upper", tracking: 6 } },
  { id: "crest", spec: { font: "montserrat", weight: 700, mark: "icon", icon: "crown", container: "none", layout: "emblem", primary: "#92400e", text: "#292524", accent: "#92400e", textCase: "upper", tracking: 10 } },
  { id: "spark", spec: { font: "inter", weight: 800, mark: "icon", icon: "zap", container: "rounded", layout: "left", primary: "#4f46e5", text: "#111827", accent: "#6b7280", textCase: "as", tracking: -3 } },
];

/** Template fields that a pick resets (anything not set falls back to the default, so picks are repeatable). */
export function applyTemplate(cur: LogoSpec, tpl: Template): LogoSpec {
  return sanitize({ ...DEFAULT_SPEC, mono: cur.mono, icon: cur.icon, ...tpl.spec, name: cur.name, tagline: cur.tagline, bg: cur.bg });
}

/** URL parameter name for each field (short, stable). */
export const URL_KEYS: [keyof LogoSpec, string][] = [
  ["name", "name"], ["tagline", "tag"], ["font", "font"], ["weight", "w"], ["tracking", "tr"], ["textCase", "case"], ["mark", "mark"], ["icon", "icon"],
  ["shape", "shape"], ["mono", "mono"], ["container", "ct"], ["layout", "layout"], ["primary", "c1"], ["text", "c2"], ["accent", "c3"], ["bg", "bg"],
  ["markScale", "ms"], ["gap", "gap"], ["stroke", "sw"],
];

/** A random but coherent design (keeps the name). */
export function shuffled(cur: LogoSpec, rnd: () => number = Math.random): LogoSpec {
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const tpl = pick(TEMPLATES);
  const pal = pick(PALETTES);
  const markKind = pick(["icon", "shape", "shape", "mono"] as const);
  return sanitize({
    ...applyTemplate(cur, tpl),
    mark: tpl.spec.layout === "wordmark" ? "none" : markKind,
    icon: pick(LOGO_ICONS).id,
    shape: pick(SHAPES),
    container: pick(["none", "none", "circle", "rounded", "squircle", "hexagon", "ring"] as const),
    primary: pal.primary,
    text: pal.text,
    accent: pal.accent,
  });
}

export const slugOf = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "logo";
