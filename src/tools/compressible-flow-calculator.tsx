"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Plot, type Series } from "./eng-plot";
import { Check, Controls, ErrorText, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import * as G from "./_eng-thermofluids/gasdyn";
import { fmtEng, NumField, QtyField, showQ, SysToggle, useNum, useQty, Working } from "./_eng-thermofluids/ui";
import type { Sys } from "./_eng-thermofluids/units";

type Mode = "isen" | "normal" | "oblique";
const D = 180 / Math.PI;
const GASES = [
  { id: "air", g: 1.4 },
  { id: "helium", g: 5 / 3 },
  { id: "co2", g: 1.289 },
  { id: "steam", g: 1.33 },
  { id: "methane", g: 1.299 },
  { id: "combustion", g: 1.33 },
  { id: "custom", g: NaN },
];

export default function CompressibleFlow({ t }: ToolProps) {
  const [sys, setSys] = useState<Sys>("si");
  const [mode, setMode] = useState<Mode>("isen");
  const [gas, setGas] = useState("air");
  const gC = useNum(1.4);
  const g = gas === "custom" ? gC.v : GASES.find((x) => x.id === gas)!.g;
  const [from, setFrom] = useState<G.IsenFrom>("M");
  const val = useNum(2);
  const M1 = useNum(2);
  const theta = useNum(10);
  const [strong, setStrong] = useState(false);
  const [useStag, setUseStag] = useState(true);
  const T0 = useQty("T", 288.15, sys, ["K", "°R"]);
  const p0 = useQty("P", 101325, sys);
  const Rgas = useNum(287.05);

  const gOk = g > 1 && g < 3;
  const isen = useMemo<{ err: string } | { r: ReturnType<typeof G.isentropic> } | null>(() => {
    if (mode !== "isen" || !gOk) return null;
    const v = from === "mu" || from === "nu" ? val.v / D : val.v;
    const M = G.machFrom(from, v, g);
    if (!(M > 0) || !Number.isFinite(M)) return { err: t.errInverse };
    return { r: G.isentropic(M, g) };
  }, [mode, from, val.v, g, gOk, t]);
  const ns = useMemo(() => (mode === "normal" && gOk && M1.v > 1 ? G.normalShock(M1.v, g) : null), [mode, M1.v, g, gOk]);
  const os = useMemo(() => (mode === "oblique" && gOk && M1.v > 1 && theta.v >= 0 ? G.obliqueShock(M1.v, theta.v / D, g, strong) : null), [mode, M1.v, theta.v, g, gOk, strong]);

  const fromOpts = (["M", "T0T", "p0p", "r0r", "AAsub", "AAsup", "mu", "nu"] as G.IsenFrom[]).map((k) => ({ value: k, label: t["from_" + k] }));

  // Stagnation-based static values for isentropic mode.
  const statics = (M: number) => {
    const r = G.isentropic(M, g);
    const T = T0.si / r.T0T, p = p0.si / r.p0p, rho = p / (Rgas.v * T), a = Math.sqrt(g * Rgas.v * T);
    return { T, p, rho, a, V: M * a };
  };

  const isenPlot = useMemo<Series[]>(() => {
    if (!gOk) return [];
    const Ms: number[] = [];
    for (let i = 0; i <= 200; i++) Ms.push(0.05 + (4.95 * i) / 200);
    const r = Ms.map((M) => G.isentropic(M, g));
    return [
      { points: Ms.map((M, i) => [M, 1 / r[i].p0p] as [number, number]), label: "p/p0" },
      { points: Ms.map((M, i) => [M, 1 / r[i].T0T] as [number, number]), label: "T/T0" },
      { points: Ms.map((M, i) => [M, 1 / r[i].r0r] as [number, number]), label: "ρ/ρ0" },
      { points: Ms.map((M, i) => [M, 1 / r[i].AA] as [number, number]), label: "A*/A" },
    ];
  }, [g, gOk]);

  const tbmPlot = useMemo<Series[]>(() => {
    if (!gOk) return [];
    const out: Series[] = [];
    for (const M of [1.2, 1.5, 2, 2.5, 3, 4, 6, 10]) {
      const mu = Math.asin(1 / M);
      const pts: [number, number][] = [];
      for (let i = 0; i <= 120; i++) {
        const b = mu + ((Math.PI / 2 - mu) * i) / 120;
        pts.push([thetaDeg(G.thetaFromBeta(M, b, g)), b * D]);
      }
      out.push({ points: pts, color: "#64748b", width: 0.8 });
    }
    const pts: [number, number][] = [];
    for (let i = 0; i <= 80; i++) {
      const M = 1.02 * (50 / 1.02) ** (i / 80);
      const tm = G.thetaMax(M, g);
      pts.push([tm.theta * D, tm.beta * D]);
    }
    out.push({ points: pts, color: "#ef4444", dashed: true, width: 1.2, label: t.thetaMaxLine });
    return out;
  }, [g, gOk, t]);

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={mode}
          onChange={setMode}
          label={t.mode}
          showLabel
          options={[
            { value: "isen", label: t.isentropic },
            { value: "normal", label: t.normal },
            { value: "oblique", label: t.oblique },
          ]}
        />
        <Select label={t.gas} value={gas} onChange={setGas} options={GASES.map((x) => ({ value: x.id, label: x.id === "custom" ? t.gas_custom : `${t["gas_" + x.id]} (γ = ${fmtEng(x.g, 4)})` }))} containerClassName="w-full sm:w-64" />
        {gas === "custom" && <NumField n={gC} label="γ" />}
      </Controls>
      {!gOk && <ErrorText msg={t.errGamma} />}

      {mode === "isen" && (
        <Controls>
          <Select label={t.input} value={from} onChange={(v) => setFrom(v as G.IsenFrom)} options={fromOpts} containerClassName="w-full sm:w-64" searchable={false} />
          <NumField n={val} label={t["from_" + from]} suffix={from === "mu" || from === "nu" ? "°" : undefined} />
          <Check label={t.useStag} v={useStag} set={setUseStag} />
          {useStag && (
            <>
              <SysToggle sys={sys} set={setSys} t={t} />
              <QtyField q={T0} label={t.T0} />
              <QtyField q={p0} label={t.p0} />
              <NumField n={Rgas} label={t.R} suffix="J/(kg·K)" />
            </>
          )}
        </Controls>
      )}
      {mode !== "isen" && (
        <Controls>
          <NumField n={M1} label={t.M1} />
          {mode === "oblique" && (
            <>
              <NumField n={theta} label={t.theta} suffix="°" />
              <Check label={t.strong} v={strong} set={setStrong} />
            </>
          )}
        </Controls>
      )}
      {mode !== "isen" && !(M1.v > 1) && <ErrorText msg={t.errM1} />}

      {mode === "isen" && isen && "err" in isen && <ErrorText msg={isen.err} />}
      {mode === "isen" && isen && "r" in isen && (
        <>
          <Stats>
            <Stat label={t.mach} value={fmtEng(isen.r.M, 5)} hint={isen.r.M < 1 ? t.subsonic : isen.r.M > 1 ? t.supersonic : t.sonic} live />
            <Stat label="T/T0" value={fmtEng(1 / isen.r.T0T, 5)} />
            <Stat label="p/p0" value={fmtEng(1 / isen.r.p0p, 5)} />
            <Stat label="ρ/ρ0" value={fmtEng(1 / isen.r.r0r, 5)} />
            <Stat label="A/A*" value={fmtEng(isen.r.AA, 5)} />
            <Stat label="T/T*" value={fmtEng(isen.r.TTs, 5)} />
            <Stat label="p/p*" value={fmtEng(isen.r.ppStar, 5)} />
            <Stat label={t.machAngle} value={Number.isFinite(isen.r.mu) ? `${fmtEng(isen.r.mu * D, 5)}°` : "-"} />
            <Stat label={t.pmAngle} value={Number.isFinite(isen.r.nu) ? `${fmtEng(isen.r.nu * D, 5)}°` : "-"} />
            {useStag &&
              (() => {
                const s = statics(isen.r.M);
                return (
                  <>
                    <Stat label={t.Tstatic} value={showQ("T", s.T, sys, ["K", "°R"])} />
                    <Stat label={t.pstatic} value={showQ("P", s.p, sys)} />
                    <Stat label={t.rhoStatic} value={showQ("rho", s.rho, sys)} />
                    <Stat label={t.velocity} value={showQ("V", s.V, sys)} hint={fmt(t.aIs, { a: showQ("V", s.a, sys) })} />
                  </>
                );
              })()}
          </Stats>
          <Panel>
            <Plot series={isenPlot} markers={[{ x: Math.min(isen.r.M, 5), y: 1 / isen.r.p0p, label: `M = ${fmtEng(isen.r.M, 3)}` }]} vLines={[{ value: 1, label: "M = 1" }]} xLabel={t.mach} yLabel={t.ratio} xDomain={[0, 5]} yDomain={[0, 1.02]} exportName="isentropic-ratios" height={320} />
          </Panel>
          <Working
            title={t.working}
            lines={[
              { eq: `T0/T = 1 + (γ-1)/2·M² = 1 + ${fmtEng((g - 1) / 2)}·${fmtEng(isen.r.M)}² = ${fmtEng(isen.r.T0T, 6)}` },
              { eq: `p0/p = (T0/T)^(γ/(γ-1)) = ${fmtEng(isen.r.p0p, 6)}` },
              { eq: `ρ0/ρ = (T0/T)^(1/(γ-1)) = ${fmtEng(isen.r.r0r, 6)}` },
              { eq: `A/A* = (1/M)·[(2/(γ+1))·(1 + (γ-1)/2·M²)]^((γ+1)/(2(γ-1))) = ${fmtEng(isen.r.AA, 6)}` },
              ...(isen.r.M >= 1 ? [{ eq: `ν = √((γ+1)/(γ-1))·atan√((γ-1)(M²-1)/(γ+1)) - atan√(M²-1) = ${fmtEng(isen.r.nu * D, 5)}°` }] : []),
            ]}
          />
        </>
      )}

      {mode === "normal" && ns && (
        <>
          <Stats>
            <Stat label={t.M2} value={fmtEng(ns.M2, 5)} live />
            <Stat label="p2/p1" value={fmtEng(ns.p21, 5)} />
            <Stat label="ρ2/ρ1" value={fmtEng(ns.r21, 5)} />
            <Stat label="T2/T1" value={fmtEng(ns.T21, 5)} />
            <Stat label="p02/p01" value={fmtEng(ns.p0201, 5)} />
            <Stat label="p02/p1" value={fmtEng(ns.p02p1, 5)} hint={t.pitot} />
            <Stat label="Δs/R" value={fmtEng(ns.ds, 5)} />
          </Stats>
          <Working
            title={t.working}
            lines={[
              { eq: `M2² = (1 + (γ-1)/2·M1²)/(γ·M1² - (γ-1)/2) → M2 = ${fmtEng(ns.M2, 6)}` },
              { eq: `p2/p1 = 1 + 2γ/(γ+1)·(M1² - 1) = ${fmtEng(ns.p21, 6)}` },
              { eq: `ρ2/ρ1 = (γ+1)M1²/((γ-1)M1² + 2) = ${fmtEng(ns.r21, 6)}` },
              { eq: `T2/T1 = (p2/p1)/(ρ2/ρ1) = ${fmtEng(ns.T21, 6)}` },
              { eq: `p02/p01 = (ρ2/ρ1)^(γ/(γ-1))·(p1/p2)^(1/(γ-1)) = ${fmtEng(ns.p0201, 6)}` },
            ]}
          />
        </>
      )}

      {mode === "oblique" && os && os.detached && <ErrorText msg={fmt(t.detached, { tmax: fmtEng(os.tm.theta * D, 4) })} />}
      {mode === "oblique" && os && !os.detached && (
        <>
          <Stats>
            <Stat label={t.beta} value={`${fmtEng(os.beta * D, 5)}°`} hint={strong ? t.strongShock : t.weakShock} live />
            <Stat label={t.M2} value={fmtEng(os.M2, 5)} />
            <Stat label="Mn1" value={fmtEng(os.Mn1, 5)} />
            <Stat label="Mn2" value={fmtEng(os.Mn2, 5)} />
            <Stat label="p2/p1" value={fmtEng(os.p21, 5)} />
            <Stat label="ρ2/ρ1" value={fmtEng(os.r21, 5)} />
            <Stat label="T2/T1" value={fmtEng(os.T21, 5)} />
            <Stat label="p02/p01" value={fmtEng(os.p0201, 5)} />
            <Stat label={t.thetaMax} value={`${fmtEng(os.tm.theta * D, 4)}°`} hint={fmt(t.atBeta, { b: fmtEng(os.tm.beta * D, 4) })} />
          </Stats>
        </>
      )}
      {mode === "oblique" && gOk && (
        <Panel>
          <h2 className="mb-2 text-sm font-semibold text-text-primary">{t.tbm}</h2>
          <Plot
            series={tbmPlot}
            markers={os && !os.detached ? [{ x: theta.v, y: os.beta * D, label: `β = ${fmtEng(os.beta * D, 3)}°` }] : []}
            xLabel={`θ (°)`}
            yLabel={`β (°)`}
            xDomain={[0, 50]}
            yDomain={[0, 90]}
            exportName="theta-beta-mach"
            height={340}
            overlay={(s) => (
              <g>
                {[1.2, 1.5, 2, 2.5, 3, 4, 6, 10].map((M) => {
                  const tm = G.thetaMax(M, g);
                  return (
                    <text key={M} x={s.x(tm.theta * D) + 3} y={s.y(tm.beta * D) - 3} fontSize="9" fill="var(--color-text-tertiary)">
                      M {M}
                    </text>
                  );
                })}
              </g>
            )}
          />
        </Panel>
      )}
      {mode === "oblique" && os && !os.detached && (
        <Working
          title={t.working}
          lines={[
            { eq: `tanθ = 2cotβ·(M1²sin²β - 1)/(M1²(γ + cos2β) + 2)  →  β = ${fmtEng(os.beta * D, 6)}°` },
            { eq: `Mn1 = M1·sinβ = ${fmtEng(M1.v)}·sin(${fmtEng(os.beta * D, 5)}°) = ${fmtEng(os.Mn1, 6)}` },
            { eq: `Mn2 from the normal shock relations = ${fmtEng(os.Mn2, 6)}` },
            { eq: `M2 = Mn2/sin(β - θ) = ${fmtEng(os.Mn2, 5)}/sin(${fmtEng((os.beta * D) - theta.v, 5)}°) = ${fmtEng(os.M2, 6)}` },
          ]}
        />
      )}
    </div>
  );
}

function thetaDeg(r: number) {
  return r * D;
}
