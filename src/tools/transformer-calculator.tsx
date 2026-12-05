"use client";
import { useState } from "react";
import { Diagram, Plot } from "./eng-plot";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { deg, fmtNum, fmtSI, parseNum } from "./_eng-systems/num";
import {
  type XfTests,
  xfEfficiency,
  xfModel,
  xfRegulation,
} from "./_eng-systems/machines";
import { Dot, Part, Terminal, Txt, Wire } from "./_eng-systems/draw";
import {
  Headline,
  Note,
  Qty,
  Table,
  Working,
  statFit,
} from "./_eng-systems/ui";

const n = parseNum;
type Side = "hv" | "lv";

function TestRow({
  title,
  v,
  i,
  p,
  side,
  setV,
  setI,
  setP,
  setSide,
  t,
}: {
  title: string;
  v: string;
  i: string;
  p: string;
  side: Side;
  setV: (s: string) => void;
  setI: (s: string) => void;
  setP: (s: string) => void;
  setSide: (s: Side) => void;
  t: Record<string, string>;
}) {
  return (
    <div className="panel space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium text-text-primary">{title}</div>
        <Segmented
          value={side}
          onChange={setSide}
          label={t.measuredOn}
          options={[
            { value: "lv", label: t.lvSide },
            { value: "hv", label: t.hvSide },
          ]}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Qty label={t.voltage} value={v} onChange={setV} suffix="V" />
        <Qty label={t.current} value={i} onChange={setI} suffix="A" />
        <Qty label={t.power} value={p} onChange={setP} suffix="W" />
      </div>
    </div>
  );
}

