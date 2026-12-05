"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import type { ToolProps } from "./kit";
import BatchZip from "./_image/BatchZip";
import { encode, fitSize, makeCanvas, openImage } from "./_image/img";
import { ColorField, FORMAT_OPTS } from "./_image/ui";

export default function BatchConvert({ t, c }: ToolProps) {
  const [type, setType] = useState("image/webp");
  const [q, setQ] = useState(90);
  const [bg, setBg] = useState("#ffffff");
  return (
    <BatchZip
      t={t}
      c={c}
      settings={[type, q, bg]}
      pattern="{name}"
      zipName="converted-images.zip"
      controls={
        <>
          <Select label={t.convertTo} value={type} onChange={setType} containerClassName="w-40" options={[...FORMAT_OPTS, { value: "image/avif", label: "AVIF" }]} />
          {type !== "image/png" && (
            <div className="min-w-48 flex-1">
              <Slider label={t.quality} thumbLabel={t.quality} value={q} onChange={setQ} min={10} max={100} showValue formatValue={(v) => `${v}%`} />
            </div>
          )}
          {type === "image/jpeg" && <ColorField label={t.background} value={bg} onChange={setBg} />}
        </>
      }
      process={async (f) => {
        const img = await openImage(f);
        const s = fitSize(img.naturalWidth, img.naturalHeight);
        const cv = makeCanvas(s.w, s.h);
        cv.getContext("2d")!.drawImage(img, 0, 0, s.w, s.h);
        const blob = await encode(cv, type, q / 100, bg);
        return { blob, w: s.w, h: s.h, info: `${(f.type.split("/")[1] || "?").toUpperCase()} → ${(type.split("/")[1] || "").toUpperCase()}` };
      }}
    />
  );
}
