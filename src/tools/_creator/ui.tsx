"use client";
// Small UI pieces shared by the creator pack.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Segmented as FxSegmented } from "@/components/ui/Segmented";
import { Slider } from "@/components/ui/Slider";
import { Check as CheckIcon, Copy, Download, ImagePlus, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ColorField, download, ErrorText, type Common, useRecordFiles } from "../kit";

/** Segmented control with its label visible; scrolls inside its own box on narrow screens. */
export function LSeg<T extends string>({ label, value, options, onChange, className }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn("max-w-full min-w-0", className)}>
      <span className="label" aria-hidden="true">
        {label}
      </span>
      <div className="max-w-full overflow-x-auto [scrollbar-width:none]">
        <FxSegmented value={value} options={options} onChange={onChange} label={label} />
      </div>
    </div>
  );
}


/** Labelled slider with a value readout. */
export function Sl({ label, v, set, min, max, step = 1, unit = "", className }: { label: string; v: number; set: (n: number) => void; min: number; max: number; step?: number; unit?: string; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <Slider label={label} value={v} onChange={set} min={min} max={max} step={step} showValue formatValue={(n) => `${+n.toFixed(2)}${unit}`} thumbLabel={label} />
    </div>
  );
}

/** Colour swatch with label (kit ColorField, swatch only). */
export function ColorPick({ label, value, onChange, className }: { label: string; value: string; onChange: (v: string) => void; className?: string }) {
  return <ColorField label={label} value={value} onChange={onChange} className={className} hideHex />;
}

/** Load an image (also SVG) from a File into an HTMLImageElement. The object URL stays alive while the image is used. */
export async function fileImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("image");
  }
  if (!img.naturalWidth) {
    // SVG without width/height: give it a size so canvas can draw it.
    img.width = 512;
    img.height = 512;
  }
  return img;
}

/** Image picker: a compact button, a thumbnail and a remove button. */
export function ImagePick({ label, img, onPick, onClear, change, remove, error, round }: { label: string; img: HTMLImageElement | null; onPick: (img: HTMLImageElement) => void; onClear: () => void; change: string; remove: string; error: string; round?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const record = useRecordFiles();
  const [bad, setBad] = useState(false);
  return (
    <div className="min-w-0">
      <span className="label">{label}</span>
      <div className="flex items-center gap-2">
        {img ? (
          <img src={img.src} alt="" className={cn("h-10 w-10 shrink-0 border border-border object-cover", round ? "rounded-full" : "rounded-lg")} />
        ) : (
          <span className={cn("grid h-10 w-10 shrink-0 place-items-center border border-dashed border-border-hover text-text-tertiary", round ? "rounded-full" : "rounded-lg")}>
            <ImagePlus size={16} aria-hidden="true" />
          </span>
        )}
        <Button type="button" size="sm" variant="secondary" onClick={() => ref.current?.click()}>
          {change}
        </Button>
        {img && (
          <IconButton label={remove} size="sm" variant="ghost" onClick={onClear}>
            <Trash2 size={15} aria-hidden="true" />
          </IconButton>
        )}
        <input
          ref={ref}
          type="file"
          hidden
          accept="image/*"
          aria-label={label}
          onChange={async (e) => {
            const f = record(e.target.files)[0];
            e.target.value = "";
            if (!f) return;
            try {
              setBad(false);
              onPick(await fileImage(f));
            } catch {
              setBad(true);
            }
          }}
        />
      </div>
      {bad && <ErrorText msg={error} className="mt-1 text-xs" />}
    </div>
  );
}

/** Canvas -> PNG Blob. */
export function canvasBlob(cv: HTMLCanvasElement, type = "image/png", q?: number): Promise<Blob> {
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, q));
}

/** Copy a PNG (promise) to the clipboard; returns false when the browser cannot. */
export async function copyPng(p: Promise<Blob>) {
  try {
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) return false;
    await navigator.clipboard.write([new ClipboardItem({ "image/png": p })]);
    return true;
  } catch {
    return false;
  }
}