export default function TransformerCalc({ t, c }: ToolProps) {
  const [s, setS] = useState("20");
  const [v1, setV1] = useState("8000");
  const [v2, setV2] = useState("240");
  const [ocV, setOcV] = useState("8000");
  const [ocI, setOcI] = useState("0.214");
  const [ocP, setOcP] = useState("400");
  const [ocSide, setOcSide] = useState<Side>("hv");
  const [scV, setScV] = useState("489");
  const [scI, setScI] = useState("2.5");
  const [scP, setScP] = useState("240");
  const [scSide, setScSide] = useState<Side>("hv");
  const [load, setLoad] = useState("100");
  const [pf, setPf] = useState("0.8");
  const [lag, setLag] = useState<"lag" | "lead">("lag");
  const [refer, setRefer] = useState<Side>("hv");

  const tests: XfTests = {
    s: n(s) * 1e3,
    v1: n(v1),
    v2: n(v2),
    oc: { v: n(ocV), i: n(ocI), p: n(ocP), side: ocSide },
    sc: { v: n(scV), i: n(scI), p: n(scP), side: scSide },
  };
  const x = n(load) / 100;
  const pfv = n(pf);
  const ok =
    tests.s > 0 &&
    tests.v1 > 0 &&
    tests.v2 > 0 &&
    tests.oc.v > 0 &&
    tests.oc.i > 0 &&
    tests.oc.p > 0 &&
    tests.sc.v > 0 &&
    tests.sc.i > 0 &&
    tests.sc.p > 0 &&
    tests.oc.p < tests.oc.v * tests.oc.i &&
    tests.sc.p <= tests.sc.v * tests.sc.i &&
    x >= 0 &&
    pfv >= 0 &&
    pfv <= 1;
  const m = ok ? xfModel(tests) : null;

  const res = m
    ? (() => {
        const reg = xfRegulation(tests, m, x, pfv, lag === "lag");
        const eff = xfEfficiency(tests, m, x, pfv);
        const xOpt = Math.sqrt(m.pCore / m.pCuRated);
        const effOpt = xfEfficiency(tests, m, xOpt, pfv);
        const loadPts = Array.from({ length: 151 }, (_, i) => (i / 100) * 1.0);
        const pfs = [1, 0.8, pfv].filter(
          (v, i, a) => a.indexOf(v) === i && v > 0,
        );
        const regCurve = Array.from({ length: 101 }, (_, i) => {
          const ang = -90 + (i * 180) / 100; // -90 lead .. +90 lag
          const r = xfRegulation(
            tests,
            m,
            x || 1,
            Math.cos((ang * Math.PI) / 180),
            ang > 0,
          );
          return [ang, r.vr] as [number, number];
        });
        const k = refer === "hv" ? 1 : 1 / (m.a * m.a);
        const R = {
          req: m.reqHv * k,
          xeq: m.xeqHv * k,
          rc: m.rcHv * k,
          xm: m.xmHv * k,
        };
        return { m, reg, eff, xOpt, effOpt, loadPts, pfs, regCurve, R };
      })()
    : null;

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        <Qty label={t.rating} value={s} onChange={setS} suffix="kVA" />
        <Qty label={t.v1} value={v1} onChange={setV1} suffix="V" />
        <Qty label={t.v2} value={v2} onChange={setV2} suffix="V" />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <TestRow
          title={t.oc}
          v={ocV}
          i={ocI}
          p={ocP}
          side={ocSide}
          setV={setOcV}
          setI={setOcI}
          setP={setOcP}
          setSide={setOcSide}
          t={t}
        />
        <TestRow
          title={t.sc}
          v={scV}
          i={scI}
          p={scP}
          side={scSide}
          setV={setScV}
          setI={setScI}
          setP={setScP}
          setSide={setScSide}
          t={t}
        />
      </div>
      <Controls className="grid items-end gap-4 sm:grid-cols-3">
        <Qty label={t.load} value={load} onChange={setLoad} suffix="%" />
        <Qty label={t.pf} value={pf} onChange={setPf} />
        <Segmented
          value={lag}
          onChange={setLag}
          label={t.pf}
          options={[
            { value: "lag", label: t.lag },
            { value: "lead", label: t.lead },
          ]}
        />
      </Controls>
      {res ? Results(res) : <Note tone="warn">{t.enter}</Note>}
    </div>
  );

  function Results({
    m,
    reg,
    eff,
    xOpt,
    effOpt,
    loadPts,
    pfs,
    regCurve,
    R,
  }: NonNullable<typeof res>) {
    return (
      <>
        <Headline
          label={t.vr}
          value={`${fmtNum(reg.vr)} %`}
          sub={fmt(t.vrSub, {
            x: fmtNum(x * 100),
            pf: fmtNum(pfv),
            kind: lag === "lag" ? t.lag : t.lead,
          })}
          copy={String(reg.vr)}
          c={c}
        />
        <Stats className={statFit}>
          <Stat label={t.eff} value={`${fmtNum(eff.eff * 100)} %`} />
          <Stat
            label={t.effMax}
            value={`${fmtNum(effOpt.eff * 100)} %`}
            hint={fmt(t.atLoad, { x: fmtNum(xOpt * 100) })}
          />
          <Stat label={t.pCore} value={fmtSI(m.pCore, "W")} hint={t.atRatedV} />
          <Stat
            label={t.pCu}
            value={fmtSI(eff.pCu, "W")}
            hint={fmt(t.ratedCu, { p: fmtSI(m.pCuRated, "W") })}
          />
          <Stat
            label={t.zpu}
            value={`${fmtNum(m.zPu * 100)} %`}
            hint={`R ${fmtNum(m.rPu * 100)} %, X ${fmtNum(m.xPu * 100)} %`}
          />
          <Stat label={t.ratio} value={fmtNum(m.a)} />
        </Stats>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="panel min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-medium text-text-primary">
                {t.circuit}
              </div>
              <Segmented
                value={refer}
                onChange={setRefer}
                label={t.referredTo}
                options={[
                  { value: "hv", label: t.hvSide },
                  { value: "lv", label: t.lvSide },
                ]}
              />
            </div>
            <Diagram
              width={460}
              height={240}
              ariaLabel={t.circuit}
              exportName="transformer-equivalent-circuit"
            >
              <Terminal at={[30, 50]} label={refer === "hv" ? "V1" : "V1/a"} />
              <Terminal at={[30, 200]} />
              <Wire
                pts={[
                  [30, 50],
                  [170, 50],
                ]}
              />
              <Wire
                pts={[
                  [30, 200],
                  [430, 200],
                ]}
              />
              <Part
                a={[90, 50]}
                b={[90, 200]}
                kind="R"
                label="Rc"
                value={fmtSI(R.rc, "Ω", 3)}
                labelSide={-1}
              />
              <Part
                a={[160, 50]}
                b={[160, 200]}
                kind="L"
                label="Xm"
                value={fmtSI(R.xm, "Ω", 3)}
              />
              <Dot at={[90, 50]} />
              <Dot at={[90, 200]} />
              <Dot at={[160, 50]} />
              <Dot at={[160, 200]} />
              <Part
                a={[170, 50]}
                b={[290, 50]}
                kind="R"
                label="Req"
                value={fmtSI(R.req, "Ω", 3)}
              />
              <Part
                a={[290, 50]}
                b={[410, 50]}
                kind="L"
                label="Xeq"
                value={fmtSI(R.xeq, "Ω", 3)}
              />
              <Wire
                pts={[
                  [410, 50],
                  [430, 50],
                ]}
              />
              <Terminal
                at={[430, 50]}
                label={refer === "hv" ? "aV2" : "V2"}
                side="end"
              />
              <Terminal at={[430, 200]} side="end" />
              <Txt at={[230, 228]} size={11} color="var(--color-text-tertiary)">
                {t.approx}
              </Txt>
            </Diagram>
          </div>
          <div className="panel min-w-0">
            <div className="mb-2 text-sm font-medium text-text-primary">
              {t.params}
            </div>
            <Table
              head={[t.param, t.hvSide, t.lvSide]}
              rows={[
                ["Rc", fmtSI(m.rcHv, "Ω"), fmtSI(m.rcLv, "Ω")],
                ["Xm", fmtSI(m.xmHv, "Ω"), fmtSI(m.xmLv, "Ω")],
                ["Req", fmtSI(m.reqHv, "Ω"), fmtSI(m.reqLv, "Ω")],
                ["Xeq", fmtSI(m.xeqHv, "Ω"), fmtSI(m.xeqLv, "Ω")],
                [
                  t.iRated,
                  fmtSI(tests.s / tests.v1, "A"),
                  fmtSI(tests.s / tests.v2, "A"),
                ],
              ]}
            />
          </div>
        </div>
        <Working
          title={t.working}
          lines={[
            `${t.oc}: Rc = V² / P = ${fmtNum(ocV ? n(ocV) : 0)}² / ${fmtNum(n(ocP))} = ${fmtSI(1 / (n(ocP) / n(ocV) ** 2), "Ω")}  (${ocSide.toUpperCase()})`,
            `|YE| = I / V = ${fmtNum(n(ocI) / n(ocV))} S,  cos θ = P / (V I) = ${fmtNum(m.ocPf)},  Xm = 1 / √(|YE|² - (1/Rc)²)`,
            `${t.sc}: Req = P / I² = ${fmtSI(n(scP) / n(scI) ** 2, "Ω")},  |Zeq| = V / I = ${fmtSI(n(scV) / n(scI), "Ω")}  (${scSide.toUpperCase()})`,
            `Xeq = √(|Zeq|² - Req²),  a = V1 / V2 = ${fmtNum(m.a)}`,
            `I = x S / V1 = ${fmtNum(reg.iHv)} A ∠ ${lag === "lag" ? "-" : ""}${fmtNum(deg(Math.acos(pfv)))}°  (HV)`,
            `V1 = aV2 + I (Req + jXeq) = ${fmtNum(reg.v1)} V ∠ ${fmtNum(deg(reg.v1Angle))}°`,
            `VR = (V1 - aV2) / aV2 = ${fmtNum(reg.vr)} %`,
            `η = x S pf / (x S pf + Pcore + x² Pcu) = ${fmtNum(eff.eff * 100)} %`,
            `${t.effMax}: x = √(Pcore / Pcu) = ${fmtNum(xOpt)}`,
          ]}
        />
        <div className="panel space-y-4">
          <Plot
            series={pfs.map((p) => ({
              points: loadPts
                .map(
                  (l) =>
                    [l * 100, xfEfficiency(tests, m, l, p).eff * 100] as [
                      number,
                      number,
                    ],
                )
                .filter((q) => q[0] > 2),
              label: `pf ${fmtNum(p)}`,
            }))}
            xLabel={t.loadPct}
            yLabel={t.effPct}
            markers={[
              { x: x * 100, y: eff.eff * 100 },
              { x: xOpt * 100, y: effOpt.eff * 100, label: "ηmax" },
            ]}
            height={260}
            exportName="transformer-efficiency"
            ariaLabel={t.effCurve}
          />
          <Plot
            series={[{ points: regCurve, label: t.vr, color: "#0ea5e9" }]}
            xLabel={t.pfAngle}
            yLabel={t.vrPct}
            vLines={[{ value: 0, label: "pf 1" }]}
            markers={[
              { x: (lag === "lag" ? 1 : -1) * deg(Math.acos(pfv)), y: reg.vr },
            ]}
            height={220}
            exportName="transformer-regulation"
            ariaLabel={t.regCurve}
          />
        </div>
        <Note>{t.note}</Note>
      </>
    );
  }
}
