"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Segmented, type ToolProps } from "./kit";
import { ColorField, Grow } from "./_image-2/ui";
import { ctx2d, hexToRgb, newCanvas } from "./_image-2/canvas";
import Batch, { UserError } from "./_image-4/Batch";
import { contentBox, cornerColor } from "./_image-4/codecs";
import { DEFAULTS, decodePages, encodeTo, outName, type Target } from "./_image-4/img";
import { marginSample } from "./_image-4/samples";

type Mode = "auto" | "transparent" | "color";
const READABLE = /\.(png|jpe?g|webp|gif|bmp|avif|svg|ico|cur|tiff?|heic|heif)$/i;

export default function TrimImageWhitespace({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("auto");
  const [color, setColor] = useState("#ffffff");
  const [tol, setTol] = useState(10);
  const [pad, setPad] = useState<number | null>(0);
  const [format, setFormat] = useState<"keep" | Target>("keep");
  return (
    <div className="space-y-3">
      <Batch
        c={c}
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/svg+xml,image/tiff,.tif,.tiff,.ico,.heic"
        accepts={(f) => f.type.startsWith("image/") || READABLE.test(f.name)}
        sample={async () => [await marginSample()]}
        zipName="trimmed-images"
        errorText={t.readError}
        skippedText={t.skipped}
        deps={[mode, color, tol, pad, format]}
        process={async (f) => {
          const [p] = await decodePages(f, false);
          const { width: w, height: h } = p.cv;
          const img = { w, h, data: ctx2d(p.cv).getImageData(0, 0, w, h).data };
          const bg: [number, number, number, number] = mode === "auto" ? cornerColor(img) : mode === "transparent" ? [0, 0, 0, 0] : [...hexToRgb(color), 255];
          const box = contentBox(img, bg, Math.round((tol / 100) * 255));
          if (!box) throw new UserError(t.allBackground);
          const m = Math.max(0, Math.round(pad ?? 0));
          const out = newCanvas(box.w + m * 2, box.h + m * 2);
          const x = ctx2d(out);
          if (m && bg[3] > 0) {
            x.fillStyle = `rgb(${bg[0]},${bg[1]},${bg[2]})`;
            x.fillRect(0, 0, out.width, out.height);
          }
          x.drawImage(p.cv, box.x, box.y, box.w, box.h, m, m, box.w, box.h);
          const keep: Target = f.type === "image/jpeg" || /\.jpe?g$/i.test(f.name) ? "jpg" : f.type === "image/webp" ? "webp" : "png";
          const to = format === "keep" ? keep : format;
          const blob = await encodeTo(out, to, { ...DEFAULTS, quality: 0.92, keepAlpha: true });
          const cut = [box.y, w - box.x - box.w, h - box.y - box.h, box.x];
          return [{ blob, name: outName(f.name, to, "trimmed"), dims: `${w}×${h} → ${out.width}×${out.height} · ${t.removed}: ${cut.join(" / ")} px` }];
        }}
        controls={
          <>
            <div>
              <span className="label">{t.background}</span>
              <Segmented
                label={t.background}
                value={mode}
                onChange={setMode}
                options={[
                  { value: "auto", label: t.auto },
                  { value: "transparent", label: t.transparent },
                  { value: "color", label: t.color },
                ]}
              />
            </div>
            {mode === "color" && <ColorField label={t.color} value={color} onChange={setColor} />}
            <Grow w="min-w-56">
              <Slider label={t.tolerance} value={tol} onChange={setTol} min={0} max={60} showValue formatValue={(v) => `${v}%`} thumbLabel={t.tolerance} />
            </Grow>
            <div className="w-36">
              <NumberField label={t.padding} value={pad} onChange={setPad} min={0} max={1000} step={1} suffix="px" />
            </div>
          </>
        }
        more={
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
              ]}
            />
          </div>
        }
      />
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
