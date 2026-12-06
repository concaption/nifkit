"use client";
// A wallpaper preview: the real CSS drawn three times larger and scaled to a third, painted only once the tile is
// near the viewport (IntersectionObserver), so a grid of 300 previews costs only what is on screen.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function WpThumb({ css, className, children, eager, style }: { css: string; className?: string; children?: ReactNode; eager?: boolean; style?: CSSProperties }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(!!eager);
  useEffect(() => {
    if (seen) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setSeen(true);
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setSeen(true), { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return (
    <span ref={ref} aria-hidden="true" className={cn("pointer-events-none absolute inset-0 overflow-hidden bg-surface-section", className)} style={style}>
      {/* Physical left/top + origin: the preview is decorative and identical in RTL. */}
      {seen && <span className="absolute h-[300%] w-[300%]" style={{ top: 0, left: 0, transform: "scale(0.3334)", transformOrigin: "0 0", background: css }} />}
      {children}
    </span>
  );
}
