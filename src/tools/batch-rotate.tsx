"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Check, Segmented, type ToolProps } from "./kit";
import { fileName } from "./image-batch";
import Batch from "./_image-2/Batch";
import { encode, flatten, loadImg, toCanvas } from "./_image-2/canvas";
import { pickType, transform } from "./_image-2/transform";
import { FormatSelect } from "./_image-2/FormatSelect";
import { sampleFile } from "./_image-2/sample";
import { ColorField, Grow } from "./_image-2/ui";

export default function BatchRotate({ t, c }: ToolProps) {
  const [step, setStep] = useState("90");
  const [angle, setAngle] = useState(15);
  const [fh, setFh] = useState(false);
  const [fv, setFv] = useState(false);
  const [fill, setFill] = useState(false);
  const [bg, setBg] = useState("#ffffff");
  const [fmt, setFmt] = useState("keep");
  const rotate = step === "custom" ? angle : +step;
  return (
    <Batch
      c={c}
      zipName="rotated-images"
      deps={[rotate, fh, fv, fill, bg, fmt]}
      sample={async () => Promise.all((["photo", "product", "screen"] as const).map(sampleFile))}
      controls={
        <>
          <div>
            <span className="label">{t.rotation}</span>
            <Segmented
              label={t.rotation}
              value={step}
              onChange={setStep}
              options={[
                { value: "0", label: "0°" },
                { value: "90", label: "90°" },
                { value: "180", label: "180°" },
                { value: "270", label: "270°" },
                { value: "custom", label: t.custom },
              ]}
            />
          </div>
          {step === "custom" && (
            <Grow w="min-w-56">
              <Slider label={t.angle} value={angle} onChange={setAngle} min={-180} max={180} step={0.5} showValue formatValue={(v) => `${v}°`} thumbLabel={t.angle} />
            </Grow>
          )}
          <Check label={t.flipH} v={fh} set={setFh} />
          <Check label={t.flipV} v={fv} set={setFv} />
          {step === "custom" && <Check label={t.fillCorners} v={fill} set={setFill} />}
          {step === "custom" && fill && <ColorField label={t.background} value={bg} onChange={setBg} />}
        </>
      }
      more={<FormatSelect t={t} value={fmt} onChange={setFmt} />}
      process={async (f) => {
        const type = pickType(f, fmt);
        const cv = transform(toCanvas(await loadImg(f)), { rotate, flipH: fh, flipV: fv, bg: fill ? bg : null });
        const blob = await encode(type === "image/jpeg" ? flatten(cv, fill ? bg : "#ffffff") : cv, type, 0.95);
        return { blob, name: fileName(f, type, "-rotated"), dims: `${cv.width}×${cv.height}` };
      }}
    />
  );
}
