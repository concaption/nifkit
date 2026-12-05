"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Check, MoreOptions, Segmented, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { ctx2d, newCanvas, roundRect } from "./_image-2/canvas";
import { ColorField, Grow } from "./_image-2/ui";

export default function RoundedCorners({ t, c }: ToolProps) {
  const [unit, setUnit] = useState<"pct" | "px">("pct");
  const [pct, setPct] = useState(8);
  const [px, setPx] = useState(40);
  const [tl, setTl] = useState(true);
  const [tr, setTr] = useState(true);
  const [br, setBr] = useState(true);
  const [bl, setBl] = useState(true);
  const [fill, setFill] = useState(false);
  const [bg, setBg] = useState("#ffffff");
  return (
    <Studio
      t={t}
      c={c}
      suffix="rounded"
      formats={["image/png", "image/webp", "image/jpeg"]}
      deps={[unit, pct, px, tl, tr, br, bl, fill, bg]}
      draw={(s) => {
        const out = newCanvas(s.w, s.h);
        const x = ctx2d(out);
        if (fill) {
          x.fillStyle = bg;
          x.fillRect(0, 0, s.w, s.h);
        }
        const r = unit === "pct" ? (Math.min(s.w, s.h) * pct) / 100 : px * s.k;
        roundRect(x, 0, 0, s.w, s.h, [tl ? r : 0, tr ? r : 0, br ? r : 0, bl ? r : 0]);
        x.save();
        x.clip();
        x.drawImage(s.cv, 0, 0);
        x.restore();
        return out;
      }}
      controls={
        <>
          <Grow w="min-w-56">
            {unit === "pct" ? (
              <Slider label={t.radius} value={pct} onChange={setPct} min={0} max={50} showValue formatValue={(v) => `${v}%`} thumbLabel={t.radius} />
            ) : (
              <Slider label={t.radius} value={px} onChange={setPx} min={0} max={1000} showValue formatValue={(v) => `${v}px`} thumbLabel={t.radius} />
            )}
          </Grow>
          <MoreOptions c={c} className="w-full">
          <div>
            <span className="label">{t.unit}</span>
            <Segmented label={t.unit} value={unit} onChange={setUnit} options={[{ value: "pct", label: "%" }, { value: "px", label: "px" }]} />
          </div>
          <div>
            <span className="label">{t.corners}</span>
            <div className="flex flex-wrap gap-x-3">
              <Check label={t.topStart} v={tl} set={setTl} />
              <Check label={t.topEnd} v={tr} set={setTr} />
              <Check label={t.bottomEnd} v={br} set={setBr} />
              <Check label={t.bottomStart} v={bl} set={setBl} />
            </div>
          </div>
          <Check label={t.fillCorners} v={fill} set={setFill} />
          {fill && <ColorField label={t.background} value={bg} onChange={setBg} />}
          </MoreOptions>
        </>
      }
    />
  );
}
