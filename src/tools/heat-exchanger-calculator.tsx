"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Plot, type Series } from "./eng-plot";
import { Controls, ErrorText, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import * as H from "./_eng-thermofluids/hx";
import { fmtEng, QtyField, showQ, SysToggle, useQty, Working } from "./_eng-thermofluids/ui";
import { fromSI, type Sys } from "./_eng-thermofluids/units";

type Mode = "rating" | "sizing";
const CP_PRESETS = [
  { id: "water", cp: 4.18 },
  { id: "air", cp: 1.007 },
  { id: "oil", cp: 1.9 },
  { id: "glycol", cp: 3.5 },
  { id: "steam", cp: 2.08 },
  { id: "custom", cp: NaN },
];

export default function HeatExchanger({ t }: ToolProps) {
  const [sys, setSys] = useState<Sys>("si");
  const [mode, setMode] = useState<Mode>("rating");
  const [arr, setArr] = useState<H.Arr>("counter");
  const Thi = useQty("T", 273.15 + 150, sys);
  const Tho = useQty("T", 273.15 + 90, sys);
  const Tci = useQty("T", 273.15 + 20, sys);
  const mh = useQty("mdot", 2, sys);
  const mc = useQty("mdot", 1.5, sys);
  const [fh, setFh] = useState("oil");
  const [fc, setFc] = useState("water");
  const cph = useQty("cp", 1.9, sys);
  const cpc = useQty("cp", 4.18, sys);
  const [uaBy, setUaBy] = useState<"UA" | "UxA">("UxA");
  const UA = useQty("UA", 5000, sys, ["W/K", "BTU/(h·°F)"]);
  const U = useQty("hconv", 300, sys);
  const A = useQty("A", 20, sys);

  const cpH = fh === "custom" ? cph.si : CP_PRESETS.find((p) => p.id === fh)!.cp;
  const cpC = fc === "custom" ? cpc.si : CP_PRESETS.find((p) => p.id === fc)!.cp;

  const r = useMemo(() => {
    const Ch = mh.si * cpH * 1000, Cc = mc.si * cpC * 1000; // W/K
    if (!(Ch > 0 && Cc > 0) || !Number.isFinite(Thi.si) || !Number.isFinite(Tci.si)) return { err: t.errInput };
    if (!(Thi.si > Tci.si)) return { err: t.errTemps };
    const Cmin = Math.min(Ch, Cc), Cmax = Math.max(Ch, Cc), Cr = Cmin / Cmax;
    const qmax = Cmin * (Thi.si - Tci.si);
    if (mode === "rating") {
      const ua = uaBy === "UA" ? UA.si : U.si * A.si;
      if (!(ua > 0)) return { err: t.errInput };
      const NTU = ua / Cmin;
      const eps = H.effectiveness(arr, NTU, Cr);
      const q = eps * qmax;
      const tho = Thi.si - q / Ch, tco = Tci.si + q / Cc;
      return { Ch, Cc, Cmin, Cr, qmax, NTU, eps, q, tho, tco, ua, F: NaN, lm: NaN, area: NaN };
    }
    const q = Ch * (Thi.si - Tho.si);
    if (!(q > 0)) return { err: t.errTho };
    const tco = Tci.si + q / Cc;
    const eps = q / qmax;
    if (eps >= 1) return { err: t.errImpossible };
    const d1 = arr === "parallel" ? Thi.si - Tci.si : Thi.si - tco;
    const d2 = arr === "parallel" ? Tho.si - tco : Tho.si - Tci.si;
    const NTU = H.ntuFor(arr, eps, Cr);
    if (!Number.isFinite(NTU)) return { err: fmt(t.errArr, { e: fmtEng(H.effectiveness(arr, 200, Cr) * 100, 3) }) };
    const lmCF = H.lmtd(Thi.si - tco, Tho.si - Tci.si);
    const lm = arr === "parallel" ? H.lmtd(d1, d2) : lmCF;
    const ua = NTU * Cmin;
    const F = arr === "parallel" || arr === "counter" ? 1 : H.ntuFor("counter", eps, Cr) / NTU;
    return { Ch, Cc, Cmin, Cr, qmax, NTU, eps, q, tho: Tho.si, tco, ua, F, lm, area: U.si > 0 ? ua / U.si : NaN };
  }, [mode, arr, Thi.si, Tho.si, Tci.si, mh.si, mc.si, cpH, cpC, uaBy, UA.si, U.si, A.si, t]);

  const ok = r && !("err" in r) ? r : null;
  const tU = sys === "si" ? "°C" : "°F";
  const cT = (K: number) => fromSI("T", K, tU);

  const profile = useMemo<Series[] | null>(() => {
    if (!ok || (arr !== "counter" && arr !== "parallel")) return null;
    const n = 100, ua = ok.ua;
    const h: [number, number][] = [], c: [number, number][] = [];
    let th = Thi.si, tc = arr === "parallel" ? Tci.si : ok.tco;
    for (let i = 0; i <= n; i++) {
      h.push([i / n, cT(th)]);
      c.push([i / n, cT(tc)]);
      // RK2 step in dA = UA/n
      const dA = ua / n;
      const f = (a: number, b: number) => [-(a - b) / ok.Ch, (a - b) / ok.Cc] as const;
      const k1 = f(th, tc);
      const s1 = arr === "parallel" ? 1 : -1;
      const mh2 = th + k1[0] * dA / 2, mc2 = tc + s1 * k1[1] * dA / 2;
      const k2 = f(mh2, mc2);
      th += k2[0] * dA;
      tc += s1 * k2[1] * dA;
    }
    return [
      { points: h, label: t.hot, color: "#ef4444", width: 2 },
      { points: c, label: t.cold, color: "#0ea5e9", width: 2 },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok, arr, Thi.si, Tci.si, sys, t]);

  const chart = useMemo<Series[]>(() => {
    const out: Series[] = [];
    for (const cr of [0, 0.25, 0.5, 0.75, 1]) {
      const pts: [number, number][] = [];
      for (let i = 0; i <= 100; i++) {
        const n = (5 * i) / 100;
        pts.push([n, H.effectiveness(arr, n, cr)]);
      }
      out.push({ points: pts, label: `Cr = ${cr}` });
    }
    return out;
  }, [arr]);

  const cpOpts = CP_PRESETS.map((p) => ({ value: p.id, label: p.id === "custom" ? t.cp_custom : `${t["cp_" + p.id]} (${p.cp} kJ/(kg·K))` }));

  return (
    <div className="space-y-4">
      <Controls>
        <SysToggle sys={sys} set={setSys} t={t} />
        <Segmented
          value={mode}
          onChange={setMode}
          label={t.mode}
          showLabel
          options={[
            { value: "rating", label: t.rating },
            { value: "sizing", label: t.sizing },
          ]}
        />
        <Select label={t.arrangement} value={arr} onChange={(v) => setArr(v as H.Arr)} options={H.ARRS.map((a) => ({ value: a, label: t["arr_" + a] }))} containerClassName="w-full sm:w-72" searchable={false} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <Controls>
          <h2 className="w-full text-sm font-semibold text-semantic-error">{t.hot}</h2>
          <QtyField q={Thi} label={t.inlet} />
          {mode === "sizing" && <QtyField q={Tho} label={t.outlet} />}
          <QtyField q={mh} label={t.massFlow} />
          <Select label={t.fluidCp} value={fh} onChange={setFh} options={cpOpts} containerClassName="w-full sm:w-64" searchable={false} />
          {fh === "custom" && <QtyField q={cph} label="cp" />}
        </Controls>
        <Controls>
          <h2 className="w-full text-sm font-semibold text-brand-primary">{t.cold}</h2>
          <QtyField q={Tci} label={t.inlet} />
          <QtyField q={mc} label={t.massFlow} />
          <Select label={t.fluidCp} value={fc} onChange={setFc} options={cpOpts} containerClassName="w-full sm:w-64" searchable={false} />
          {fc === "custom" && <QtyField q={cpc} label="cp" />}
        </Controls>
      </div>
      <Controls>
        {mode === "rating" && (
          <Segmented
            value={uaBy}
            onChange={setUaBy}
            label={t.uaBy}
            showLabel
            options={[
              { value: "UxA", label: t.uAndA },
              { value: "UA", label: "UA" },
            ]}
          />
        )}
        {(mode === "sizing" || uaBy === "UxA") && <QtyField q={U} label={t.U} hint={t.Uhint} />}
        {mode === "rating" && uaBy === "UxA" && <QtyField q={A} label={t.area} />}
        {mode === "rating" && uaBy === "UA" && <QtyField q={UA} label="UA" />}
      </Controls>

      {r && "err" in r && <ErrorText msg={r.err} />}
      {ok && (
        <>
          <Stats>
            <Stat label={t.duty} value={showQ("heat", ok.q, sys)} live />
            <Stat label={t.hotOut} value={showQ("T", ok.tho, sys)} />
            <Stat label={t.coldOut} value={showQ("T", ok.tco, sys)} />
            <Stat label={t.eps} value={fmtEng(ok.eps)} />
            <Stat label="NTU" value={fmtEng(ok.NTU)} />
            <Stat label="Cr = Cmin/Cmax" value={fmtEng(ok.Cr)} />
            <Stat label="UA" value={showQ("UA", ok.ua, sys, ["W/K", "BTU/(h·°F)"])} />
            {mode === "sizing" && <Stat label={t.areaReq} value={showQ("A", ok.area, sys)} />}
            {mode === "sizing" && <Stat label="LMTD" value={showQ("dT", ok.lm, sys)} hint={arr === "parallel" ? t.lmtdPar : t.lmtdCF} />}
            {mode === "sizing" && <Stat label={t.F} value={fmtEng(ok.F)} />}
            <Stat label={t.qmax} value={showQ("heat", ok.qmax, sys)} />
          </Stats>
          {ok.tco > ok.tho && arr === "parallel" && <p className="text-sm text-semantic-warning">{t.cross}</p>}
          <div className="grid gap-4 lg:grid-cols-2">
            {profile && (
              <Panel>
                <h2 className="mb-2 text-sm font-semibold text-text-primary">{t.profile}</h2>
                <Plot series={profile} xLabel={t.position} yLabel={`T (${tU})`} xDomain={[0, 1]} exportName="hx-temperature-profile" height={300} />
              </Panel>
            )}
            <Panel>
              <h2 className="mb-2 text-sm font-semibold text-text-primary">{fmt(t.epsChart, { a: t["arr_" + arr] })}</h2>
              <Plot series={chart} markers={[{ x: Math.min(ok.NTU, 5), y: ok.eps, label: t.you }]} xLabel="NTU" yLabel="ε" xDomain={[0, 5]} yDomain={[0, 1]} exportName="hx-effectiveness" height={300} />
            </Panel>
          </div>
          <Working
            title={t.working}
            lines={[
              { eq: `Ch = ṁh·cph = ${fmtEng(ok.Ch)} W/K,  Cc = ṁc·cpc = ${fmtEng(ok.Cc)} W/K,  Cr = ${fmtEng(ok.Cr)}` },
              { eq: `qmax = Cmin·(Th,in - Tc,in) = ${fmtEng(ok.Cmin)}·${fmtEng(Thi.si - Tci.si)} = ${fmtEng(ok.qmax)} W` },
              ...(mode === "rating"
                ? [
                    { eq: `NTU = UA/Cmin = ${fmtEng(ok.ua)}/${fmtEng(ok.Cmin)} = ${fmtEng(ok.NTU)}` },
                    { eq: `ε = f(NTU, Cr) = ${fmtEng(ok.eps, 5)}  →  q = ε·qmax = ${fmtEng(ok.q)} W` },
                    { eq: `Th,out = Th,in - q/Ch = ${fmtEng(cT(ok.tho))} ${tU},  Tc,out = Tc,in + q/Cc = ${fmtEng(cT(ok.tco))} ${tU}` },
                  ]
                : [
                    { eq: `q = Ch·(Th,in - Th,out) = ${fmtEng(ok.q)} W,  Tc,out = Tc,in + q/Cc = ${fmtEng(cT(ok.tco))} ${tU}` },
                    { eq: `LMTD = (ΔT1 - ΔT2)/ln(ΔT1/ΔT2) = ${fmtEng(ok.lm)} K${ok.F !== 1 ? `,  F = ${fmtEng(ok.F)}` : ""}` },
                    { eq: `A = q/(U·F·LMTD) = ${fmtEng(ok.q)}/(${fmtEng(U.si)}·${fmtEng(ok.F)}·${fmtEng(ok.lm)}) = ${fmtEng(ok.area)} m²` },
                    { eq: `Check: ε = q/qmax = ${fmtEng(ok.eps)},  NTU = ${fmtEng(ok.NTU)}` },
                  ]),
            ]}
          />
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
