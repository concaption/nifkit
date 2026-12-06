"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps, ErrorText } from "./kit";
import { Headline, Num } from "./_utilities/ui";
import { parseNum, sig } from "./_utilities/num";
import { molarMass, parseFormula, type ParseError } from "./_eng-reference/formula";

type Mode = "mass" | "molarity" | "volume" | "dilution";
type Solve = "c1" | "v1" | "c2" | "v2";
// mol/L per unit.
const CONC: Record<string, number> = { M: 1, mM: 1e-3, "µM": 1e-6, nM: 1e-9 };
// L per unit.
const VOLU: Record<string, number> = { L: 1, mL: 1e-3, "µL": 1e-6 };
// g per unit.
const MASSU: Record<string, number> = { g: 1, mg: 1e-3, kg: 1000, "µg": 1e-6 };

export default function MolarityCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("mass");
  const [formula, setFormula] = useState("NaCl");
  const [conc, setConc] = useState("0.5");
  const [concU, setConcU] = useState("M");
  const [vol, setVol] = useState("250");
  const [volU, setVolU] = useState("mL");
  const [mass, setMass] = useState("7.305");
  const [massU, setMassU] = useState("g");
  // Dilution C1 V1 = C2 V2.
  const [solve, setSolve] = useState<Solve>("v1");
  const [dv, setDv] = useState<Record<Solve, string>>({ c1: "1", v1: "", c2: "0.1", v2: "500" });
  const [dcU, setDcU] = useState("M");
  const [dvU, setDvU] = useState("mL");

  const mm = useMemo(() => {
    const manual = parseNum(formula);
    if (Number.isFinite(manual) && manual > 0) return { M: manual, err: null };
    try {
      return { M: molarMass(parseFormula(formula)), err: null };
    } catch (e) {
      const er = e as ParseError;
      return { M: NaN, err: er?.code ? fmt(t[`err_${er.code}`], { x: er.detail }) : String(e) };
    }
  }, [formula, t]);

  const C = parseNum(conc) * CONC[concU], V = parseNum(vol) * VOLU[volU], G = parseNum(mass) * MASSU[massU];
  const out = mode === "mass" ? C * V * mm.M : mode === "molarity" ? G / mm.M / V : mode === "volume" ? G / mm.M / C : NaN;
  const moles = mode === "mass" ? C * V : G / mm.M;
  const sel = (label: string, value: string, set: (s: string) => void, rec: Record<string, number>) => <Select label={label} value={value} onChange={set} options={Object.keys(rec).map((u) => ({ value: u, label: u }))} containerClassName="w-[calc(50%-0.5rem)] sm:w-24" />;

  // Dilution.
  const dn = (k: Solve) => parseNum(dv[k]);
  const dil = solve === "c1" ? (dn("c2") * dn("v2")) / dn("v1") : solve === "v1" ? (dn("c2") * dn("v2")) / dn("c1") : solve === "c2" ? (dn("c1") * dn("v1")) / dn("v2") : (dn("c1") * dn("v1")) / dn("c2");
  const dilU = solve[0] === "c" ? dcU : dvU;
  const v1 = solve === "v1" ? dil : dn("v1"), v2 = solve === "v2" ? dil : dn("v2");

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.calculate}>
          <Segmented size="field"
            value={mode}
            onChange={setMode}
            label={t.calculate}
            options={[
              { value: "mass", label: t.mode_mass },
              { value: "molarity", label: t.mode_molarity },
              { value: "volume", label: t.mode_volume },
              { value: "dilution", label: t.mode_dilution },
            ]}
          />
        </Field>
      </Controls>
      {mode !== "dilution" ? (
        <>
          <Controls>
            <div className="w-full sm:w-56">
              <Input label={t.formula} value={formula} onChange={(e) => setFormula(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} autoComplete="off" />
              <p className="mt-1 text-xs text-text-tertiary">{Number.isFinite(mm.M) ? fmt(t.molarMass, { m: sig(mm.M, 7) }) : mm.err ?? t.formulaHint}</p>
            </div>
            {mode !== "molarity" && (
              <>
                <Num label={t.concentration} value={conc} onChange={setConc} className="w-[calc(50%-0.5rem)] sm:w-32" />
                {sel(t.unit, concU, setConcU, CONC)}
              </>
            )}
            {mode !== "volume" && (
              <>
                <Num label={t.volume} value={vol} onChange={setVol} className="w-[calc(50%-0.5rem)] sm:w-32" />
                {sel(t.unit, volU, setVolU, VOLU)}
              </>
            )}
            {mode !== "mass" && (
              <>
                <Num label={t.mass} value={mass} onChange={setMass} className="w-[calc(50%-0.5rem)] sm:w-32" />
                {sel(t.unit, massU, setMassU, MASSU)}
              </>
            )}
          </Controls>
          {Number.isFinite(out) && out > 0 ? (
            <>
              <Headline
                label={t[`res_${mode}`]}
                value={mode === "mass" ? `${sig(out / MASSU[massU], 6)} ${massU}` : mode === "molarity" ? `${sig(out / CONC[concU], 6)} ${concU}` : `${sig(out / VOLU[volU], 6)} ${volU}`}
                copy={mode === "mass" ? `${sig(out / MASSU[massU], 6)} ${massU}` : mode === "molarity" ? `${sig(out / CONC[concU], 6)} ${concU}` : `${sig(out / VOLU[volU], 6)} ${volU}`}
                c={c}
              />
              <Stats>
                <Stat label={t.moles} value={sig(moles, 6)} hint="mol" />
                <Stat label={t.mmLabel} value={sig(mm.M, 7)} hint="g/mol" />
                {mode === "mass" && <Stat label={t.massConc} value={sig(C * mm.M, 6)} hint="g/L" />}
                {mode === "molarity" && <Stat label={t.massConc} value={sig(G / V, 6)} hint="g/L" />}
              </Stats>
              <div className="panel space-y-1 text-sm text-text-secondary">
                <p className="font-medium text-text-primary">{t.working}</p>
                <p dir="ltr" className="font-mono text-[13px]">
                  {mode === "mass" ? "m = c x V x M" : mode === "molarity" ? "c = m / (M x V)" : "V = m / (M x c)"}
                </p>
                <p dir="ltr" className="font-mono text-[13px]">
                  {mode === "mass"
                    ? `= ${sig(C, 6)} mol/L x ${sig(V, 6)} L x ${sig(mm.M, 7)} g/mol = ${sig(out, 6)} g`
                    : mode === "molarity"
                      ? `= ${sig(G, 6)} g / (${sig(mm.M, 7)} g/mol x ${sig(V, 6)} L) = ${sig(out, 6)} mol/L`
                      : `= ${sig(G, 6)} g / (${sig(mm.M, 7)} g/mol x ${sig(C, 6)} mol/L) = ${sig(out, 6)} L`}
                </p>
              </div>
            </>
          ) : (
            <ErrorText variant="panel" msg={t.invalid} />
          )}
        </>
      ) : (
        <>
          <Controls>
            <Field label={t.solveFor}>
              <Segmented size="field" value={solve} onChange={setSolve} label={t.solveFor} options={(["c1", "v1", "c2", "v2"] as Solve[]).map((k) => ({ value: k, label: k.toUpperCase() }))} />
            </Field>
            {sel(t.concUnit, dcU, setDcU, CONC)}
            {sel(t.volUnit, dvU, setDvU, VOLU)}
          </Controls>
          <Controls>
            {(["c1", "v1", "c2", "v2"] as Solve[])
              .filter((k) => k !== solve)
              .map((k) => (
                <Num key={k} label={t[`d_${k}`]} value={dv[k]} onChange={(x) => setDv({ ...dv, [k]: x })} suffix={k[0] === "c" ? dcU : dvU} className="w-[calc(50%-0.5rem)] sm:w-40" />
              ))}
          </Controls>
          {Number.isFinite(dil) && dil > 0 ? (
            <>
              <Headline label={t[`d_${solve}`]} value={`${sig(dil, 6)} ${dilU}`} sub="C1 x V1 = C2 x V2" copy={`${sig(dil, 6)} ${dilU}`} c={c} />
              {Number.isFinite(v1) && Number.isFinite(v2) && v2 >= v1 && (
                <p className="panel text-sm text-text-primary">{fmt(t.recipe, { v1: `${sig(v1, 6)} ${dvU}`, s: `${sig(v2 - v1, 6)} ${dvU}`, v2: `${sig(v2, 6)} ${dvU}` })}</p>
              )}
              {Number.isFinite(v1) && Number.isFinite(v2) && v2 < v1 && <p className="text-sm text-semantic-warning">{t.notDilution}</p>}
            </>
          ) : (
            <ErrorText variant="panel" msg={t.invalid} />
          )}
        </>
      )}
    </div>
  );
}
