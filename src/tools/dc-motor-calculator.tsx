"use client";
import { useState } from "react";
import { Plot } from "./eng-plot";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, fmtSI, parseNum } from "./_eng-systems/num";
import { type DcParams, type DcType, dcAtIa, dcConstant, dcIaForTorque } from "./_eng-systems/machines";
import { Headline, Note, Qty, Table, Working, statFit } from "./_eng-systems/ui";

const n = parseNum;

export default function DcMotor({ t, c }: ToolProps) {
  const [type, setType] = useState<DcType>("shunt");
  const [vt, setVt] = useState("250");
  const [ra, setRa] = useState("0.06");
  const [rf, setRf] = useState("50");
  const [rs, setRs] = useState("0.04");
  const [nRef, setNRef] = useState("1200");
  const [iRef, setIRef] = useState("0");
  const [pRot, setPRot] = useState("0");
  const [by, setBy] = useState<"current" | "torque">("current");
  const [iIn, setIIn] = useState("100");
  const [tq, setTq] = useState("150");

  const onType = (v: DcType) => {
    setType(v);
    if (v === "series") {
      setNRef("1000");
      setIRef("50");
      setIIn("50");
    } else {
      setNRef("1200");
      setIRef("0");
      setIIn("100");
    }
  };

  const p: DcParams = { type, vt: n(vt), ra: n(ra), rf: n(rf), rs: n(rs), nRef: n(nRef), iRef: n(iRef) || 0, pRot: n(pRot) || 0 };
  const rArm = type === "series" ? p.ra + p.rs : p.ra;
  const ifield = type === "shunt" ? p.vt / p.rf : 0;
  const okBase = p.vt > 0 && p.ra >= 0 && p.nRef > 0 && (type !== "shunt" || p.rf > 0) && (type !== "series" || (p.rs >= 0 && p.iRef > 0)) && p.vt - p.iRef * rArm > 0;
  const k = okBase ? dcConstant(p) : NaN;
  const ia = by === "current" ? n(iIn) - ifield : dcIaForTorque(p, n(tq));
  const ok = okBase && k > 0 && ia > 0 && p.vt - ia * rArm > 0;

  const res = (() => {
    if (!ok) return null;
    const op = dcAtIa(p, ia);
    const stall = rArm > 0 ? p.vt / rArm : Infinity;
    const iHi = Math.min(stall * 0.999, Math.max(2.5 * ia, type === "series" ? 3 * p.iRef : 0));
    const iLo = type === "series" ? Math.max(0.15 * Math.min(ia, p.iRef), 1e-3) : 0;
    const curve = Array.from({ length: 201 }, (_, i) => dcAtIa(p, iLo + ((iHi - iLo) * i) / 200));
    return { op, stall, curve };
  })();

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={type}
          onChange={onType}
          label={t.type}
          options={[
            { value: "shunt", label: t.shunt },
            { value: "series", label: t.series },
            { value: "pm", label: t.pm },
          ]}
        />
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Qty label={t.vt} value={vt} onChange={setVt} suffix="V" />
        <Qty label={t.ra} value={ra} onChange={setRa} suffix="Ω" hint={t.raHint} />
        {type === "shunt" && <Qty label={t.rf} value={rf} onChange={setRf} suffix="Ω" hint={fmt(t.ifIs, { i: fmtNum(ifield) })} />}
        {type === "series" && <Qty label={t.rs} value={rs} onChange={setRs} suffix="Ω" />}
        <Qty label={t.pRot} value={pRot} onChange={setPRot} suffix="W" />
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Qty label={type === "series" ? t.nRated : t.nRef} value={nRef} onChange={setNRef} suffix="rpm" />
        <Qty label={type === "series" ? t.iRated : t.iRef} value={iRef} onChange={setIRef} suffix="A" hint={type === "series" ? undefined : t.iRefHint} />
      </Controls>
      <Controls className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Segmented value={by} onChange={setBy} label={t.solveBy} options={[{ value: "current", label: t.byCurrent }, { value: "torque", label: t.byTorque }]} />
        {by === "current" ? <Qty label={t.iLine} value={iIn} onChange={setIIn} suffix="A" /> : <Qty label={t.tLoad} value={tq} onChange={setTq} suffix="N·m" />}
      </Controls>
      {res ? (
        <>
          <Headline label={t.speed} value={`${fmtNum(res.op.n)} rpm`} sub={fmt(t.speedSub, { t: fmtNum(res.op.tInd), ia: fmtNum(res.op.ia) })} copy={String(res.op.n)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.ea} value={`${fmtNum(res.op.ea)} V`} />
            <Stat label={t.tInd} value={`${fmtNum(res.op.tInd)} N·m`} />
            <Stat label={t.tOut} value={`${fmtNum(res.op.tOut)} N·m`} />
            <Stat label={t.pOut} value={fmtSI(res.op.pOut, "W")} hint={fmt(t.hp, { hp: fmtNum(res.op.pOut / 745.7) })} />
            <Stat label={t.eff} value={`${fmtNum(res.op.eff * 100)} %`} />
            <Stat label={t.iStart} value={`${fmtNum(res.stall + ifield)} A`} hint={t.iStartHint} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel min-w-0">
              <div className="mb-2 text-sm font-medium text-text-primary">{t.flow}</div>
              <Table
                head={[t.quantity, t.value]}
                rows={[
                  [t.pIn, fmtSI(res.op.pIn, "W")],
                  [t.pArm, fmtSI(res.op.ia * res.op.ia * rArm, "W")],
                  ...(type === "shunt" ? [[t.pField, fmtSI(p.vt * ifield, "W")]] : []),
                  [t.pConv, fmtSI(res.op.pConv, "W")],
                  [t.pRot, fmtSI(p.pRot, "W")],
                  [t.pOut, fmtSI(res.op.pOut, "W")],
                ]}
              />
            </div>
            <Working
              title={t.working}
              lines={[
                type === "series" ? `Ks = (VT - I (RA + RS)) / (ω I) = ${fmtNum(k)} V·s/(rad·A)` : `Kφ = (VT - I RA) / ω = ${fmtNum(k)} V·s/rad`,
                type === "shunt" && `IF = VT / RF = ${fmtNum(ifield)} A,  IA = IL - IF = ${fmtNum(res.op.ia)} A`,
                by === "torque" && (type === "series" ? `IA = √(τ / Ks) = ${fmtNum(res.op.ia)} A` : `IA = τ / Kφ = ${fmtNum(res.op.ia)} A`),
                `EA = VT - IA ${type === "series" ? "(RA + RS)" : "RA"} = ${fmtNum(res.op.ea)} V`,
                type === "series" ? `ω = EA / (Ks IA) = ${fmtNum(res.op.w)} rad/s = ${fmtNum(res.op.n)} rpm` : `ω = EA / Kφ = ${fmtNum(res.op.w)} rad/s = ${fmtNum(res.op.n)} rpm`,
                `τind = ${type === "series" ? "Ks IA²" : "Kφ IA"} = ${fmtNum(res.op.tInd)} N·m`,
                `Pconv = EA IA = ${fmtSI(res.op.pConv, "W")},  η = Pout / Pin = ${fmtNum(res.op.eff * 100)} %`,
              ]}
            />
          </div>
          <div className="panel space-y-4">
            <Plot
              series={[{ points: res.curve.map((o) => [o.tInd, o.n]), label: t.speed }]}
              xLabel={t.torqueNm}
              yLabel={t.speedRpm}
              markers={[{ x: res.op.tInd, y: res.op.n, label: t.op }]}
              height={280}
              exportName="dc-motor-speed-torque"
              ariaLabel={t.curve}
            />
            <Plot
              series={[{ points: res.curve.filter((o) => o.pOut > 0).map((o) => [o.tInd, o.eff * 100]), label: t.eff, color: "#22c55e" }]}
              xLabel={t.torqueNm}
              yLabel={t.effPct}
              markers={[{ x: res.op.tInd, y: res.op.eff * 100 }]}
              height={220}
              exportName="dc-motor-efficiency"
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
