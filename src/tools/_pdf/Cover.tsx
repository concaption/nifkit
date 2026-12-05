"use client";
// First-page thumbnail of a PDF, for file lists (merge, Bates, compare). Renders once per bytes.
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { openPdfjs, renderPageWidth } from "./core";

export function Cover({ bytes, className, width = 96 }: { bytes?: Uint8Array | null; className?: string; width?: number }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!bytes) return setSrc("");
    let off = false;
    (async () => {
      try {
        const doc = await openPdfjs(bytes);
        const cv = await renderPageWidth(doc, 1, width);
        doc.destroy();
        if (!off) setSrc(cv.toDataURL("image/jpeg", 0.8));
      } catch {
        /* a cover is decoration only */
      }
    })();
    return () => {
      off = true;
    };
  }, [bytes, width]);
  return (
    <span className={cn("grid h-14 w-11 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-surface-section", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-contain" />
      ) : (
        <span className="text-[10px] font-semibold text-semantic-error">PDF</span>
      )}
    </span>
  );
}
