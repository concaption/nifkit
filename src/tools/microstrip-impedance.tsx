"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Diagram, Plot, sample } from "./eng-plot";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, fmtSI, parseNum } from "./_eng-systems/num";
import { C0, coax, microstrip, solveMonotone, stripline, twinWire } from "./_eng-systems/comms";
import { Headline, Note, Qty, Working, statFit } from "./_eng-systems/ui";
import { Txt } from "./_eng-systems/draw";

type Line = "micro" | "strip" | "coax" | "twin";
const n = parseNum;

function Section({ kind, aria }: { kind: Line; aria: string }) {
  const ink = "var(--color-text-primary)";
  const metal = "var(--color-brand-primary)";
  const diel = "var(--color-surface-section)";
  return (
    <Diagram width={360} height={200} ariaLabel={aria} exportName={`${kind}-cross-section`}>
      {kind === "micro" && (
        <g>
          <rect x={30} y={90} width={300} height={70} fill={diel} stroke={ink} />
          <rect x={30} y={160} width={300} height={10} fill={metal} />
          <rect x={140} y={80} width={80} height={10} fill={metal} />
          <Txt at={[180, 66]} size={12}>w</Txt>
          <Txt at={[345, 125]} size={12}>h</Txt>
          <Txt at={[240, 72]} size={12}>t</Txt>
          <Txt at={[80, 125]} size={12}>εr</Txt>
        </g>
      )}
      {kind === "strip" && (
        <g>
          <rect x={30} y={40} width={300} height={120} fill={diel} stroke={ink} />
          <rect x={30} y={30} width={300} height={10} fill={metal} />
          <rect x={30} y={160} width={300} height={10} fill={metal} />
          <rect x={140} y={95} width={80} height={10} fill={metal} />
          <Txt at={[180, 82]} size={12}>w</Txt>
          <Txt at={[345, 100]} size={12}>b</Txt>
          <Txt at={[80, 100]} size={12}>εr</Txt>
        </g>
      )}
      {kind === "coax" && (
        <g>
          <circle cx={180} cy={100} r={80} fill={metal} />
          <circle cx={180} cy={100} r={70} fill={diel} stroke={ink} />
          <circle cx={180} cy={100} r={20} fill={metal} />
          <Txt at={[180, 135]} size={12}>d</Txt>
          <Txt at={[180, 50]} size={12}>D</Txt>
          <Txt at={[230, 100]} size={12}>εr</Txt>
        </g>
      )}
      {kind === "twin" && (
        <g>
          <circle cx={130} cy={100} r={34} fill={diel} stroke={ink} />
          <circle cx={230} cy={100} r={34} fill={diel} stroke={ink} />
          <circle cx={130} cy={100} r={18} fill={metal} />
          <circle cx={230} cy={100} r={18} fill={metal} />
          <line x1={130} y1={160} x2={230} y2={160} stroke={ink} />
          <Txt at={[180, 175]} size={12}>s</Txt>
          <Txt at={[130, 100]} size={11} color="var(--color-surface-card)">d</Txt>
        </g>
      )}
    </Diagram>
  );
}

