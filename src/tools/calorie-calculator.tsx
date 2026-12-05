"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { BodyInputs, type Units } from "./_utilities-2/Body";

type Sex = "male" | "female";
type Formula = "mifflin" | "harris" | "katch";
const ACT = [
  ["1.2", "sedentary"],
  ["1.375", "light"],
  ["1.55", "moderate"],
  ["1.725", "active"],
  ["1.9", "veryActive"],
] as const;
// 1 kg of body fat is roughly 7,700 kcal, so 0.5 kg/week is about 550 kcal/day.
const GOALS = [
  ["maintain", 0],
  ["mildLoss", -0.25],
  ["loss", -0.5],
  ["fastLoss", -1],
  ["mildGain", 0.25],
  ["gain", 0.5],
] as const;

export default function CalorieCalculator({ t }: ToolProps) {
  const [units, setUnits] = useState<Units>("metric");
  const [sex, setSex] = useState<Sex>("female");
  const [age, setAge] = useState<number | null>(30);
  const [cm, setCm] = useState<number | null>(165);
  const [kg, setKg] = useState<number | null>(65);
  const [act, setAct] = useState("1.375");
  const [formula, setFormula] = useState<Formula>("mifflin");
  const [fat, setFat] = useState<number | null>(25);

  const a = age ?? 0, h = cm ?? 0, w = kg ?? 0;
  const ok = a >= 15 && h > 50 && w > 20 && (formula !== "katch" || (fat ?? 0) > 0);
  let bmr = 0;
  if (formula === "mifflin") bmr = 10 * w + 6.25 * h - 5 * a + (sex === "male" ? 5 : -161);
  else if (formula === "harris") bmr = sex === "male" ? 88.362 + 13.397 * w + 4.799 * h - 5.677 * a : 447.593 + 9.247 * w + 3.098 * h - 4.33 * a;
  else bmr = 370 + 21.6 * w * (1 - (fat ?? 0) / 100);
  const tdee = bmr * Number(act);
  const floor = sex === "male" ? 1500 : 1200;
  const perWeek = (kgw: number) => (units === "metric" ? `${kgw > 0 ? "+" : ""}${kgw} kg` : `${kgw > 0 ? "+" : ""}${(kgw * 2.2).toFixed(1)} lb`);
  const r = (x: number) => Math.round(x).toLocaleString();

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.sex} className="w-[calc(50%-0.5rem)] sm:w-auto">
          <Segmented
            value={sex}
            onChange={setSex}
            label={t.sex}
            options={[
              { value: "female", label: t.female },
              { value: "male", label: t.male },
            ]}
          />
        </Field>
        <div className="w-[calc(50%-0.5rem)] sm:w-28">
          <NumberField label={t.age} value={age} onChange={setAge} min={15} max={100} />
        </div>
        <BodyInputs t={t} units={units} setUnits={setUnits} cm={cm} setCm={setCm} kg={kg} setKg={setKg} />
      </Controls>
      <Controls>
        <Select label={t.activity} value={act} onChange={setAct} containerClassName="w-full sm:w-80" options={ACT.map(([v, k]) => ({ value: v, label: t[k], description: t[`${k}Hint`] }))} />
        <Select
          label={t.formula}
          value={formula}
          onChange={(v) => setFormula(v as Formula)}
          containerClassName="w-full sm:w-60"
          options={[
            { value: "mifflin", label: "Mifflin-St Jeor" },
            { value: "harris", label: "Harris-Benedict" },
            { value: "katch", label: "Katch-McArdle" },
          ]}
        />
        {formula === "katch" && (
          <div className="w-32">
            <NumberField label={t.bodyFat} value={fat} onChange={setFat} min={3} max={70} suffix="%" />
          </div>
        )}
      </Controls>
      {!ok && <p className="text-sm text-text-tertiary">{t.fill}</p>}
      {ok && (
        <>
          <Stats className="lg:grid-cols-3">
            <Stat label={t.bmr} value={`${r(bmr)} kcal`} hint={t.bmrHint} />
            <Stat label={t.tdee} value={`${r(tdee)} kcal`} hint={t.tdeeHint} />
            <Stat label={t.weekly} value={`${r(tdee * 7)} kcal`} />
          </Stats>
          <Panel className="overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-text-secondary">
                  <th className="py-2 pe-3 text-start font-medium">{t.goal}</th>
                  <th className="py-2 text-start font-medium">{t.perWeek}</th>
                  <th className="py-2 text-end font-medium">{t.daily}</th>
                </tr>
              </thead>
              <tbody>
                {GOALS.map(([k, kgw]) => {
                  const cal = tdee + (kgw * 7700) / 7;
                  const low = cal < floor;
                  return (
                    <tr key={k} className={`border-t border-border ${k === "maintain" ? "font-medium" : ""}`}>
                      <td className="py-2 pe-3">{t[k]}</td>
                      <td className="py-2 font-mono text-text-secondary" dir="ltr">
                        {kgw ? perWeek(kgw) : "0"}
                      </td>
                      <td className={`py-2 text-end font-mono ${low ? "text-semantic-warning" : "text-text-primary"}`} dir="ltr">
                        {r(cal)} kcal
                        {low && " *"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {GOALS.some(([, kgw]) => tdee + (kgw * 7700) / 7 < floor) && <p className="mt-2 text-xs text-semantic-warning">* {t.tooLow}</p>}
          </Panel>
          <Panel>
            <p className="mb-2 text-sm font-medium text-text-primary">{t.macros}</p>
            <Stats className="lg:grid-cols-3">
              <Stat label={t.protein} value={`${r((tdee * 0.3) / 4)} g`} hint="30%" />
              <Stat label={t.carbs} value={`${r((tdee * 0.4) / 4)} g`} hint="40%" />
              <Stat label={t.fat} value={`${r((tdee * 0.3) / 9)} g`} hint="30%" />
            </Stats>
          </Panel>
          <p className="text-sm text-text-tertiary">{t.disclaimer}</p>
        </>
      )}
    </div>
  );
}
