// Viewport colours from the site design tokens (--fx-* "r g b" triplets on <html>), light and dark.
// Re-read whenever the theme changes (class/data-* attributes on <html>, or the OS colour scheme).
import { luminance, mix, parseColor, type V3 } from "./math";

export type CadTheme = {
  dark: boolean;
  /** Clear colour behind the model (the page surface). */
  bg: V3;
  body: V3;
  edge: V3;
  hiddenEdge: V3;
  brand: V3;
  hover: V3;
  selected: V3;
  warn: V3;
  error: V3;
  gridMinor: V3;
  gridMajor: V3;
  axisX: V3;
  axisY: V3;
  axisZ: V3;
  planeFill: V3;
  sectionCap: V3;
  preview: V3;
  text: V3;
};

function read(name: string) {
  if (typeof document === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name);
}

export function readTheme(): CadTheme {
  const bg = parseColor(read("--fx-surface-page"), [1, 1, 1]);
  const dark = luminance(bg) < 0.4;
  const text = parseColor(read("--fx-text-primary"), dark ? [0.95, 0.95, 0.97] : [0.07, 0.09, 0.12]);
  const brand = parseColor(read("--fx-brand-primary"), [0.31, 0.27, 0.9]);
  const warn = parseColor(read("--fx-warning"), [0.96, 0.62, 0.04]);
  const error = parseColor(read("--fx-error"), [0.9, 0.2, 0.25]);
  const success = parseColor(read("--fx-success"), [0.13, 0.7, 0.38]);
  const info = parseColor(read("--fx-info"), [0.2, 0.5, 0.95]);
  // Neutral cool grey body that reads against both page colours.
  const body: V3 = dark ? [0.62, 0.66, 0.72] : [0.78, 0.81, 0.86];
  return {
    dark,
    bg,
    body,
    edge: dark ? mix(bg, [0, 0, 0], 0.55) : mix(text, [0, 0, 0], 0.2),
    hiddenEdge: mix(text, bg, 0.6),
    brand,
    hover: mix(body, brand, 0.5),
    selected: brand,
    warn,
    error,
    gridMinor: mix(bg, text, dark ? 0.1 : 0.07),
    gridMajor: mix(bg, text, dark ? 0.2 : 0.16),
    axisX: mix(error, bg, 0.15),
    axisY: mix(success, bg, 0.15),
    axisZ: mix(info, bg, 0.15),
    planeFill: mix(info, bg, 0.5),
    sectionCap: warn,
    preview: brand,
    text,
  };
}

/** Calls `fn` (debounced to a frame) when the page theme may have changed. Returns an unsubscribe. */
export function watchTheme(fn: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  let raf = 0;
  const kick = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      fn();
    });
  };
  const mo = new MutationObserver(kick);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-style"] });
  const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
  mq?.addEventListener?.("change", kick);
  return () => {
    mo.disconnect();
    mq?.removeEventListener?.("change", kick);
    if (raf) cancelAnimationFrame(raf);
  };
}
