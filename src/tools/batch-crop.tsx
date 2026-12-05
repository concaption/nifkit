"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { ErrorText, Segmented, type ToolProps } from "./kit";
import { fileName } from "./image-batch";
import Batch from "./_image-2/Batch";
import { encode, flatten, loadImg, toCanvas } from "./_image-2/canvas";
import { RATIOS, parseRatio, pickType, transform, type Gravity } from "./_image-2/transform";
import { FormatSelect } from "./_image-2/FormatSelect";
import { sampleFile } from "./_image-2/sample";
import { Chips } from "./_image-2/ui";

export default function BatchCrop({ t, c }: ToolProps) {
  const [ratio, setRatio] = useState("1:1");
  const [custom, setCustom] = useState("7:5");
  const [gravity, setGravity] = useState<Gravity>("center");
  const [width, setWidth] = useState("0");
  const [fmt, setFmt] = useState("keep");
  const r = parseRatio(ratio === "custom" ? custom : ratio);
  return (
    <div className="space-y-2">
      <Batch
        c={c}
        zipName="cropped-images"
        deps={[r?.join(":"), gravity, width, fmt]}
        sample={async () => Promise.all((["photo", "product", "screen"] as const).map(sampleFile))}
        controls={
          <>
            <Chips label={t.ratio} value={ratio} onChange={setRatio} className="w-full" options={[...RATIOS.map((v) => ({ value: v, label: v })), { value: "custom", label: t.custom }]} />
            {ratio === "custom" && (
              <div className="w-32">
                <Input label={t.customRatio} value={custom} onChange={(e) => setCustom(e.target.value)} dir="ltr" placeholder="7:5" />
              </div>
            )}
            <div>
              <span className="label">{t.keep}</span>
              <Segmented label={t.keep} value={gravity} onChange={setGravity} options={[{ value: "start", label: t.startEdge }, { value: "center", label: t.centerPart }, { value: "end", label: t.endEdge }]} />
            </div>
          </>
        }
        more={
          <>
            <Chips label={t.outWidth} value={width} onChange={setWidth} className="w-full" options={[{ value: "0", label: t.original }, ...[3840, 1920, 1080, 800, 512].map((w) => ({ value: String(w), label: `${w}px` }))]} />
            <FormatSelect t={t} value={fmt} onChange={setFmt} />
          </>
        }
        process={async (f) => {
          if (!r) throw new Error("ratio");
          const type = pickType(f, fmt);
          const cv = transform(toCanvas(await loadImg(f)), { ratio: r, gravity, width: +width });
          const blob = await encode(type === "image/jpeg" ? flatten(cv, "#ffffff") : cv, type, 0.92);
          return { blob, name: fileName(f, type, `-${(ratio === "custom" ? custom : ratio).replace(/[:/x]/g, "x")}`), dims: `${cv.width}×${cv.height}` };
        }}
      />
      <ErrorText msg={r ? null : t.badRatio} />
      <p className="text-xs text-text-tertiary">{t.gravityHint}</p>
    </div>
  );
}
