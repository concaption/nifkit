"use client";
// React glue for the diagram kit: the live site theme (dark mode, brand colour) and a resolved DiagramTheme.
import { useEffect, useMemo, useState } from "react";
import { readSiteTheme, resolveTheme, type DiagramTheme, type FontId, type PaletteId, type Surface } from "./theme";

/** The site's dark mode and brand colour, updated when the user switches theme. */
export function useSiteTheme() {
  const [site, setSite] = useState<{ dark: boolean; accent: string }>({ dark: false, accent: "#ea580c" });
  useEffect(() => {
    const read = () =>
      setSite((cur) => {
        const next = readSiteTheme();
        return next.dark === cur.dark && next.accent === cur.accent ? cur : next;
      });
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-style"] });
    return () => mo.disconnect();
  }, []);
  return site;
}

/** DiagramTheme for the chosen surface, palette and font, following the site where they say "auto"/"site". */
export function useDiagramTheme(surface: Surface, palette: PaletteId, font: FontId = "sans"): DiagramTheme {
  const site = useSiteTheme();
  return useMemo(() => resolveTheme(surface, palette, site, font), [surface, palette, site, font]);
}

/** True when the user asked for less motion. */
export function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(m.matches);
    const on = () => setR(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return r;
}

/** Width of an element, tracked with ResizeObserver. */
export function useWidth(ref: React.RefObject<HTMLElement | null>, fallback = 640) {
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}
