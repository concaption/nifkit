"use client";
import { useState } from "react";
import { Controls, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { AgeField, Disclaimer, FormulaNote, Gauge, Headline, HeightField, LengthField, SexField, Table, UnitsField, WeightField, nf, showKg, type Sex, type Units } from "./_health/ui";

// American Council on Exercise body fat categories.
const CATS: Record<Sex, { to: number; key: string; color: string }[]> = {
  female: [
    { to: 14, key: "essential", color: "#60a5fa" },
    { to: 21, key: "athletes", color: "#34d399" },
    { to: 25, key: "fitness", color: "#4ade80" },
    { to: 32, key: "average", color: "#facc15" },
    { to: 100, key: "obese", color: "#f87171" },
  ],
  male: [
    { to: 6, key: "essential", color: "#60a5fa" },
    { to: 14, key: "athletes", color: "#34d399" },
    { to: 18, key: "fitness", color: "#4ade80" },
    { to: 25, key: "average", color: "#facc15" },
    { to: 100, key: "obese", color: "#f87171" },
  ],
};

export default function BodyFatCalculator({ t, c }: ToolProps) {
  const [units, setUnits] = useState<Units>("metric");
  const [sex, setSex] = useState<Sex>("male");
  const [age, setAge] = useState<number | null>(35);
  const [cm, setCm] = useState<number | null>(178);
  const [kg, setKg] = useState<number | null>(80);
  const [neck, setNeck] = useState<number | null>(38);
  const [waist, setWaist] = useState<number | null>(88);
  const [hip, setHip] = useState<number | null>(98);

  const m = sex === "male";
  const h = cm ?? 0,
    w = kg ?? 0,
    a = age ?? 0;
  const navyOk = h > 100 && (neck ?? 0) > 15 && (waist ?? 0) > 30 && (m ? waist! - neck! > 0 : (hip ?? 0) > 30 && waist! + hip! - neck! > 0);
  const navy = !navyOk
    ? NaN
    : m
      ? 495 / (1.0324 - 0.19077 * Math.log10(waist! - neck!) + 0.15456 * Math.log10(h)) - 450
      : 495 / (1.29579 - 0.35004 * Math.log10(waist! + hip! - neck!) + 0.221 * Math.log10(h)) - 450;
  const bmiOk = h > 100 && w > 20 && a >= 18;
  const bmi = bmiOk ? w / (h / 100) ** 2 : NaN;
  const bmiFat = bmiOk ? 1.2 * bmi + 0.23 * a - 10.8 * (m ? 1 : 0) - 5.4 : NaN;
  const main = Number.isFinite(navy) && navy > 0 ? navy : bmiFat;
  const cats = CATS[sex];
  const cat = Number.isFinite(main) ? cats.find((x) => main < x.to)! : null;
  const fatMass = w > 0 && Number.isFinite(main) ? (w * main) / 100 : NaN;

  return (
    <div className="space-y-4">
      <Controls>
        <UnitsField t={t} units={units} setUnits={setUnits} />
        <SexField t={t} sex={sex} setSex={setSex} />
        <AgeField t={t} age={age} setAge={setAge} />
        <HeightField t={t} units={units} cm={cm} setCm={setCm} />
        <WeightField t={t} units={units} kg={kg} setKg={setKg} />
        <LengthField units={units} cm={neck} setCm={setNeck} label={t.neck} hint={t.neckHint} />
        <LengthField units={units} cm={waist} setCm={setWaist} label={t.waist} hint={m ? t.waistHintM : t.waistHintF} />
        {!m && <LengthField units={units} cm={hip} setCm={setHip} label={t.hip} hint={t.hipHint} />}
      </Controls>
      {Number.isFinite(main) && cat ? (
        <>
          <Headline
            label={t.bodyFat}
            value={`${nf(main, 1)}%`}
            sub={
              <span className="inline-flex items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: cat.color }} aria-hidden="true" />
                {t[cat.key]} · {Number.isFinite(navy) && navy > 0 ? t.navyMethod : t.bmiMethod}
              </span>
            }
            copy={main.toFixed(1)}
            c={c}
          />
          <Panel>
            <Gauge lo={0} hi={45} value={main} bands={cats.map((x) => ({ to: x.to, color: x.color, label: t[x.key] }))} ticks={[0, ...cats.slice(0, -1).map((x) => x.to), 45]} />
          </Panel>
          <Stats>
            <Stat label={t.navyMethod} value={Number.isFinite(navy) && navy > 0 ? `${nf(navy, 1)}%` : "-"} hint={t.navyHint} />
            <Stat label={t.bmiMethod} value={Number.isFinite(bmiFat) ? `${nf(bmiFat, 1)}%` : "-"} hint={bmiOk ? fmt(t.bmiHint, { b: nf(bmi, 1) }) : t.adultsOnly} />
            <Stat label={t.fatMass} value={Number.isFinite(fatMass) ? showKg(fatMass, units) : "-"} />
            <Stat label={t.leanMass} value={Number.isFinite(fatMass) ? showKg(w - fatMass, units) : "-"} />
          </Stats>
          <Table
            caption={fmt(t.catsTitle, { s: t[sex] })}
            hl={cats.indexOf(cat)}
            head={[t.category, t.range]}
            rows={cats.map((x, i) => [
              <span key="k" className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color }} aria-hidden="true" />
                {t[x.key]}
              </span>,
              <span key="r" dir="ltr">{i === cats.length - 1 ? `≥ ${cats[i - 1].to}%` : `${i ? cats[i - 1].to : m ? 2 : 10} - ${x.to - 1}%`}</span>,
            ])}
          />
          <FormulaNote
            title={t.formulasTitle}
            lines={[
              m ? "US Navy (Hodgdon & Beckett 1984), men: 495 / (1.0324 − 0.19077 × log10(waist − neck) + 0.15456 × log10(height)) − 450" : "US Navy (Hodgdon & Beckett 1984), women: 495 / (1.29579 − 0.35004 × log10(waist + hip − neck) + 0.22100 × log10(height)) − 450",
              "BMI method (Deurenberg 1991): 1.20 × BMI + 0.23 × age − 10.8 × sex − 5.4   (sex: 1 = male, 0 = female)",
              t.cmNote,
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
