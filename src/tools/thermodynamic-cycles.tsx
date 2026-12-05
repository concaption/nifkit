"use client";
import { useMemo, useState } from "react";
import { Plot, type Series } from "./eng-plot";
import { Controls, ErrorText, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import * as C from "./_eng-thermofluids/cycles";
import * as W from "./_eng-thermofluids/if97";
import { DataTable, fmtEng, NumField, QtyField, showQ, SysToggle, useNum, useQty, Working } from "./_eng-thermofluids/ui";
import { fromSI, type Sys } from "./_eng-thermofluids/units";

type Cyc = "otto" | "diesel" | "brayton" | "rankine";

export default function ThermodynamicCycles({ t }: ToolProps) {
  const [sys, setSys] = useState<Sys>("si");
  const [cyc, setCyc] = useState<Cyc>("otto");
  const T1 = useQty("T", 300, sys);
  const p1 = useQty("P", 100e3, sys);
  const cp = useQty("cp", 1.005, sys);
  const Rg = useQty("cp", 0.287, sys);
  const r = useNum(8);
  const [heatBy, setHeatBy] = useState<"q" | "T">("q");
  const qin = useQty("e", 800, sys);
  const Tmax = useQty("T", 1800, sys);
  const rc = useNum(2);
  const rd = useNum(18);
  const rp = useNum(10);
  const T3b = useQty("T", 1400, sys);
  const etaC = useNum(85);
  const etaT = useNum(88);
  const regen = useNum(0);
  const pb = useQty("P", 3e6, sys, ["MPa", "psi"]);
  const pc = useQty("P", 10e3, sys, ["kPa", "psi"]);
  const T3r = useQty("T", 773.15, sys);
  const etaP = useNum(100);
  const etaTr = useNum(100);
  const mdot = useQty("mdot", 1, sys);

  const res = useMemo<{ err: string } | { c: C.CycleResult } | null>(() => {
    try {
      const pk = p1.si / 1000;
      if (cyc === "rankine") {
        const b = pb.si / 1e6, cc = pc.si / 1e6;
        if (!(cc > W.P_TRIPLE && cc < b && b <= 100 && cc < W.PC)) return { err: t.errRankineP };
        if (!(etaP.v > 0 && etaP.v <= 100 && etaTr.v > 0 && etaTr.v <= 100)) return { err: t.errEta };
        return { c: C.rankine({ pb: b, pc: cc, T3: T3r.si, etaP: etaP.v / 100, etaT: etaTr.v / 100 }) };
      }
      if (!(T1.si > 0 && pk > 0 && cp.si > Rg.si && Rg.si > 0)) return { err: t.errGas };
      if (cyc === "otto") {
        if (!(r.v > 1)) return { err: t.errRatio };
        const c = C.otto({ T1: T1.si, p1: pk, r: r.v, cp: cp.si, R: Rg.si, ...(heatBy === "q" ? { qin: qin.si } : { T3: Tmax.si }) });
        if (!(c.qin > 0)) return { err: t.errHeat };
        return { c };
      }
      if (cyc === "diesel") {
        if (!(rd.v > 1)) return { err: t.errRatio };
        if (heatBy === "T" && !(rc.v > 1)) return { err: t.errCutoff };
        const c = C.diesel({ T1: T1.si, p1: pk, r: rd.v, cp: cp.si, R: Rg.si, ...(heatBy === "q" ? { qin: qin.si } : { rc: rc.v }) });
        if (!(c.qin > 0)) return { err: t.errHeat };
        if (c.extra.rc >= rd.v) return { err: t.errCutoffBig };
        return { c };
      }
      if (!(rp.v > 1)) return { err: t.errRatio };
      if (!(etaC.v > 0 && etaC.v <= 100 && etaT.v > 0 && etaT.v <= 100 && regen.v >= 0 && regen.v <= 100)) return { err: t.errEta };
      const c = C.brayton({ T1: T1.si, p1: pk, rp: rp.v, T3: T3b.si, cp: cp.si, R: Rg.si, etaC: etaC.v / 100, etaT: etaT.v / 100, regen: regen.v / 100 });
      if (!(c.qin > 0)) return { err: t.errHeat };
      return { c };
    } catch {
      return { err: t.errRange };
    }
  }, [cyc, T1.si, p1.si, cp.si, Rg.si, r.v, heatBy, qin.si, Tmax.si, rc.v, rd.v, rp.v, T3b.si, etaC.v, etaT.v, regen.v, pb.si, pc.si, T3r.si, etaP.v, etaTr.v, t]);

  const c = res && "c" in res ? res.c : null;
  const tU = sys === "si" ? "°C" : "°F";
  const pU = sys === "si" ? "kPa" : "psi";
  const vU = sys === "si" ? "m³/kg" : "ft³/lb";
  const sU = sys === "si" ? "kJ/(kg·K)" : "BTU/(lb·°R)";
  const eU = sys === "si" ? "kJ/kg" : "BTU/lb";
  const cT = (T: number) => fromSI("T", T, tU);
  const cP = (p: number) => fromSI("P", p * 1000, pU);
  const cV = (v: number) => fromSI("v", v, vU);
  const cS = (s: number) => fromSI("s", s, sU);

  const plots = useMemo(() => {
    if (!c) return null;
    const pv: Series[] = c.paths.map((p, i) => ({ points: p.map((q) => [cV(q.v), cP(q.p)] as [number, number]), color: "var(--color-brand-primary)", width: 2, label: i === 0 ? t.cycle : undefined }));
    const ts: Series[] = c.paths.map((p, i) => ({ points: p.map((q) => [cS(q.s), cT(q.T)] as [number, number]), color: "var(--color-brand-primary)", width: 2, label: i === 0 ? t.cycle : undefined }));
    if (cyc === "rankine") {
      const l: [number, number][] = [], g: [number, number][] = [], lv: [number, number][] = [], gv: [number, number][] = [];
      for (let i = 0; i <= 80; i++) {
        const T = 273.16 + (W.TC - 1e-3 - 273.16) * (1 - (1 - i / 80) ** 1.6);
        const s = W.satT(T);
        l.push([cS(s.f.s), cT(T)]);
        g.push([cS(s.g.s), cT(T)]);
        lv.push([cV(s.f.v), cP(s.p * 1000)]);
        gv.push([cV(s.g.v), cP(s.p * 1000)]);
      }
      const dome = { color: "var(--color-text-tertiary)", width: 1.2 };
      ts.unshift({ points: [...l, ...g.reverse()], label: t.dome, ...dome });
      pv.unshift({ points: [...lv, ...gv.reverse()], label: t.dome, ...dome });
    }
    return { pv, ts };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c, cyc, sys, t]);

  const markers = (f: (q: C.Pt) => [number, number]) => (c ? c.states.map((q, i) => ({ x: f(q)[0], y: f(q)[1], label: String(i + 1) })) : []);
  const heatOpts = cyc === "otto" ? [{ value: "q", label: t.byQ }, { value: "T", label: t.byTmax }] : [{ value: "q", label: t.byQ }, { value: "T", label: t.byRc }];

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={cyc} onChange={setCyc} label={t.cycleType} showLabel options={(["otto", "diesel", "brayton", "rankine"] as Cyc[]).map((x) => ({ value: x, label: t["c_" + x] }))} />
        <SysToggle sys={sys} set={setSys} t={t} />
      </Controls>
      {cyc !== "rankine" ? (
        <Controls>
          <QtyField q={T1} label={t.T1} />
          <QtyField q={p1} label={t.p1} />
          <QtyField q={cp} label="cp" hint={t.cpHint} />
          <QtyField q={Rg} label="R" />
          {cyc === "otto" && <NumField n={r} label={t.compRatio} />}
          {cyc === "diesel" && <NumField n={rd} label={t.compRatio} />}
          {(cyc === "otto" || cyc === "diesel") && <Segmented value={heatBy} onChange={setHeatBy} label={t.heatBy} showLabel options={heatOpts as { value: "q" | "T"; label: string }[]} />}
          {(cyc === "otto" || cyc === "diesel") && heatBy === "q" && <QtyField q={qin} label={t.qin} />}
          {cyc === "otto" && heatBy === "T" && <QtyField q={Tmax} label={t.Tmax} />}
          {cyc === "diesel" && heatBy === "T" && <NumField n={rc} label={t.cutoff} />}
          {cyc === "brayton" && (
            <>
              <NumField n={rp} label={t.pressRatio} />
              <QtyField q={T3b} label={t.TIT} />
              <NumField n={etaC} label={t.etaC} suffix="%" />
              <NumField n={etaT} label={t.etaT} suffix="%" />
              <NumField n={regen} label={t.regen} suffix="%" hint={t.regenHint} />
            </>
          )}
          <QtyField q={mdot} label={t.mdot} />
        </Controls>
      ) : (
        <Controls>
          <QtyField q={pb} label={t.pBoiler} />
          <QtyField q={pc} label={t.pCond} />
          <QtyField q={T3r} label={t.T3} hint={t.T3Hint} />
          <NumField n={etaP} label={t.etaPump} suffix="%" />
          <NumField n={etaTr} label={t.etaTurb} suffix="%" />
          <QtyField q={mdot} label={t.mdotSteam} />
        </Controls>
      )}
      {res && "err" in res && <ErrorText msg={res.err} />}
      {c && (
        <>
          <Stats>
            <Stat label={t.eta} value={`${fmtEng(c.eta * 100, 4)} %`} hint={c.extra.etaIdeal !== undefined ? fmt(t.etaIdealIs, { e: fmtEng(c.extra.etaIdeal * 100, 4) }) : c.extra.carnot !== undefined ? fmt(t.carnotIs, { e: fmtEng(c.extra.carnot * 100, 4) }) : undefined} live />
            <Stat label={t.wnet} value={showQ("e", c.wnet, sys)} />
            <Stat label={t.qinOut} value={showQ("e", c.qin, sys)} />
            <Stat label={t.qout} value={showQ("e", c.qout, sys)} />
            <Stat label={t.power} value={showQ("pow", c.wnet * 1000 * mdot.si, sys)} />
            {c.extra.mep !== undefined && <Stat label={t.mep} value={showQ("P", c.extra.mep * 1000, sys)} />}
            {c.extra.rc !== undefined && <Stat label={t.cutoff} value={fmtEng(c.extra.rc)} />}
            {c.extra.bwr !== undefined && <Stat label={t.bwr} value={fmtEng(c.extra.bwr)} />}
            {c.extra.wt !== undefined && <Stat label={t.wt} value={showQ("e", c.extra.wt, sys)} />}
            {c.extra.wc !== undefined && <Stat label={t.wc} value={showQ("e", c.extra.wc, sys)} />}
            {c.extra.wp !== undefined && <Stat label={t.wp} value={showQ("e", c.extra.wp, sys)} />}
            {c.extra.x4 !== undefined && <Stat label={t.x4} value={Number.isFinite(c.extra.x4) ? fmtEng(c.extra.x4) : t.superheated} />}
          </Stats>
          <Panel>
            <DataTable
              caption={t.states}
              head={[t.state, `T (${tU})`, `p (${pU})`, `v (${vU})`, `${cyc === "rankine" ? "s" : "s - s1"} (${sU})`, ...(cyc === "rankine" ? [`h (${eU})`, "x"] : [])]}
              rows={c.states.map((q, i) => [
                String(i + 1),
                fmtEng(cT(q.T), 5),
                fmtEng(cP(q.p), 5),
                fmtEng(cV(q.v), 5),
                fmtEng(cS(q.s), 5),
                ...(cyc === "rankine" ? [fmtEng(fromSI("e", q.h, eU), 5), q.x !== undefined && Number.isFinite(q.x) ? fmtEng(q.x, 4) : "-"] : []),
              ])}
            />
          </Panel>
          {plots && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel>
                <h2 className="mb-2 text-sm font-semibold text-text-primary">{t.pvDiagram}</h2>
                <Plot series={plots.pv} markers={markers((q) => [cV(q.v), cP(q.p)])} xLabel={`v (${vU})`} yLabel={`p (${pU})`} xLog={cyc === "rankine"} yLog={cyc === "rankine"} exportName={`${cyc}-pv`} height={320} legend={cyc === "rankine"} />
              </Panel>
              <Panel>
                <h2 className="mb-2 text-sm font-semibold text-text-primary">{t.tsDiagram}</h2>
                <Plot series={plots.ts} markers={markers((q) => [cS(q.s), cT(q.T)])} xLabel={`s (${sU})`} yLabel={`T (${tU})`} exportName={`${cyc}-ts`} height={320} legend={cyc === "rankine"} />
              </Panel>
            </div>
          )}
          <Working title={t.working} lines={workLines(cyc, c, r.v, rd.v, rp.v, cp.si, Rg.si)} />
        </>
      )}
      <p className="text-xs text-text-tertiary">{cyc === "rankine" ? t.noteRankine : t.noteAir}</p>
    </div>
  );
}

