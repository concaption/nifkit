"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import type { ToolProps } from "./kit";
import { fileName, render } from "./image-batch";
import LiveBatch from "./_image/LiveBatch";
import { fileBitmap } from "./kit-image";

export default function ImageCompressor({ t, c }: ToolProps) {
  const [q, setQ] = useState(75);
  const [fmt, setFmt] = useState("keep");
  const [maxW, setMaxW] = useState("0");
  return (
    <LiveBatch
      t={t}
      c={c}
      zipName="compressed-images.zip"
      showSaving
      compare
      deps={[q, fmt, maxW]}
      controls={
        <div className="min-w-56 flex-1">
          <Slider label={t.quality} value={q} onChange={setQ} min={10} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.quality} />
        </div>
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
              { value: "image/webp", label: "WebP" },
              { value: "image/jpeg", label: "JPG" },
            ]}
          />
          <Select
            label={t.maxWidth}
            value={maxW}
            onChange={setMaxW}
            containerClassName="w-40"
            options={[{ value: "0", label: t.original }, ...[3840, 2560, 1920, 1280, 1024, 800].map((w) => ({ value: String(w), label: `${w}px` }))]}
          />
        </>
      }
      process={async (f) => {
        // PNG has no quality setting in browsers, so "keep" re-encodes PNG as WebP.
        const type = fmt !== "keep" ? fmt : f.type === "image/jpeg" ? "image/jpeg" : "image/webp";
        const probe = await fileBitmap(f);
        const mw = +maxW;
        const scale = mw && probe.width > mw ? mw / probe.width : 1;
        const r = await render(f, { w: probe.width * scale, h: probe.height * scale, type, quality: q / 100 });
        probe.close();
        const blob = r.blob.size < f.size || type !== f.type || scale !== 1 ? r.blob : f;
        return { blob, name: fileName(f, blob.type || type, "-min"), dims: `${r.width}×${r.height}` };
      }}
    />
  );
}
