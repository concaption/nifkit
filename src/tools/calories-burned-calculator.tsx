"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Plus, Trash2 } from "@/components/icons";
import { Controls, Field, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Disclaimer, FormulaNote, Headline, NumIn, UnitsField, WeightField, nf, type Units } from "./_health/ui";

// MET values from the 2011 Compendium of Physical Activities (Ainsworth et al.). [id, group, MET]
const ACTS: [string, string, number][] = [
  ["walkSlow", "walking", 2.8],
  ["walkMod", "walking", 3.5],
  ["walkBrisk", "walking", 4.3],
  ["walkFast", "walking", 5.0],
  ["walkUphill", "walking", 6.0],
  ["hiking", "walking", 6.0],
  ["run8", "running", 8.3],
  ["run9", "running", 9.8],
  ["run11", "running", 11.0],
  ["run12", "running", 11.8],
  ["run16", "running", 14.5],
  ["cycleLeisure", "cycling", 4.0],
  ["cycleMod", "cycling", 8.0],
  ["cycleFast", "cycling", 10.0],
  ["cycleStationary", "cycling", 6.8],
  ["swimLeisure", "water", 6.0],
  ["swimMod", "water", 8.3],
  ["swimFast", "water", 9.8],
  ["elliptical", "gym", 5.0],
  ["rowing", "gym", 7.0],
  ["stairs", "gym", 9.0],
  ["jumpRope", "gym", 11.8],
  ["weightsLight", "gym", 3.5],
  ["weightsHard", "gym", 6.0],
  ["circuit", "gym", 8.0],
  ["hiit", "gym", 8.0],
  ["aerobics", "gym", 7.3],
  ["yoga", "gym", 2.5],
  ["pilates", "gym", 3.0],
  ["dancing", "sports", 5.0],
  ["basketball", "sports", 8.0],
  ["soccer", "sports", 7.0],
  ["tennis", "sports", 8.0],
  ["badminton", "sports", 5.5],
  ["volleyball", "sports", 3.0],
  ["golf", "sports", 4.3],
  ["boxingBag", "sports", 5.5],
  ["martialArts", "sports", 10.3],
  ["skiing", "sports", 5.3],
  ["xcSkiing", "sports", 9.0],
  ["skating", "sports", 7.0],
  ["gardening", "daily", 3.8],
  ["mowing", "daily", 5.5],
  ["cleaning", "daily", 3.3],
  ["cooking", "daily", 2.0],
  ["shopping", "daily", 2.3],
  ["standing", "daily", 1.8],
  ["desk", "daily", 1.5],
  ["tv", "daily", 1.3],
  ["sleeping", "daily", 0.95],
];
const MET = Object.fromEntries(ACTS.map(([id, , m]) => [id, m]));
const kcal = (met: number, kg: number, min: number) => ((met * 3.5 * kg) / 200) * min;

type Row = { id: number; act: string; min: number };

export default function CaloriesBurnedCalculator({ t, c }: ToolProps) {
  const [units, setUnits] = useState<Units>("metric");
  const [kg, setKg] = useState<number | null>(70);
  const [act, setAct] = useState("run9");
  const [min, setMin] = useState<number | null>(30);
  const [goal, setGoal] = useState<number | null>(500);
  const [log, setLog] = useState<Row[]>([]);

  const w = kg ?? 0;
  const ok = w >= 20 && w <= 400 && (min ?? 0) > 0;
  const met = MET[act];
  const burned = kcal(met, w, min ?? 0);
  const perHour = kcal(met, w, 60);
  const logTotal = log.reduce((a, r) => a + kcal(MET[r.act], w, r.min), 0);
  const logMin = log.reduce((a, r) => a + r.min, 0);
  const options = ACTS.map(([id, g, m]) => ({ value: id, label: t["a_" + id], description: `${t["g_" + g]} · MET ${m}` }));

  return (
    <div className="space-y-4">
      <Controls>
        <UnitsField t={t} units={units} setUnits={setUnits} />
        <WeightField t={t} units={units} kg={kg} setKg={setKg} />
        <div className="w-full sm:w-72">
          <Select label={t.activity} value={act} onChange={setAct} options={options} searchable searchPlaceholder={t.search} />
        </div>
        <NumIn label={t.duration} value={min} onChange={setMin} decimals={0} suffix={t.min} className="w-[calc(50%-0.5rem)] sm:w-36" />
      </Controls>
      {ok ? (
        <>
          <Headline
            label={t.burned}
            value={`${nf(burned, 0)} kcal`}
            sub={fmt(t.burnedSub, { a: t["a_" + act], m: nf(min ?? 0, 0), kj: nf(burned * 4.184, 0) })}
            copy={String(Math.round(burned))}
            c={c}
          />
          <Stats>
            <Stat label={t.perHour} value={`${nf(perHour, 0)} kcal`} />
            <Stat label="MET" value={nf(met, 2)} hint={t.metHint} />
            <Stat label={t.netBurn} value={`${nf(kcal(met - 1, w, min ?? 0), 0)} kcal`} hint={t.netHint} />
            <Stat label={fmt(t.timeFor, { k: nf(goal ?? 0, 0) })} value={goal && perHour > 0 ? `${nf((goal / perHour) * 60, 0)} ${t.min}` : "-"} hint={t.timeForHint} />
          </Stats>
          <Controls>
            <NumIn label={t.goal} value={goal} onChange={setGoal} decimals={0} suffix="kcal" className="w-[calc(50%-0.5rem)] sm:w-40" />
            <Field label={t.log}>
              <Button type="button" variant="secondary" className="gap-1.5" onClick={() => setLog((l) => [...l, { id: Date.now(), act, min: min ?? 0 }])}>
                <Plus size={15} aria-hidden="true" />
                {t.addToLog}
              </Button>
            </Field>
          </Controls>
          {log.length > 0 && (
            <Panel className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-text-primary">{t.log}</p>
                <Button type="button" size="sm" variant="ghost" onClick={() => setLog([])}>
                  {c.clear}
                </Button>
              </div>
              <ul className="divide-y divide-border text-sm">
                {log.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-1.5">
                    <span className="min-w-0 flex-1 truncate">{t["a_" + r.act]}</span>
                    <span className="tabular-nums text-text-secondary" dir="ltr">{`${r.min} ${t.min}`}</span>
                    <span className="w-20 text-end tabular-nums" dir="ltr">{`${nf(kcal(MET[r.act], w, r.min), 0)} kcal`}</span>
                    <IconButton label={c.remove} size="sm" variant="ghost" onClick={() => setLog((l) => l.filter((x) => x.id !== r.id))}>
                      <Trash2 size={15} />
                    </IconButton>
                  </li>
                ))}
              </ul>
              <p className="flex justify-between border-t border-border pt-2 text-sm font-medium">
                <span>{fmt(t.logTotal, { m: nf(logMin, 0) })}</span>
                <span className="tabular-nums" dir="ltr">{`${nf(logTotal, 0)} kcal`}</span>
              </p>
            </Panel>
          )}
          <FormulaNote title={t.formulasTitle} lines={["kcal = MET × 3.5 × body weight (kg) ÷ 200 × minutes", t.fSource]} />
          <Disclaimer t={t} />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
