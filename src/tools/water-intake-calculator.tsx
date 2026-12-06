"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { TimePicker } from "@/components/ui/DatePicker";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Disclaimer, FormulaNote, Headline, NumIn, SexField, Table, UnitsField, WeightField, nf, type Sex, type Units } from "./_health/ui";

const CLIMATE = { cool: 0, temperate: 0, warm: 500, hot: 1000 } as const;
type Climate = keyof typeof CLIMATE;
type Extra = "none" | "pregnant" | "breastfeeding";
const EXTRA: Record<Extra, number> = { none: 0, pregnant: 300, breastfeeding: 700 };
const FLOZ = 29.5735;

export default function WaterIntakeCalculator({ t, c }: ToolProps) {
  const [units, setUnits] = useState<Units>("metric");
  const [sex, setSex] = useState<Sex>("female");
  const [kg, setKg] = useState<number | null>(70);
  const [mins, setMins] = useState<number | null>(30);
  const [climate, setClimate] = useState<Climate>("temperate");
  const [extra, setExtra] = useState<Extra>("none");
  const [wake, setWake] = useState("07:00");
  const [sleep, setSleep] = useState("23:00");
  const [glass, setGlass] = useState<number | null>(250);

  const w = kg ?? 0;
  const ok = w >= 20 && w <= 400;
  const base = w * 35;
  const exercise = Math.max(0, mins ?? 0) * 12;
  const heat = CLIMATE[climate];
  const add = sex === "female" ? EXTRA[extra] : 0;
  const total = base + exercise + heat + add;
  const efsa = (sex === "male" ? 2500 : 2000) + add;
  const vol = (ml: number, d = 1) => (units === "metric" ? `${nf(ml / 1000, d)} L` : `${nf(ml / FLOZ, 0)} fl oz`);
  const glassMl = units === "metric" ? (glass ?? 250) : (glass ?? 8) * FLOZ;
  const glasses = glassMl > 0 ? total / glassMl : NaN;

  const toMin = (s: string) => {
    const [h, m] = s.split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  let span = toMin(sleep) - toMin(wake);
  if (span <= 0) span += 1440;
  const slots = Math.max(1, Math.round(span / 120));
  const schedule = Array.from({ length: slots }, (_, i) => {
    const at = (toMin(wake) + Math.round(((i + 0.5) * span) / slots)) % 1440;
    const d = new Date(2000, 0, 1, Math.floor(at / 60), at % 60);
    return { time: d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }), ml: total / slots, cum: (total * (i + 1)) / slots };
  });

  return (
    <div className="space-y-4">
      <Controls>
        <UnitsField t={t} units={units} setUnits={(u) => { setUnits(u); setGlass(u === "metric" ? 250 : 8); }} />
        <SexField t={t} sex={sex} setSex={setSex} />
        <WeightField t={t} units={units} kg={kg} setKg={setKg} />
        <NumIn label={t.exercise} value={mins} onChange={setMins} decimals={0} suffix={t.minPerDay} className="w-[calc(50%-0.5rem)] sm:w-44" />
        <Field label={t.climate} className="w-full sm:w-auto">
          <Segmented size="field"
            value={climate}
            onChange={setClimate}
            label={t.climate}
            options={(Object.keys(CLIMATE) as Climate[]).map((k) => ({ value: k, label: t[k] }))}
          />
        </Field>
        {sex === "female" && (
          <div className="w-full sm:w-56">
            <Select label={t.status} value={extra} onChange={(v) => setExtra(v as Extra)} options={(Object.keys(EXTRA) as Extra[]).map((k) => ({ value: k, label: t[k] }))} />
          </div>
        )}
      </Controls>
      {ok ? (
        <>
          <Headline label={t.daily} value={vol(total)} sub={fmt(t.dailySub, { g: nf(glasses, 1), s: units === "metric" ? `${nf(glassMl, 0)} ml` : `${nf(glass ?? 8, 0)} fl oz` })} copy={units === "metric" ? (total / 1000).toFixed(2) : (total / FLOZ).toFixed(0)} c={c} />
          <Stats>
            <Stat label={t.base} value={vol(base)} hint={t.baseHint} />
            <Stat label={t.forExercise} value={vol(exercise)} hint={t.exerciseHint} />
            <Stat label={t.forClimate} value={vol(heat + add)} hint={t.climateHint} />
            <Stat label={t.efsa} value={vol(efsa)} hint={t.efsaHint} />
          </Stats>
          <Controls>
            <TimePicker label={t.wake} value={wake} onChange={setWake} className="w-[calc(50%-0.5rem)] sm:w-40" />
            <TimePicker label={t.sleep} value={sleep} onChange={setSleep} className="w-[calc(50%-0.5rem)] sm:w-40" />
            <NumIn label={t.glass} value={glass} onChange={setGlass} decimals={0} suffix={units === "metric" ? "ml" : "fl oz"} className="w-[calc(50%-0.5rem)] sm:w-40" />
          </Controls>
          <Table
            caption={t.schedule}
            head={[t.time, t.drink, t.soFar]}
            rows={schedule.map((s) => [<span key="t" dir="ltr">{s.time}</span>, <span key="d" dir="ltr">{units === "metric" ? `${nf(s.ml, 0)} ml` : `${nf(s.ml / FLOZ, 0)} fl oz`}</span>, <span key="c" dir="ltr">{vol(s.cum)}</span>])}
          />
          <FormulaNote title={t.formulasTitle} lines={[t.f1, t.f2, t.f3, t.f4]} />
          <p className="text-sm text-text-tertiary">{t.foodNote}</p>
          <Disclaimer t={t} />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
