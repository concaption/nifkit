"use client";
import { useEffect, useState } from "react";
import { Check, Controls, CopyButton, DataTable, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { BodyInputs, type Units } from "./_utilities-2/Body";

const BANDS_WHO = [
  { max: 16, key: "severeThin", color: "#60a5fa" },
  { max: 18.5, key: "under", color: "#93c5fd" },
  { max: 25, key: "normal", color: "#4ade80" },
  { max: 30, key: "over", color: "#facc15" },
  { max: 35, key: "obese1", color: "#fb923c" },
  { max: 40, key: "obese2", color: "#f87171" },
  { max: Infinity, key: "obese3", color: "#dc2626" },
];
// WHO 2004 public-health action points for Asian populations (Lancet 363:157): risk rises from BMI 23.
const BANDS_ASIA = [
  { max: 16, key: "severeThin", color: "#60a5fa" },
  { max: 18.5, key: "under", color: "#93c5fd" },
  { max: 23, key: "normal", color: "#4ade80" },
  { max: 27.5, key: "over", color: "#facc15" },
  { max: 32.5, key: "obese1", color: "#fb923c" },
  { max: 37.5, key: "obese2", color: "#f87171" },
  { max: Infinity, key: "obese3", color: "#dc2626" },
];
const LO = 12, HI = 45;

export default function BmiCalculator({ t, c }: ToolProps) {
  const [units, setUnits] = useState<Units>("metric");
  const [cm, setCm] = useState<number | null>(175);
  const [kg, setKg] = useState<number | null>(70);
  const [asian, setAsian] = useState(false);
  useEffect(() => {
    try {
      setAsian(localStorage.getItem("nifkit:bmi-asian") === "1");
    } catch {
      /* storage blocked */
    }
  }, []);
  const pickAsian = (v: boolean) => {
    setAsian(v);
    try {
      localStorage.setItem("nifkit:bmi-asian", v ? "1" : "0");
    } catch {
      /* storage blocked */
    }
  };
  const BANDS = asian ? BANDS_ASIA : BANDS_WHO;
  const healthyMax = asian ? 22.9 : 24.9;
  const m = (cm ?? 0) / 100;
  const ok = m > 0.3 && (kg ?? 0) > 0;
  const bmi = ok ? kg! / (m * m) : 0;
  const band = BANDS.find((b) => bmi < b.max)!;
  const w = (x: number) => (units === "metric" ? `${x.toFixed(1)} kg` : `${(x * 2.20462).toFixed(1)} lb`);
  const lo = 18.5 * m * m, hi = healthyMax * m * m;
  const pos = ((Math.min(HI, Math.max(LO, bmi)) - LO) / (HI - LO)) * 100;
  const change = !ok ? "" : bmi < 18.5 ? fmt(t.gain, { w: w(lo - kg!) }) : bmi >= (asian ? 23 : 25) ? fmt(t.lose, { w: w(kg! - hi) }) : t.inRange;

  return (
    <div className="space-y-4">
      <Controls>
        <BodyInputs t={t} units={units} setUnits={setUnits} cm={cm} setCm={setCm} kg={kg} setKg={setKg} />
        <Check label={t.asian ?? "Asian cut-offs (WHO)"} v={asian} set={pickAsian} />
      </Controls>
      {ok && (
        <>
          <Panel className="space-y-5">
            <div className="text-center" aria-live="polite">
              <p className="text-sm text-text-secondary">{t.yourBmi}</p>
              <p className="mt-1 font-mono text-4xl font-semibold tabular-nums text-text-primary sm:text-5xl" dir="ltr">
                {bmi.toFixed(1)}
              </p>
              <p className="mt-2 inline-flex items-center gap-2 text-base font-medium text-text-primary">
                <span className="h-3 w-3 rounded-full" style={{ background: band.color }} aria-hidden="true" />
                {t[band.key]}
              </p>
              <div className="mt-3 flex justify-center">
                <CopyButton c={c} text={`BMI ${bmi.toFixed(1)} (${t[band.key]})${asian ? `, ${t.asian ?? "Asian cut-offs (WHO)"}` : ""}`} />
              </div>
            </div>
            <div>
              <div className="relative h-3 overflow-hidden rounded-full" dir="ltr">
                <div className="flex h-full">
                  {BANDS.map((b, i) => {
                    const from = Math.max(LO, i ? BANDS[i - 1].max : LO), to = Math.min(HI, b.max);
                    return <div key={b.key} style={{ width: `${((to - from) / (HI - LO)) * 100}%`, background: b.color }} />;
                  })}
                </div>
              </div>
              <div className="relative h-4" dir="ltr">
                <div className="absolute top-0 h-0 w-0 -translate-x-1/2 border-x-[7px] border-b-[9px] border-x-transparent border-b-text-primary transition-[left] duration-300" style={{ left: `${pos}%` }} />
              </div>
              <div className="flex justify-between font-mono text-xs text-text-tertiary" dir="ltr">
                {(asian ? [LO, 18.5, 23, 27.5, 32.5, 37.5, HI] : [LO, 18.5, 25, 30, 35, 40, HI]).map((x) => (
                  <span key={x}>{x}</span>
                ))}
              </div>
            </div>
          </Panel>
          <Stats>
            <Stat label={t.healthyRange} value={<span className="text-xl [word-break:normal]" dir="ltr">{w(lo)} - {w(hi)}</span>} hint={asian ? t.forHeightAsian ?? "BMI 18.5 to 22.9 at your height" : t.forHeight} />
            <Stat label={t.toHealthy} value={<span className="text-xl [word-break:normal] break-words">{change}</span>} />
            <Stat label={t.prime} value={(bmi / 25).toFixed(2)} hint={t.primeHint} />
            <Stat label={t.ponderal} value={(kg! / m ** 3).toFixed(1)} hint="kg/m³" />
          </Stats>
          <DataTable
            maxHeight={null}
            columns={[
              {
                header: t.category,
                render: (b: (typeof BANDS)[number]) => (
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: b.color }} aria-hidden="true" />
                    {t[b.key]}
                  </span>
                ),
              },
              { header: "BMI", mono: true, render: (b: (typeof BANDS)[number], i: number) => (i === 0 ? `< ${b.max}` : b.max === Infinity ? `≥ ${BANDS[i - 1].max}` : `${BANDS[i - 1].max} - ${b.max}`) },
            ]}
            rows={BANDS}
            rowKey={(b) => b.key}
            rowClassName={(b) => (b === band ? "bg-brand-primary-light font-medium" : undefined)}
          />
          <p className="text-sm text-text-tertiary">{t.disclaimer}</p>
          <p className="text-sm text-text-tertiary">{t.asianNote ?? ""}</p>
        </>
      )}
    </div>
  );
}
