"use client";
// UI pieces shared by the "image" pack.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Button } from "@/components/ui/Button";
import { Check, FileDrop, fmt, formatBytes, type Common } from "../kit";
import type { Param, Values } from "./effects";
import { usePasteImages } from "./hooks";
import { imageFiles, openImage } from "./img";
import { cn } from "@/lib/utils";
import { ArrowLeftRight } from "@/components/icons";
import { sampleImage } from "./sample";

export type T = Record<string, string>;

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

/** Controls for an effect's parameters. Labels come from t[key]; select options from t[key_option]. */
export function ParamControls({ params, values, set, t, wide }: { params: Param[]; values: Values; set: (k: string, v: number | string | boolean) => void; t: T; wide?: boolean }) {
  return (
    <>
      {params.map((p) => {
        const label = t[p.key] ?? p.key;
        if (p.kind === "range")
          return (
            <div key={p.key} className="min-w-48 flex-1">
              <Slider label={label} thumbLabel={label} value={Number(values[p.key])} onChange={(v) => set(p.key, v)} min={p.min} max={p.max} step={p.step ?? 1} showValue formatValue={(v) => `${v}${p.unit ?? ""}`} />
            </div>
          );
        if (p.kind === "color") return <ColorField key={p.key} label={label} value={String(values[p.key])} onChange={(v) => set(p.key, v)} />;
        if (p.kind === "select")
          return <Select key={p.key} label={label} value={String(values[p.key])} onChange={(v) => set(p.key, v)} containerClassName={wide ? "w-full" : "w-44"} options={p.options.map((o) => ({ value: o, label: t[`${p.key}_${o}`] ?? o }))} />;
        return <Check key={p.key} label={label} v={Boolean(values[p.key])} set={(b) => set(p.key, b)} />;
      })}
    </>
  );
}

export const FORMAT_OPTS = [
  { value: "image/png", label: "PNG" },
  { value: "image/jpeg", label: "JPG" },
  { value: "image/webp", label: "WebP" },
];

/** Output format select + quality slider (hidden for PNG). `keep` adds a "same as original" option. */
export function FormatPicker({ t, type, setType, quality, setQuality, keep, avif, wide }: { t: T; type: string; setType: (v: string) => void; quality: number; setQuality: (q: number) => void; keep?: boolean; avif?: boolean; wide?: boolean }) {
  const opts = [...(keep ? [{ value: "keep", label: t.keepFormat }] : []), ...FORMAT_OPTS, ...(avif ? [{ value: "image/avif", label: "AVIF" }] : [])];
  return (
    <>
      <Select label={t.format} value={type} onChange={setType} containerClassName={wide ? "w-full" : "w-48"} options={opts} />
      {type !== "image/png" && (
        <div className="min-w-44 flex-1">
          <Slider label={t.quality} thumbLabel={t.quality} value={quality} onChange={setQuality} min={10} max={100} showValue formatValue={(v) => `${v}%`} />
        </div>
      )}
    </>
  );
}

export type Loaded = { file: File; img: HTMLImageElement; w: number; h: number };

/** One image in, with drop, browse and paste. */
export function useSingleImage() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [err, setErr] = useState(false);
  const take = useCallback(async (files: File[]) => {
    const f = imageFiles(files)[0] ?? files[0];
    if (!f) return;
    setErr(false);
    try {
      const img = await openImage(f);
      setLoaded({ file: f, img, w: img.naturalWidth, h: img.naturalHeight });
    } catch {
      setErr(true);
    }
  }, []);
  usePasteImages(take);
  return { loaded, take, err, clear: () => setLoaded(null) };
}

/** Formats every modern browser decodes. Precise, so the drop zone lists them as chips. */
export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp";

export function dropHint(t: T, c: Common) {
  return t.pasteHint ?? c.orBrowse;
}

/** Sample photos painted locally, for the drop zone's "Try a sample" button. */
export function samples(count = 1, width?: number, height?: number) {
  return async () => {
    const files: File[] = [];
    for (let i = 0; i < count; i++) files.push(await sampleImage(i, width, height));
    return files;
  };
}

/** The image pack's drop zone: precise formats, paste hint and a sample. */
export function ImageDrop({
  c,
  t,
  onFiles,
  multiple,
  compact,
  sampleCount = 1,
  sampleSize,
  sampleLabel,
  noSample,
  accept = IMAGE_ACCEPT,
}: {
  c: Common;
  t: T;
  onFiles: (f: File[]) => void;
  multiple?: boolean;
  compact?: boolean;
  sampleCount?: number;
  sampleSize?: [number, number];
  sampleLabel?: string;
  noSample?: boolean;
  accept?: string;
}) {
  return (
    <FileDrop
      c={c}
      accept={accept}
      multiple={multiple}
      onFiles={onFiles}
      compact={compact}
      hint={dropHint(t, c)}
      sample={noSample || compact ? undefined : samples(sampleCount, sampleSize?.[0], sampleSize?.[1])}
      sampleLabel={sampleLabel}
    />
  );
}

/** File drop until an image is loaded; then a compact info bar with a change button. */
export function ImageSlot({ c, t, loaded, take, err, extra }: { c: Common; t: T; loaded: Loaded | null; take: (f: File[]) => void; err: boolean; extra?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  if (!loaded)
    return (
      <div className="space-y-2">
        <ImageDrop c={c} t={t} onFiles={take} />
        {err && (
          <p role="alert" className="text-sm text-semantic-error">
            {t.badImage ?? c.error}
          </p>
        )}
      </div>
    );
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface-card px-4 py-2.5 shadow-xs">
      <div className="min-w-0 text-sm">
        <span className="font-medium text-text-primary [overflow-wrap:anywhere]">{loaded.file.name}</span>
        <span className="text-text-secondary tabular-nums" dir="ltr">
          {" "}
          · {formatBytes(loaded.file.size)} · {loaded.w}×{loaded.h}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {extra}
        <Button size="sm" variant="secondary" onClick={() => input.current?.click()}>
          {c.change}
        </Button>
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept={IMAGE_ACCEPT}
        onChange={(e) => {
          if (e.target.files) take(Array.from(e.target.files));
          e.target.value = "";
        }}
      />
    </div>
  );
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

/** Checkerboard surface for showing images that may be transparent. */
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

/** Draws ImageData (or a canvas) into a visible canvas that scales to fit. */
export function CanvasView({ source, label, className }: { source: ImageData | HTMLCanvasElement | null; label: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !source) return;
    cv.width = source.width;
    cv.height = source.height;
    const c = cv.getContext("2d")!;
    if (source instanceof ImageData) c.putImageData(source, 0, 0);
    else {
      c.clearRect(0, 0, cv.width, cv.height);
      c.drawImage(source, 0, 0);
    }
  }, [source]);
  return <canvas ref={ref} role="img" aria-label={label} className={cn("block h-auto max-h-[70vh] max-w-full", className)} />;
}

export function ScaledNote({ t, w, h, ow, oh }: { t: T; w: number; h: number; ow: number; oh: number }) {
  if (w === ow && h === oh) return null;
  return <p className="text-xs text-text-tertiary">{fmt(t.scaled, { size: `${w}×${h}` })}</p>;
}

/** Pill buttons for a handful of presets (ratios, angles, sizes). One is pressed at a time. */
export function Chips<V extends string>({ value, options, onChange, label }: { value: V; options: { value: V; label: ReactNode }[]; onChange: (v: V) => void; label: string }) {
  return (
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
  );
}
