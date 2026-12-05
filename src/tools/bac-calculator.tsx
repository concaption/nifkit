"use client";
import { useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Headline, Num } from "./_utilities/ui";
import { nf } from "./_utilities/num";
import { ETHANOL_DENSITY, widmark, KG_PER_LB, type Sys } from "./_home-life/calc";
import { SysField, pos } from "./_home-life/ui";
import { FormulaNote, Gauge, SexField, type Sex } from "./_health/ui";

// Preset drinks: volume in mL and ABV %.
const PRESETS: Record<string, { ml: number; abv: number }> = {
  beer: { ml: 355, abv: 5 },
  pint: { ml: 568, abv: 4.5 },
  strongBeer: { ml: 330, abv: 8 },
  wine: { ml: 150, abv: 12 },
  shot: { ml: 44, abv: 40 },
  cocktail: { ml: 120, abv: 15 },
  custom: { ml: 250, abv: 10 },
};
type Drink = { id: number; kind: string; n: string; ml: string; abv: string };
let id = 1;
const mk = (kind: string, n: string): Drink => ({ id: id++, kind, n, ml: String(PRESETS[kind].ml), abv: String(PRESETS[kind].abv) });

export default function BacCalculator({ t, c }: ToolProps) {
  const [sys, setSys] = useState<Sys>("metric");
  const [sex, setSex] = useState<Sex>("male");
  const [weight, setWeight] = useState("80");
  const [hours, setHours] = useState("2");
  const [drinks, setDrinks] = useState<Drink[]>(() => [mk("beer", "3"), mk("shot", "1")]);
  const upd = (i: number, p: Partial<Drink>) => setDrinks(drinks.map((d) => (d.id === i ? { ...d, ...p } : d)));

  const kg = (pos(weight) || 0) * (sys === "metric" ? 1 : KG_PER_LB);
  const grams = drinks.reduce((s, d) => s + (pos(d.n) || 0) * (pos(d.ml) || 0) * ((pos(d.abv) || 0) / 100) * ETHANOL_DENSITY, 0);
  const r = sex === "male" ? 0.68 : 0.55;
  const ok = kg > 20 && grams > 0;
  const res = widmark(grams, kg, r, pos(hours) || 0);
  const until = (lim: number) => Math.max(0, (res.now - lim) / 0.015);
  const hm = (h: number) => fmt(t.hm, { h: Math.floor(h), m: Math.round((h % 1) * 60) });

  return (
    <div className="space-y-4">
      <p className="panel border-semantic-warning/40 text-sm text-text-primary">{t.warning}</p>
      <Controls>
        <SysField t={t} sys={sys} setSys={setSys} />
        <SexField t={t} sex={sex} setSex={setSex} />
        <Num label={t.weight} value={weight} onChange={setWeight} suffix={sys === "metric" ? "kg" : "lb"} className="w-[calc(50%-0.5rem)] sm:w-32" />
        <Num label={t.hours} value={hours} onChange={setHours} suffix="h" hint={t.hoursHint} className="w-[calc(50%-0.5rem)] sm:w-32" />
      </Controls>
      <div className="panel space-y-3">
        {drinks.map((d) => (
          <div key={d.id} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[12rem_6rem_7rem_6rem_auto]">
            <Select label={t.drink} value={d.kind} onChange={(k) => upd(d.id, { kind: k, ml: String(PRESETS[k].ml), abv: String(PRESETS[k].abv) })} options={Object.keys(PRESETS).map((k) => ({ value: k, label: t[`d_${k}`] }))} containerClassName="col-span-2 sm:col-span-1" />
            <Num label={t.count} value={d.n} onChange={(v) => upd(d.id, { n: v })} />
            <Num label={t.volume} value={d.ml} onChange={(v) => upd(d.id, { ml: v, kind: "custom" })} suffix="mL" />
            <Num label="ABV" value={d.abv} onChange={(v) => upd(d.id, { abv: v, kind: "custom" })} suffix="%" />
            <IconButton label={t.remove} variant="danger" disabled={drinks.length === 1} onClick={() => setDrinks(drinks.filter((x) => x.id !== d.id))} className="mb-1 justify-self-end">
              <Trash2 size={16} aria-hidden="true" />
            </IconButton>
          </div>
        ))}
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setDrinks([...drinks, mk("wine", "1")])}>
          <Plus size={15} aria-hidden="true" />
          {t.addDrink}
        </Button>
      </div>
      {ok && (
        <>
          <Headline label={t.bac} value={`${res.now.toFixed(3)}%`} sub={fmt(t.perMille, { x: (res.now * 10).toFixed(2) })} copy={`${res.now.toFixed(3)}%`} c={c} />
          <div className="panel">
            <Gauge
              lo={0}
              hi={0.4}
              value={res.now}
              ticks={[0, 0.05, 0.08, 0.15, 0.3, 0.4]}
              bands={[
                { to: 0.05, color: "#4ade80" },
                { to: 0.08, color: "#facc15" },
                { to: 0.15, color: "#fb923c" },
                { to: 0.3, color: "#f87171" },
                { to: 0.4, color: "#b91c1c" },
              ]}
            />
            <p className="mt-2 text-sm text-text-primary">{t[res.now < 0.02 ? "e0" : res.now < 0.05 ? "e1" : res.now < 0.08 ? "e2" : res.now < 0.15 ? "e3" : res.now < 0.3 ? "e4" : "e5"]}</p>
          </div>
          <Stats>
            <Stat label={t.alcohol} value={`${nf(grams, 1)} g`} hint={fmt(t.standard, { us: nf(grams / 14, 1), uk: nf(grams / 8, 1) })} />
            <Stat label={t.peak} value={`${res.peak.toFixed(3)}%`} />
            <Stat label={t.zero} value={hm(res.soberIn)} />
            <Stat label={t.under08} value={hm(until(0.08))} />
            <Stat label={t.under05} value={hm(until(0.05))} />
          </Stats>
          <FormulaNote title={t.formulaTitle} lines={[`BAC = A / (W x r) x 100 - β x t`, `= ${nf(grams, 1)} g / (${nf(kg * 1000, 0)} g x ${r}) x 100 - 0.015 x ${pos(hours) || 0} = ${res.now.toFixed(4)}%`]} />
        </>
      )}
      <p className="text-sm text-text-tertiary">{t.disclaimer}</p>
    </div>
  );
}
