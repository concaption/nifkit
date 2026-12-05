"use client";
import { useState } from "react";
import { Controls, fmt, type ToolProps } from "./kit";
import { Headline, Num, DataTable } from "./_utilities/ui";
import { parseNum } from "./_utilities/num";
import { courseGrade, finalNeeded } from "./_home-life/calc";

const LETTERS: [string, number][] = [
  ["A", 90],
  ["B", 80],
  ["C", 70],
  ["D", 60],
];
const r1 = (x: number) => +x.toFixed(2);

export default function FinalGradeCalculator({ t, c }: ToolProps) {
  const [current, setCurrent] = useState("84");
  const [weight, setWeight] = useState("30");
  const [target, setTarget] = useState("88");
  const [ifScore, setIfScore] = useState("75");
  const cur = parseNum(current), w = parseNum(weight), tg = parseNum(target), sc = parseNum(ifScore);
  const ok = Number.isFinite(cur) && Number.isFinite(w) && w > 0 && w <= 100 && Number.isFinite(tg);
  const need = ok ? finalNeeded(cur, w, tg) : NaN;
  const verdict = !ok ? "" : need > 100 ? t.aboveHundred : need <= 0 ? t.alreadySafe : need > 90 ? t.hard : t.reachable;
  const ifGrade = ok && Number.isFinite(sc) ? courseGrade(cur, w, sc) : NaN;

  return (
    <div className="space-y-4">
      <Controls>
        <Num label={t.current} value={current} onChange={setCurrent} suffix="%" hint={t.currentHint} className="w-full sm:w-44" />
        <Num label={t.weight} value={weight} onChange={setWeight} suffix="%" hint={t.weightHint} className="w-full sm:w-44" />
        <Num label={t.target} value={target} onChange={setTarget} suffix="%" className="w-full sm:w-44" />
      </Controls>
      {!ok ? (
        <p className="text-sm text-semantic-error">{t.invalid}</p>
      ) : (
        <>
          <Headline label={t.need} value={`${r1(need)}%`} sub={verdict} copy={`${r1(need)}%`} c={c} />
          <div className="panel space-y-1 text-sm text-text-secondary">
            <p className="font-medium text-text-primary">{t.working}</p>
            <p dir="ltr" className="font-mono text-[12.5px]">
              final = (target - current x (1 - w)) / w
            </p>
            <p dir="ltr" className="font-mono text-[12.5px]">
              = ({tg} - {cur} x {r1(1 - w / 100)}) / {r1(w / 100)} = {r1(need)}%
            </p>
          </div>
          <DataTable
            c={c}
            title={t.byLetter}
            head={[t.letter, t.minCourse, t.needOnFinal]}
            rows={LETTERS.map(([l, g]) => {
              const n = finalNeeded(cur, w, g);
              return [l, `${g}%`, n > 100 ? fmt(t.notPossible, { n: r1(n) }) : n <= 0 ? t.guaranteed : `${r1(n)}%`];
            })}
          />
          <div className="panel grid gap-3 sm:grid-cols-[14rem_1fr] sm:items-end">
            <Num label={t.ifIScore} value={ifScore} onChange={setIfScore} suffix="%" />
            <p className="pb-2.5 text-sm text-text-primary" aria-live="polite">
              {Number.isFinite(ifGrade) ? fmt(t.thenCourse, { g: r1(ifGrade) }) : "-"}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
