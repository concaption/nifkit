"use client";
import { useState } from "react";
import { Controls, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Disclaimer, FormulaNote, Gauge, Headline, HeightField, LengthField, SexField, Table, UnitsField, nf, showCm, type Sex, type Units } from "./_health/ui";

const BANDS: Record<Sex, { to: number; key: string; color: string }[]> = {
  male: [
    { to: 0.955, key: "low", color: "#4ade80" },
    { to: 1.005, key: "moderate", color: "#facc15" },
    { to: 9, key: "high", color: "#f87171" },
  ],
  female: [
    { to: 0.805, key: "low", color: "#4ade80" },
    { to: 0.855, key: "moderate", color: "#facc15" },
    { to: 9, key: "high", color: "#f87171" },
  ],
};
// WHO waist circumference thresholds (cm): increased, substantially increased.
const WAIST: Record<Sex, [number, number]> = { male: [94, 102], female: [80, 88] };

export default function WaistHipRatio({ t, c }: ToolProps) {
  const [units, setUnits] = useState<Units>("metric");
  const [sex, setSex] = useState<Sex>("female");
  const [waist, setWaist] = useState<number | null>(78);
  const [hip, setHip] = useState<number | null>(100);
  const [cm, setCm] = useState<number | null>(null);

  const ok = (waist ?? 0) > 30 && (hip ?? 0) > 30;
  const whr = ok ? waist! / hip! : NaN;
  const bands = BANDS[sex];
  const band = ok ? bands.find((b) => whr < b.to)! : null;
  const whtr = ok && (cm ?? 0) > 100 ? waist! / cm! : NaN;
  const [w1, w2] = WAIST[sex];
  const wRisk = !ok ? "" : waist! >= w2 ? t.wSubst : waist! >= w1 ? t.wIncreased : t.wLow;
  const shape = !ok ? "" : sex === "male" ? (whr >= 0.9 ? t.apple : t.pear) : whr >= 0.85 ? t.apple : t.pear;

  return (
    <div className="space-y-4">
      <Controls>
        <UnitsField t={t} units={units} setUnits={setUnits} />
        <SexField t={t} sex={sex} setSex={setSex} />
        <LengthField units={units} cm={waist} setCm={setWaist} label={t.waist} hint={t.waistHint} />
        <LengthField units={units} cm={hip} setCm={setHip} label={t.hip} hint={t.hipHint} />
        <HeightField t={t} units={units} cm={cm} setCm={setCm} label={t.heightOpt} />
      </Controls>
      {ok && band ? (
        <>
          <Headline
            label={t.ratio}
            value={nf(whr, 2)}
            sub={
              <span className="inline-flex items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: band.color }} aria-hidden="true" />
                {t[band.key]} · {shape}
              </span>
            }
            copy={whr.toFixed(2)}
            c={c}
          />
          <Panel>
            <Gauge lo={0.6} hi={1.2} value={whr} bands={bands.map((b) => ({ to: b.to, color: b.color, label: t[b.key] }))} ticks={sex === "male" ? [0.6, 0.95, 1.0, 1.2] : [0.6, 0.8, 0.85, 1.2]} />
          </Panel>
          <Stats>
            <Stat label={t.whoCut} value={sex === "male" ? "0.90" : "0.85"} hint={whr >= (sex === "male" ? 0.9 : 0.85) ? t.atOrAbove : t.below} />
            <Stat label={t.waistRisk} value={<span className="text-xl">{wRisk}</span>} hint={fmt(t.waistRiskHint, { a: showCm(w1, units, 0), b: showCm(w2, units, 0) })} />
            <Stat label={t.whtr} value={Number.isFinite(whtr) ? nf(whtr, 2) : "-"} hint={Number.isFinite(whtr) ? (whtr < 0.5 ? t.whtrOk : whtr < 0.6 ? t.whtrInc : t.whtrHigh) : t.needHeight} />
            <Stat label={t.waistFor} value={showCm(hip! * (bands[0].to - 0.005), units)} hint={t.waistForHint} />
          </Stats>
          <Table
            caption={fmt(t.chart, { s: t[sex] })}
            hl={bands.indexOf(band)}
            head={[t.risk, t.ratio]}
            rows={bands.map((b, i) => [
              <span key="k" className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: b.color }} aria-hidden="true" />
                {t[b.key]}
              </span>,
              <span key="r" dir="ltr">{i === 0 ? `≤ ${(b.to - 0.005).toFixed(2)}` : i === bands.length - 1 ? `> ${(bands[i - 1].to - 0.005).toFixed(2)}` : `${(bands[i - 1].to + 0.005).toFixed(2)} - ${(b.to - 0.005).toFixed(2)}`}</span>,
            ])}
          />
          <FormulaNote title={t.formulasTitle} lines={[t.f1, t.f2, t.f3]} />
          <Disclaimer t={t} />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
