"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Check, MoreOptions, fmt, type ToolProps } from "./kit";
import { AudioTool } from "./_media/ui";
import { dbToGain, fade, gain, gainToDb, peak } from "./_media/audio";

const dbLabel = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)} dB (${Math.round(dbToGain(v) * 100)}%)`;

export default function AudioVolume({ t, c }: ToolProps) {
  const [db, setDb] = useState(6);
  const [limit, setLimit] = useState(true);
  const [fin, setFin] = useState(0);
  const [fout, setFout] = useState(0);
  return (
    <AudioTool
      t={t}
      c={c}
      live
      suffix="-volume"
      deps={[db, limit, fin, fout]}
      process={(p) => fade(gain(p, dbToGain(db), limit), fin, fout, "scurve")}
      controls={
        <>
          <div className="min-w-64 flex-[2]">
            <Slider label={t.volume} value={db} onChange={setDb} min={-30} max={30} step={0.5} showValue formatValue={dbLabel} thumbLabel={t.volume} />
          </div>
          <Check label={t.limit} v={limit} set={setLimit} />
          <MoreOptions c={c} className="w-full">
          <div className="min-w-44 flex-1">
            <Slider label={t.fadeIn} value={fin} onChange={setFin} min={0} max={10} step={0.1} showValue formatValue={(v) => `${v.toFixed(1)} s`} thumbLabel={t.fadeIn} />
          </div>
          <div className="min-w-44 flex-1">
            <Slider label={t.fadeOut} value={fout} onChange={setFout} min={0} max={10} step={0.1} showValue formatValue={(v) => `${v.toFixed(1)} s`} thumbLabel={t.fadeOut} />
          </div>
          </MoreOptions>
        </>
      }
      resultExtra={(out, src) => {
        const before = gainToDb(peak(src));
        const pk = peak(src) * dbToGain(db);
        return (
          <div className="w-full space-y-1 text-sm text-text-secondary">
            <p className="tabular-nums">
              {t.peakBefore} <span dir="ltr" className="font-medium text-text-primary">{before.toFixed(1)} dBFS</span>
              <span className="mx-2 text-text-tertiary">·</span>
              {t.peakAfter} <span dir="ltr" className="font-medium text-text-primary">{gainToDb(peak(out)).toFixed(1)} dBFS</span>
            </p>
            {pk > 1 && !limit && <p className="text-semantic-warning">{fmt(t.clipWarn, { db: gainToDb(pk).toFixed(1) })}</p>}
          </div>
        );
      }}
    />
  );
}
