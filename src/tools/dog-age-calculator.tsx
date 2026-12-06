"use client";
import { useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, Headline, Num } from "./_utilities/ui";
import { parseNum, toCsv } from "./_utilities/num";
import { dogChart, dogEpigenetic, dogStage, type DogSize } from "./_home-life/calc";

const SIZES: DogSize[] = ["small", "medium", "large", "giant"];
const r0 = (x: number) => Math.round(x);

export default function DogAgeCalculator({ t, c }: ToolProps) {
  const [years, setYears] = useState("6");
  const [months, setMonths] = useState("0");
  const [size, setSize] = useState<DogSize>("medium");
  const age = (parseNum(years) || 0) + (parseNum(months) || 0) / 12;
  const ok = age > 0 && age < 35;
  const human = dogChart(age, size);
  const epi = dogEpigenetic(age);
  const stage = dogStage(age, size);
  const rows = Array.from({ length: 20 }, (_, i) => i + 1).map((y) => [String(y), ...SIZES.map((s) => String(r0(dogChart(y, s)))), String(r0(dogEpigenetic(y)))]);
  const head = [t.dogYears, ...SIZES.map((s) => t[s]), t.epigenetic];

  return (
    <div className="space-y-4">
      <Controls>
        <Num label={t.years} value={years} onChange={setYears} className="w-[calc(50%-0.5rem)] sm:w-28" />
        <Num label={t.months} value={months} onChange={setMonths} className="w-[calc(50%-0.5rem)] sm:w-28" />
        <Field label={t.size}>
          <Segmented size="field" value={size} onChange={setSize} label={t.size} options={SIZES.map((s) => ({ value: s, label: t[s] }))} />
        </Field>
      </Controls>
      <p className="text-xs text-text-tertiary">{t[`${size}Hint`]}</p>
      {ok && (
        <>
          <Headline label={t.humanYears} value={fmt(t.nYears, { n: r0(human) })} sub={fmt(t.stage, { s: t[stage] })} copy={String(r0(human))} c={c} />
          <Stats>
            <Stat label={t.chartMethod} value={r0(human)} hint={t.chartHint} />
            <Stat label={t.epigenetic} value={age >= 1 ? r0(epi) : "-"} hint={t.epiHint} />
            <Stat label={t.oldRule} value={r0(age * 7)} hint={t.oldRuleHint} />
          </Stats>
          <div className="panel space-y-1 text-sm text-text-secondary">
            <p className="font-medium text-text-primary">{t.working}</p>
            <p dir="ltr" className="font-mono text-[13px]">
              {age <= 1 ? `15 x ${age.toFixed(2)}` : age <= 2 ? `15 + 9 x ${(age - 1).toFixed(2)}` : `24 + ${{ small: 4, medium: 5, large: 6, giant: 7 }[size]} x ${(age - 2).toFixed(2)}`} = {human.toFixed(1)}
            </p>
            <p dir="ltr" className="font-mono text-[13px]">
              16 x ln({age.toFixed(2)}) + 31 = {epi.toFixed(1)}
            </p>
          </div>
        </>
      )}
      <DataTable c={c} title={t.table} head={head} rows={rows} csv={toCsv([head, ...rows])} filename="dog-age-chart.csv" />
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
