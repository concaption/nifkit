"use client";
// Small UI pieces shared by the frontend pack.
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { ChipGroup, CopyButton, DownloadButton, PaneHeader, type Common } from "../kit";

/** Code output box with copy (and optional download). */
export function CodeOut({ code, c, label, filename, className, maxH = "max-h-96" }: { code: string; c: Common; label?: ReactNode; filename?: string; className?: string; maxH?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <PaneHeader label={label ?? c.output}>
        {filename && <DownloadButton data={code} filename={filename} c={c} />}
        <CopyButton text={code} c={c} />
      </PaneHeader>
      <pre dir="ltr" className={cn("overflow-auto whitespace-pre-wrap break-all subpanel font-mono text-[13px] leading-5 text-text-primary", maxH)}>
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** Labelled slider with its value shown. */
export function Sl({ label, v, set, min, max, step = 1, unit = "", className }: { label: string; v: number; set: (n: number) => void; min: number; max: number; step?: number; unit?: string; className?: string }) {
  return (
    <div className={cn("min-w-0", className ?? "w-full")}>
      <Slider label={label} thumbLabel={label} value={v} onChange={set} min={min} max={max} step={step} showValue formatValue={(n) => `${+n.toFixed(3)}${unit}`} />
    </div>
  );
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
export function hex6(v: string) {
  if (!HEX.test(v)) return "#000000";
  return v.length === 4 ? "#" + [...v.slice(1)].map((ch) => ch + ch).join("") : v.toLowerCase();
}

export const CHECKER: CSSProperties = {
  backgroundColor: "#ffffff",
  backgroundImage: "linear-gradient(45deg,#e5e5e5 25%,transparent 25%),linear-gradient(-45deg,#e5e5e5 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e5e5e5 75%),linear-gradient(-45deg,transparent 75%,#e5e5e5 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0,0 8px,8px -8px,-8px 0",
};

/** Object URL for a blob that is revoked when it changes or on unmount. */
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

/** Preset chips (kit ChipGroup); `active` marks the preset that matches the current settings. */
export function Chips<T extends string>({ label, items, onPick, active }: { label: string; items: { v: T; name: string }[]; onPick: (v: T) => void; active?: T }) {
  return <ChipGroup label={label} showLabel value={active ?? null} onChange={onPick} options={items.map((it) => ({ value: it.v, label: it.name }))} />;
}

/** Load an image file into an HTMLImageElement. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("image"));
    img.src = src;
  });
}

/** Draw an image to a canvas, scaled so the long side is at most `max`, and return its pixels. */
export function imagePixels(img: HTMLImageElement, max: number) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * s));
  const h = Math.max(1, Math.round(img.naturalHeight * s));
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}
