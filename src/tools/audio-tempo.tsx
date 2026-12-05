"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { MoreOptions, fmt, type ToolProps } from "./kit";
import { AudioTool } from "./_media/ui";
import { fmtTime, seconds, stretch } from "./_media/audio";

const PRESETS = [0.5, 0.75, 0.9, 1.1, 1.25, 1.5, 2];

export default function AudioTempo({ t, c }: ToolProps) {
  const [f, setF] = useState(1.25);
  const [bpmFrom, setBpmFrom] = useState<number | null>(null);
  const [bpmTo, setBpmTo] = useState<number | null>(null);
  const setBpm = (a: number | null, b: number | null) => {
    setBpmFrom(a);
    setBpmTo(b);
    if (a && b) setF(Math.max(0.5, Math.min(2, Math.round((b / a) * 1000) / 1000)));
  };
  return (
    <AudioTool
      t={t}
      c={c}
      suffix={`-tempo-${f}x`}
      deps={[f]}
      process={(p, on) => stretch(p, f, on)}
      sourceExtra={(p) => <p className="text-sm text-text-secondary">{fmt(t.newLength, { d: fmtTime(seconds(p) / f) })}</p>}
      controls={
        <>
          <div className="min-w-64 flex-1">
            <Slider label={t.tempo} value={f} onChange={setF} min={0.5} max={2} step={0.01} showValue formatValue={(v) => `${Math.round(v * 100)}%`} thumbLabel={t.tempo} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <Button key={p} size="sm" variant={p === f ? "primary" : "secondary"} onClick={() => setF(p)}>
                {Math.round(p * 100)}%
              </Button>
            ))}
          </div>
          <MoreOptions c={c} className="w-full">
          <div className="w-32">
            <NumberField label={t.bpmFrom} value={bpmFrom} onChange={(v) => setBpm(v, bpmTo)} min={20} max={400} allowEmpty />
          </div>
          <div className="w-32">
            <NumberField label={t.bpmTo} value={bpmTo} onChange={(v) => setBpm(bpmFrom, v)} min={20} max={400} allowEmpty />
          </div>
          </MoreOptions>
          <p className="w-full text-xs text-text-tertiary">{t.qualityNote}</p>
        </>
      }
    />
  );
}
