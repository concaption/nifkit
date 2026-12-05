"use client";
import { useState } from "react";
import { Plot } from "./eng-plot";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { carg, deg, fmtNum, fmtSI, parseNum } from "./_eng-systems/num";
import { type IMParams, imMaxTorque, imPoint, imSyncRpm, imThevenin, imVph } from "./_eng-systems/machines";
import { Headline, Note, Qty, Table, Working, statFit } from "./_eng-systems/ui";

const n = parseNum;

export default function InductionMotor({ t, c }: ToolProps) {
  const [v, setV] = useState("460");
  const [f, setF] = useState("60");
  const [poles, setPoles] = useState("4");
  const [conn, setConn] = useState<"y" | "d">("y");
  const [r1, setR1] = useState("0.641");
  const [x1, setX1] = useState("1.106");
  const [r2, setR2] = useState("0.332");
  const [x2, setX2] = useState("0.464");
  const [xm, setXm] = useState("26.3");
  const [pfw, setPfw] = useState("1100");
  const [pcore, setPcore] = useState("0");
  const [pmisc, setPmisc] = useState("0");
  const [slip, setSlip] = useState("2.2");

  const p: IMParams = { vLine: n(v), f: n(f), poles: n(poles), delta: conn === "d", r1: n(r1), x1: n(x1), r2: n(r2), x2: n(x2), xm: n(xm), pCore: n(pcore) || 0, pFw: n(pfw) || 0, pMisc: n(pmisc) || 0 };
  const s = n(slip) / 100;
  const ok = p.vLine > 0 && p.f > 0 && p.poles >= 2 && p.poles % 2 === 0 && p.r1 >= 0 && p.x1 >= 0 && p.r2 > 0 && p.x2 >= 0 && p.xm > 0 && s > 0 && s <= 1;

  const res = (() => {
    if (!ok) return null;
    const op = imPoint(p, s);
    const mx = imMaxTorque(p);
    const st = imPoint(p, 1);
    const th = imThevenin(p);
    const ns = imSyncRpm(p);
    const curve = Array.from({ length: 301 }, (_, i) => imPoint(p, Math.max(1e-4, 1 - i / 300)));
    return { op, mx, st, th, ns, curve };
  })();

  const lineI = (iph: number) => (p.delta ? Math.sqrt(3) * iph : iph);

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Qty label={t.vLine} value={v} onChange={setV} suffix="V" />
        <Qty label={t.freq} value={f} onChange={setF} suffix="Hz" />
        <Qty label={t.poles} value={poles} onChange={setPoles} invalid={!(n(poles) >= 2 && n(poles) % 2 === 0)} />
        <div className="min-w-0">
          <div className="label">{t.conn}</div>
          <Segmented value={conn} onChange={setConn} label={t.conn} options={[{ value: "y", label: t.star }, { value: "d", label: t.delta }]} />
        </div>
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <Qty label="R1" value={r1} onChange={setR1} suffix="Ω" />
        <Qty label="X1" value={x1} onChange={setX1} suffix="Ω" />
        <Qty label="R2'" value={r2} onChange={setR2} suffix="Ω" />
        <Qty label="X2'" value={x2} onChange={setX2} suffix="Ω" />
        <Qty label="Xm" value={xm} onChange={setXm} suffix="Ω" />
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Qty label={t.slip} value={slip} onChange={setSlip} suffix="%" hint={res ? fmt(t.speedIs, { n: fmtNum(res.op.nr) }) : undefined} />
        <Qty label={t.pfw} value={pfw} onChange={setPfw} suffix="W" />
        <Qty label={t.pcore} value={pcore} onChange={setPcore} suffix="W" />
        <Qty label={t.pmisc} value={pmisc} onChange={setPmisc} suffix="W" />
      </Controls>
      {res ? (
        <>
          <Headline label={t.pout} value={fmtSI(res.op.pOut, "W")} sub={fmt(t.hp, { hp: fmtNum(res.op.pOut / 745.7) })} copy={String(res.op.pOut)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.speed} value={`${fmtNum(res.op.nr)} rpm`} hint={fmt(t.syncIs, { n: fmtNum(res.ns) })} />
            <Stat label={t.iLine} value={`${fmtNum(lineI(res.op.i1mag))} A`} hint={`${fmtNum(deg(-carg(res.op.zin)))}°`} />
            <Stat label={t.pf} value={fmtNum(res.op.pf, 3)} hint={t.lagging} />
            <Stat label={t.tInd} value={`${fmtNum(res.op.tInd)} N·m`} />
            <Stat label={t.tLoad} value={`${fmtNum(res.op.tLoad)} N·m`} />
            <Stat label={t.eff} value={`${fmtNum(res.op.eff * 100)} %`} />
            <Stat label={t.tMax} value={`${fmtNum(res.mx.tMax)} N·m`} hint={fmt(t.atSlip, { s: fmtNum(res.mx.sMax * 100) })} />
            <Stat label={t.tStart} value={`${fmtNum(res.st.tInd)} N·m`} hint={fmt(t.iStart, { i: fmtNum(lineI(res.st.i1mag)) })} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel min-w-0">
              <div className="mb-2 text-sm font-medium text-text-primary">{t.flow}</div>
              <Table
                head={[t.quantity, t.value]}
                rows={[
                  [t.pin, fmtSI(res.op.pin, "W")],
                  [t.pscl, fmtSI(res.op.pScl, "W")],
                  [t.pcore, fmtSI(p.pCore, "W")],
                  [t.pag, fmtSI(res.op.pag, "W")],
                  [t.prcl, fmtSI(res.op.pRcl, "W")],
                  [t.pconv, fmtSI(res.op.pConv, "W")],
                  [t.pfw, fmtSI(p.pFw, "W")],
                  [t.pmisc, fmtSI(p.pMisc, "W")],
                  [t.pout, fmtSI(res.op.pOut, "W")],
                ]}
              />
            </div>
            <Working
              title={t.working}
              lines={[
                `Vφ = ${p.delta ? "VL" : "VL / √3"} = ${fmtNum(imVph(p))} V`,
                `ns = 120 f / P = ${fmtNum(res.ns)} rpm,  nm = (1 - s) ns = ${fmtNum(res.op.nr)} rpm`,
                `Zin = R1 + jX1 + jXm ∥ (R2'/s + jX2') = ${fmtNum(res.op.zin.re)} + j${fmtNum(res.op.zin.im)} Ω`,
                `I1 = Vφ / Zin = ${fmtNum(res.op.i1mag)} A ∠ ${fmtNum(deg(-carg(res.op.zin)))}°`,
                `PAG = 3 I2'² R2'/s = ${fmtSI(res.op.pag, "W")}`,
                `τind = PAG / ωs = ${fmtNum(res.op.tInd)} N·m`,
                `Pconv = (1 - s) PAG = ${fmtSI(res.op.pConv, "W")}`,
                `VTH = ${fmtNum(res.th.vth)} V,  ZTH = ${fmtNum(res.th.rth)} + j${fmtNum(res.th.xth)} Ω`,
                `smax = R2' / √(RTH² + (XTH + X2')²) = ${fmtNum(res.mx.sMax)}`,
                `τmax = 3 VTH² / (2 ωs (RTH + √(RTH² + (XTH + X2')²))) = ${fmtNum(res.mx.tMax)} N·m`,
                `η = Pout / Pin = ${fmtNum(res.op.eff * 100)} %`,
              ]}
            />
          </div>
          <div className="panel space-y-4">
            <Plot
              series={[{ points: res.curve.map((o) => [o.nr, o.tInd]), label: t.tInd }]}
              xLabel={t.speedRpm}
              yLabel={t.torqueNm}
              markers={[{ x: res.op.nr, y: res.op.tInd, label: t.op }, { x: (1 - res.mx.sMax) * res.ns, y: res.mx.tMax, label: "τmax" }]}
              height={280}
              exportName="induction-motor-torque-speed"
              ariaLabel={t.torqueCurve}
            />
            <Plot
              series={[{ points: res.curve.map((o) => [o.nr, lineI(o.i1mag)]), label: t.iLine, color: "#0ea5e9" }]}
              xLabel={t.speedRpm}
              yLabel={t.currentA}
              markers={[{ x: res.op.nr, y: lineI(res.op.i1mag) }]}
              height={220}
              exportName="induction-motor-current"
              ariaLabel={t.currentCurve}
            />
            <Plot
              series={[{ points: res.curve.filter((o) => o.pOut > 0).map((o) => [o.nr, o.eff * 100]), label: t.eff, color: "#22c55e" }]}
              xLabel={t.speedRpm}
              yLabel={t.effPct}
              xDomain={[0, res.ns]}
              markers={[{ x: res.op.nr, y: res.op.eff * 100 }]}
              height={220}
              exportName="induction-motor-efficiency"
              ariaLabel={t.effCurve}
            />
          </div>
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note tone="warn">{t.enter}</Note>
      )}
    </div>
  );
}
