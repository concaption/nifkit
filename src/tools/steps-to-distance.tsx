"use client";
import { useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Disclaimer, FormulaNote, Headline, HeightField, LengthField, NumIn, SexField, Table, UnitsField, WeightField, nf, showCm, showKm, type Sex, type Units } from "./_health/ui";

// Pace: speed in km/h, MET (Compendium 2011), stride factor (stride / height).
const PACE = {
  slow: { kmh: 3.2, met: 2.8, f: 0.4 },
  normal: { kmh: 4.8, met: 3.5, f: 0.414 },
  brisk: { kmh: 6.4, met: 5.0, f: 0.45 },
  run: { kmh: 9.7, met: 9.8, f: 0.65 },
} as const;
type Pace = keyof typeof PACE;

export default function StepsToDistance({ t, c }: ToolProps) {
  const [units, setUnits] = useState<Units>("metric");
  const [dir, setDir] = useState<"steps" | "dist">("steps");
  const [steps, setSteps] = useState<number | null>(10000);
  const [dist, setDist] = useState<number | null>(5);
  const [sex, setSex] = useState<Sex>("female");
  const [cm, setCm] = useState<number | null>(165);
  const [kg, setKg] = useState<number | null>(65);
  const [pace, setPace] = useState<Pace>("normal");
  const [strideMode, setStrideMode] = useState<"auto" | "custom">("auto");
  const [stride, setStride] = useState<number | null>(70);

  const p = PACE[pace];
  const factor = pace === "normal" ? (sex === "male" ? 0.415 : 0.413) : p.f;
  const strideCm = strideMode === "custom" ? (stride ?? 0) : (cm ?? 0) * factor;
  const ok = strideCm >= 20 && strideCm <= 250 && (dir === "steps" ? (steps ?? 0) > 0 : (dist ?? 0) > 0);
  const km = dir === "steps" ? ((steps ?? 0) * strideCm) / 100000 : (dist ?? 0);
  const nSteps = dir === "steps" ? (steps ?? 0) : (km * 100000) / strideCm;
  const minutes = (km / p.kmh) * 60;
  const w = kg ?? 0;
  const kcal = w > 0 ? ((p.met * 3.5 * w) / 200) * minutes : NaN;
  const dur = (m: number) => (m >= 60 ? fmt(t.hm, { h: Math.floor(m / 60), m: Math.round(m % 60) }) : fmt(t.mOnly, { m: Math.round(m) }));

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.direction} className="w-full sm:w-auto">
          <Segmented size="field" value={dir} onChange={setDir} label={t.direction} options={[{ value: "steps", label: t.stepsToDist }, { value: "dist", label: t.distToSteps }]} />
        </Field>
        <UnitsField t={t} units={units} setUnits={setUnits} />
        {dir === "steps" ? (
          <NumIn label={t.steps} value={steps} onChange={setSteps} decimals={0} className="w-[calc(50%-0.5rem)] sm:w-40" />
        ) : (
          <NumIn label={t.distance} value={dist === null ? null : units === "metric" ? dist : dist / 1.609344} onChange={(v) => setDist(v === null ? null : units === "metric" ? v : v * 1.609344)} decimals={2} suffix={units === "metric" ? "km" : "mi"} className="w-[calc(50%-0.5rem)] sm:w-40" />
        )}
        <Field label={t.pace} className="w-full sm:w-auto">
          <Segmented size="field" value={pace} onChange={setPace} label={t.pace} options={(Object.keys(PACE) as Pace[]).map((k) => ({ value: k, label: t[k] }))} />
        </Field>
      </Controls>
      <Controls>
        <Field label={t.strideFrom} className="w-full sm:w-auto">
          <Segmented size="field" value={strideMode} onChange={setStrideMode} label={t.strideFrom} options={[{ value: "auto", label: t.fromHeight }, { value: "custom", label: t.measured }]} />
        </Field>
        {strideMode === "auto" ? (
          <>
            <SexField t={t} sex={sex} setSex={setSex} />
            <HeightField t={t} units={units} cm={cm} setCm={setCm} />
          </>
        ) : (
          <LengthField units={units} cm={stride} setCm={setStride} label={t.stride} hint={t.strideHint} />
        )}
        <WeightField t={t} units={units} kg={kg} setKg={setKg} label={t.weightOpt} />
      </Controls>
      {ok ? (
        <>
          {dir === "steps" ? (
            <Headline label={t.distance} value={showKm(km, units)} sub={units === "metric" ? `${nf(km / 1.609344, 2)} mi` : `${nf(km, 2)} km`} copy={units === "metric" ? km.toFixed(2) : (km / 1.609344).toFixed(2)} c={c} />
          ) : (
            <Headline label={t.steps} value={nf(nSteps, 0)} sub={fmt(t.stepsSub, { d: showKm(km, units) })} copy={String(Math.round(nSteps))} c={c} />
          )}
          <Stats>
            <Stat label={t.strideLen} value={showCm(strideCm, units)} hint={strideMode === "auto" ? fmt(t.strideAuto, { f: factor }) : t.measured} />
            <Stat label={t.time} value={dur(minutes)} hint={fmt(t.atSpeed, { s: units === "metric" ? `${p.kmh} km/h` : `${nf(p.kmh / 1.609344, 1)} mph` })} />
            <Stat label={t.calories} value={Number.isFinite(kcal) ? `${nf(kcal, 0)} kcal` : "-"} hint={Number.isFinite(kcal) ? `MET ${p.met}` : t.needWeight} />
            <Stat label={t.stepsPer} value={nf(units === "metric" ? 100000 / strideCm : 160934.4 / strideCm, 0)} hint={units === "metric" ? t.perKm : t.perMile} />
          </Stats>
          <Table
            caption={t.goals}
            head={[t.steps, t.distance, t.time, t.calories]}
            rows={[2000, 5000, 7500, 10000, 12500, 15000, 20000].map((s) => {
              const k = (s * strideCm) / 100000;
              const mm = (k / p.kmh) * 60;
              return [<span key="s" dir="ltr">{nf(s, 0)}</span>, <span key="d" dir="ltr">{showKm(k, units)}</span>, dur(mm), <span key="c" dir="ltr">{w > 0 ? `${nf(((p.met * 3.5 * w) / 200) * mm, 0)} kcal` : "-"}</span>];
            })}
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
