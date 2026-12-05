"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Check, MoreOptions, Segmented, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { solarize } from "./_image-2/filters";
import { Grow } from "./_image-2/ui";

export default function SolarizeImage({ t, c }: ToolProps) {
  const [th, setTh] = useState(128);
  const [dir, setDir] = useState<"above" | "below">("above");
  const [mix, setMix] = useState(100);
  const [r, setR] = useState(true);
  const [g, setG] = useState(true);
  const [b, setB] = useState(true);
  return (
    <Studio
      t={t}
      c={c}
      suffix="solarized"
      defaultFormat="keep"
      deps={[th, dir, mix, r, g, b]}
      draw={(s) => solarize(s.cv, { threshold: th, above: dir === "above", r, g, b, mix: mix / 100 })}
      controls={
        <>
          <Grow w="min-w-56">
            <Slider label={t.threshold} value={th} onChange={setTh} min={0} max={255} showValue thumbLabel={t.threshold} />
          </Grow>
          <MoreOptions c={c} className="w-full">
          <Grow>
            <Slider label={t.strength} value={mix} onChange={setMix} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.strength} />
          </Grow>
          <div>
            <span className="label">{t.invert}</span>
            <Segmented label={t.invert} value={dir} onChange={setDir} options={[{ value: "above", label: t.brightTones }, { value: "below", label: t.darkTones }]} />
          </div>
          <div className="flex gap-3">
            <Check label={t.red} v={r} set={setR} />
            <Check label={t.green} v={g} set={setG} />
            <Check label={t.blue} v={b} set={setB} />
          </div>
          </MoreOptions>
        </>
      }
    />
  );
}
