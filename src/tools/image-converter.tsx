"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { PresetCards, Presets, usePresets, type ToolProps } from "./kit";
import { fileName, render } from "./image-batch";
import LiveBatch from "./_image/LiveBatch";

export default function ImageConverter({ t, c }: ToolProps) {
  const [type, setType] = useState("image/webp");
  const [q, setQ] = useState(90);
  const presets = usePresets(
    [
      { id: "web", label: t.pWeb, hint: t.pWebHint, values: { type: "image/webp", q: 80 } },
      { id: "share", label: t.pShare, hint: t.pShareHint, values: { type: "image/jpeg", q: 90 } },
      { id: "transparent", label: t.pTransparent, hint: t.pTransparentHint, values: { type: "image/png" } },
      { id: "smallest", label: t.pSmallest, hint: t.pSmallestHint, values: { type: "image/avif", q: 60 } },
    ],
    { type: [type, setType], q: [q, setQ] },
  );
  return (
    <div className="space-y-8">
    <LiveBatch
      t={t}
      c={c}
      zipName="converted-images.zip"
      compare
      deps={[type, q]}
      controls={
        <>
          <Presets ctl={presets} c={c} className="basis-full" />
          <Select
            label={t.convertTo}
            value={type}
            onChange={setType}
            containerClassName="w-40"
            options={[
              { value: "image/webp", label: "WebP" },
              { value: "image/jpeg", label: "JPG" },
              { value: "image/png", label: "PNG" },
              { value: "image/avif", label: "AVIF" },
            ]}
          />
          {type !== "image/png" && (
            <div className="min-w-48 flex-1">
              <Slider label={t.quality} thumbLabel={t.quality} value={q} onChange={setQ} min={10} max={100} showValue formatValue={(v) => `${v}%`} />
            </div>
          )}
        </>
      }
      process={async (f) => {
        const r = await render(f, { type, quality: q / 100 });
        // Browsers that cannot encode a format silently return PNG.
        if (r.blob.type !== type) throw new Error("unsupported");
        return { blob: r.blob, name: fileName(f, type), dims: `${r.width}×${r.height}` };
      }}
    />
    <PresetCards ctl={presets} c={c} />
    </div>
  );
}
