"use client";
import { useState } from "react";
import { Controls, Segmented, Field, Stat, Stats, fmt, type ToolProps } from "./kit";
import { AgeField, Disclaimer, FormulaNote, Headline, HeightField, NumIn, SexField, Table, UnitsField, WeightField, nf, type Sex, type Units } from "./_health/ui";

type F = "mifflin" | "harris" | "katch";
const ACT = [
  [1.2, "sedentary"],
  [1.375, "light"],
  [1.55, "moderate"],
  [1.725, "active"],
  [1.9, "veryActive"],
] as const;

export default function BmrCalculator({ t, c }: ToolProps) {
  const [units, setUnits] = useState<Units>("metric");
  const [sex, setSex] = useState<Sex>("female");
  const [age, setAge] = useState<number | null>(30);
  const [cm, setCm] = useState<number | null>(165);
  const [kg, setKg] = useState<number | null>(65);
  const [fat, setFat] = useState<number | null>(null);
  const [pick, setPick] = useState<F>("mifflin");
  const [energy, setEnergy] = useState<"kcal" | "kj">("kcal");

  const a = age ?? 0,
    h = cm ?? 0,
    w = kg ?? 0;
  const ok = a >= 10 && a <= 120 && h >= 100 && h <= 260 && w >= 25 && w <= 400;
  const m = sex === "male";
  const mifflin = 10 * w + 6.25 * h - 5 * a + (m ? 5 : -161);
  const harris = m ? 13.397 * w + 4.799 * h - 5.677 * a + 88.362 : 9.247 * w + 3.098 * h - 4.33 * a + 447.593;
  const fatOk = fat !== null && fat > 2 && fat < 70;
  const lbm = fatOk ? w * (1 - fat! / 100) : NaN;
  const katch = fatOk ? 370 + 21.6 * lbm : NaN;
  const vals: Record<F, number> = { mifflin, harris, katch };
  const chosen = pick === "katch" && !fatOk ? "mifflin" : pick;
  const bmr = vals[chosen];
  const e = (x: number) => (Number.isFinite(x) ? (energy === "kcal" ? `${nf(x, 0)} kcal` : `${nf(x * 4.184, 0)} kJ`) : "-");

  return (
    <div className="space-y-4">
      <Controls>
        <UnitsField t={t} units={units} setUnits={setUnits} />
        <SexField t={t} sex={sex} setSex={setSex} />
        <AgeField t={t} age={age} setAge={setAge} />
        <HeightField t={t} units={units} cm={cm} setCm={setCm} />
        <WeightField t={t} units={units} kg={kg} setKg={setKg} />
        <NumIn label={t.bodyFat} value={fat} onChange={setFat} suffix="%" hint={t.bodyFatHint} className="w-[calc(50%-0.5rem)] sm:w-40" />
        <Field label={t.formula} className="w-full sm:w-auto">
          <Segmented size="field"
            value={pick}
            onChange={setPick}
            label={t.formula}
            options={[
              { value: "mifflin", label: "Mifflin-St Jeor" },
              { value: "harris", label: "Harris-Benedict" },
              { value: "katch", label: "Katch-McArdle" },
            ]}
          />
        </Field>
        <Field label={t.energy} className="w-full sm:w-auto">
          <Segmented size="field"
            value={energy}
            onChange={setEnergy}
            label={t.energy}
            options={[
              { value: "kcal", label: "kcal" },
              { value: "kj", label: "kJ" },
            ]}
          />
        </Field>
      </Controls>
      {ok ? (
        <>
          <Headline label={t.yourBmr} value={e(bmr)} sub={fmt(t.usingFormula, { f: t[chosen] })} copy={String(Math.round(energy === "kcal" ? bmr : bmr * 4.184))} c={c} />
          {pick === "katch" && !fatOk && <p className="text-sm text-semantic-warning">{t.needFat}</p>}
          <Stats>
            <Stat label="Mifflin-St Jeor" value={e(mifflin)} hint={t.mifflinHint} />
            <Stat label="Harris-Benedict" value={e(harris)} hint={t.harrisHint} />
            <Stat label="Katch-McArdle" value={e(katch)} hint={fatOk ? fmt(t.lbmHint, { v: units === "metric" ? `${nf(lbm, 1)} kg` : `${nf(lbm * 2.20462, 1)} lb` }) : t.needFatShort} />
            <Stat label={t.perHour} value={e(bmr / 24)} hint={t.perHourHint} />
          </Stats>
          <Table
            caption={t.tdeeTitle}
            head={[t.activity, t.factor, t.dailyNeed]}
            rows={ACT.map(([f, k]) => [
              <span key={k}>
                <span className="font-medium">{t[k]}</span>
                <span className="block text-xs text-text-tertiary">{t[k + "Desc"]}</span>
              </span>,
              <span key="f" dir="ltr">{`× ${f}`}</span>,
              <span key="v" dir="ltr">{e(bmr * f)}</span>,
            ])}
          />
          <FormulaNote
            title={t.formulasTitle}
            lines={[
              `Mifflin-St Jeor (1990): 10 × kg + 6.25 × cm − 5 × age ${m ? "+ 5" : "− 161"}`,
              m ? "Harris-Benedict (Roza & Shizgal 1984): 13.397 × kg + 4.799 × cm − 5.677 × age + 88.362" : "Harris-Benedict (Roza & Shizgal 1984): 9.247 × kg + 3.098 × cm − 4.330 × age + 447.593",
              "Katch-McArdle: 370 + 21.6 × lean body mass (kg)",
            ]}
          />
          <Disclaimer t={t} />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
