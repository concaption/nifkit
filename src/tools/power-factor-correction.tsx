"use client";
import { useState } from "react";
import { Plot } from "./eng-plot";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, fmtSI } from "./_eng-electrical/num";
import { pfcCap, pfcKvar } from "./_eng-electrical/circuits";
import { Headline, Note, Qty, U, Working, qv, statFit } from "./_eng-electrical/ui";

type Sys = "1ph" | "3ph-delta" | "3ph-star";

export default function PowerFactorCorrection({ t, c }: ToolProps) {
  const [sys, setSys] = useState<Sys>("3ph-delta");
  const [p, setP] = useState("100");
  const [pu, setPu] = useState("kW");
  const [pf1, setPf1] = useState("0.7");
  const [pf2, setPf2] = useState("0.95");
  const [v, setV] = useState("400");
  const [f, setF] = useState("50");

  const P = qv(p, U.kw, pu) * 1e3;
  const a = Number(pf1),
    b = Number(pf2);
  const V = qv(v, U.volt, "1"),
    F = qv(f, U.hz, "1");
  const ok = P > 0 && a > 0 && a <= 1 && b > 0 && b <= 1 && V > 0 && F > 0;
  const Qc = ok ? pfcKvar(P, a, b) : NaN;
  const Cap = ok ? pfcCap(Qc, V, F, sys) : NaN;
  const three = sys !== "1ph";
  const S1 = P / a,
    S2 = P / b;
  const Q1 = P * Math.tan(Math.acos(a)),
    Q2 = P * Math.tan(Math.acos(b));
  const iOf = (s: number) => (three ? s / (Math.sqrt(3) * V) : s / V);
  const capV = sys === "3ph-star" ? V / Math.sqrt(3) : V;
  const capI = three ? Qc / 3 / capV : Qc / V;
  const sysName: Record<Sys, string> = { "1ph": t.single, "3ph-delta": t.delta, "3ph-star": t.star };
  const k = 1e-3;

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={sys}
          onChange={setSys}
          label={t.system}
          options={(["1ph", "3ph-delta", "3ph-star"] as Sys[]).map((s) => ({ value: s, label: sysName[s] }))}
        />
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Qty label={t.load} value={p} onChange={setP} units={U.kw} unit={pu} onUnit={setPu} hint={t.loadHint} />
        <Qty label={t.pf1} value={pf1} onChange={setPf1} invalid={!(a > 0 && a <= 1)} />
        <Qty label={t.pf2} value={pf2} onChange={setPf2} invalid={!(b > 0 && b <= 1)} />
        <Qty label={three ? t.vl : t.v} value={v} onChange={setV} suffix="V" />
        <Qty label={t.freq} value={f} onChange={setF} suffix="Hz" />
      </Controls>
      {!ok ? (
        <Note tone="warn">{t.enter}</Note>
      ) : Qc <= 0 ? (
        <Note tone="warn">{t.already}</Note>
      ) : (
        <>
          <Headline label={t.qc} value={fmtSI(Qc, "var")} sub={fmt(three ? t.capEach : t.capOne, { c: fmtSI(Cap, "F") })} copy={String(Qc / 1e3)} c={c} />
          <Stats className={statFit}>
            <Stat label={three ? t.capPerPhase : t.capacitance} value={fmtSI(Cap, "F")} hint={three ? fmt(t.atV, { v: fmtSI(capV, "V") }) : undefined} />
            <Stat label={t.capCurrent} value={fmtSI(capI, "A")} hint={three ? t.perUnit : undefined} />
            <Stat label={t.sBefore} value={fmtSI(S1, "VA")} />
            <Stat label={t.sAfter} value={fmtSI(S2, "VA")} hint={fmt(t.less, { p: (((S1 - S2) / S1) * 100).toFixed(1) })} />
            <Stat label={t.iBefore} value={fmtSI(iOf(S1), "A")} />
            <Stat label={t.iAfter} value={fmtSI(iOf(S2), "A")} hint={fmt(t.lossCut, { p: ((1 - (S2 / S1) ** 2) * 100).toFixed(1) })} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel">
              <Plot
                series={[
                  { points: [[0, 0], [P * k, 0]], label: "P", color: "var(--color-text-secondary)" },
                  { points: [[0, 0], [P * k, Q1 * k]], label: t.before, color: "#ef4444" },
                  { points: [[0, 0], [P * k, Q2 * k]], label: t.after, color: "#22c55e" },
                  { points: [[P * k, Q2 * k], [P * k, Q1 * k]], label: "Qc", color: "#0ea5e9", width: 4 },
                ]}
                xLabel={t.kw}
                yLabel={t.kvar}
                equalAspect
                height={300}
                exportName="power-factor-correction"
                ariaLabel={t.triangles}
              />
            </div>
            <Working
              title={t.working}
              lines={[
                `φ1 = acos(${a}) = ${((Math.acos(a) * 180) / Math.PI).toFixed(2)}°,  φ2 = acos(${b}) = ${((Math.acos(b) * 180) / Math.PI).toFixed(2)}°`,
                `Qc = P (tan φ1 - tan φ2) = ${fmtNum(P / 1e3)} × (${fmtNum(Math.tan(Math.acos(a)))} - ${fmtNum(Math.tan(Math.acos(b)))}) = ${fmtNum(Qc / 1e3)} kvar`,
                sys === "1ph" && `C = Qc / (2π f V²) = ${fmtSI(Cap, "F")}`,
                sys === "3ph-delta" && `C (each, delta) = Qc / (3 × 2π f VL²) = ${fmtSI(Cap, "F")}`,
                sys === "3ph-star" && `C (each, star) = Qc / (2π f VL²) = ${fmtSI(Cap, "F")}`,
              ]}
            />
          </div>
          <Note>{t.note}</Note>
        </>
      )}
    </div>
  );
}