function workLines(cyc: Cyc, c: C.CycleResult, r: number, rd: number, rp: number, cp: number, R: number) {
  const [s1, s2, s3, s4] = c.states;
  const cv = cp - R, g = cp / cv;
  const e = (v: number) => fmtEng(v, 5);
  if (cyc === "otto")
    return [
      { eq: `γ = cp/cv = ${e(cp)}/${e(cv)} = ${e(g)}` },
      { eq: `T2 = T1·r^(γ-1) = ${e(s1.T)}·${e(r)}^${e(g - 1)} = ${e(s2.T)} K` },
      { eq: `T3 = T2 + qin/cv = ${e(s3.T)} K,  T4 = T3/r^(γ-1) = ${e(s4.T)} K` },
      { eq: `qin = cv(T3 - T2) = ${e(c.qin)},  qout = cv(T4 - T1) = ${e(c.qout)} kJ/kg` },
      { eq: `η = 1 - qout/qin = 1 - 1/r^(γ-1) = ${e(c.eta)}` },
      { eq: `MEP = wnet/(v1 - v2) = ${e(c.wnet)}/(${e(s1.v)} - ${e(s2.v)}) = ${e(c.extra.mep)} kPa` },
    ];
  if (cyc === "diesel")
    return [
      { eq: `T2 = T1·r^(γ-1) = ${e(s1.T)}·${e(rd)}^${e(g - 1)} = ${e(s2.T)} K` },
      { eq: `rc = v3/v2 = T3/T2 = ${e(c.extra.rc)},  T3 = ${e(s3.T)} K` },
      { eq: `T4 = T3·(rc/r)^(γ-1) = ${e(s4.T)} K` },
      { eq: `qin = cp(T3 - T2) = ${e(c.qin)},  qout = cv(T4 - T1) = ${e(c.qout)} kJ/kg` },
      { eq: `η = 1 - (1/r^(γ-1))·(rc^γ - 1)/(γ(rc - 1)) = ${e(c.eta)}` },
    ];
  if (cyc === "brayton")
    return [
      { eq: `T2s = T1·rp^((γ-1)/γ) = ${e(s1.T)}·${e(rp)}^${e(R / cp)} = ${e(c.extra.T2s)} K,  T2 = T1 + (T2s - T1)/ηc = ${e(s2.T)} K` },
      { eq: `T4s = T3/rp^((γ-1)/γ) = ${e(c.extra.T4s)} K,  T4 = T3 - ηt(T3 - T4s) = ${e(c.states[c.states.length === 6 ? 4 : 3].T)} K` },
      { eq: `wc = cp(T2 - T1) = ${e(c.extra.wc)},  wt = cp(T3 - T4) = ${e(c.extra.wt)} kJ/kg` },
      { eq: `qin = cp(T3 - Tin) = ${e(c.qin)} kJ/kg,  η = (wt - wc)/qin = ${e(c.eta)},  BWR = ${e(c.extra.bwr)}` },
    ];
  return [
    { eq: `1: saturated liquid at pc: h1 = ${e(s1.h)}, s1 = ${e(s1.s)}, v1 = ${e(s1.v)}` },
    { eq: `2: wp = (h2s - h1)/ηp = ${e(c.extra.wp)} kJ/kg  (ideal pump ≈ v1·(pb - pc) = ${e(s1.v * (s2.p - s1.p))})` },
    { eq: `3: h3 = ${e(s3.h)}, s3 = ${e(s3.s)}` },
    { eq: `4: s4s = s3 → x4s = ${Number.isFinite(c.extra.x4s) ? e(c.extra.x4s) : "-"},  h4 = h3 - ηt(h3 - h4s) = ${e(s4.h)}` },
    { eq: `η = (wt - wp)/qin = (${e(c.extra.wt)} - ${e(c.extra.wp)})/${e(c.qin)} = ${e(c.eta)}` },
  ];
}