export default function LineImpedance({ t, c }: ToolProps) {
  const [kind, setKind] = useState<Line>("micro");
  const [mode, setMode] = useState<"analyze" | "synth">("analyze");
  const [lu, setLu] = useState<"mm" | "mil">("mm");
  const [w, setW] = useState("3.06");
  const [h, setH] = useState("1.6");
  const [th, setTh] = useState("0.035");
  const [er, setEr] = useState("4.4");
  const [b, setB] = useState("1.6");
  const [d, setD] = useState("0.81");
  const [D, setDD] = useState("2.95");
  const [s, setS] = useState("1.2");
  const [z0t, setZ0t] = useState("50");
  const [len, setLen] = useState("100");

  const k = lu === "mm" ? 1 : 0.0254; // to mm
  const onUnit = (v: "mm" | "mil") => {
    if (v === lu) return;
    const f = v === "mil" ? 1 / 0.0254 : 0.0254;
    const cv = (x: string) => (Number.isFinite(n(x)) ? String(+(n(x) * f).toPrecision(4)) : x);
    [
      [w, setW],
      [h, setH],
      [th, setTh],
      [b, setB],
      [d, setD],
      [D, setDD],
      [s, setS],
      [len, setLen],
    ].forEach(([val, set]) => (set as (x: string) => void)(cv(val as string)));
    setLu(v);
  };
  const ER = n(er);
  const L = (v: string) => n(v) * k;
  const onKind = (v: Line) => {
    setKind(v);
    if (v === "coax") setEr("2.25");
    else if (v === "twin") setEr("2");
    else setEr("4.4");
  };

  // geometry -> impedance function of the swept dimension
  const zOf = (x: number) => {
    if (kind === "micro") return microstrip(x, L(h), L(th) || 0, ER);
    if (kind === "strip") return stripline(x, L(b), L(th) || 0, ER);
    if (kind === "coax") return coax(L(d), x, ER);
    return twinWire(L(d), x, ER);
  };
  const sweepLabel = kind === "coax" ? "D" : kind === "twin" ? "s" : "w";
  const Z0T = n(z0t);
  const baseOk = ER >= 1 && (kind === "micro" ? L(h) > 0 && (L(th) || 0) >= 0 : kind === "strip" ? L(b) > 0 && (L(th) || 0) < L(b) : L(d) > 0);
  let x = kind === "coax" ? L(D) : kind === "twin" ? L(s) : L(w);
  let synthErr = false;
  if (baseOk && mode === "synth") {
    if (!(Z0T > 0)) synthErr = true;
    else if (kind === "coax") x = L(d) * Math.exp((Z0T * Math.sqrt(ER)) / 59.9585);
    else if (kind === "twin") x = L(d) * Math.cosh((Z0T * Math.sqrt(ER)) / 119.917);
    else {
      const ref = kind === "micro" ? L(h) : L(b);
      x = solveMonotone((v) => zOf(v).z0, Z0T, ref * 1e-3, ref * 100);
      if (!(Math.abs(zOf(x).z0 - Z0T) < 0.05)) synthErr = true;
    }
  }
  const ok = baseOk && !synthErr && x > 0 && (kind !== "coax" || x > L(d)) && (kind !== "twin" || x > L(d)) && (kind !== "strip" || x > 0);

  const res = (() => {
    if (!ok) return null;
    const r = zOf(x);
    const vf = 1 / Math.sqrt(r.eeff);
    const delayPsMm = (Math.sqrt(r.eeff) / C0) * 1e-3 * 1e12;
    const cpm = Math.sqrt(r.eeff) / (C0 * r.z0); // F/m
    const lpm = (r.z0 * Math.sqrt(r.eeff)) / C0; // H/m
    const ref = kind === "micro" ? L(h) : kind === "strip" ? L(b) : L(d);
    const lo = kind === "coax" || kind === "twin" ? ref * 1.05 : ref * 0.05;
    const hi = kind === "coax" ? ref * 20 : kind === "twin" ? ref * 10 : ref * 10;
    const curve = sample((v) => zOf(v).z0, lo, hi, 200, true).map(([a, z]) => [a / k, z] as [number, number]);
    return { ...r, vf, delayPsMm, cpm, lpm, curve };
  })();

  const lenMm = n(len) * k;
  const unit = lu;
  const fmtLen = (mm: number) => `${fmtNum(mm / k)} ${unit}`;

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.type}
          value={kind}
          onChange={(v) => onKind(v as Line)}
          options={(["micro", "strip", "coax", "twin"] as Line[]).map((v) => ({ value: v, label: t["k_" + v] }))}
          containerClassName="w-full sm:w-60"
        />
        <Segmented value={mode} onChange={setMode} label={t.mode} options={[{ value: "analyze", label: t.analyze }, { value: "synth", label: t.synth }]} />
        <Segmented value={lu} onChange={onUnit} label={t.units} options={[{ value: "mm", label: "mm" }, { value: "mil", label: "mil" }]} />
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {mode === "synth" && <Qty label={t.z0Target} value={z0t} onChange={setZ0t} suffix="Ω" />}
        {kind === "micro" && mode === "analyze" && <Qty label={t.w} value={w} onChange={setW} suffix={unit} />}
        {kind === "micro" && <Qty label={t.h} value={h} onChange={setH} suffix={unit} />}
        {kind === "strip" && mode === "analyze" && <Qty label={t.w} value={w} onChange={setW} suffix={unit} />}
        {kind === "strip" && <Qty label={t.b} value={b} onChange={setB} suffix={unit} />}
        {(kind === "micro" || kind === "strip") && <Qty label={t.t} value={th} onChange={setTh} suffix={unit} hint={t.tHint} />}
        {(kind === "coax" || kind === "twin") && <Qty label={t.d} value={d} onChange={setD} suffix={unit} />}
        {kind === "coax" && mode === "analyze" && <Qty label={t.D} value={D} onChange={setDD} suffix={unit} />}
        {kind === "twin" && mode === "analyze" && <Qty label={t.s} value={s} onChange={setS} suffix={unit} hint={t.sHint} />}
        <Qty label={kind === "twin" ? t.erEff : t.er} value={er} onChange={setEr} />
        <Qty label={t.len} value={len} onChange={setLen} suffix={unit} />
      </Controls>
      {res ? (
        <>
          {mode === "synth" ? (
            <Headline label={fmt(t.dimFor, { x: sweepLabel, z: fmtNum(Z0T) })} value={fmtLen(x)} sub={fmt(t.check, { z: fmtNum(res.z0) })} copy={String(x / k)} c={c} />
          ) : (
            <Headline label={t.z0} value={`${fmtNum(res.z0)} Ω`} sub={kind === "micro" || kind === "strip" ? fmt(t.ratioIs, { r: fmtNum(x / (kind === "micro" ? L(h) : L(b))) }) : undefined} copy={String(res.z0)} c={c} />
          )}
          <Stats className={statFit}>
            <Stat label={t.eeff} value={fmtNum(res.eeff)} />
            <Stat label={t.vf} value={`${fmtNum(res.vf * 100)} %`} hint={t.vfHint} />
            <Stat label={t.delay} value={`${fmtNum(res.delayPsMm * k)} ps/${unit}`} hint={fmt(t.perInch, { p: fmtNum(res.delayPsMm * 25.4) })} />
            <Stat label={t.total} value={fmtSI(res.delayPsMm * lenMm * 1e-12, "s")} hint={fmtLen(lenMm)} />
            <Stat label={t.cap} value={`${fmtNum(res.cpm * 1e12)} pF/m`} />
            <Stat label={t.ind} value={`${fmtNum(res.lpm * 1e9)} nH/m`} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel min-w-0">
              <Section kind={kind} aria={t["k_" + kind]} />
            </div>
            <Working
              title={t.working}
              lines={[
                kind === "micro" && `u = w / h = ${fmtNum(x / L(h))}  (Hammerstad-Jensen, ${t.thick})`,
                kind === "micro" && `Z01(u) = (η0 / 2π) ln(F(u)/u + √(1 + 4/u²)),  F(u) = 6 + (2π - 6) e^-(30.666/u)^0.7528`,
                kind === "micro" && `εeff = (εr + 1)/2 + (εr - 1)/2 (1 + 10/u)^(-ab) = ${fmtNum(res.eeff)}`,
                kind === "micro" && `Z0 = Z01 / √εeff = ${fmtNum(res.z0)} Ω`,
                kind === "strip" && `Z0 = (30 / √εr) ln[1 + (4/π)(b - t)/w' ((8/π)(b - t)/w' + √(((8/π)(b - t)/w')² + 6.27))] = ${fmtNum(res.z0)} Ω  (Wheeler)`,
                kind === "coax" && `Z0 = (η0 / 2π√εr) ln(D/d) = (59.96 / √${fmtNum(ER)}) ln(${fmtNum(x / L(d))}) = ${fmtNum(res.z0)} Ω`,
                kind === "twin" && `Z0 = (η0 / π√εeff) acosh(s/d) = (119.9 / √${fmtNum(ER)}) acosh(${fmtNum(x / L(d))}) = ${fmtNum(res.z0)} Ω`,
                `v = c / √εeff = ${fmtNum(res.vf)} c,  td = √εeff / c`,
                `C' = √εeff / (c Z0),  L' = Z0 √εeff / c`,
              ]}
            />
          </div>
          <div className="panel">
            <Plot
              series={[{ points: res.curve, label: "Z0" }]}
              xLog
              xLabel={fmt(t.sweep, { x: sweepLabel, u: unit })}
              yLabel="Z0 (Ω)"
              markers={[{ x: x / k, y: res.z0 }]}
              hLines={[{ value: 50, label: "50 Ω" }]}
              height={260}
              exportName={`${kind}-impedance-sweep`}
              ariaLabel={t.sweepAria}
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
