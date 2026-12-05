"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Diagram } from "./eng-plot";
import { Controls, ErrorText, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import * as F from "./_eng-thermofluids/fluids";
import { fmtEng, QtyField, showQ, SysToggle, useQty, Working } from "./_eng-thermofluids/ui";
import type { Sys } from "./_eng-thermofluids/units";

type Geo = "pipe" | "duct" | "annulus" | "plate" | "sphere";

export default function ReynoldsNumber({ t }: ToolProps) {
  const [sys, setSys] = useState<Sys>("si");
  const [geo, setGeo] = useState<Geo>("pipe");
  const [fluid, setFluid] = useState<F.FluidId>("water");
  const temp = useQty("T", 293.15, sys);
  const rhoC = useQty("rho", 1000, sys);
  const muC = useQty("mu", 1e-3, sys, ["mPa·s", "cP"]);
  const [by, setBy] = useState<"V" | "Q">("V");
  const V = useQty("V", 1.5, sys);
  const Q = useQty("Q", 0.003, sys, ["L/s", "gpm"]);
  const D = useQty("L", 0.05, sys, ["mm", "in"]);
  const a = useQty("L", 0.3, sys, ["mm", "in"]);
  const b = useQty("L", 0.2, sys, ["mm", "in"]);
  const Do = useQty("L", 0.1, sys, ["mm", "in"]);
  const Di = useQty("L", 0.06, sys, ["mm", "in"]);
  const Lp = useQty("L", 1, sys);
  const Ds = useQty("L", 0.01, sys, ["mm", "in"]);

  const props = fluid === "custom" ? { rho: rhoC.si, mu: muC.si } : F.fluidProps(fluid, temp.si)!;
  const internal = geo === "pipe" || geo === "duct" || geo === "annulus";

  const r = useMemo(() => {
    const { rho, mu } = props;
    let Lc: number, A = NaN, Lname: string;
    if (geo === "pipe") {
      Lc = D.si;
      A = (Math.PI * Lc * Lc) / 4;
      Lname = "D";
    } else if (geo === "duct") {
      A = a.si * b.si;
      Lc = (2 * a.si * b.si) / (a.si + b.si);
      Lname = "Dh";
    } else if (geo === "annulus") {
      A = (Math.PI * (Do.si ** 2 - Di.si ** 2)) / 4;
      Lc = Do.si - Di.si;
      Lname = "Dh";
    } else if (geo === "plate") {
      Lc = Lp.si;
      Lname = "x";
    } else {
      Lc = Ds.si;
      Lname = "D";
    }
    const vel = internal && by === "Q" ? Q.si / A : V.si;
    if (![rho, mu, Lc, vel].every(Number.isFinite) || rho <= 0 || mu <= 0 || !(Lc > 0) || !(vel > 0)) return { err: t.errInput };
    const nu = mu / rho;
    const Re = (vel * Lc) / nu;
    const crit = internal ? 2300 : geo === "plate" ? 5e5 : 2e5;
    let reg: string;
    if (internal) reg = Re < 2300 ? "laminar" : Re < 4000 ? "transitional" : "turbulent";
    else if (geo === "plate") reg = Re < 5e5 ? "laminarBL" : "turbulentBL";
    else reg = Re < 1 ? "stokes" : Re < 1000 ? "intermediate" : Re < 2e5 ? "newton" : Re < 5e5 ? "crisis" : "supercritical";
    const extra: { label: string; value: string }[] = [];
    if (geo === "plate") {
      const lam = Re < 5e5;
      const delta = lam ? (4.91 * Lc) / Math.sqrt(Re) : (0.37 * Lc) / Re ** 0.2;
      const Cf = lam ? 1.328 / Math.sqrt(Re) : 0.074 / Re ** 0.2;
      extra.push({ label: t.blThickness, value: showQ("Lsmall", delta, sys, ["mm", "in"]) }, { label: t.cf, value: fmtEng(Cf) });
      extra.push({ label: t.xTransition, value: showQ("L", (5e5 * nu) / vel, sys) });
    }
    if (geo === "sphere") {
      const Cd = (24 / Re) * (1 + 0.15 * Re ** 0.687) + 0.42 / (1 + 42500 * Re ** -1.16);
      const Fd = 0.5 * rho * vel * vel * Cd * (Math.PI * Lc * Lc) / 4;
      extra.push({ label: t.cd, value: fmtEng(Cd) }, { label: t.drag, value: showQ("force", Fd, sys, ["N", "lbf"]) });
    }
    return { rho, mu, nu, Re, Lc, vel, A, reg, crit, vCrit: (crit * nu) / Lc, Lname, extra };
  }, [props.rho, props.mu, geo, D.si, a.si, b.si, Do.si, Di.si, Lp.si, Ds.si, V.si, Q.si, by, internal, sys, t]);

  const ok = r && !("err" in r) ? r : null;
  const fluidOpts = F.FLUID_IDS.map((id) => ({ value: id, label: t["fluid_" + id] }));

  // Regime bar: log10(Re) from -1 to 8.
  const W = 640, x0 = 20, x1 = 620;
  const lx = (Re: number) => x0 + ((Math.log10(Math.min(Math.max(Re, 0.1), 1e8)) + 1) / 9) * (x1 - x0);
  const zones: { from: number; to: number; label: string; color: string }[] = internal
    ? [
        { from: 0.1, to: 2300, label: t.reg_laminar, color: "#0ea5e9" },
        { from: 2300, to: 4000, label: "", color: "#f59e0b" },
        { from: 4000, to: 1e8, label: t.reg_turbulent, color: "#ef4444" },
      ]
    : geo === "plate"
      ? [
          { from: 0.1, to: 5e5, label: t.reg_laminarBL, color: "#0ea5e9" },
          { from: 5e5, to: 1e8, label: t.reg_turbulentBL, color: "#ef4444" },
        ]
      : [
          { from: 0.1, to: 1, label: "", color: "#22c55e" },
          { from: 1, to: 1000, label: t.reg_intermediate, color: "#0ea5e9" },
          { from: 1000, to: 2e5, label: t.reg_newton, color: "#a855f7" },
          { from: 2e5, to: 1e8, label: "", color: "#ef4444" },
        ];

  return (
    <div className="space-y-4">
      <Controls>
        <SysToggle sys={sys} set={setSys} t={t} />
        <Segmented
          value={geo}
          onChange={setGeo}
          label={t.geometry}
          showLabel
          options={(["pipe", "duct", "annulus", "plate", "sphere"] as Geo[]).map((g) => ({ value: g, label: t["geo_" + g] }))}
        />
      </Controls>
      <Controls>
        <Select label={t.fluid} value={fluid} onChange={(v) => setFluid(v as F.FluidId)} options={fluidOpts} containerClassName="w-full sm:w-64" />
        {(fluid === "water" || fluid === "air") && <QtyField q={temp} label={t.temperature} />}
        {fluid === "custom" && (
          <>
            <QtyField q={rhoC} label={t.density} />
            <QtyField q={muC} label={t.viscosity} />
          </>
        )}
        {fluid !== "custom" && <p className="w-full text-xs text-text-tertiary">{fmt(t.fluidIs, { rho: showQ("rho", props.rho, sys), mu: showQ("mu", props.mu, sys, ["mPa·s", "cP"]) })} {fluid === "water" || fluid === "air" ? t.fluidModel : t.fluidTypical}</p>}
      </Controls>
      <Controls>
        {internal && (
          <Segmented
            value={by}
            onChange={setBy}
            label={t.flowBy}
            showLabel
            options={[
              { value: "V", label: t.velocity },
              { value: "Q", label: t.flowRate },
            ]}
          />
        )}
        {internal && by === "Q" ? <QtyField q={Q} label={t.flowRate} /> : <QtyField q={V} label={geo === "plate" || geo === "sphere" ? t.freeStream : t.velocity} />}
        {geo === "pipe" && <QtyField q={D} label={t.diameter} />}
        {geo === "duct" && (
          <>
            <QtyField q={a} label={t.width} />
            <QtyField q={b} label={t.height} />
          </>
        )}
        {geo === "annulus" && (
          <>
            <QtyField q={Do} label={t.outerD} />
            <QtyField q={Di} label={t.innerD} />
          </>
        )}
        {geo === "plate" && <QtyField q={Lp} label={t.distance} hint={t.distanceHint} />}
        {geo === "sphere" && <QtyField q={Ds} label={t.sphereD} />}
      </Controls>

      {r && "err" in r && <ErrorText msg={r.err} />}
      {ok && (
        <>
          <Stats>
            <Stat label={t.reynolds} value={fmtEng(ok.Re)} hint={t["reg_" + ok.reg]} live />
            <Stat label={t.kinVisc} value={showQ("nu", ok.nu, sys, ["mm²/s", "ft²/s"])} />
            <Stat label={fmt(t.charLength, { n: ok.Lname })} value={showQ("L", ok.Lc, sys, ["mm", "in"])} />
            <Stat label={t.velocity} value={showQ("V", ok.vel, sys)} />
            <Stat label={fmt(t.vCrit, { re: fmtEng(ok.crit) })} value={showQ("V", ok.vCrit, sys)} />
            {ok.extra.map((e) => (
              <Stat key={e.label} label={e.label} value={e.value} />
            ))}
          </Stats>
          <Panel>
            <Diagram width={W} height={86} ariaLabel={t.regimeBar} exportName="reynolds-regime">
              {zones.map((z, i) => (
                <g key={i}>
                  <rect x={lx(z.from)} y={20} width={lx(z.to) - lx(z.from)} height={22} fill={z.color} opacity={0.25} />
                  {z.label && (
                    <text x={(lx(z.from) + lx(z.to)) / 2} y={35} textAnchor="middle" fontSize="11" fill="var(--color-text-primary)">
                      {z.label}
                    </text>
                  )}
                </g>
              ))}
              {[-1, 0, 1, 2, 3, 4, 5, 6, 7, 8].map((e) => (
                <text key={e} x={lx(10 ** e)} y={60} textAnchor="middle" fontSize="10" fill="var(--color-text-tertiary)">
                  {e < 0 ? "0.1" : e < 4 ? String(10 ** e) : `1e${e}`}
                </text>
              ))}
              <line x1={lx(ok.Re)} x2={lx(ok.Re)} y1={10} y2={50} stroke="var(--color-brand-primary)" strokeWidth={3} />
              <text x={lx(ok.Re)} y={80} textAnchor="middle" fontSize="11" fill="var(--color-brand-primary)">
                Re = {fmtEng(ok.Re)}
              </text>
            </Diagram>
          </Panel>
          <Working
            title={t.working}
            lines={[
              ...(geo === "duct" ? [{ eq: `Dh = 4A/P = 2ab/(a + b) = ${fmtEng(ok.Lc)} m` }] : geo === "annulus" ? [{ eq: `Dh = Do - Di = ${fmtEng(ok.Lc)} m` }] : []),
              ...(internal && by === "Q" ? [{ eq: `V = Q/A = ${fmtEng(Q.si)}/${fmtEng(ok.A)} = ${fmtEng(ok.vel)} m/s` }] : []),
              { eq: `ν = μ/ρ = ${fmtEng(ok.mu)}/${fmtEng(ok.rho)} = ${fmtEng(ok.nu)} m²/s` },
              { eq: `Re = V·${ok.Lname}/ν = ${fmtEng(ok.vel)}·${fmtEng(ok.Lc)}/${fmtEng(ok.nu)} = ${fmtEng(ok.Re)}` },
              ...(geo === "sphere" ? [{ eq: `Cd = 24/Re·(1 + 0.15Re^0.687) + 0.42/(1 + 42500Re^-1.16)` }] : []),
              ...(geo === "plate" ? [{ eq: ok.Re < 5e5 ? "δ = 4.91x/√Re,  Cf = 1.328/√Re  (Blasius)" : "δ = 0.37x/Re^0.2,  Cf = 0.074/Re^0.2" }] : []),
            ]}
          />
        </>
      )}
    </div>
  );
}
