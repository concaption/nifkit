"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { MoreOptions, Segmented, fmt, type ToolProps } from "./kit";
import { AudioTool, TimeInput, useAudioFile } from "./_media/ui";
import { cutRegions, fade, fmtTime, seconds, slice } from "./_media/audio";

type Mode = "keep" | "cut";

export default function AudioTrimmer({ t, c }: ToolProps) {
  const a = useAudioFile(({ pcm }) => {
    const d = seconds(pcm);
    setSel([Math.min(d * 0.1, 5), Math.max(Math.min(d, 1), d - Math.min(d * 0.1, 5))]);
  });
  const [sel, setSel] = useState<[number, number]>([0, 0]);
  const [mode, setMode] = useState<Mode>("keep");
  const [fin, setFin] = useState(0);
  const [fout, setFout] = useState(0);
  const dur = a.pcm ? seconds(a.pcm) : 0;
  const len = sel[1] - sel[0];
  return (
    <AudioTool
      t={t}
      c={c}
      a={a}
      live
      suffix="-trimmed"
      deps={[sel, mode, fin, fout]}
      selection={sel}
      onSelect={setSel}
      process={(p) => {
        const clip = mode === "keep" ? slice(p, sel[0], sel[1]) : cutRegions(p, [sel], 0.01);
        return fin || fout ? fade(clip, fin, fout, "scurve") : clip;
      }}
      sourceExtra={() => (
        <p className="text-xs text-text-tertiary">
          {t.selectHint} <span dir="ltr" className="tabular-nums">{fmt(t.selLength, { d: fmtTime(len) })}</span>
        </p>
      )}
      controls={
        <>
          <div>
            <span className="label">{t.mode}</span>
            <Segmented
              label={t.mode}
              value={mode}
              onChange={setMode}
              options={[
                { value: "keep", label: t.keepSel },
                { value: "cut", label: t.cutSel },
              ]}
            />
          </div>
          <TimeInput label={t.start} value={sel[0]} max={dur} onChange={(v) => setSel([Math.min(v, sel[1]), sel[1]])} />
          <TimeInput label={t.end} value={sel[1]} max={dur} onChange={(v) => setSel([sel[0], Math.max(v, sel[0])])} />
          <MoreOptions c={c} className="w-full">
          <div className="min-w-40 flex-1">
            <Slider label={t.fadeIn} value={fin} onChange={setFin} min={0} max={10} step={0.1} showValue formatValue={(v) => `${v.toFixed(1)} s`} thumbLabel={t.fadeIn} />
          </div>
          <div className="min-w-40 flex-1">
            <Slider label={t.fadeOut} value={fout} onChange={setFout} min={0} max={10} step={0.1} showValue formatValue={(v) => `${v.toFixed(1)} s`} thumbLabel={t.fadeOut} />
          </div>
          </MoreOptions>
        </>
      }
    />
  );
}
