"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { PresetCards, Presets, usePresets, type ToolProps } from "./kit";
import { fileName, render } from "./image-batch";
import LiveBatch from "./_image/LiveBatch";
import { fileBitmap } from "./kit-image";
import { colorsFor, encodePng8 } from "./_image/png8";

/** Draw a file at the output size and read its pixels, for the palette PNG encoder. */
async function pixels(f: File, w: number, h: number) {
  const bmp = await fileBitmap(f);
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w));
  cv.height = Math.max(1, Math.round(h));
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  return { data: ctx.getImageData(0, 0, cv.width, cv.height).data, w: cv.width, h: cv.height };
}

export default function ImageCompressor({ t, c }: ToolProps) {
  const [q, setQ] = useState(75);
  const [fmt, setFmt] = useState("keep");
  const [maxW, setMaxW] = useState("0");
  // First row (design-adopt 2026-12-06): compress to a quality, or to a target file size (searches the quality).
  const [mode, setMode] = useState<"size" | "quality">("quality");
  const [targetKb, setTargetKb] = useState<number | null>(200);
  const presets = usePresets(
    [
      {
        id: "email",
        label: t.pEmail,
        hint: t.pEmailHint,
        values: { mode: "quality" as const, q: 70, fmt: "image/jpeg", maxW: "1280" },
      },
      {
        id: "website",
        label: t.pWebsite,
        hint: t.pWebsiteHint,
        values: { mode: "quality" as const, q: 75, fmt: "image/webp", maxW: "1920" },
      },
      {
        id: "social",
        label: t.pSocial,
        hint: t.pSocialHint,
        values: { mode: "quality" as const, q: 85, fmt: "image/jpeg", maxW: "1920" },
      },
      {
        id: "upload",
        label: t.pUpload,
        hint: t.pUploadHint,
        values: { mode: "quality" as const, q: 60, fmt: "image/jpeg", maxW: "1024" },
      },
    ],
    { mode: [mode, setMode], q: [q, setQ], fmt: [fmt, setFmt], maxW: [maxW, setMaxW] },
  );
  return (
    <div className="space-y-8">
      <LiveBatch
        t={t}
        c={c}
        zipName="compressed-images.zip"
        showSaving
        compare
        deps={[q, fmt, maxW, mode, targetKb]}
        controls={
          <>
            <Presets ctl={presets} c={c} className="basis-full" />
            <Segmented
              label={t.compressBy ?? t.quality}
              showLabel
              className="w-full sm:w-auto"
              value={mode}
              onChange={setMode}
              options={[
                { value: "size" as const, label: t.targetSize ?? "Target size" },
                { value: "quality" as const, label: t.quality },
              ]}
            />
            {mode === "quality" ? (
              <div className="min-w-56 flex-1">
                <Slider label={t.quality} value={q} onChange={setQ} min={10} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.quality} />
              </div>
            ) : (
              <div className="w-44">
                <NumberField label={t.targetSize ?? "Target size"} value={targetKb} onChange={setTargetKb} min={5} max={50000} suffix="KB" />
              </div>
            )}
          </>
        }
        more={
          <>
            <Select
              label={t.format}
              value={fmt}
              onChange={setFmt}
              containerClassName="w-40"
              options={[
                { value: "keep", label: t.keep },
                { value: "image/png", label: t.png8 },
                { value: "image/webp", label: "WebP" },
                { value: "image/jpeg", label: "JPG" },
              ]}
            />
            <Select
              label={t.maxWidth}
              value={maxW}
              onChange={setMaxW}
              containerClassName="w-40"
              options={[
                { value: "0", label: t.original },
                ...[3840, 2560, 1920, 1280, 1024, 800].map((w) => ({
                  value: String(w),
                  label: `${w}px`,
                })),
              ]}
            />
          </>
        }
        process={async (f) => {
          // JPG and PNG keep their format (PNG through the palette encoder); other inputs become WebP.
          const type = fmt !== "keep" ? fmt : f.type === "image/jpeg" || f.type === "image/png" ? f.type : "image/webp";
          const probe = await fileBitmap(f);
          const mw = +maxW;
          const scale = mw && probe.width > mw ? mw / probe.width : 1;
          const size = { w: probe.width * scale, h: probe.height * scale, type };
          probe.close();
          if (type === "image/png") {
            const px = await pixels(f, size.w, size.h);
            let out = await encodePng8(px.data, px.w, px.h, mode === "size" ? 256 : colorsFor(q));
            if (mode === "size" && targetKb)
              for (const n of [128, 64, 32, 16]) {
                if (out.size <= targetKb * 1024) break;
                const x = await encodePng8(px.data, px.w, px.h, n);
                if (x.size < out.size) out = x;
              }
            const blob = out.size < f.size || scale !== 1 || f.type !== "image/png" ? out : f;
            return { blob, name: fileName(f, "image/png", "-min"), dims: `${px.w}×${px.h}` };
          }
          let r = await render(f, { ...size, quality: q / 100 });
          if (mode === "size" && targetKb) {
            // Binary search on quality for the largest file that fits the target; falls back to the smallest.
            const cap = targetKb * 1024;
            let lo = 5, hi = 95, best: typeof r | null = null, low = r;
            for (let i = 0; i < 7 && lo <= hi; i++) {
              const mid = Math.round((lo + hi) / 2);
              const x = await render(f, { ...size, quality: mid / 100 });
              if (x.blob.size <= cap) (best = x), (lo = mid + 1);
              else (hi = mid - 1), (low = x.blob.size < low.blob.size ? x : low);
            }
            r = best ?? low;
          }
          const blob = r.blob.size < f.size || type !== f.type || scale !== 1 ? r.blob : f;
          return {
            blob,
            name: fileName(f, blob.type || type, "-min"),
            dims: `${r.width}×${r.height}`,
          };
        }}
      />
      <PresetCards ctl={presets} c={c} />
    </div>
  );
}
