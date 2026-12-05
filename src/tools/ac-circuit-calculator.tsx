"use client";
import { useState } from "react";
import { Check, Controls, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { type C, cabs, carg, cdiv, cmul, cx, deg, fmtC, fmtNum, fmtSI } from "./_eng-electrical/num";
import { power, rlcImpedance } from "./_eng-electrical/circuits";
import { type Phasor, PhasorPlot, PowerTriangle } from "./_eng-electrical/phasor";
import { Headline, Note, Qty, Table, U, Working, qv, statFit } from "./_eng-electrical/ui";

export default function AcCircuit({ t, c }: ToolProps) {
  const [conn, setConn] = useState<"series" | "parallel">("series");
  const [v, setV] = useState("230");
  const [f, setF] = useState("50");
  const [fu, setFu] = useState("1");
  const [useR, setUseR] = useState(true);
  const [useL, setUseL] = useState(true);
  const [useC, setUseC] = useState(true);
  const [r, setR] = useState("40");
  const [ru, setRu] = useState("1");
  const [l, setL] = useState("200");
  const [lu, setLu] = useState("m");
  const [cap, setCap] = useState("50");
  const [cu, setCu] = useState("u");

  const V = qv(v, U.volt, "1"),
    F = qv(f, U.hz, fu);
  const R = useR ? qv(r, U.ohm, ru) : null,
    L = useL ? qv(l, U.henry, lu) : null,
    Cc = useC ? qv(cap, U.farad, cu) : null;
  const w = 2 * Math.PI * F;
  const ok = V > 0 && F > 0 && (R == null || R > 0) && (L == null || L > 0) && (Cc == null || Cc > 0) && (useR || useL || useC);
  const Z = ok ? rlcImpedance(conn, F, R, L, Cc) : cx(NaN);
  const Vp = cx(V);
  const I = cdiv(Vp, Z);
  const pw = power(Vp, I);
  const XL = L != null ? w * L : NaN,
    XC = Cc != null ? 1 / (w * Cc) : NaN;
  const f0 = L != null && Cc != null ? 1 / (2 * Math.PI * Math.sqrt(L * Cc)) : NaN;
  const phi = deg(carg(Z));
  const nature = Math.abs(phi) < 0.01 ? t.resistive : phi > 0 ? t.inductive : t.capacitive;

  // element phasors
  const elems: { name: string; z: C }[] = [];
  if (R != null) elems.push({ name: "R", z: cx(R) });
  if (L != null) elems.push({ name: "L", z: cx(0, XL) });
  if (Cc != null) elems.push({ name: "C", z: cx(0, -XC) });
  const rows = elems.map((e) => {
    const ve = conn === "series" ? cmul(I, e.z) : Vp;
    const ie = conn === "series" ? I : cdiv(Vp, e.z);
    return { ...e, ve, ie };
  });

  // phasor arrows: series = voltages head-to-tail plus I scaled; parallel = currents head-to-tail plus V scaled
  const phasors: Phasor[] = [];
  if (ok) {
    if (conn === "series") {
      let acc = cx(0);
      const cols = ["#22c55e", "#f59e0b", "#a855f7"];
      rows.forEach((r, i) => {
        phasors.push({ z: r.ve, from: acc, label: `V${r.name}`, color: cols[i] });
        acc = { re: acc.re + r.ve.re, im: acc.im + r.ve.im };
      });
      phasors.push({ z: Vp, label: "V", color: "var(--color-text-primary)" });
      const k = (V / Math.max(cabs(I), 1e-30)) * 0.6;
      phasors.push({ z: { re: I.re * k, im: I.im * k }, label: "I", color: "#0ea5e9" });
    } else {
      let acc = cx(0);
      const cols = ["#22c55e", "#f59e0b", "#a855f7"];
      rows.forEach((r, i) => {
        phasors.push({ z: r.ie, from: acc, label: `I${r.name}`, color: cols[i] });
        acc = { re: acc.re + r.ie.re, im: acc.im + r.ie.im };
      });
      phasors.push({ z: I, label: "I", color: "#0ea5e9" });
      const k = (cabs(I) / V) * 0.6;
      phasors.push({ z: { re: V * k, im: 0 }, label: "V", color: "var(--color-text-primary)" });
    }
  }

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={conn}
          onChange={setConn}
          label={t.connection}
          options={[
            { value: "series", label: t.series },
            { value: "parallel", label: t.parallel },
          ]}
        />
        <Check label="R" v={useR} set={setUseR} />
        <Check label="L" v={useL} set={setUseL} />
        <Check label="C" v={useC} set={setUseC} />
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Qty label={t.voltage} value={v} onChange={setV} suffix="V" hint={t.rms} />
        <Qty label={t.freq} value={f} onChange={setF} units={U.hz} unit={fu} onUnit={setFu} />
        {useR && <Qty label="R" value={r} onChange={setR} units={U.ohm} unit={ru} onUnit={setRu} />}
        {useL && <Qty label="L" value={l} onChange={setL} units={U.henry} unit={lu} onUnit={setLu} />}
        {useC && <Qty label="C" value={cap} onChange={setCap} units={U.farad} unit={cu} onUnit={setCu} />}
      </Controls>
      {ok ? (
        <>
          <Headline label={t.impedance} value={`${fmtSI(cabs(Z), "Ω")} ∠ ${phi.toFixed(2)}°`} sub={`${fmtC(Z, "Ω")} · ${nature}`} copy={`${cabs(Z)}`} c={c} />
          <Stats className={statFit}>
            <Stat label={t.current} value={fmtSI(cabs(I), "A")} hint={`∠ ${deg(carg(I)).toFixed(2)}°`} />
            <Stat label={t.pf} value={fmtNum(pw.pf, 4)} hint={pw.Q > 1e-12 ? t.lagging : pw.Q < -1e-12 ? t.leading : t.unity} />
            <Stat label={t.P} value={fmtSI(pw.P, "W")} />
            <Stat label={t.Q} value={fmtSI(pw.Q, "var")} />
            <Stat label={t.S} value={fmtSI(pw.S, "VA")} />
            {L != null && <Stat label="XL" value={fmtSI(XL, "Ω")} />}
            {Cc != null && <Stat label="XC" value={fmtSI(XC, "Ω")} />}
            {Number.isFinite(f0) && <Stat label={t.f0} value={fmtSI(f0, "Hz")} />}
          </Stats>
          <Table
            head={[t.element, t.impedance, conn === "series" ? t.voltageAcross : t.currentThrough, t.angle, t.power]}
            rows={rows.map((r) => {
              const q = conn === "series" ? r.ve : r.ie;
              const s = power(r.ve, r.ie);
              return [r.name, fmtC(r.z, "Ω", 4), fmtSI(cabs(q), conn === "series" ? "V" : "A"), `${deg(carg(q)).toFixed(2)}°`, r.name === "R" ? fmtSI(s.P, "W") : fmtSI(s.Q, "var")];
            })}
          />
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel">
              <div className="mb-2 text-sm font-medium text-text-primary">{t.phasors}</div>
              <PhasorPlot phasors={phasors} aria={t.phasors} exportName="ac-phasors" />
              <p className="mt-1 text-xs text-text-tertiary">{conn === "series" ? t.phasorHintS : t.phasorHintP}</p>
            </div>
            <div className="panel">
              <div className="mb-2 text-sm font-medium text-text-primary">{t.triangle}</div>
              <PowerTriangle
                P={pw.P}
                Q={pw.Q}
                labels={{ P: `P = ${fmtSI(pw.P, "W")}`, Q: `Q = ${fmtSI(pw.Q, "var")}`, S: `S = ${fmtSI(pw.S, "VA")}`, phi: `φ = ${deg(pw.angle).toFixed(1)}°` }}
                aria={t.triangle}
                exportName="ac-power-triangle"
              />
            </div>
          </div>
          <Working
            title={t.working}
            lines={[
              `ω = 2π f = ${fmtNum(w)} rad/s`,
              L != null && `XL = ω L = ${fmtSI(XL, "Ω")}`,
              Cc != null && `XC = 1 / (ω C) = ${fmtSI(XC, "Ω")}`,
              conn === "series" ? `Z = R + j(XL - XC) = ${fmtC(Z, "Ω")}` : `1/Z = 1/R + 1/(jXL) + 1/(-jXC)  ->  Z = ${fmtC(Z, "Ω")}`,
              `I = V / Z = ${fmtNum(V)} / ${fmtSI(cabs(Z), "Ω")} = ${fmtSI(cabs(I), "A")}`,
              `P = V I cos φ = ${fmtSI(pw.P, "W")},  Q = V I sin φ = ${fmtSI(pw.Q, "var")}`,
              Number.isFinite(f0) && `f0 = 1 / (2π √(L C)) = ${fmtSI(f0, "Hz")}`,
            ]}
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note tone="warn">{t.enter}</Note>
      )}
    </div>
  );
}
