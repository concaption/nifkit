"use client";
// UI pieces shared by the image-3 pack.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ChipGroup, FileDrop, type Common } from "../kit";

export type T = Record<string, string>;

export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp,.heic,.heif";

/** Object URL for a blob, revoked when the blob changes or on unmount. */
export function useObjectUrl(blob: Blob | null | undefined) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) return setUrl("");
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

/** Canvas data URL is avoided: a canvas becomes an object URL (revoked on change). */
export function useCanvasUrl(cv: HTMLCanvasElement | null, type = "image/png", q = 0.92) {
  const [blob, setBlob] = useState<Blob | null>(null);
  useEffect(() => {
    if (!cv) return setBlob(null);
    let live = true;
    cv.toBlob((b) => live && setBlob(b), type, q);
    return () => {
      live = false;
    };
  }, [cv, type, q]);
  return useObjectUrl(blob);
}

export function ImageDrop({ c, t, onFiles, multiple, compact, sample, accept = IMAGE_ACCEPT, hint }: { c: Common; t: T; onFiles: (f: File[]) => void; multiple?: boolean; compact?: boolean; sample?: () => Promise<File[]>; accept?: string; hint?: string }) {
  return <FileDrop c={c} accept={accept} multiple={multiple} onFiles={onFiles} compact={compact} hint={hint ?? t.dropHint ?? c.orBrowse} sample={compact ? undefined : sample} />;
}

/** Before/after divider (the image pack part) and the kit checkerboard Stage. */
export { BeforeAfter } from "../_image/ui";
export { Stage } from "../kit";

/** Chips for a handful of presets. One is picked at a time (kit ChipGroup). */
export function Chips<V extends string>({ value, options, onChange, label, showLabel }: { value: V | null; options: { value: V; label: ReactNode }[]; onChange: (v: V) => void; label: string; showLabel?: boolean }) {
  return <ChipGroup value={value} options={options} onChange={onChange} label={label} showLabel={showLabel} />;
}

/** Colour swatch + hex box (kit ColorField; kept as a pack export for existing imports). */
export { ColorField } from "../kit";

export function Thumb({ file, className }: { file: Blob; className?: string }) {
  const url = useObjectUrl(file);
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" className={cn("h-12 w-12 shrink-0 rounded-lg border border-border object-cover", className)} />
  ) : (
    <span className={cn("h-12 w-12 shrink-0 rounded-lg border border-border bg-surface-section", className)} />
  );
}

/** Draws a canvas into a visible canvas that scales to fit. */
export function CanvasView({ source, label, className }: { source: HTMLCanvasElement | null; label: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !source) return;
    cv.width = source.width;
    cv.height = source.height;
    const g = cv.getContext("2d")!;
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(source, 0, 0);
  }, [source]);
  return <canvas ref={ref} role="img" aria-label={label} className={cn("block h-auto max-h-[70vh] max-w-full", className)} />;
}

/** Progress bar (kit ProgressBar, value 0..1). */
export { ProgressBar } from "../kit";
