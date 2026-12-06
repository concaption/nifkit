"use client";
// PDF preview for the LaTeX workspace: every page rendered with pdf.js (the site's shared copy) at the box width times
// `zoom`, the current page reported while scrolling, and jumps to a page on request.
import { useEffect, useRef, useState } from "react";
import { pdfjs } from "../pdf";

export function WsPdf({ bytes, label, zoom, jump, onPages, onPage }: { bytes: Uint8Array | null; label: string; zoom: number; jump: { page: number; n: number }; onPages: (n: number) => void; onPage: (n: number) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const width = useWidth(host);
  const cb = useRef({ onPages, onPage });
  cb.current = { onPages, onPage };

  useEffect(() => {
    const el = host.current;
    if (!el || !bytes || !width) return;
    let cancelled = false;
    let doc: { destroy: () => Promise<void> } | null = null;
    (async () => {
      const lib = await pdfjs();
      const d = await lib.getDocument({ data: bytes.slice() }).promise;
      doc = d;
      if (cancelled) return;
      const w = Math.max(160, width - 24) * zoom;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pages: HTMLCanvasElement[] = [];
      for (let i = 1; i <= d.numPages; i++) {
        const page = await d.getPage(i);
        if (cancelled) return;
        const vp0 = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: (w / vp0.width) * dpr });
        const cv = document.createElement("canvas");
        cv.width = Math.round(vp.width);
        cv.height = Math.round(vp.height);
        cv.style.width = `${Math.round(vp.width / dpr)}px`;
        cv.dataset.page = String(i);
        cv.setAttribute("role", "img");
        cv.setAttribute("aria-label", `${label} ${i}`);
        cv.className = "mx-auto mb-3 block max-w-none bg-white shadow-card";
        await page.render({ canvasContext: cv.getContext("2d")!, viewport: vp }).promise;
        pages.push(cv);
      }
      if (cancelled) return;
      // Swap all pages in at once (no flash between compiles) and keep the reading position.
      const ratio = el.scrollHeight > el.clientHeight ? el.scrollTop / el.scrollHeight : 0;
      el.replaceChildren(...pages);
      el.scrollTop = ratio * el.scrollHeight;
      cb.current.onPages(d.numPages);
    })().catch((e) => {
      if ((e as { name?: string })?.name !== "RenderingCancelledException") console.warn("pdf preview", e);
    });
    return () => {
      cancelled = true;
      void doc?.destroy();
    };
  }, [bytes, zoom, width, label]);

  // Report the page whose top is nearest the top of the box.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const top = el.getBoundingClientRect().top;
        let best = 1;
        for (const c of Array.from(el.children) as HTMLElement[]) {
          if (c.getBoundingClientRect().top - top <= el.clientHeight / 3) best = Number(c.dataset.page) || best;
          else break;
        }
        cb.current.onPage(best);
      });
    };
    el.addEventListener("scroll", on, { passive: true });
    return () => {
      el.removeEventListener("scroll", on);
      cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    const el = host.current;
    if (!el || !jump.n) return;
    const c = el.querySelector<HTMLElement>(`[data-page="${jump.page}"]`);
    if (c) el.scrollTo({ top: c.offsetTop - 8 });
  }, [jump]);

  return <div ref={host} role="document" aria-label={label} tabIndex={0} className="h-full overflow-auto p-3 focus-visible:shadow-focus focus-visible:outline-none" dir="ltr" />;
}

function useWidth(ref: React.RefObject<HTMLDivElement | null>): number {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const ro = new ResizeObserver(() => {
      if (t) clearTimeout(t);
      // Re-render only after resizing settles (dragging the split fires many events).
      t = setTimeout(() => setW(Math.round(el.clientWidth / 8) * 8), 150);
    });
    ro.observe(el);
    setW(Math.round(el.clientWidth / 8) * 8);
    return () => {
      ro.disconnect();
      if (t) clearTimeout(t);
    };
  }, [ref]);
  return w;
}
