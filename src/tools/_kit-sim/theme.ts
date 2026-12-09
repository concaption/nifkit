"use client";
// Sim kit: canvas colours from the site theme. Canvas pixels cannot use Tailwind classes, so the tokens are read from
// the CSS variables (`--fx-*`, "R G B" triples) and refreshed when the theme or palette changes.
import { useEffect, useState } from "react";

export type SimTheme = {
  dark: boolean;
  brand: [number, number, number];
  bg: [number, number, number];
  card: [number, number, number];
  text: [number, number, number];
  muted: [number, number, number];
  border: [number, number, number];
};

const FALLBACK: SimTheme = { dark: false, brand: [234, 88, 12], bg: [245, 245, 244], card: [255, 255, 255], text: [51, 51, 51], muted: [112, 112, 112], border: [229, 229, 229] };

function rgbVar(cs: CSSStyleDeclaration, name: string, fb: [number, number, number]): [number, number, number] {
  const v = cs.getPropertyValue(name).trim().split(/[\s,]+/).map(Number);
  return v.length >= 3 && v.every((n) => Number.isFinite(n)) ? [v[0], v[1], v[2]] : fb;
}

export function readTheme(): SimTheme {
  if (typeof document === "undefined") return FALLBACK;
  const root = document.documentElement;
  const cs = getComputedStyle(root);
  return {
    dark: root.classList.contains("dark"),
    brand: rgbVar(cs, "--fx-brand-primary", FALLBACK.brand),
    bg: rgbVar(cs, "--fx-surface-section", FALLBACK.bg),
    card: rgbVar(cs, "--fx-surface-card", FALLBACK.card),
    text: rgbVar(cs, "--fx-text-primary", FALLBACK.text),
    muted: rgbVar(cs, "--fx-text-muted", FALLBACK.muted),
    border: rgbVar(cs, "--fx-border-hover", FALLBACK.border),
  };
}

export const css = (c: readonly number[], a = 1) => (a >= 1 ? `rgb(${c[0]} ${c[1]} ${c[2]})` : `rgb(${c[0]} ${c[1]} ${c[2]} / ${a})`);

/** The current theme, updated when <html> class / data-palette / style changes. */
export function useSimTheme(): SimTheme {
  const [th, setTh] = useState<SimTheme>(FALLBACK);
  useEffect(() => {
    setTh(readTheme());
    const mo = new MutationObserver(() => setTh(readTheme()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-palette", "data-theme", "style"] });
    return () => mo.disconnect();
  }, []);
  return th;
}

/** HSL (h in turns, s and l 0..1) to an RGB triple 0..255. */
export function hsl(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 1) + 1) % 1;
  const k = (n: number) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
