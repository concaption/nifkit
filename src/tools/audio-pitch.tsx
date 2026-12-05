"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { MoreOptions, fmt, type ToolProps } from "./kit";
import { AudioTool } from "./_media/ui";
import { pitchShift } from "./_media/audio";

const sign = (v: number) => (v > 0 ? `+${v}` : String(v));

export default function AudioPitch({ t, c }: ToolProps) {
  const [semi, setSemi] = useState(2);
  const [cents, setCents] = useState(0);
  const total = semi + cents / 100;
  return (
    <AudioTool
      t={t}
      c={c}
      suffix={`-pitch${sign(Math.round(total * 100) / 100)}`}
      deps={[total]}
      process={(p, on) => pitchShift(p, total, on)}
      controls={
        <>
          <div className="min-w-64 flex-[2]">
            <Slider label={t.semitones} value={semi} onChange={setSemi} min={-12} max={12} step={1} showValue formatValue={(v) => fmt(t.semis, { n: sign(v) })} thumbLabel={t.semitones} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[-12, -5, -2, -1, 1, 2, 5, 12].map((v) => (
              <Button key={v} size="sm" variant={v === semi && !cents ? "primary" : "secondary"} onClick={() => (setSemi(v), setCents(0))}>
                {sign(v)}
              </Button>
            ))}
          </div>
          <MoreOptions c={c} className="w-full">
          <div className="min-w-48 flex-1">
            <Slider label={t.cents} value={cents} onChange={setCents} min={-100} max={100} step={1} showValue formatValue={(v) => `${sign(v)} ct`} thumbLabel={t.cents} />
          </div>
          </MoreOptions>
          <p className="w-full text-xs text-text-tertiary">{fmt(t.ratioNote, { r: Math.pow(2, total / 12).toFixed(3) })}</p>
        </>
      }
    />
  );
}
