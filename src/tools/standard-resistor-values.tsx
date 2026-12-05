"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Controls, CopyButton, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { type ESeries, E_SERIES, E_TOL, eNearest, eValues, fmtSI } from "./_eng-electrical/num";
import { Headline, Note, Qty, U, qv, statFit } from "./_eng-electrical/ui";

const DECADES = [-2, -1, 0, 1, 2, 3, 4, 5, 6];
const TOLS: Record<ESeries, number> = { E3: 40, E6: 20, E12: 10, E24: 5, E48: 2, E96: 1, E192: 0.5 };

export default function StandardResistorValues({ t, c }: ToolProps) {
  const [series, setSeries] = useState<ESeries>("E24");
  const [dec, setDec] = useState("3");
  const [val, setVal] = useState("5");
  const [unit, setUnit] = useState("k");

  const mul = 10 ** Number(dec);
  const vals = eValues(series).map((m) => +(m * mul).toPrecision(4));
  const v = qv(val, U.ohm, unit);
  const near = v > 0 ? eNearest(v, series) : null;
  const tol = TOLS[series];
  const list = vals.map((x) => fmtSI(x, "Ω", 3)).join("\n");
  const csv = "series,mantissa\n" + eValues(series).map((m) => `${series},${m.toFixed(series === "E3" || series === "E6" || series === "E12" || series === "E24" ? 1 : 2)}`).join("\n");

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        <Select label={t.series} value={series} onChange={(s) => setSeries(s as ESeries)} options={E_SERIES.map((s) => ({ value: s, label: `${s} (±${E_TOL[s]})` }))} />
        <Select label={t.decade} value={dec} onChange={setDec} options={DECADES.map((d) => ({ value: String(d), label: `${fmtSI(10 ** d, "Ω")} - ${fmtSI(10 ** (d + 1), "Ω")}` }))} />
        <Qty label={t.find} value={val} onChange={setVal} units={U.ohm} unit={unit} onUnit={setUnit} />
      </Controls>

      {near && (
        <>
          <Headline label={fmt(t.closest, { s: series })} value={fmtSI(near.closest, "Ω")} sub={fmt(t.err, { e: (near.errPct >= 0 ? "+" : "") + near.errPct.toFixed(2) })} copy={String(near.closest)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.below} value={fmtSI(near.below, "Ω")} hint={`${(((near.below - v) / v) * 100).toFixed(2)}%`} />
            <Stat label={t.above} value={fmtSI(near.above, "Ω")} hint={`+${(((near.above - v) / v) * 100).toFixed(2)}%`} />
            <Stat label={fmt(t.band, { t: tol })} value={`${fmtSI(near.closest * (1 - tol / 100), "Ω")} - ${fmtSI(near.closest * (1 + tol / 100), "Ω")}`} hint={t.bandHint} />
            <Stat label={t.count} value={String(eValues(series).length)} hint={t.perDecade} />
          </Stats>
        </>
      )}

      <div className="panel">
        <PaneHeader label={fmt(t.table, { s: series, d: fmtSI(mul, "Ω") })}>
          <CopyButton text={list} c={c} />
          <CopyButton text={csv} c={{ ...c, copy: t.copyCsv }} />
        </PaneHeader>
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6 lg:grid-cols-8" dir="ltr">
          {vals.map((x) => {
            const hit = near && Math.abs(x - near.closest) / near.closest < 1e-6;
            return (
              <div key={x} className={cn("rounded-lg border px-2 py-1.5 text-center text-sm tabular-nums", hit ? "border-brand-primary bg-brand-primary-light/40 font-semibold text-text-primary" : "border-border text-text-secondary")}>
                {fmtSI(x, "Ω", 3)}
              </div>
            );
          })}
        </div>
      </div>
      <Note>{t.note}</Note>
    </div>
  );
}
