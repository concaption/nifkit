"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, Headline, Num } from "./_utilities/ui";
import { nf } from "./_utilities/num";
import { CAR, DIET, FLIGHT, GAS_KWH, carbon, type Car, type Diet, type Sys } from "./_home-life/calc";
import { SysField, pos } from "./_home-life/ui";
import { PartsBar } from "./_health/ui";

const CARS = Object.keys(CAR) as Car[];
const DIETS = Object.keys(DIET) as Diet[];
const KM_PER_MI = 1.609344;
const COLORS = ["#3b82f6", "#a855f7", "#f59e0b", "#ef4444", "#22c55e"];

export default function CarbonFootprintCalculator({ t, c }: ToolProps) {
  const [sys, setSys] = useState<Sys>("metric");
  const [dist, setDist] = useState("12000");
  const [car, setCar] = useState<Car>("petrol");
  const [shortF, setShortF] = useState("2");
  const [longF, setLongF] = useState("1");
  const [kwh, setKwh] = useState("3500");
  const [grid, setGrid] = useState("0.40");
  const [gas, setGas] = useState("8000");
  const [people, setPeople] = useState("2");
  const [diet, setDiet] = useState<Diet>("medium");
  const km = (pos(dist) || 0) * (sys === "imperial" ? KM_PER_MI : 1);
  const r = carbon({ km, car, shortFlights: pos(shortF) || 0, longFlights: pos(longF) || 0, kwh: pos(kwh) || 0, grid: pos(grid) || 0, gasKwh: pos(gas) || 0, people: pos(people) || 1, diet });
  const parts = [
    { label: t.driving, value: r.driving, color: COLORS[0] },
    { label: t.flights, value: r.flights, color: COLORS[1] },
    { label: t.electricity, value: r.electricity, color: COLORS[2] },
    { label: t.heating, value: r.heating, color: COLORS[3] },
    { label: t.food, value: r.food, color: COLORS[4] },
  ];
  const vsWorld = r.total / 4.7;

  return (
    <div className="space-y-4">
      <Controls>
        <SysField t={t} sys={sys} setSys={setSys} />
        <Num label={t.people} value={people} onChange={setPeople} hint={t.peopleHint} className="w-[calc(50%-0.5rem)] sm:w-32" />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel space-y-3">
          <p className="text-sm font-medium text-text-primary">{t.travel}</p>
          <div className="grid grid-cols-2 gap-3">
            <Num label={t.distance} value={dist} onChange={setDist} suffix={sys === "metric" ? "km" : "mi"} />
            <Select label={t.car} value={car} onChange={(v) => setCar(v as Car)} options={CARS.map((k) => ({ value: k, label: t[`car_${k}`] }))} />
            <Num label={t.shortFlights} value={shortF} onChange={setShortF} hint={t.shortHint} />
            <Num label={t.longFlights} value={longF} onChange={setLongF} hint={t.longHint} />
          </div>
        </div>
        <div className="panel space-y-3">
          <p className="text-sm font-medium text-text-primary">{t.home}</p>
          <div className="grid grid-cols-2 gap-3">
            <Num label={t.kwh} value={kwh} onChange={setKwh} suffix="kWh" />
            <Num label={t.grid} value={grid} onChange={setGrid} suffix="kg/kWh" hint={t.gridHint} />
            <Num label={t.gas} value={gas} onChange={setGas} suffix="kWh" hint={t.gasHint} />
            <Field label={t.diet}>
              <Select value={diet} onChange={(v) => setDiet(v as Diet)} aria-label={t.diet} options={DIETS.map((k) => ({ value: k, label: t[`diet_${k}`] }))} />
            </Field>
          </div>
        </div>
      </div>
      <Headline label={t.total} value={`${nf(r.total, 2)} t CO2e`} sub={fmt(t.perMonth, { x: nf((r.total * 1000) / 12, 0) })} copy={`${nf(r.total, 2)} t CO2e`} c={c} />
      <PartsBar parts={parts} />
      <Stats>
        <Stat label={t.vsWorld} value={`${nf(vsWorld * 100, 0)}%`} hint={t.worldHint} />
        <Stat label={t.vsTarget} value={`${nf((r.total / 2) * 100, 0)}%`} hint={t.targetHint} />
        <Stat label={t.trees} value={nf(Math.ceil((r.total * 1000) / 22), 0)} hint={t.treesHint} />
      </Stats>
      <DataTable
        c={c}
        title={t.breakdown}
        head={[t.source, "t CO2e", t.factor]}
        rows={[
          [t.driving, nf(r.driving, 3), `${CAR[car]} kg/km`],
          [t.flights, nf(r.flights, 3), `${FLIGHT.short.f} / ${FLIGHT.long.f} kg/pkm · ${FLIGHT.short.km} / ${FLIGHT.long.km} km`],
          [t.electricity, nf(r.electricity, 3), `${pos(grid) || 0} kg/kWh`],
          [t.heating, nf(r.heating, 3), `${GAS_KWH} kg/kWh`],
          [t.food, nf(r.food, 3), `${nf(DIET[diet], 2)} t/yr`],
          [t.total, nf(r.total, 3), ""],
        ]}
      />
      <p className="text-sm text-text-tertiary">{t.sources}</p>
    </div>
  );
}
