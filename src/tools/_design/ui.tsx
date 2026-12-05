"use client";
// Small UI pieces shared by the design pack.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CopyButton, DownloadButton, PaneHeader, type Common } from "../kit";
import { hex6, parseColor } from "./color";

/** Colour swatch picker + free text (accepts any format parseColor understands). */
export function ColorField({ label, value, onChange, className }: { label: string; value: string; onChange: (v: string) => void; className?: string }) {
  const col = parseColor(value);
  return (
    <div className={cn("min-w-0", className)}>
      <span className="label">{label}</span>
      <div className="flex gap-2">
        <input type="color" aria-label={label} className="color-input w-12 shrink-0" value={hex6(col)} onChange={(e) => onChange(e.target.value)} />
        <input className={cn("field min-w-0 font-mono", !col && "border-semantic-error")} dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} aria-invalid={!col} spellCheck={false} />
      </div>
    </div>
  );
}

/** Compact colour swatch button (picker only). */
export function Swatch({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <input type="color" aria-label={label} title={label} className="color-input w-12 shrink-0" value={hex6(parseColor(value))} onChange={(e) => onChange(e.target.value)} />;
}

/** Code output box with copy (and optional download). */
export function CodeOut({ code, c, label, filename, className, maxH = "max-h-96" }: { code: string; c: Common; label?: ReactNode; filename?: string; className?: string; maxH?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <PaneHeader label={label ?? c.output}>
        {filename && <DownloadButton data={code} filename={filename} c={c} />}
        <CopyButton text={code} c={c} />
      </PaneHeader>
      <pre dir="ltr" className={cn("overflow-auto whitespace-pre-wrap break-all rounded-xl border border-border bg-surface-section p-3 font-mono text-[13px] leading-5 text-text-primary", maxH)}>
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** Checkerboard background (shows transparency). */
export const CHECKER: CSSProperties = {
  backgroundColor: "#ffffff",
  backgroundImage: "linear-gradient(45deg,#e5e5e5 25%,transparent 25%),linear-gradient(-45deg,#e5e5e5 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e5e5e5 75%),linear-gradient(-45deg,transparent 75%,#e5e5e5 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0,0 8px,8px -8px,-8px 0",
};

/** A preview stage: rounded, bordered, fixed min height. */
export function Stage({ children, style, className }: { children?: ReactNode; style?: CSSProperties; className?: string }) {
  return (
    <div className={cn("flex min-h-72 items-center justify-center overflow-hidden rounded-2xl border border-border p-6", className)} style={style}>
      {children}
    </div>
  );
}

/** Object URL for a blob/file that is revoked when it changes or on unmount. */
export function useObjectUrl(blob: Blob | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return setUrl(null);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

/** Debounce a value. */
export function useDebounced<T>(v: T, ms = 200) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const id = setTimeout(() => setD(v), ms);
    return () => clearTimeout(id);
  }, [v, ms]);
  return d;
}

/** Load an image file into an ImageBitmap-like HTMLImageElement. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("load"));
    img.src = src;
  });
}

/** createImageBitmap that also works for SVG files (Chromium rejects SVG blobs, so they go through an <img>). */
export async function fileBitmap(file: Blob): Promise<ImageBitmap> {
  const isSvg = /svg/i.test(file.type) || (file instanceof File && /\.svg$/i.test(file.name));
  if (!isSvg) return createImageBitmap(file);
  const u = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = u;
    await img.decode();
    const w = img.naturalWidth || 512, h = img.naturalHeight || 512;
    return await createImageBitmap(img, { resizeWidth: w, resizeHeight: h });
  } finally {
    URL.revokeObjectURL(u);
  }
}

/** Read pixels of an image file, downscaled so the long side is <= max. */
export async function imageData(file: Blob, max = 400) {
  const bmp = await fileBitmap(file);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0, w, h);
  const out = { data: ctx.getImageData(0, 0, w, h), width: bmp.width, height: bmp.height };
  bmp.close();
  return out;
}

/** Canvas -> Blob. */
export function canvasBlob(cv: HTMLCanvasElement, type = "image/png", q?: number): Promise<Blob> {
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, q));
}

/** Render a canvas element that redraws when deps change. */
export function useCanvas(draw: (ctx: CanvasRenderingContext2D, cv: HTMLCanvasElement) => void, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (cv) draw(cv.getContext("2d")!, cv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

/** Rasterize an SVG string to a canvas at w x h. */
export async function svgToCanvas(svg: string, w: number, h: number, bg?: string) {
  const blob = new Blob([svg], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d")!;
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    return cv;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Swatch list item with copy. */
export function ColorChip({ color, c, label, onPick }: { color: string; c: Common; label?: string; onPick?: () => void }) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-surface-card p-2">
      <button type="button" onClick={onPick} disabled={!onPick} aria-label={label ?? color} className="h-9 w-9 shrink-0 rounded-lg border border-border" style={{ background: color }} />
      <span className="min-w-0 flex-1 truncate font-mono text-[13px]" dir="ltr">
        {label ? <span className="me-1.5 text-text-tertiary">{label}</span> : null}
        {color}
      </span>
      <CopyButton text={color} c={c} variant="ghost" />
    </div>
  );
}
