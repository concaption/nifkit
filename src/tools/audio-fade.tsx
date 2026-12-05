"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { MoreOptions, type ToolProps } from "./kit";
import { AudioTool, useAudioFile } from "./_media/ui";
import { fade, seconds, type Curve } from "./_media/audio";

export default function AudioFade({ t, c }: ToolProps) {
  const a = useAudioFile();
  const [fin, setFin] = useState(2);
  const [fout, setFout] = useState(3);
  const [curve, setCurve] = useState<Curve>("scurve");
  const max = a.pcm ? Math.max(0.1, Math.min(60, Math.floor(seconds(a.pcm) * 10) / 10)) : 30;
  const s = (v: number) => `${v.toFixed(1)} s`;
  return (
    <AudioTool
      t={t}
      c={c}
      a={a}
      live
      suffix="-faded"
      deps={[fin, fout, curve]}
      process={(p) => fade(p, Math.min(fin, seconds(p)), Math.min(fout, seconds(p)), curve)}
      controls={
        <>
          <div className="min-w-52 flex-1">
            <Slider label={t.fadeIn} value={Math.min(fin, max)} onChange={setFin} min={0} max={max} step={0.1} showValue formatValue={s} thumbLabel={t.fadeIn} />
          </div>
          <div className="min-w-52 flex-1">
            <Slider label={t.fadeOut} value={Math.min(fout, max)} onChange={setFout} min={0} max={max} step={0.1} showValue formatValue={s} thumbLabel={t.fadeOut} />
          </div>
          <MoreOptions c={c} className="w-full">
          <Select
            label={t.curve}
            value={curve}
            onChange={(v) => setCurve(v as Curve)}
            containerClassName="w-48"
            options={[
              { value: "scurve", label: t.curveS },
              { value: "linear", label: t.curveLinear },
              { value: "exp", label: t.curveExp },
              { value: "log", label: t.curveLog },
            ]}
          />
          </MoreOptions>
        </>
      }
    />
  );
}
