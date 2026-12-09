"use client";
// Small UI helpers shared by the audio kit's canvases: theme token colours for canvas drawing, reduced-motion,
// and a canvas that tracks its CSS size at device pixel ratio.
import { useEffect, useState, type RefObject } from "react";

const colorCache = new Map<string, { at: number; value: string }>();
let probe: HTMLSpanElement | null = null;

/**
 * Resolve Tailwind token classes ("text-brand-primary", "bg-surface-section", "border-border") to CSS colours for
 * canvas drawing. Cached for a second, so theme switches show up almost at once without a style read every frame.
 */
export function tokenColors(anchor: Element, classes: string[]): string[] {
  const now = performance.now();
  return classes.map((cls) => {
    const hit = colorCache.get(cls);
    if (hit && now - hit.at < 1000) return hit.value;
    if (!probe) {
      probe = document.createElement("span");
      probe.setAttribute("aria-hidden", "true");
      probe.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;border-style:solid;border-width:1px";
    }
    (anchor.parentElement ?? document.body).appendChild(probe);
    probe.className = cls;
    const cs = getComputedStyle(probe);
    const value = cls.startsWith("bg-") ? cs.backgroundColor : cls.startsWith("border-") ? cs.borderTopColor : cs.color;
    probe.remove();
    colorCache.set(cls, { at: now, value });
    return value;
  });
}

export function useReducedMotion(): boolean {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!m) return;
    setR(m.matches);
    const on = () => setR(m.matches);
    m.addEventListener?.("change", on);
    return () => m.removeEventListener?.("change", on);
  }, []);
  return r;
}

/** Keeps a canvas's backing store at its CSS size times the device pixel ratio. `h` is the CSS height. */
export function useCanvasSize(ref: RefObject<HTMLCanvasElement | null>, h: number): { w: number; h: number; dpr: number } {
  const [size, setSize] = useState({ w: 0, h, dpr: 1 });
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(cv.clientWidth));
      const hh = Math.max(1, Math.round(cv.clientHeight || h));
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(hh * dpr);
      setSize((s) => (s.w === w && s.h === hh && s.dpr === dpr ? s : { w, h: hh, dpr }));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [ref, h]);
  return size;
}

/** True when focus is in a text field (so global key shortcuts leave typing alone). */
export function typingTarget(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  if (!el) return false;
  return !!el.closest("input,textarea,select,[contenteditable=true],[role=combobox],[role=listbox],[role=slider]");
}
