"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Disclaimer, FormulaNote, Headline, NumIn, Table, UnitsField, WeightField, nf, type Units } from "./_health/ui";

const ACTIVITY: Record<string, [number, number]> = {
  sedentary: [0.8, 1.0],
  light: [1.0, 1.2],
  moderate: [1.2, 1.6],
  active: [1.4, 1.8],
  athlete: [1.6, 2.0],
};
type Goal = "maintain" | "lose" | "gain";
// Protein per typical serving.
const FOODS: [string, number, string][] = [
  ["chicken", 31, "100 g"],
  ["fish", 22, "100 g"],
  ["beef", 26, "100 g"],
  ["eggs", 6, "1"],
  ["yogurt", 10, "100 g"],
  ["milk", 8, "250 ml"],
  ["tofu", 8, "100 g"],
  ["lentils", 9, "100 g"],
  ["whey", 24, "30 g"],
];

export default function ProteinIntakeCalculator({ t, c }: ToolProps) {
  const [units, setUnits] = useState<Units>("metric");
  const [kg, setKg] = useState<number | null>(70);
  const [act, setAct] = useState("moderate");
  const [goal, setGoal] = useState<Goal>("maintain");
  const [older, setOlder] = useState(false);
  const [pregnant, setPregnant] = useState(false);
  const [cal, setCal] = useState<number | null>(null);
  const [meals, setMeals] = useState<number | null>(4);

  const w = kg ?? 0;
  const ok = w >= 20 && w <= 400;
  let [lo, hi] = ACTIVITY[act];
  if (goal === "lose") [lo, hi] = [Math.max(lo, 1.6), Math.max(hi, 2.4)];
  if (goal === "gain") [lo, hi] = [Math.max(lo, 1.6), Math.max(hi, 2.2)];
  if (older) [lo, hi] = [Math.max(lo, 1.0), Math.max(hi, 1.2)];
  const preg = pregnant ? 25 : 0;
  const gLo = lo * w + preg,
    gHi = hi * w + preg,
    mid = (gLo + gHi) / 2;
  const n = Math.max(1, Math.min(8, Math.round(meals ?? 4)));
  const rda = 0.8 * w + preg;
  const perUnit = (g: number) => (units === "metric" ? `${nf(g, 1)} g/kg` : `${nf(g / 2.20462, 2)} g/lb`);

  return (
    <div className="space-y-4">
      <Controls>
        <UnitsField t={t} units={units} setUnits={setUnits} />
        <WeightField t={t} units={units} kg={kg} setKg={setKg} />
        <div className="w-full sm:w-64">
          <Select label={t.activity} value={act} onChange={setAct} options={Object.keys(ACTIVITY).map((k) => ({ value: k, label: t[k], description: t[k + "Desc"] }))} />
        </div>
        <Field label={t.goal} className="w-full sm:w-auto">
          <Segmented size="field" value={goal} onChange={setGoal} label={t.goal} options={(["maintain", "lose", "gain"] as Goal[]).map((g) => ({ value: g, label: t[g] }))} />
        </Field>
        <Check label={t.older} v={older} set={setOlder} />
        <Check label={t.pregnant} v={pregnant} set={setPregnant} />
      </Controls>
      {ok ? (
        <>
          <Headline label={t.daily} value={`${nf(gLo, 0)} - ${nf(gHi, 0)} g`} sub={fmt(t.dailySub, { a: perUnit(lo), b: perUnit(hi), m: nf(mid, 0) })} copy={nf(mid, 0)} c={c} />
          <Stats>
            <Stat label={t.target} value={`${nf(mid, 0)} g`} hint={t.targetHint} />
            <Stat label={t.perMeal} value={`${nf(mid / n, 0)} g`} hint={fmt(t.perMealHint, { n })} />
            <Stat label={t.rda} value={`${nf(rda, 0)} g`} hint={t.rdaHint} />
            <Stat label={t.energyFrom} value={`${nf(mid * 4, 0)} kcal`} hint={cal ? fmt(t.ofCalories, { p: nf(((mid * 4) / cal) * 100, 0) }) : t.energyHint} />
          </Stats>
          <Controls>
            <NumIn label={t.meals} value={meals} onChange={setMeals} decimals={0} className="w-[calc(50%-0.5rem)] sm:w-32" />
            <NumIn label={t.calOpt} value={cal} onChange={setCal} decimals={0} suffix="kcal" className="w-[calc(50%-0.5rem)] sm:w-44" />
          </Controls>
          <Table
            caption={fmt(t.foodsTitle, { g: nf(mid, 0) })}
            head={[t.food, t.serving, t.proteinPer, t.servingsNeeded]}
            rows={FOODS.map(([k, g, s]) => [t[k], <span key="s" dir="ltr">{units === "imperial" && s.endsWith("g") ? `${nf(parseFloat(s) / 28.35, 1)} oz` : units === "imperial" && s.endsWith("ml") ? "8.5 fl oz" : s}</span>, <span key="g" dir="ltr">{`${g} g`}</span>, <span key="n" dir="ltr">{nf(mid / g, 1)}</span>])}
          />
          <FormulaNote title={t.formulasTitle} lines={[t.f1, t.f2, t.f3, t.f4]} />
          <Disclaimer t={t} />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
