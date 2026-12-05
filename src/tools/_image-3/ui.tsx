"use client";
// UI pieces shared by the image-3 pack.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeftRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { FileDrop, type Common } from "../kit";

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

/** Drag a divider across two stacked views of the same picture: before on the left, after on the right. */
export function BeforeAfter({ before, after, labels, className }: { before: ReactNode; after: ReactNode; labels: [string, string]; className?: string }) {
  const [pos, setPos] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef(false);
  const at = (x: number) => {
    const r = box.current?.getBoundingClientRect();
    if (r && r.width) setPos(Math.min(100, Math.max(0, ((x - r.left) / r.width) * 100)));
  };
  return (
    <div
      ref={box}
      dir="ltr"
      className={cn("relative inline-block max-w-full cursor-ew-resize touch-none select-none align-top", className)}
      onPointerDown={(e) => {
        drag.current = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        at(e.clientX);
      }}
      onPointerMove={(e) => drag.current && at(e.clientX)}
      onPointerUp={() => (drag.current = false)}
      onPointerCancel={() => (drag.current = false)}
    >
      {after}
      <div className="pointer-events-none absolute inset-0 [&>*]:!h-full [&>*]:!max-h-none [&>*]:!w-full" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        {before}
      </div>
      <span className="pointer-events-none absolute start-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[11px] font-medium text-white">{labels[0]}</span>
      <span className="pointer-events-none absolute end-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[11px] font-medium text-white">{labels[1]}</span>
      <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.25)]" style={{ left: `${pos}%` }} />
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${labels[0]} / ${labels[1]}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pos)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setPos((p) => Math.max(0, p - 5));
          else if (e.key === "ArrowRight") setPos((p) => Math.min(100, p + 5));
          else return;
          e.preventDefault();
        }}
        className="absolute top-1/2 grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-black/10 bg-white text-neutral-700 shadow-elevated focus-visible:shadow-focus focus-visible:outline-none"
        style={{ left: `${pos}%` }}
      >
        <ArrowLeftRight size={16} aria-hidden="true" />
      </div>
    </div>
  );
}

/** Checkerboard surface for images that may be transparent. */
export function Stage({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn("relative flex min-h-48 items-center justify-center overflow-hidden rounded-2xl border border-border bg-surface-section p-3", className)}
      style={{ backgroundImage: "repeating-conic-gradient(rgb(128 128 128 / 0.12) 0% 25%, transparent 0% 50%)", backgroundSize: "20px 20px" }}
    >
      {children}
    </div>
  );
}

/** Pill buttons for a handful of presets. One is pressed at a time. */
export function Chips<V extends string>({ value, options, onChange, label, showLabel }: { value: V | null; options: { value: V; label: ReactNode }[]; onChange: (v: V) => void; label: string; showLabel?: boolean }) {
  return (
    <div className="min-w-0">
      {showLabel && (
        <span className="label" aria-hidden="true">
          {label}
        </span>
      )}
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex h-9 items-center rounded-full border px-3.5 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
              value === o.value ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ColorField({ label, value, onChange, className }: { label: string; value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <span className="label">{label}</span>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={label} className="color-input w-12 shrink-0" value={value} onChange={(e) => onChange(e.target.value)} />
        <input
          className="field w-28 font-mono text-[13px]"
          dir="ltr"
          aria-label={label}
          value={value}
          onChange={(e) => /^#[0-9a-f]{0,6}$/i.test(e.target.value) && onChange(e.target.value)}
          spellCheck={false}
        />
      </div>
    </div>
  );
}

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

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div className="space-y-1.5">
      {label && <div className="text-sm text-text-secondary tabular-nums">{label}</div>}
      <div className="h-2 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className="h-full rounded-full bg-brand-primary transition-[width] duration-200" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
