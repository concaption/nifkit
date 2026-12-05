"use client";
// A light minimap: each line drawn as a thin bar on a canvas, with the visible area marked. Click or drag to scroll.
import { useEffect, useRef } from "react";
import type { EditorView } from "@codemirror/view";

export function Minimap({ view, rev, label }: { view: EditorView | null; rev: number; label: string }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const drag = useRef(false);

  useEffect(() => {
    if (!view) return;
    const c = cv.current!;
    let raf = 0;
    const draw = () => {
      raf = 0;
      const box = c.parentElement!.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const W = 84;
      const H = Math.max(1, box.height);
      if (c.width !== W * dpr || c.height !== Math.round(H * dpr)) {
        c.width = W * dpr;
        c.height = Math.round(H * dpr);
        c.style.height = `${H}px`;
      }
      const g = c.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const doc = view.state.doc;
      const n = doc.lines;
      const lh = Math.min(3, H / n);
      const step = lh < 1 ? Math.ceil(1 / lh) : 1;
      const cs = getComputedStyle(c);
      g.fillStyle = cs.color;
      g.globalAlpha = 0.45;
      const cw = 0.9;
      for (let i = 1; i <= n; i += step) {
        const text = doc.line(i).text;
        const lead = /^\s*/.exec(text)![0].replace(/\t/g, "    ").length;
        const len = Math.min(text.replace(/\t/g, "    ").length, 90);
        if (len > lead) g.fillRect(4 + lead * cw, (i - 1) * lh, (len - lead) * cw, Math.max(1, lh * 0.7));
      }
      const sd = view.scrollDOM;
      const total = Math.min(H, n * lh);
      const top = (sd.scrollTop / Math.max(1, sd.scrollHeight)) * total;
      const h = Math.max(12, (sd.clientHeight / Math.max(1, sd.scrollHeight)) * total);
      g.globalAlpha = 0.14;
      g.fillRect(0, top, W, h);
      g.globalAlpha = 1;
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    queue();
    view.scrollDOM.addEventListener("scroll", queue, { passive: true });
    const ro = new ResizeObserver(queue);
    ro.observe(c.parentElement!);
    return () => {
      view.scrollDOM.removeEventListener("scroll", queue);
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [view, rev]);

  const scrollTo = (clientY: number) => {
    if (!view) return;
    const r = cv.current!.getBoundingClientRect();
    const n = view.state.doc.lines;
    const lh = Math.min(3, r.height / n);
    const total = Math.min(r.height, n * lh);
    const f = Math.max(0, Math.min(1, (clientY - r.top) / total));
    const sd = view.scrollDOM;
    sd.scrollTop = f * sd.scrollHeight - sd.clientHeight / 2;
  };

  return (
    <div className="relative hidden w-[84px] shrink-0 overflow-hidden border-s border-border bg-surface-card text-text-secondary sm:block" aria-hidden="true" title={label}>
      <canvas
        ref={cv}
        width={84}
        className="block w-[84px] cursor-pointer"
        onPointerDown={(e) => {
          drag.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          scrollTo(e.clientY);
        }}
        onPointerMove={(e) => drag.current && scrollTo(e.clientY)}
        onPointerUp={() => (drag.current = false)}
      />
    </div>
  );
}
