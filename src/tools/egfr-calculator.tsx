"use client";
import { useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, type ToolProps, ErrorText } from "./kit";
import { Headline, Num } from "./_utilities/ui";
import { ckdEpi2021, ckdStage, UMOL_PER_MGDL } from "./_home-life/calc";
import { pos } from "./_home-life/ui";
import { FormulaNote, Gauge, SexField, Table, type Sex } from "./_health/ui";

type U = "mg" | "umol";
const STAGES = ["G1", "G2", "G3a", "G3b", "G4", "G5"] as const;
const RANGE: Record<string, string> = { G1: "≥ 90", G2: "60 - 89", G3a: "45 - 59", G3b: "30 - 44", G4: "15 - 29", G5: "< 15" };

export default function EgfrCalculator({ t, c }: ToolProps) {
  const [u, setU] = useState<U>("mg");
  const [scr, setScr] = useState("1.1");
  const [age, setAge] = useState("55");
  const [sex, setSex] = useState<Sex>("female");
  const female = sex === "female";
  const mg = pos(scr) / (u === "mg" ? 1 : UMOL_PER_MGDL);
  const a = pos(age);
  const okAge = a >= 18 && a <= 120;
  const ok = mg > 0 && okAge;
  const e = ckdEpi2021(mg, a, female);
  const stage = ckdStage(e);
  const k = female ? 0.7 : 0.9, alpha = female ? -0.241 : -0.302;

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.unit}>
          <Segmented size="field"
            value={u}
            label={t.unit}
            onChange={(v) => {
              if (v === u) return;
              const x = pos(scr);
              if (Number.isFinite(x)) setScr(v === "umol" ? String(Math.round(x * UMOL_PER_MGDL)) : String(+(x / UMOL_PER_MGDL).toFixed(2)));
              setU(v);
            }}
            options={[
              { value: "mg", label: "mg/dL" },
              { value: "umol", label: "µmol/L" },
            ]}
          />
        </Field>
        <Num label={t.creatinine} value={scr} onChange={setScr} suffix={u === "mg" ? "mg/dL" : "µmol/L"} className="w-[calc(50%-0.5rem)] sm:w-40" />
        <Num label={t.age} value={age} onChange={setAge} suffix={t.years} className="w-[calc(50%-0.5rem)] sm:w-32" />
        <SexField t={t} sex={sex} setSex={setSex} />
      </Controls>
      {!okAge && <ErrorText className="mt-0" msg={t.adultsOnly} />}
      {ok && (
        <>
          <Headline label="eGFR" value={`${Math.round(e)} mL/min/1.73 m²`} sub={`${t.stage} ${stage}: ${t[stage]}`} copy={`eGFR ${Math.round(e)} mL/min/1.73 m² (CKD-EPI 2021), ${stage}`} c={c} />
          <div className="panel">
            <Gauge
              lo={0}
              hi={120}
              value={e}
              ticks={[0, 15, 30, 45, 60, 90, 120]}
              bands={[
                { to: 15, color: "#b91c1c" },
                { to: 30, color: "#f87171" },
                { to: 45, color: "#fb923c" },
                { to: 60, color: "#facc15" },
                { to: 90, color: "#a3e635" },
                { to: 120, color: "#4ade80" },
              ]}
            />
          </div>
          <Stats>
            <Stat label={t.scrMg} value={mg.toFixed(2)} hint="mg/dL" />
            <Stat label={t.scrUmol} value={Math.round(mg * UMOL_PER_MGDL)} hint="µmol/L" />
            <Stat label={t.stage} value={stage} hint={t[stage]} />
          </Stats>
          <Table head={[t.stage, "eGFR", t.meaning]} hl={STAGES.indexOf(stage)} rows={STAGES.map((s) => [s, RANGE[s], t[s]])} />
          <FormulaNote
            title={t.formulaTitle}
            lines={[
              "eGFR = 142 x min(Scr/κ, 1)^α x max(Scr/κ, 1)^-1.200 x 0.9938^age x 1.012 [female]",
              `κ = ${k}, α = ${alpha}, Scr = ${mg.toFixed(3)} mg/dL, age = ${a}`,
              `= 142 x ${(Math.min(mg / k, 1) ** alpha).toFixed(4)} x ${(Math.max(mg / k, 1) ** -1.2).toFixed(4)} x ${(0.9938 ** a).toFixed(4)}${female ? " x 1.012" : ""} = ${e.toFixed(1)}`,
            ]}
          />
        </>
      )}
      <p className="text-sm text-text-tertiary">{t.disclaimer}</p>
    </div>
  );
}
