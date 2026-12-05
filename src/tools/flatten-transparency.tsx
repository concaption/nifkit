"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Segmented, type ToolProps } from "./kit";
import { BASIC, Grow, Swatches } from "./_image-2/ui";
import { ctx2d } from "./_image-2/canvas";
import Batch from "./_image-4/Batch";
import { DEFAULTS, decodePages, encodeTo, filled, outName, type Target } from "./_image-4/img";
import { transparentSample } from "./_image-4/samples";

const READABLE = /\.(png|webp|gif|avif|svg|ico|cur|tiff?|bmp)$/i;

/** Share of pixels that are not fully opaque, as a whole percent. */
function seeThrough(cv: HTMLCanvasElement) {
  const d = ctx2d(cv).getImageData(0, 0, cv.width, cv.height).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) n++;
  return (n / (d.length / 4)) * 100;
}

export default function FlattenTransparency({ t, c }: ToolProps) {
  const [bg, setBg] = useState("#ffffff");
  const [format, setFormat] = useState<"keep" | Target>("keep");
  const [q, setQ] = useState(92);
  return (
    <div className="space-y-3">
      <Batch
        c={c}
        accept="image/png,image/webp,image/gif,image/avif,image/svg+xml,image/x-icon,image/tiff,.ico,.tif,.tiff"
        accepts={(f) => f.type.startsWith("image/") || READABLE.test(f.name)}
        sample={async () => [await transparentSample()]}
        zipName="flattened-images"
        errorText={t.readError}
        skippedText={t.skipped}
        deps={[bg, format, q]}
        process={async (f) => {
          const [p] = await decodePages(f, false);
          const pct = seeThrough(p.cv);
          const keep = /\.(webp)$/i.test(f.name) || f.type === "image/webp" ? "webp" : f.type === "image/jpeg" ? "jpg" : "png";
          const to: Target = format === "keep" ? keep : format;
          const blob = await encodeTo(filled(p.cv, bg), to, { ...DEFAULTS, quality: q / 100, bg, keepAlpha: false });
          const share = pct === 0 ? t.wasOpaque : pct < 0.1 ? "<0.1%" : `${pct.toFixed(1)}%`;
          return [{ blob, name: outName(f.name, to, "flat"), dims: `${p.cv.width}×${p.cv.height} · ${t.transparentShare}: ${share}` }];
        }}
        controls={
          <>
            <Swatches label={t.fill} value={bg} onChange={setBg} colors={BASIC} />
            <div>
              <span className="label">{t.format}</span>
              <Segmented
                label={t.format}
                value={format}
                onChange={setFormat}
                options={[
                  { value: "keep", label: t.keepFormat },
                  { value: "png", label: "PNG" },
                  { value: "jpg", label: "JPG" },
                  { value: "webp", label: "WebP" },
                  { value: "bmp", label: "BMP" },
                ]}
              />
            </div>
            {(format === "jpg" || format === "webp") && (
              <Grow w="min-w-56">
                <Slider label={t.quality} value={q} onChange={setQ} min={10} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.quality} />
              </Grow>
            )}
          </>
        }
      />
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
