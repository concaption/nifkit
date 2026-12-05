"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Segmented, type ToolProps } from "./kit";
import { fileName } from "./image-batch";
import Batch from "./_image-2/Batch";
import { encode, flatten, loadImg, toCanvas } from "./_image-2/canvas";
import { RATIOS, parseRatio, pickType, transform, type Gravity } from "./_image-2/transform";
import { FormatSelect } from "./_image-2/FormatSelect";
import { sampleFile } from "./_image-2/sample";
import { ColorField, Grow } from "./_image-2/ui";

export default function ImageTransform({ t, c }: ToolProps) {
  const [rot, setRot] = useState("0");
  const [fh, setFh] = useState(false);
  const [fv, setFv] = useState(false);
  const [ratio, setRatio] = useState("none");
  const [gravity, setGravity] = useState<Gravity>("center");
  const [pad, setPad] = useState(0);
  const [bg, setBg] = useState("#ffffff");
  const [transparent, setTransparent] = useState(false);
  const [width, setWidth] = useState("0");
  const [fmt, setFmt] = useState("keep");
  const r = ratio === "none" ? null : parseRatio(ratio);
  return (
    <Batch
      c={c}
      zipName="transformed-images"
      deps={[rot, fh, fv, ratio, gravity, pad, bg, transparent, width, fmt]}
      sample={async () => Promise.all((["photo", "product", "screen"] as const).map(sampleFile))}
      controls={
        <>
          <div>
            <span className="label">{t.rotation}</span>
            <Segmented label={t.rotation} value={rot} onChange={setRot} options={["0", "90", "180", "270"].map((v) => ({ value: v, label: `${v}°` }))} />
          </div>
          <Check label={t.flipH} v={fh} set={setFh} />
          <Check label={t.flipV} v={fv} set={setFv} />
          <Select label={t.ratio} value={ratio} onChange={setRatio} containerClassName="w-40" options={[{ value: "none", label: t.noCrop }, ...RATIOS.map((v) => ({ value: v, label: v }))]} />
          {r && (
            <div>
              <span className="label">{t.keep}</span>
              <Segmented label={t.keep} value={gravity} onChange={setGravity} options={[{ value: "start", label: t.startEdge }, { value: "center", label: t.centerPart }, { value: "end", label: t.endEdge }]} />
            </div>
          )}
        </>
      }
      more={
        <>
          <Grow>
            <Slider label={t.frame} value={pad} onChange={setPad} min={0} max={25} step={0.5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.frame} />
          </Grow>
          {pad > 0 && <Check label={t.transparentFrame} v={transparent} set={setTransparent} />}
          {pad > 0 && !transparent && <ColorField label={t.frameColor} value={bg} onChange={setBg} />}
          <Select
            label={t.outWidth}
            value={width}
            onChange={setWidth}
            containerClassName="w-40"
            options={[{ value: "0", label: t.original }, ...[3840, 2048, 1920, 1080, 1024, 800, 512].map((w) => ({ value: String(w), label: `${w}px` }))]}
          />
          <FormatSelect t={t} value={fmt} onChange={setFmt} />
        </>
      }
      process={async (f) => {
        const type = pickType(f, fmt);
        const fill = pad > 0 && !transparent ? bg : null;
        const cv = transform(toCanvas(await loadImg(f)), { rotate: +rot, flipH: fh, flipV: fv, ratio: r, gravity, pad, bg: fill, width: +width });
        const blob = await encode(type === "image/jpeg" ? flatten(cv, fill ?? "#ffffff") : cv, type, 0.92);
        return { blob, name: fileName(f, type, "-edited"), dims: `${cv.width}×${cv.height}` };
      }}
    />
  );
}
