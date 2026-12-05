"use client";
// "X to Y" converter: drop one or many images, get them back in the target format. Defaults need no
// touching; quality, background fill and max width sit behind More options.
import { useEffect, useMemo, useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { ErrorText, type ToolProps } from "../kit";
import { fileName } from "../image-batch";
import Batch from "./Batch";
import { EXT, encode, flatten, loadImg, toCanvas, type OutType } from "./canvas";
import { sampleAs } from "./sample";
import { Chips, ColorField, IMG_ACCEPT } from "./ui";

export function canEncode(type: string) {
  if (typeof document === "undefined") return true;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  return cv.toDataURL(type).startsWith(`data:${type}`);
}

export default function Converter({ t, c, to, from, note }: ToolProps & { to: OutType; from: string; note?: string }) {
  const [q, setQ] = useState(90);
  const [bg, setBg] = useState("#ffffff");
  const [maxW, setMaxW] = useState("0");
  const ok = useMemo(() => canEncode(to), [to]);
  // AVIF samples only exist where the browser can encode AVIF; otherwise there is no sample button.
  const [canSample, setCanSample] = useState(from !== "image/avif");
  useEffect(() => {
    if (from === "image/avif") setCanSample(canEncode("image/avif"));
  }, [from]);
  const lossy = to !== "image/png";
  return (
    <div className="space-y-3">
      <ErrorText msg={ok ? null : t.noEncode} />
      <Batch
        c={c}
        // The source format first, so its chip leads; any other image still converts.
        accept={[from, ...IMG_ACCEPT.split(",").filter((m) => m !== from)].join(",")}
        zipName={`images-${EXT[to]}`}
        deps={[q, bg, maxW]}
        sample={
          canSample
            ? async () => {
                const f = await sampleAs(from);
                return f ? [f] : [];
              }
            : undefined
        }
        more={
          <>
            {lossy && (
              <div className="min-w-56 flex-1">
                <Slider label={t.quality} value={q} onChange={setQ} min={10} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.quality} />
              </div>
            )}
            {to === "image/jpeg" && <ColorField label={t.background} value={bg} onChange={setBg} />}
            <Chips
              label={t.maxWidth}
              value={maxW}
              onChange={setMaxW}
              className="w-full"
              options={[{ value: "0", label: t.original }, ...[3840, 1920, 1280, 800].map((w) => ({ value: String(w), label: `${w}px` }))]}
            />
          </>
        }
        process={async (f) => {
          const img = await loadImg(f);
          const mw = +maxW;
          let cv = toCanvas(img);
          if (mw && cv.width > mw) cv = toCanvas(cv, Math.round((Math.max(cv.width, cv.height) * mw) / cv.width));
          const blob = await encode(to === "image/jpeg" ? flatten(cv, bg) : cv, to, q / 100);
          return { blob, name: fileName(f, to), dims: `${cv.width}×${cv.height}` };
        }}
      />
      {note && <p className="text-xs text-text-tertiary">{note}</p>}
    </div>
  );
}
