// Style themes: change typeface, corner radius, shadows, gradients and surfaces (colour palettes only change the accent).
// Applied as data-style / data-font on <html> before paint (see themeScript in the locale layout); tokens in globals.css.
import { track } from "@/lib/analytics";
import { setIconStyle } from "@/components/icons/icon-style";
import { ICON_STYLE_OF, type PaletteId } from "@/lib/palettes";

export const STYLES = ["default", "studio", "paper", "mono", "soft", "sharp"] as const;
export type StyleId = (typeof STYLES)[number];
export const FONTS = ["auto", "sans", "serif", "mono", "rounded"] as const;
export type FontId = (typeof FONTS)[number];

export const STYLE_KEY = "nifkit:style";
export const FONT_KEY = "nifkit:font";

/** Picker previews: the typeface and corner each style uses. */
export const STYLE_PREVIEW: Record<StyleId, { font: string; radius: string }> = {
  default: { font: "var(--fx-stack-sans)", radius: "10px" },
  studio: { font: "var(--fx-stack-sans)", radius: "7px" },
  paper: { font: "var(--fx-stack-serif)", radius: "4px" },
  mono: { font: "var(--fx-stack-mono)", radius: "3px" },
  soft: { font: "var(--fx-stack-rounded)", radius: "16px" },
  sharp: { font: "var(--fx-stack-sans)", radius: "0" },
};
/** Font chips are written in their own face, using the same stacks as globals.css. */
export const FONT_PREVIEW: Record<Exclude<FontId, "auto">, string> = {
  sans: "var(--fx-stack-sans)",
  serif: "var(--fx-stack-serif)",
  mono: "var(--fx-stack-mono)",
  rounded: "var(--fx-stack-rounded)",
};

const read = <T extends string>(key: string, list: readonly T[], fallback: T): T => {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && list.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
};
export const readStyle = () => read<StyleId>(STYLE_KEY, STYLES, "default");
export const readFont = () => read<FontId>(FONT_KEY, FONTS, "auto");

/** Icon drawings follow the style first (Mono and Sharp use square ends), then the colour palette. */
export function syncIconStyle() {
  const el = document.documentElement;
  const s = el.dataset.style;
  if (s === "mono" || s === "sharp") return setIconStyle("mono");
  setIconStyle(ICON_STYLE_OF[(el.dataset.palette ?? "orange") as PaletteId] ?? "round");
}

function setAttr(name: "style" | "font", value: string, off: string, key: string) {
  const el = document.documentElement;
  if (value === off) delete el.dataset[name];
  else el.dataset[name] = value;
  try {
    if (value === off) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
  syncIconStyle();
  track("Look Changed", { [name]: value });
  window.dispatchEvent(new Event("nifkit:style"));
}
export const applyStyle = (id: StyleId) => setAttr("style", id, "default", STYLE_KEY);
export const applyFont = (id: FontId) => setAttr("font", id, "auto", FONT_KEY);