/** Download PNG (primary) + copy image buttons, with an error line. */
export function PngActions({ make, filename, t, c, children, className }: { make: () => Promise<Blob>; filename: string; t: Record<string, string>; c: Common; children?: ReactNode; className?: string }) {
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="primary"
          className="gap-1.5"
          isLoading={busy}
          onClick={async () => {
            setErr(null);
            setBusy(true);
            try {
              download(await make(), filename);
            } catch {
              setErr(c.error);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Download size={15} aria-hidden="true" />
          {t.downloadPng}
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="gap-1.5"
          onClick={async () => {
            setErr(null);
            if (await copyPng(make())) {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } else setErr(t.copyUnsupported);
          }}
        >
          {copied ? <CheckIcon size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          {copied ? c.copied : t.copyImage}
        </Button>
        {children}
      </div>
      <ErrorText msg={err} />
    </div>
  );
}

/**
 * Shows a canvas produced by `draw` (redrawn when deps change), scaled to fit. `tall` is for images that can grow very
 * long: they never shrink below a readable width, and on wide screens the box scrolls instead.
 */
export function CanvasView({ draw, deps, label, className, checker, tall }: { draw: () => HTMLCanvasElement | null; deps: unknown[]; label: string; className?: string; checker?: boolean; tall?: boolean }) {
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const cv = draw();
    if (!cv) return el.replaceChildren();
    cv.style.maxWidth = "100%";
    cv.style.maxHeight = tall ? `max(75vh, ${((cv.height / cv.width) * 26).toFixed(2)}rem)` : "75vh";
    if (tall) cv.style.margin = "auto";
    cv.style.width = "auto";
    cv.style.height = "auto";
    cv.style.display = "block";
    cv.setAttribute("role", "img");
    cv.setAttribute("aria-label", label);
    el.replaceChildren(cv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return <div ref={holder} className={cn("flex min-h-48 min-w-0 items-center justify-center overflow-hidden rounded-2xl border border-border p-3", checker ? "" : "bg-surface-section", tall && "items-start lg:max-h-[calc(75vh+26px)] lg:overflow-y-auto", className)} style={checker ? CHECKER : undefined} />;
}

export const CHECKER = {
  backgroundColor: "#ffffff",
  backgroundImage: "linear-gradient(45deg,#e5e5e5 25%,transparent 25%),linear-gradient(-45deg,#e5e5e5 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e5e5e5 75%),linear-gradient(-45deg,transparent 75%,#e5e5e5 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0,0 8px,8px -8px,-8px 0",
};

/** Turn rendered <svg data-k> icons inside `root` into images in one colour (for drawing on canvas). */
export async function iconImages(root: HTMLElement | null, color: string): Promise<Record<string, HTMLImageElement>> {
  const out: Record<string, HTMLImageElement> = {};
  if (!root) return out;
  const ser = new XMLSerializer();
  await Promise.all(
    Array.from(root.querySelectorAll<SVGSVGElement>("svg[data-k]")).map(async (svg) => {
      const k = svg.getAttribute("data-k")!;
      const clone = svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute("width", "96");
      clone.setAttribute("height", "96");
      clone.setAttribute("style", `color:${color}`);
      clone.removeAttribute("class");
      const src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(ser.serializeToString(clone));
      const img = new Image();
      img.src = src;
      try {
        await img.decode();
        out[k] = img;
      } catch {
        /* skip */
      }
    }),
  );
  return out;
}

/** CSS background for a GRADS entry (null = transparent, drawn as a checkerboard). */
export function gradCss(g: [string, string] | null | undefined) {
  return g ? `linear-gradient(135deg, ${g[0]}, ${g[1]})` : "repeating-conic-gradient(#d4d4d8 0 25%, #ffffff 0 50%) 0 0 / 10px 10px";
}

/** Colour picker as a row of swatches (a radio group): faster to scan than a select of names. */
export function Swatches<T extends string>({ label, value, onChange, options, className }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string; css: string }[]; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <span className="label" aria-hidden="true">
        {label}
      </span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={o.label}
              title={o.label}
              onClick={() => onChange(o.value)}
              className={cn(
                "grid h-9 w-9 place-items-center rounded-full border-2 transition-[border-color,transform] duration-150 focus-visible:shadow-focus focus-visible:outline-none active:scale-95",
                on ? "border-brand-primary" : "border-transparent hover:border-border-hover",
              )}
            >
              <span className="h-6 w-6 rounded-full shadow-xs ring-1 ring-black/10" style={{ background: o.css }} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
