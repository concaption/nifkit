"use client";
import { useState } from "react";
import { type Pt, Plot } from "./eng-plot";
import { Check, Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { eNearest, fmtNum, fmtSI } from "./_eng-electrical/num";
import { astable, astableDesign, monostable } from "./_eng-electrical/circuits";
import { Headline, Note, Qty, U, Working, qv, statFit } from "./_eng-electrical/ui";

function astableWave(vcc: number, r1: number, r2: number, c: number, diode: boolean, cycles = 3) {
  const t1 = (diode ? r1 : r1 + r2) * c,
    t2 = r2 * c;
  const { tH, tL } = astable(r1, r2, c, diode);
  const cap: Pt[] = [],
    out: Pt[] = [];
  let t0 = 0;
  const n = 60;
  for (let k = 0; k < cycles; k++) {
    for (let i = 0; i <= n; i++) {
      const tt = (tH * i) / n;
      cap.push([t0 + tt, vcc - (vcc - vcc / 3) * Math.exp(-tt / t1)]);
    }
    out.push([t0, 0], [t0, vcc], [t0 + tH, vcc], [t0 + tH, 0]);
    t0 += tH;
    for (let i = 0; i <= n; i++) {
      const tt = (tL * i) / n;
      cap.push([t0 + tt, ((2 * vcc) / 3) * Math.exp(-tt / t2)]);
    }
    out.push([t0 + tL, 0]);
    t0 += tL;
  }
  return { cap, out };
}
function monoWave(vcc: number, r: number, c: number) {
  const T = monostable(r, c);
  const pre = T * 0.2;
  const cap: Pt[] = [[0, 0], [pre, 0]],
    out: Pt[] = [[0, 0], [pre, 0], [pre, vcc], [pre + T, vcc], [pre + T, 0], [pre + T * 1.5, 0]];
  for (let i = 0; i <= 80; i++) {
    const tt = (T * i) / 80;
    cap.push([pre + tt, vcc * (1 - Math.exp(-tt / (r * c)))]);
  }
  cap.push([pre + T, 0], [pre + T * 1.5, 0]);
  const trig: Pt[] = [[0, vcc], [pre, vcc], [pre, 0], [pre + T * 0.05, 0], [pre + T * 0.05, vcc], [pre + T * 1.5, vcc]];
  return { cap, out, trig };
}

export default function Timer555({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"astable" | "mono" | "design">("astable");
  const [vcc, setVcc] = useState("9");
  const [r1, setR1] = useState("1");
  const [r1u, setR1u] = useState("k");
  const [r2, setR2] = useState("10");
  const [r2u, setR2u] = useState("k");
  const [cap, setCap] = useState("10");
  const [capU, setCapU] = useState("u");
  const [diode, setDiode] = useState(false);
  const [f, setF] = useState("1");
  const [fu, setFu] = useState("k");
  const [duty, setDuty] = useState("60");

  const Vcc = qv(vcc, U.volt, "1");
  const R1 = qv(r1, U.ohm, r1u),
    R2 = qv(r2, U.ohm, r2u),
    C = qv(cap, U.farad, capU);
  const F = qv(f, U.hz, fu),
    D = qv(duty, undefined, undefined) / 100;
  const vOk = Vcc > 0;

  let body = null;
  if (mode === "astable") {
    if (R1 > 0 && R2 > 0 && C > 0 && vOk) {
      const a = astable(R1, R2, C, diode);
      const w = astableWave(Vcc, R1, R2, C, diode);
      body = (
        <>
          <Headline label={t.freq} value={fmtSI(a.f, "Hz")} sub={fmt(t.dutyIs, { d: (a.duty * 100).toFixed(2) })} copy={String(a.f)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.period} value={fmtSI(a.T, "s")} />
            <Stat label={t.high} value={fmtSI(a.tH, "s")} />
            <Stat label={t.low} value={fmtSI(a.tL, "s")} />
            <Stat label={t.duty} value={`${(a.duty * 100).toFixed(2)}%`} />
          </Stats>
          <div className="panel">
            <Plot
              series={[
                { points: w.out, label: t.output },
                { points: w.cap, label: t.capV, color: "#0ea5e9" },
              ]}
              hLines={[
                { value: Vcc / 3, label: "1/3 Vcc" },
                { value: (2 * Vcc) / 3, label: "2/3 Vcc" },
              ]}
              yDomain={[-Vcc * 0.05, Vcc * 1.1]}
              xLabel={t.time}
              yLabel={t.volts}
              height={300}
              exportName="555-astable"
              ariaLabel={t.wave}
            />
          </div>
          <Working
            title={t.working}
            lines={[
              diode ? `tH = ln2 × R1 × C = 0.693 × ${fmtNum(R1)} × ${fmtNum(C)} = ${fmtSI(a.tH, "s")}` : `tH = ln2 × (R1 + R2) × C = 0.693 × ${fmtNum(R1 + R2)} × ${fmtNum(C)} = ${fmtSI(a.tH, "s")}`,
              `tL = ln2 × R2 × C = 0.693 × ${fmtNum(R2)} × ${fmtNum(C)} = ${fmtSI(a.tL, "s")}`,
              `f = 1 / (tH + tL) = ${fmtSI(a.f, "Hz")}${diode ? "" : `   (= 1.443 / ((R1 + 2 R2) C))`}`,
              `D = tH / T = ${(a.duty * 100).toFixed(2)}%`,
            ]}
          />
          {R1 < 1000 && <Note tone="warn">{t.r1Low}</Note>}
        </>
      );
    }
  } else if (mode === "mono") {
    if (R1 > 0 && C > 0 && vOk) {
      const T = monostable(R1, C);
      const w = monoWave(Vcc, R1, C);
      body = (
        <>
          <Headline label={t.pulse} value={fmtSI(T, "s")} copy={String(T)} c={c} />
          <div className="panel">
            <Plot
              series={[
                { points: w.trig, label: t.trigger, color: "#a855f7", dashed: true },
                { points: w.out, label: t.output },
                { points: w.cap, label: t.capV, color: "#0ea5e9" },
              ]}
              hLines={[{ value: (2 * Vcc) / 3, label: "2/3 Vcc" }]}
              yDomain={[-Vcc * 0.05, Vcc * 1.1]}
              xLabel={t.time}
              yLabel={t.volts}
              height={300}
              exportName="555-monostable"
              ariaLabel={t.wave}
            />
          </div>
          <Working title={t.working} lines={[`T = ln3 × R × C = 1.0986 × ${fmtNum(R1)} × ${fmtNum(C)} = ${fmtSI(T, "s")}`]} />
        </>
      );
    }
  } else {
    if (F > 0 && D > 0 && D < 1 && C > 0) {
      const d = astableDesign(F, D, C, diode);
      if (!d) body = <Note tone="warn">{t.dutyLimit}</Note>;
      else {
        const s1 = eNearest(d.r1, "E24").closest,
          s2 = eNearest(d.r2, "E24").closest;
        const a = astable(s1, s2, C, diode);
        body = (
          <>
            <Headline label={t.exactR} value={`R1 = ${fmtSI(d.r1, "Ω")}, R2 = ${fmtSI(d.r2, "Ω")}`} />
            <Stats className={statFit}>
              <Stat label={t.stdR1} value={fmtSI(s1, "Ω")} />
              <Stat label={t.stdR2} value={fmtSI(s2, "Ω")} />
              <Stat label={t.actualF} value={fmtSI(a.f, "Hz")} hint={`${(((a.f - F) / F) * 100).toFixed(2)}%`} />
              <Stat label={t.actualD} value={`${(a.duty * 100).toFixed(2)}%`} />
            </Stats>
            <Working
              title={t.working}
              lines={[
                `T = 1/f = ${fmtSI(1 / F, "s")}, tH = D × T = ${fmtSI(D / F, "s")}, tL = ${fmtSI((1 - D) / F, "s")}`,
                `R2 = tL / (ln2 × C) = ${fmtSI(d.r2, "Ω")}`,
                diode ? `R1 = tH / (ln2 × C) = ${fmtSI(d.r1, "Ω")}` : `R1 = tH / (ln2 × C) - R2 = ${fmtSI(d.r1, "Ω")}`,
              ]}
            />
            {d.r1 < 1000 && <Note tone="warn">{t.r1Low}</Note>}
          </>
        );
      }
    }
  }

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={mode}
          onChange={setMode}
          label={t.mode}
          options={[
            { value: "astable", label: t.astable },
            { value: "mono", label: t.mono },
            { value: "design", label: t.design },
          ]}
        />
        {mode !== "mono" && <Check label={t.diode} v={diode} set={setDiode} />}
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {mode !== "design" && <Qty label={t.vcc} value={vcc} onChange={setVcc} suffix="V" />}
        {mode === "design" ? (
          <>
            <Qty label={t.freq} value={f} onChange={setF} units={U.hz} unit={fu} onUnit={setFu} />
            <Qty label={t.duty} value={duty} onChange={setDuty} suffix="%" hint={diode ? t.dutyAny : t.dutyAbove50} />
          </>
        ) : (
          <Qty label={mode === "mono" ? "R" : "R1"} value={r1} onChange={setR1} units={U.ohm} unit={r1u} onUnit={setR1u} />
        )}
        {mode === "astable" && <Qty label="R2" value={r2} onChange={setR2} units={U.ohm} unit={r2u} onUnit={setR2u} />}
        <Qty label="C" value={cap} onChange={setCap} units={U.farad} unit={capU} onUnit={setCapU} />
      </Controls>
      {body ?? <Note tone="warn">{t.enter}</Note>}
      <Note>{t.note}</Note>
    </div>
  );
}
