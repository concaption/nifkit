"use client";
// Optional front/back cover image for the booklet maker: a small picker with a thumbnail, and the image fitted to the
// page shape as JPEG bytes for the PDF.
import { useRef } from "react";
import { ImagePlus, X } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import type { Common } from "../kit";
import { canvasToBlob, closeBitmap, dims, drawFit, openBitmap } from "../_image-3/img";

export async function coverArt(file: File, ratio: number, fill: boolean): Promise<Uint8Array> {
  const src = await openBitmap(file);
  try {
    const { w, h } = dims(src);
    const H = Math.round(Math.min(3000, Math.max(1200, h)));
    const cv = drawFit(src, w, h, Math.round(H * ratio), H, fill ? "cover" : "contain", "#ffffff");
    return new Uint8Array(await (await canvasToBlob(cv, "image/jpeg", 0.92)).arrayBuffer());
  } finally {
    closeBitmap(src);
  }
}

export function CoverImage({ c, label, hint, file, url, onChange }: { c: Common; label: string; hint: string; file: File | null; url: string | null; onChange: (f: File | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="min-w-0">
      <div className="mb-2 text-sm font-medium text-text-primary">{label}</div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => input.current?.click()}
          aria-label={`${label}: ${file ? c.change : hint}`}
          className="flex h-14 items-center gap-2 rounded-xl border border-border bg-surface-card px-2.5 text-sm text-text-secondary hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
        >
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="" className="h-10 w-8 rounded object-cover" />
          ) : (
            <ImagePlus size={18} aria-hidden="true" />
          )}
          <span className="max-w-36 truncate" dir="auto">
            {file ? file.name : hint}
          </span>
        </button>
        {file && (
          <IconButton label={`${c.remove}: ${label}`} onClick={() => onChange(null)}>
            <X />
          </IconButton>
        )}
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) onChange(f);
          }}
        />
      </div>
    </div>
  );
}
