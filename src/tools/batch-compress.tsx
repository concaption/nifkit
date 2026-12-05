"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Segmented, type ToolProps } from "./kit";
import BatchZip from "./_image/BatchZip";
import { encode, fitSize, makeCanvas, openImage } from "./_image/img";

/** Highest quality whose output fits under `bytes` (binary search, 7 encodes max). */
async function toSize(cv: HTMLCanvasElement, type: string, bytes: number) {
  let lo = 0.05,
    hi = 0.95,
    best: Blob | null = null;
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2;
    const b = await encode(cv, type, mid);
    if (b.size <= bytes) {
      best = b;
      lo = mid;
    } else hi = mid;
  }
  return best ?? (await encode(cv, type, 0.05));
}

export default function BatchCompress({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"quality" | "size">("quality");
  const [q, setQ] = useState(75);
  const [kb, setKb] = useState<number | null>(200);
  const [fmt, setFmt] = useState("auto");
  const [maxSide, setMaxSide] = useState("0");
  const [keepSmaller, setKeepSmaller] = useState(true);
  return (
    <BatchZip
      t={t}
      c={c}
      settings={[mode, q, kb, fmt, maxSide, keepSmaller]}
      pattern="{name}-min"
      zipName="compressed-images.zip"
      controls={
        <>
          <Segmented
            label={t.mode}
            value={mode}
            onChange={setMode}
            options={[
              { value: "quality", label: t.byQuality },
              { value: "size", label: t.bySize },
            ]}
          />
          {mode === "quality" ? (
            <div className="min-w-48 flex-1">
              <Slider label={t.quality} thumbLabel={t.quality} value={q} onChange={setQ} min={10} max={100} showValue formatValue={(v) => `${v}%`} />
            </div>
          ) : (
            <NumberField label={t.targetSize} value={kb} onChange={setKb} min={5} max={50000} suffix="KB" className="w-40" />
          )}
        </>
      }
      more={
        <>
          <Select
            label={t.format}
            value={fmt}
            onChange={setFmt}
            containerClassName="w-full sm:w-72"
            options={[
              { value: "auto", label: t.auto },
              { value: "image/jpeg", label: "JPG" },
              { value: "image/webp", label: "WebP" },
              { value: "image/avif", label: "AVIF" },
            ]}
          />
          <Select label={t.maxSide} value={maxSide} onChange={setMaxSide} containerClassName="w-40" options={[{ value: "0", label: t.original }, ...[3840, 2560, 1920, 1600, 1280, 1024, 800].map((w) => ({ value: String(w), label: `${w}px` }))]} />
          <Check label={t.keepSmaller} v={keepSmaller} set={setKeepSmaller} />
        </>
      }
      process={async (f) => {
        const img = await openImage(f);
        const s = fitSize(img.naturalWidth, img.naturalHeight, +maxSide);
        const cv = makeCanvas(s.w, s.h);
        const g = cv.getContext("2d")!;
        g.imageSmoothingQuality = "high";
        g.drawImage(img, 0, 0, s.w, s.h);
        // PNG has no quality knob in browsers, so "auto" sends it to WebP; JPEG stays JPEG.
        const type = fmt !== "auto" ? fmt : f.type === "image/jpeg" ? "image/jpeg" : "image/webp";
        const blob = mode === "size" && kb ? await toSize(cv, type, kb * 1024) : await encode(cv, type, q / 100);
        const resized = s.w !== img.naturalWidth;
        if (keepSmaller && !resized && blob.size >= f.size && type === f.type) return { blob: f, w: s.w, h: s.h, info: t.keptOriginal };
        return { blob, w: s.w, h: s.h };
      }}
    />
  );
}
