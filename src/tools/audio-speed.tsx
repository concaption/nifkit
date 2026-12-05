"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { fmt, type ToolProps } from "./kit";
import { AudioTool } from "./_media/ui";
import { speed } from "./_media/audio";

const PRESETS = [0.5, 0.75, 0.9, 1.1, 1.25, 1.5, 2];

export default function AudioSpeed({ t, c }: ToolProps) {
  const [f, setF] = useState(1.25);
  const semis = 12 * Math.log2(f);
  return (
    <AudioTool
      t={t}
      c={c}
      live
      suffix={`-${f}x`}
      deps={[f]}
      process={(p) => speed(p, f)}
      controls={
        <>
          <div className="min-w-64 flex-1">
            <Slider label={t.speed} value={f} onChange={setF} min={0.25} max={4} step={0.01} showValue formatValue={(v) => `${v.toFixed(2)}×`} thumbLabel={t.speed} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <Button key={p} size="sm" variant={p === f ? "primary" : "secondary"} onClick={() => setF(p)}>
                {p}×
              </Button>
            ))}
          </div>
          <p className="w-full text-xs text-text-tertiary" dir="auto">
            {fmt(t.pitchNote, { s: `${semis > 0 ? "+" : ""}${semis.toFixed(1)}` })}
          </p>
        </>
      }
    />
  );
}
