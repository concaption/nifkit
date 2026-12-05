"use client";
import { useState } from "react";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, Headline, Num } from "./_utilities/ui";
import { parseNum, toCsv } from "./_utilities/num";
import { catHuman, catStage } from "./_home-life/calc";

const r0 = (x: number) => Math.round(x);

export default function CatAgeCalculator({ t, c }: ToolProps) {
  const [years, setYears] = useState("8");
  const [months, setMonths] = useState("0");
  const age = (parseNum(years) || 0) + (parseNum(months) || 0) / 12;
  const ok = age > 0 && age < 40;
  const human = catHuman(age);
  const stage = catStage(age);
  const rows = [0.25, 0.5, 1, ...Array.from({ length: 24 }, (_, i) => i + 2)].map((y) => [y < 1 ? fmt(t.nMonths, { n: y * 12 }) : String(y), String(r0(catHuman(y))), t[catStage(y)]]);
  const head = [t.catAge, t.humanYears, t.lifeStage];

  return (
    <div className="space-y-4">
      <Controls>
        <Num label={t.years} value={years} onChange={setYears} className="w-[calc(50%-0.5rem)] sm:w-28" />
        <Num label={t.months} value={months} onChange={setMonths} className="w-[calc(50%-0.5rem)] sm:w-28" />
      </Controls>
      {ok && (
        <>
          <Headline label={t.humanYears} value={fmt(t.nYears, { n: r0(human) })} sub={fmt(t.stage, { s: t[stage] })} copy={String(r0(human))} c={c} />
          <Stats>
            <Stat label={t.lifeStage} value={<span className="text-xl">{t[stage]}</span>} hint={t[`${stage}Hint`]} />
            <Stat label={t.oldRule} value={r0(age * 7)} hint={t.oldRuleHint} />
          </Stats>
          <div className="panel space-y-1 text-sm text-text-secondary">
            <p className="font-medium text-text-primary">{t.working}</p>
            <p dir="ltr" className="font-mono text-[12.5px]">
              {age <= 1 ? `15 x ${age.toFixed(2)}` : age <= 2 ? `15 + 9 x ${(age - 1).toFixed(2)}` : `24 + 4 x ${(age - 2).toFixed(2)}`} = {human.toFixed(1)}
            </p>
          </div>
        </>
      )}
      <DataTable c={c} title={t.table} head={head} rows={rows} csv={toCsv([head, ...rows])} filename="cat-age-chart.csv" />
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
