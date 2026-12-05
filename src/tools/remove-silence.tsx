"use client";
import { useMemo, useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { MoreOptions, Segmented, type ToolProps } from "./kit";
import { AudioTool, useAudioFile } from "./_media/ui";
import { cutRegions, findSilences, fmtTime, seconds, type Pcm } from "./_media/audio";

type Mode = "ends" | "all" | "shorten";

/** Regions to remove, given the detected silences and the settings. */
function plan(p: Pcm, sil: [number, number][], mode: Mode, pad: number, keep: number): [number, number][] {
  const end = seconds(p);
  const out: [number, number][] = [];
  for (const [a, b] of sil) {
    const atStart = a <= 0.001;
    const atEnd = b >= end - 0.001;
    if (mode === "ends" && !atStart && !atEnd) continue;
    if (atStart) out.push([0, Math.max(0, b - pad)]);
    else if (atEnd) out.push([Math.min(end, a + pad), end]);
    else {
      const leave = mode === "shorten" ? Math.max(keep, 2 * pad) : 2 * pad;
      const mid = (a + b) / 2;
      if (b - a > leave) out.push([mid - (b - a - leave) / 2, mid + (b - a - leave) / 2]);
    }
  }
  return out.filter(([a, b]) => b - a > 0.005);
}

export default function RemoveSilence({ t, c }: ToolProps) {
  const a = useAudioFile();
  const [mode, setMode] = useState<Mode>("all");
  const [db, setDb] = useState(-45);
  const [minLen, setMinLen] = useState(0.6);
  const [pad, setPad] = useState(0.1);
  const [keep, setKeep] = useState(0.4);
  const cuts = useMemo(() => (a.pcm ? plan(a.pcm, findSilences(a.pcm, db, minLen), mode, pad, keep) : []), [a.pcm, db, minLen, mode, pad, keep]);
  const removed = cuts.reduce((s, [x, y]) => s + y - x, 0);
  const sec = (v: number) => `${v.toFixed(2)} s`;
  return (
    <AudioTool
      t={t}
      c={c}
      a={a}
      suffix="-trimmed"
      deps={[cuts]}
      marks={cuts}
      process={(p) => cutRegions(p, cuts)}
      sourceExtra={(p) => (
        <>
          <p className="text-sm text-text-secondary tabular-nums" aria-live="polite">
            {t.cuts} <span className="font-medium text-text-primary">{cuts.length}</span>
            <span className="mx-2 text-text-tertiary">·</span>
            {t.removed} <span dir="ltr" className="font-medium text-text-primary">{fmtTime(removed)}</span>
            <span className="mx-2 text-text-tertiary">·</span>
            {t.newLength} <span dir="ltr" className="font-medium text-text-primary">{fmtTime(seconds(p) - removed)}</span>
          </p>
          <p className="text-xs text-text-tertiary">{t.marksHint}</p>
        </>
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
                { value: "all", label: t.modeAll },
                { value: "shorten", label: t.modeShorten },
                { value: "ends", label: t.modeEnds },
              ]}
            />
          </div>
          <div className="min-w-52 flex-1">
            <Slider label={t.threshold} value={db} onChange={setDb} min={-80} max={-15} step={1} showValue formatValue={(v) => `${v} dB`} thumbLabel={t.threshold} />
          </div>
          {mode === "shorten" && (
            <div className="min-w-52 flex-1">
              <Slider label={t.keepPause} value={keep} onChange={setKeep} min={0.1} max={3} step={0.05} showValue formatValue={sec} thumbLabel={t.keepPause} />
            </div>
          )}
          <MoreOptions c={c} className="w-full">
          <div className="min-w-52 flex-1">
            <Slider label={t.minLength} value={minLen} onChange={setMinLen} min={0.1} max={5} step={0.05} showValue formatValue={sec} thumbLabel={t.minLength} />
          </div>
          <div className="min-w-52 flex-1">
            <Slider label={t.padding} value={pad} onChange={setPad} min={0} max={1} step={0.01} showValue formatValue={sec} thumbLabel={t.padding} />
          </div>
          </MoreOptions>
        </>
      }
    />
  );
}
