"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Segmented, type ToolProps, ErrorText } from "./kit";
import { DataTable, Headline, Num } from "./_utilities/ui";
import { parseNum, sig } from "./_utilities/num";

type Solve = "density" | "mass" | "volume";
// kg per unit.
const MASS: Record<string, number> = { mg: 1e-6, g: 1e-3, kg: 1, t: 1000, oz: 0.028349523125, lb: 0.45359237 };
// m³ per unit.
const VOL: Record<string, number> = { mL: 1e-6, "cm³": 1e-6, L: 1e-3, "m³": 1, "in³": 1.6387064e-5, "ft³": 0.028316846592, "gal (US)": 0.003785411784, "gal (UK)": 0.00454609 };
// kg/m³ per unit.
const DENS: Record<string, number> = { "kg/m³": 1, "g/cm³": 1000, "g/mL": 1000, "kg/L": 1000, "lb/ft³": 16.01846337, "lb/in³": 27679.90471, "lb/gal (US)": 119.8264273 };
// Typical densities at about 20 °C, kg/m³.
const MATERIALS: [string, number][] = [
  ["air", 1.204], ["water", 998.2], ["seawater", 1025], ["ice", 917], ["milk", 1030], ["oliveOil", 911], ["gasoline", 745], ["ethanol", 789], ["mercury", 13534],
  ["aluminium", 2700], ["steel", 7850], ["iron", 7874], ["copper", 8960], ["brass", 8500], ["lead", 11340], ["silver", 10490], ["gold", 19300], ["titanium", 4506],
  ["concrete", 2400], ["glass", 2500], ["oak", 750], ["pine", 500], ["cork", 240], ["pla", 1240], ["abs", 1050],
];

export default function DensityCalculator({ t, c }: ToolProps) {
  const [solve, setSolve] = useState<Solve>("density");
  const [m, setM] = useState("540");
  const [mU, setMU] = useState("g");
  const [v, setV] = useState("200");
  const [vU, setVU] = useState("cm³");
  const [d, setD] = useState("2.7");
  const [dU, setDU] = useState("g/cm³");
  const [mat, setMat] = useState("");
  const kg = parseNum(m) * MASS[mU], m3 = parseNum(v) * VOL[vU], rho = parseNum(d) * DENS[dU];
  const out = solve === "density" ? kg / m3 : solve === "mass" ? rho * m3 : kg / rho;
  const ok = Number.isFinite(out) && out > 0;
  const nearest = solve === "density" && ok ? MATERIALS.reduce((best, x) => (Math.abs(Math.log(x[1] / out)) < Math.abs(Math.log(best[1] / out)) ? x : best)) : null;
  const units = solve === "density" ? DENS : solve === "mass" ? MASS : VOL;
  const mainU = solve === "density" ? dU : solve === "mass" ? mU : vU;

  const pick = (key: string) => {
    setMat(key);
    const x = MATERIALS.find((y) => y[0] === key);
    if (x) setD(String(+(x[1] / DENS[dU]).toPrecision(6)));
  };
  const sel = (label: string, value: string, set: (s: string) => void, rec: Record<string, number>) => <Select label={label} value={value} onChange={set} options={Object.keys(rec).map((u) => ({ value: u, label: u }))} containerClassName="w-[calc(50%-0.5rem)] sm:w-32" />;

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.solveFor}>
          <Segmented size="field"
            value={solve}
            onChange={setSolve}
            label={t.solveFor}
            options={[
              { value: "density", label: t.density },
              { value: "mass", label: t.mass },
              { value: "volume", label: t.volume },
            ]}
          />
        </Field>
        {solve !== "density" && <Select label={t.material} value={mat} placeholder={t.choose} onChange={pick} options={MATERIALS.map(([k, x]) => ({ value: k, label: `${t[`m_${k}`]} (${x} kg/m³)` }))} containerClassName="w-full sm:w-72" />}
      </Controls>
      <Controls>
        {solve !== "mass" && (
          <>
            <Num label={t.mass} value={m} onChange={setM} className="w-[calc(50%-0.5rem)] sm:w-36" />
            {sel(t.unit, mU, setMU, MASS)}
          </>
        )}
        {solve !== "volume" && (
          <>
            <Num label={t.volume} value={v} onChange={setV} className="w-[calc(50%-0.5rem)] sm:w-36" />
            {sel(t.unit, vU, setVU, VOL)}
          </>
        )}
        {solve !== "density" && (
          <>
            <Num label={t.density} value={d} onChange={(x) => (setD(x), setMat(""))} className="w-[calc(50%-0.5rem)] sm:w-36" />
            {sel(t.unit, dU, setDU, DENS)}
          </>
        )}
      </Controls>
      {!ok ? (
        <ErrorText variant="panel" msg={t.invalid} />
      ) : (
        <>
          <Headline label={t[solve]} value={`${sig(out / units[mainU], 6)} ${mainU}`} sub={solve === "density" ? "ρ = m / V" : solve === "mass" ? "m = ρ x V" : "V = m / ρ"} copy={`${sig(out / units[mainU], 6)} ${mainU}`} c={c} />
          {nearest && <p className="text-sm text-text-secondary">{`${t.closest}: ${t[`m_${nearest[0]}`]} (${nearest[1]} kg/m³)`}</p>}
          <DataTable c={c} title={t.allUnits} head={[t.unit, t[solve]]} rows={Object.entries(units).map(([u, f]) => [u, sig(out / f, 8)])} />
        </>
      )}
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
