"use client";
import { useState } from "react";
import { Plot, sample } from "./eng-plot";
import { Check, Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, parseNum } from "./_eng-systems/num";
import { type PkParams, type PkRoute, pkMulti, pkSingle, pkSteady } from "./_eng-systems/sci";
import { Headline, Note, Qty, Working, statFit } from "./_eng-systems/ui";

const n = parseNum;
const LN2 = Math.LN2;

export default function Pharmacokinetics({ t, c }: ToolProps) {
  const [route, setRoute] = useState<PkRoute>("oral");
  const [dose, setDose] = useState("500");
  const [v, setV] = useState("40");
  const [elim, setElim] = useState<"half" | "cl">("half");
  const [half, setHalf] = useState("4");
  const [cl, setCl] = useState("6.93");
  const [ka, setKa] = useState("1.2");
  const [f, setF] = useState("0.8");
  const [tinf, setTinf] = useState("1");
  const [tau, setTau] = useState("8");
  const [nd, setNd] = useState("10");
  const [mec, setMec] = useState("4");
  const [mtc, setMtc] = useState("14");
  const [logY, setLogY] = useState(false);

  const V = n(v);
  const k = elim === "half" ? LN2 / n(half) : n(cl) / V;
  const p: PkParams = { route, dose: n(dose), v: V, k, ka: n(ka), f: route === "oral" ? n(f) : 1, tinf: n(tinf), tau: n(tau), n: Math.round(n(nd)) };
  const ok =
    p.dose > 0 && V > 0 && k > 0 && Number.isFinite(k) && p.tau > 0 && p.n >= 1 && p.n <= 200 && (route !== "oral" || (p.ka > 0 && p.f > 0 && p.f <= 1)) && (route !== "infusion" || (p.tinf > 0 && p.tinf <= p.tau));

  const res = (() => {
    if (!ok) return null;
    const CL = k * V;
    const th = LN2 / k;
    const tEnd = p.tau * p.n + Math.max(3 * th, p.tau);
    const curve = sample((x) => pkMulti(p, x), 0, tEnd, Math.min(4000, 400 + p.n * 60));
    const single = sample((x) => pkSingle(p, x), 0, tEnd, 600);
    const ss = pkSteady(p);
    let cmax1 = 0,
      tmax1 = 0;
    for (const [x, y] of single)
      if (y > cmax1) {
        cmax1 = y;
        tmax1 = x;
      }
    if (route === "oral" && Math.abs(p.ka - k) > 1e-9) {
      tmax1 = Math.log(p.ka / k) / (p.ka - k);
      cmax1 = pkSingle(p, tmax1);
    }
    const auc = (p.f * p.dose) / CL;
    const peakAll = Math.max(...curve.map((q) => q[1]));
    return { CL, th, curve, single, ss, cmax1, tmax1, auc, peakAll, tEnd };
  })();

  const MEC = n(mec),
    MTC = n(mtc);

  return (
    <div className="space-y-4">
      <Controls className="items-end">
        <Segmented
          value={route}
          onChange={setRoute}
          label={t.route}
          options={[
            { value: "oral", label: t.oral },
            { value: "iv", label: t.iv },
            { value: "infusion", label: t.infusion },
          ]}
        />
        <Segmented value={elim} onChange={setElim} label={t.elimBy} options={[{ value: "half", label: t.halfLife }, { value: "cl", label: t.clearance }]} />
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Qty label={t.dose} value={dose} onChange={setDose} suffix="mg" />
        <Qty label={t.vd} value={v} onChange={setV} suffix="L" />
        {elim === "half" ? <Qty label={t.halfLife} value={half} onChange={setHalf} suffix="h" /> : <Qty label={t.clearance} value={cl} onChange={setCl} suffix="L/h" />}
        {route === "oral" && <Qty label="ka" value={ka} onChange={setKa} suffix="1/h" hint={t.kaHint} />}
        {route === "oral" && <Qty label={t.f} value={f} onChange={setF} hint={t.fHint} />}
        {route === "infusion" && <Qty label={t.tinf} value={tinf} onChange={setTinf} suffix="h" />}
        <Qty label={t.tau} value={tau} onChange={setTau} suffix="h" />
        <Qty label={t.nd} value={nd} onChange={setNd} />
        <Qty label={t.mec} value={mec} onChange={setMec} suffix="mg/L" hint={t.optional} />
        <Qty label={t.mtc} value={mtc} onChange={setMtc} suffix="mg/L" hint={t.optional} />
      </Controls>
      {res ? (
        <>
          <Headline label={t.cavg} value={`${fmtNum(res.ss.cavg)} mg/L`} sub={fmt(t.ssRange, { lo: fmtNum(res.ss.cmin), hi: fmtNum(res.ss.cmax) })} copy={String(res.ss.cavg)} c={c} />
          <Stats className={statFit}>
            <Stat label="k" value={`${fmtNum(k, 4)} 1/h`} hint={fmt(t.halfIs, { h: fmtNum(res.th) })} />
            <Stat label="CL" value={`${fmtNum(res.CL)} L/h`} />
            <Stat label={t.cmax1} value={`${fmtNum(res.cmax1)} mg/L`} hint={fmt(t.atH, { h: fmtNum(res.tmax1) })} />
            <Stat label={t.auc} value={`${fmtNum(res.auc)} mg·h/L`} hint={t.aucHint} />
            <Stat label={t.accum} value={fmtNum(res.ss.R)} hint="R = 1 / (1 - e^(-kτ))" />
            <Stat label={t.tss} value={`${fmtNum(3.32 * res.th)} h`} hint={t.tssHint} />
          </Stats>
          {Number.isFinite(MTC) && res.ss.cmax > MTC && <Note tone="warn">{t.aboveMtc}</Note>}
          {Number.isFinite(MEC) && res.ss.cmin < MEC && <Note tone="warn">{t.belowMec}</Note>}
          <div className="panel space-y-2">
            <div className="flex justify-end">
              <Check label={t.logY} v={logY} set={setLogY} />
            </div>
            <Plot
              series={[
                { points: res.curve, label: fmt(t.multi, { n: p.n }) },
                { points: res.single, label: t.single, color: "#64748b", dashed: true },
              ]}
              yLog={logY}
              yDomain={logY ? [Math.max(1e-3, res.peakAll / 1e3), res.peakAll * 1.5] : [0, Math.max(res.peakAll, Number.isFinite(MTC) ? MTC : 0) * 1.12]}
              xLabel={t.timeH}
              yLabel={t.conc}
              hLines={[...(Number.isFinite(MEC) && MEC > 0 ? [{ value: MEC, label: "MEC", color: "#f59e0b" }] : []), ...(Number.isFinite(MTC) && MTC > 0 ? [{ value: MTC, label: "MTC", color: "#ef4444" }] : [])]}
              height={320}
              exportName={`pk-${route}`}
              ariaLabel={t.curve}
            />
          </div>
          <Working
            title={t.working}
            lines={[
              elim === "half" ? `k = ln 2 / t½ = ${fmtNum(k, 4)} 1/h,  CL = k V = ${fmtNum(res.CL)} L/h` : `k = CL / V = ${fmtNum(k, 4)} 1/h,  t½ = ln 2 / k = ${fmtNum(res.th)} h`,
              route === "iv" && `C(t) = (D / V) e^(-k t),  C0 = ${fmtNum(p.dose / V)} mg/L`,
              route === "oral" && `C(t) = F D ka / (V (ka - k)) (e^(-k t) - e^(-ka t))`,
              route === "oral" && `tmax = ln(ka / k) / (ka - k) = ${fmtNum(res.tmax1)} h`,
              route === "infusion" && `C(t ≤ T) = (R0 / CL)(1 - e^(-k t)),  R0 = D / T = ${fmtNum(p.dose / p.tinf)} mg/h`,
              `${t.multiLine}: C(t) = Σ C1(t - i τ)`,
              `Css,avg = F D / (CL τ) = ${fmtNum(res.ss.cavg)} mg/L`,
              `Css,max = ${fmtNum(res.ss.cmax)} mg/L,  Css,min = ${fmtNum(res.ss.cmin)} mg/L,  ${t.fluct} = ${fmtNum(((res.ss.cmax - res.ss.cmin) / res.ss.cavg) * 100)} %`,
              `AUC0-∞ (${t.oneDose}) = F D / CL = ${fmtNum(res.auc)} mg·h/L`,
            ]}
          />
          <Note tone="warn">{t.disclaimer}</Note>
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note tone="warn">{t.enter}</Note>
      )}
    </div>
  );
}
