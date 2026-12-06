"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Controls, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Disclaimer, FormulaNote, NumIn, PartsBar, Table, UnitsField, WeightField, nf, type Units } from "./_health/ui";

// [protein, carbs, fat] percent of calories.
const DIETS: Record<string, [number, number, number]> = {
  balanced: [30, 40, 30],
  highProtein: [40, 35, 25],
  lowCarb: [40, 20, 40],
  keto: [20, 5, 75],
  lowFat: [25, 55, 20],
  zone: [30, 40, 30],
  endurance: [20, 60, 20],
  custom: [30, 40, 30],
};
const COLORS = ["#6366f1", "#f59e0b", "#ef4444"];

export default function MacroCalculator({ t, c }: ToolProps) {
  const [units, setUnits] = useState<Units>("metric");
  const [energy, setEnergy] = useState<"kcal" | "kj">("kcal");
  const [cal, setCal] = useState<number | null>(2000);
  const [diet, setDiet] = useState("balanced");
  const [custom, setCustom] = useState<[number, number, number]>([30, 40, 30]);
  const [meals, setMeals] = useState<number | null>(3);
  const [kg, setKg] = useState<number | null>(null);

  const kcal = (cal ?? 0) / (energy === "kj" ? 4.184 : 1);
  const ok = kcal >= 800 && kcal <= 10000;
  const split = diet === "custom" ? custom : DIETS[diet];
  const sum = split[0] + split[1] + split[2];
  const pct = split.map((x) => (x / sum) * 100) as [number, number, number];
  const grams = [(kcal * pct[0]) / 100 / 4, (kcal * pct[1]) / 100 / 4, (kcal * pct[2]) / 100 / 9];
  const n = Math.max(1, Math.min(8, Math.round(meals ?? 3)));
  const names = [t.protein, t.carbs, t.fat];
  const setPart = (i: number, v: number) => {
    // Move the other two so the split stays at 100%.
    const next = [...custom] as [number, number, number];
    next[i] = v;
    const rest = 100 - v;
    const others = [0, 1, 2].filter((j) => j !== i);
    const os = custom[others[0]] + custom[others[1]] || 1;
    next[others[0]] = Math.round((custom[others[0]] / os) * rest);
    next[others[1]] = 100 - v - next[others[0]];
    setCustom(next);
  };
  const en = (k: number) => (energy === "kcal" ? `${nf(k, 0)} kcal` : `${nf(k * 4.184, 0)} kJ`);

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.energy} className="w-full sm:w-auto">
          <Segmented size="field" value={energy} onChange={(v) => { setCal(cal === null ? null : Math.round(v === "kj" ? cal * 4.184 : cal / 4.184)); setEnergy(v); }} label={t.energy} options={[{ value: "kcal", label: "kcal" }, { value: "kj", label: "kJ" }]} />
        </Field>
        <NumIn label={t.calories} value={cal} onChange={setCal} decimals={0} suffix={energy === "kcal" ? t.kcalDay : t.kjDay} className="w-full sm:w-48" hint={t.caloriesHint} />
        <div className="w-full sm:w-60">
          <Select label={t.diet} value={diet} onChange={setDiet} options={Object.keys(DIETS).map((k) => ({ value: k, label: `${t[k]}${k === "custom" ? "" : ` (${DIETS[k].join("/")})`}` }))} />
        </div>
        <NumIn label={t.meals} value={meals} onChange={setMeals} decimals={0} className="w-[calc(50%-0.5rem)] sm:w-32" />
        <UnitsField t={t} units={units} setUnits={setUnits} />
        <WeightField t={t} units={units} kg={kg} setKg={setKg} label={t.weightOpt} />
      </Controls>
      {diet === "custom" && (
        <Panel className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Slider key={i} label={names[i]} value={custom[i]} onChange={(v) => setPart(i, v)} min={5} max={85} step={1} showValue formatValue={(v) => `${v}%`} />
          ))}
        </Panel>
      )}
      {ok ? (
        <>
          <p className="text-sm text-text-secondary">{t[diet + "Desc"]}</p>
          <Stats className="lg:grid-cols-3">
            {grams.map((g, i) => (
              <Stat
                key={i}
                label={
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COLORS[i] }} aria-hidden="true" />
                    {names[i]}
                  </span>
                }
                value={`${nf(g, 0)} g`}
                hint={`${nf(pct[i], 0)}% · ${en(g * (i === 2 ? 9 : 4))}${kg && i === 0 ? ` · ${units === "metric" ? `${nf(g / kg, 1)} g/kg` : `${nf(g / (kg * 2.20462), 2)} g/lb`}` : ""}`}
              />
            ))}
          </Stats>
          <PartsBar parts={grams.map((g, i) => ({ label: names[i], value: g * (i === 2 ? 9 : 4), color: COLORS[i] }))} />
          <Table
            caption={fmt(t.perMeal, { n })}
            head={[t.meal, t.protein, t.carbs, t.fat, t.energyCol]}
            rows={[
              ...Array.from({ length: n }, (_, i) => [fmt(t.mealN, { n: i + 1 }), ...grams.map((g, j) => <span key={j} dir="ltr">{`${nf(g / n, 0)} g`}</span>), <span key="e" dir="ltr">{en(kcal / n)}</span>]),
              [t.total, ...grams.map((g, j) => <span key={j} dir="ltr">{`${nf(g, 0)} g`}</span>), <span key="e" dir="ltr">{en(kcal)}</span>],
            ]}
            hl={n}
          />
          <FormulaNote title={t.formulasTitle} lines={["grams = calories × share ÷ energy per gram", "protein 4 kcal/g · carbohydrate 4 kcal/g · fat 9 kcal/g (Atwater factors)", "1 kcal = 4.184 kJ"]} />
          <Disclaimer t={t} />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
