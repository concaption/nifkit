"use client";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * Soft fade on the edges of a sideways-scrolling row (chips, tabs), only on the side that has more content
 * behind it. Works in RTL (scrollLeft is negative there; the gradient direction flips via `--fade-to`).
 * Usage: const f = useEdgeFade<HTMLDivElement>(); <div ref={f.ref} onScroll={f.onScroll} style={f.style} className={f.className}>
 */
export function useEdgeFade<T extends HTMLElement>(size = "2.5rem", deps: unknown[] = []) {
  const ref = useRef<T>(null);
  const [fade, setFade] = useState({ start: false, end: false });
  const onScroll = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const x = Math.abs(el.scrollLeft);
    const max = el.scrollWidth - el.clientWidth;
    setFade((f) => {
      const n = { start: x > 2, end: max - x > 2 };
      return n.start === f.start && n.end === f.end ? f : n;
    });
  }, []);
  useEffect(() => {
    onScroll();
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(onScroll);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onScroll, ...deps]);
  let style: CSSProperties | undefined;
  if (fade.start || fade.end) {
    const m = `linear-gradient(to var(--fade-to), ${fade.start ? `transparent, #000 ${size}` : "#000"}, ${fade.end ? `#000 calc(100% - ${size}), transparent` : "#000"})`;
    style = { maskImage: m, WebkitMaskImage: m };
  }
  return { ref, onScroll, style, className: "[--fade-to:right] rtl:[--fade-to:left]" };
}
