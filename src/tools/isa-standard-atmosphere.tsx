"use client";
import { useMemo, useState } from "react";
import { Plot } from "./eng-plot";
import { Controls, CopyButton, DownloadButton, ErrorText, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import * as A from "./_eng-thermofluids/atmos";
import { DataTable, fmtEng, QtyField, showQ, SysToggle, useQty, Working } from "./_eng-thermofluids/ui";
import { fromSI, type Sys } from "./_eng-thermofluids/units";

const LAYERS = ["troposphere", "tropopause", "strat1", "strat2", "stratopause", "meso1", "meso2"];

export default function IsaStandardAtmosphere({ t, c }: ToolProps) {
  const [sys, setSys] = useState<Sys>("si");
  const [kind, setKind] = useState<"geometric" | "geopotential">("geometric");
  const alt = useQty("alt", 11000, sys);
  const dT = useQty("dT", 0, sys);
  const [plotVar, setPlotVar] = useState<"T" | "p" | "rho" | "a">("T");
  const step = useQty("alt", 1000, sys);
  const top = useQty("alt", 20000, sys);
  const pIn = useQty("P", 70000, sys, ["kPa", "inHg"]);
  const oat = useQty("T", 288.15, sys);

  const h = kind === "geometric" ? A.geopotential(alt.si) : alt.si;
  const r = useMemo(() => {
    if (!Number.isFinite(h) || !Number.isFinite(dT.si)) return { err: t.errInput };
    try {
      return { a: A.isa(h, dT.si) };
    } catch {
      return { err: t.errRange };
    }
  }, [h, dT.si, t]);
  const s = r && "a" in r ? r.a : null;

  const altU = sys === "si" ? "km" : "kft";
  const toAlt = (m: number) => fromSI("alt", m, altU);
  const profile = useMemo(() => {
    const pts: { z: number; a: A.Atm }[] = [];
    for (let i = 0; i <= 172; i++) {
      const hh = (A.H_MAX * i) / 172;
      pts.push({ z: kind === "geometric" ? A.geometric(hh) : hh, a: A.isa(hh, Number.isFinite(dT.si) ? dT.si : 0) });
    }
    return pts;
  }, [kind, dT.si]);
  const varOf = (a: A.Atm) =>
    plotVar === "T" ? fromSI("T", a.T, sys === "si" ? "K" : "°R") : plotVar === "p" ? fromSI("P", a.p, sys === "si" ? "Pa" : "psf") : plotVar === "rho" ? fromSI("rho", a.rho, sys === "si" ? "kg/m³" : "slug/ft³") : fromSI("V", a.a, sys === "si" ? "m/s" : "ft/s");
  const varUnit = plotVar === "T" ? (sys === "si" ? "K" : "°R") : plotVar === "p" ? (sys === "si" ? "Pa" : "psf") : plotVar === "rho" ? (sys === "si" ? "kg/m³" : "slug/ft³") : sys === "si" ? "m/s" : "ft/s";

  const table = useMemo(() => {
    const st = step.si, tp = top.si;
    if (!(st > 0) || !(tp > 0) || tp / st > 1000) return null;
    const rows: A.Atm[] = [];
    for (let z = 0; z <= tp + 1e-6; z += st) {
      const hh = kind === "geometric" ? A.geopotential(z) : z;
      if (hh > A.H_MAX) break;
      rows.push(A.isa(hh, dT.si || 0));
    }
    return rows;
  }, [step.si, top.si, kind, dT.si]);
  const Uz = sys === "si" ? "m" : "ft";
  const units = { T: sys === "si" ? "K" : "°R", p: sys === "si" ? "Pa" : "psf", rho: sys === "si" ? "kg/m³" : "slug/ft³", a: sys === "si" ? "m/s" : "ft/s", mu: sys === "si" ? "Pa·s" : "lbf·s/ft²" };
  const csv = table
    ? [
        [`${kind === "geometric" ? "z" : "h"} (${Uz})`, `T (${units.T})`, `p (${units.p})`, `rho (${units.rho})`, `a (${units.a})`, `mu (${units.mu})`, "theta", "delta", "sigma"].join(","),
        ...table.map((a) =>
          [fmtEng(fromSI("alt", kind === "geometric" ? a.z : a.h, Uz), 6), fmtEng(fromSI("T", a.T, units.T), 6), fmtEng(fromSI("P", a.p, units.p), 6), fmtEng(fromSI("rho", a.rho, units.rho), 6), fmtEng(fromSI("V", a.a, units.a), 6), fmtEng(fromSI("mu", a.mu, units.mu), 5), fmtEng(a.theta, 6), fmtEng(a.delta, 6), fmtEng(a.sigma, 6)].join(","),
        ),
      ].join("\n")
    : "";

  // Pressure and density altitude
  const pa = A.pressureAltitude(pIn.si);
  const rhoAct = pIn.si / (A.R_AIR * oat.si);
  const da = A.densityAltitude(rhoAct);

  return (
    <div className="space-y-4">
      <Controls>
        <SysToggle sys={sys} set={setSys} t={t} />
        <Segmented
          value={kind}
          onChange={setKind}
          label={t.altKind}
          showLabel
          options={[
            { value: "geometric", label: t.geometric },
            { value: "geopotential", label: t.geopotential },
          ]}
        />
        <QtyField q={alt} label={t.altitude} hint={t.altHint} />
        <QtyField q={dT} label={t.offset} hint={t.offsetHint} />
      </Controls>
      {r && "err" in r && <ErrorText msg={r.err} />}
      {s && (
        <>
          <Stats>
            <Stat label={t.temperature} value={showQ("T", s.T, sys)} hint={showQ("T", s.T, sys, ["K", "°R"])} live />
            <Stat label={t.pressure} value={showQ("P", s.p, sys, ["Pa", "psi"])} hint={showQ("P", s.p, sys, ["hPa", "inHg"])} />
            <Stat label={t.density} value={showQ("rho", s.rho, sys, ["kg/m³", "slug/ft³"])} />
            <Stat label={t.sound} value={showQ("V", s.a, sys, ["m/s", "kn"])} />
            <Stat label={t.viscosity} value={showQ("mu", s.mu, sys)} />
            <Stat label={t.kinVisc} value={showQ("nu", s.nu, sys)} />
            <Stat label="θ = T/T0" value={fmtEng(s.theta, 5)} />
            <Stat label="δ = p/p0" value={fmtEng(s.delta, 5)} />
            <Stat label="σ = ρ/ρ0" value={fmtEng(s.sigma, 5)} />
            <Stat label={t.gravity} value={showQ("V", s.g, sys, ["m/s", "ft/s"]).replace("/s", "/s²")} />
            <Stat label={kind === "geometric" ? t.geopotential : t.geometric} value={showQ("alt", kind === "geometric" ? s.h : s.z, sys)} />
            <Stat label={t.layer} value={t["layer_" + LAYERS[s.layer]]} />
          </Stats>
          <Panel className="space-y-3">
            <Segmented
              value={plotVar}
              onChange={setPlotVar}
              label={t.plotVar}
              options={[
                { value: "T", label: t.temperature },
                { value: "p", label: t.pressure },
                { value: "rho", label: t.density },
                { value: "a", label: t.sound },
              ]}
            />
            <Plot
              series={[{ points: profile.map((q) => [varOf(q.a), toAlt(q.z)] as [number, number]), label: plotVar }]}
              markers={[{ x: varOf(s), y: toAlt(kind === "geometric" ? s.z : s.h), label: t.you }]}
              hLines={A.LAYER_BASES.slice(1, -1).map((b) => ({ value: toAlt(kind === "geometric" ? A.geometric(b) : b), color: "var(--color-border)" }))}
              xLog={plotVar === "p" || plotVar === "rho"}
              xLabel={`${plotVar === "T" ? t.temperature : plotVar === "p" ? t.pressure : plotVar === "rho" ? t.density : t.sound} (${varUnit})`}
              yLabel={`${t.altitude} (${altU})`}
              yDomain={[0, toAlt(86000)]}
              legend={false}
              exportName={`isa-${plotVar}-profile`}
              height={380}
            />
          </Panel>
        </>
      )}

      <Panel className="space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.tableTitle}</h2>
        <div className="flex flex-wrap items-end gap-4">
          <QtyField q={step} label={t.step} />
          <QtyField q={top} label={t.upTo} />
          <div className="ms-auto flex gap-2">
            <CopyButton text={csv} c={c} />
            <DownloadButton data={csv} filename="standard-atmosphere.csv" type="text/csv" c={c} />
          </div>
        </div>
        {table ? (
          <div className="max-h-96 overflow-auto">
            <DataTable
              caption={t.tableTitle}
              head={[`${kind === "geometric" ? "z" : "h"} (${Uz})`, `T (${units.T})`, `p (${units.p})`, `ρ (${units.rho})`, `a (${units.a})`, "σ"]}
              rows={table.map((a) => [fmtEng(fromSI("alt", kind === "geometric" ? a.z : a.h, Uz), 6), fmtEng(fromSI("T", a.T, units.T), 5), fmtEng(fromSI("P", a.p, units.p), 5), fmtEng(fromSI("rho", a.rho, units.rho), 5), fmtEng(fromSI("V", a.a, units.a), 5), fmtEng(a.sigma, 4)])}
            />
          </div>
        ) : (
          <ErrorText msg={t.errTable} />
        )}
      </Panel>

      <Panel className="space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.altFrom}</h2>
        <div className="flex flex-wrap items-end gap-4">
          <QtyField q={pIn} label={t.staticP} />
          <QtyField q={oat} label={t.oat} />
        </div>
        <Stats>
          <Stat label={t.pressureAlt} value={Number.isFinite(pa) ? showQ("alt", pa, sys) : "-"} hint={t.geopotential} />
          <Stat label={t.densityAlt} value={Number.isFinite(da) ? showQ("alt", da, sys) : "-"} hint={fmt(t.rhoIs, { rho: showQ("rho", rhoAct, sys, ["kg/m³", "slug/ft³"]) })} />
          <Stat label={t.isaDev} value={Number.isFinite(pa) ? showQ("dT", oat.si - A.isa(pa).Tstd, sys) : "-"} />
        </Stats>
      </Panel>

      {s && (
        <Working
          title={t.working}
          lines={[
            ...(kind === "geometric" ? [{ eq: `h = r0·z/(r0 + z) = 6356766·${fmtEng(s.z, 6)}/(6356766 + ${fmtEng(s.z, 6)}) = ${fmtEng(s.h, 6)} m` }] : []),
            fmt(t.workLayer, { b: fmtEng(A.LAYER_BASES[s.layer], 5) }),
            s.layer === 1 || s.layer === 4
              ? { eq: `T = Tb = ${fmtEng(s.Tstd, 6)} K,  p = pb·exp(-g0(h - hb)/(R·Tb)) = ${fmtEng(s.p, 6)} Pa` }
              : { eq: `T = Tb + L(h - hb) = ${fmtEng(s.Tstd, 6)} K,  p = pb·(T/Tb)^(-g0/(R·L)) = ${fmtEng(s.p, 6)} Pa` },
            ...(dT.si ? [{ eq: `T = Tstd + ΔT = ${fmtEng(s.T, 6)} K` }] : []),
            { eq: `ρ = p/(R·T) = ${fmtEng(s.p, 6)}/(287.05287·${fmtEng(s.T, 6)}) = ${fmtEng(s.rho, 6)} kg/m³` },
            { eq: `a = √(γRT) = √(1.4·287.05287·${fmtEng(s.T, 6)}) = ${fmtEng(s.a, 6)} m/s` },
            { eq: `μ = 1.458e-6·T^1.5/(T + 110.4) = ${fmtEng(s.mu, 5)} Pa·s` },
          ]}
        />
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
