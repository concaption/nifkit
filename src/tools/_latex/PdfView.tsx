"use client";
// Renders every page of a PDF (bytes) to canvases with pdf.js (the site's shared copy), fitting the box width.
import { useEffect, useRef, useState } from "react";
import { pdfjs } from "../pdf";

export function PdfView({ bytes, label, zoom = 1 }: { bytes: Uint8Array | null; label: string; zoom?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(0);
  useEffect(() => {
    const el = host.current;
    if (!el || !bytes) return;
    let cancelled = false;
    let doc: { destroy: () => Promise<void> } | null = null;
    (async () => {
      const lib = await pdfjs();
      const d = await lib.getDocument({ data: bytes.slice() }).promise;
      doc = d;
      if (cancelled) return;
      const width = Math.max(200, el.clientWidth - 16) * zoom;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const frag: HTMLCanvasElement[] = [];
      for (let i = 1; i <= d.numPages; i++) {
        const page = await d.getPage(i);
        if (cancelled) return;
        const vp0 = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: (width / vp0.width) * dpr });
        const cv = document.createElement("canvas");
        cv.width = vp.width;
        cv.height = vp.height;
        cv.style.width = `${vp.width / dpr}px`;
        cv.className = "mx-auto mb-3 block max-w-none bg-white shadow-card";
        await page.render({ canvasContext: cv.getContext("2d")!, viewport: vp }).promise;
        frag.push(cv);
      }
      if (cancelled) return;
      // Swap in all pages at once so the view does not flash between compiles.
      const top = el.scrollTop;
      el.replaceChildren(...frag);
      el.scrollTop = top;
      setPages(d.numPages);
    })().catch(() => undefined);
    return () => {
      cancelled = true;
      void doc?.destroy();
    };
  }, [bytes, zoom]);
  return <div ref={host} role="document" aria-label={label} data-pages={pages} className="h-full overflow-auto p-2" />;
}
