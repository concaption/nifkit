"use client";
import { type ReactNode, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Diagram, Plot, sample } from "./eng-plot";
import { Check, Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { type C, cabs, carg, cdiv, cinv, cx, cadd, deg, fmtNum, fmtSI } from "./_eng-electrical/num";
import { Dot, Gnd, OpAmp, Part, Terminal, Wire } from "./_eng-electrical/draw";
import { Headline, Note, Qty, U, Working, qv, statFit } from "./_eng-electrical/ui";

type Cfg = "inv" | "noninv" | "follower" | "diff" | "sum" | "int" | "deriv";
const CFGS: Cfg[] = ["inv", "noninv", "follower", "diff", "sum", "int", "deriv"];
type V = { v: string; u: string };

// op-amp tip at (320,150): inverting pin (240,132), non-inverting pin (240,168)
const OUT: [number, number] = [320, 150];
function Out({ v }: { v: string }) {
  return (
    <>
      <Wire pts={[OUT, [380, 150]]} />
      <Dot at={[340, 150]} />
      <Terminal at={[384, 150]} label={v} side="end" />
    </>
  );
}
function Fb({ kind, label, value, y = 60, extra }: { kind: "R" | "C"; label: string; value: string; y?: number; extra?: ReactNode }) {
  return (
    <>
      <Wire pts={[[200, 132], [200, y]]} />
      <Part a={[200, y]} b={[340, y]} kind={kind} label={label} value={value} />
      <Wire pts={[[340, y], [340, 150]]} />
      {extra}
    </>
  );
}

function Schematic({ cfg, val, aria, withRf, withRs }: { cfg: Cfg; val: (k: string) => string; aria: string; withRf: boolean; withRs: boolean }) {
  const H = cfg === "diff" || cfg === "sum" ? 310 : 260;
  const invIn = (
    <>
      <Wire pts={[[200, 132], [240, 132]]} />
      <Dot at={[200, 132]} />
    </>
  );
  const nonGnd = (
    <>
      <Wire pts={[[240, 168], [225, 168], [225, 200]]} />
      <Gnd at={[225, 200]} />
    </>
  );
  let body: ReactNode = null;
  if (cfg === "inv") {
    body = (
      <>
        <Terminal at={[40, 132]} label="Vin" />
        <Part a={[40, 132]} b={[200, 132]} kind="R" label="Rin" value={val("rin")} labelSide={-1} />
        {invIn}
        <Fb kind="R" label="Rf" value={val("rf")} />
        {nonGnd}
      </>
    );
  } else if (cfg === "noninv") {
    body = (
      <>
        <Terminal at={[40, 230]} label="Vin" />
        <Wire pts={[[40, 230], [225, 230], [225, 168], [240, 168]]} />
        <Part a={[200, 132]} b={[90, 132]} kind="R" label="Rg" value={val("rg")} />
        <Wire pts={[[90, 132], [90, 170]]} />
        <Gnd at={[90, 170]} />
        {invIn}
        <Fb kind="R" label="Rf" value={val("rf")} />
      </>
    );
  } else if (cfg === "follower") {
    body = (
      <>
        <Terminal at={[40, 168]} label="Vin" />
        <Wire pts={[[40, 168], [240, 168]]} />
        <Wire pts={[[340, 150], [340, 70], [220, 70], [220, 132], [240, 132]]} />
      </>
    );
  } else if (cfg === "diff") {
    body = (
      <>
        <Terminal at={[40, 132]} label="V1" />
        <Part a={[40, 132]} b={[200, 132]} kind="R" label="R1" value={val("r1")} labelSide={-1} />
        {invIn}
        <Fb kind="R" label="R2" value={val("r2")} />
        <Terminal at={[40, 210]} label="V2" />
        <Part a={[40, 210]} b={[215, 210]} kind="R" label="R3" value={val("r3")} />
        <Wire pts={[[215, 210], [215, 168], [240, 168]]} />
        <Dot at={[215, 210]} />
        <Part a={[215, 210]} b={[215, 280]} kind="R" label="R4" value={val("r4")} labelSide={-1} />
        <Gnd at={[215, 280]} />
      </>
    );
  } else if (cfg === "sum") {
    const ys = [90, 132, 220];
    body = (
      <>
        {ys.map((y, i) => (
          <g key={i}>
            <Terminal at={[30, y]} label={`V${i + 1}`} />
            <Part a={[30, y]} b={[170, y]} kind="R" label={`R${i + 1}`} value={val("r" + (i + 1))} labelSide={1} />
            <Wire pts={[[170, y], [200, y]]} />
          </g>
        ))}
        <Wire pts={[[200, 60], [200, 220]]} />
        <Dot at={[200, 90]} />
        <Wire pts={[[200, 132], [240, 132]]} />
        <Dot at={[200, 132]} />
        <Part a={[200, 60]} b={[340, 60]} kind="R" label="Rf" value={val("rf")} />
        <Wire pts={[[340, 60], [340, 150]]} />
        <Wire pts={[[240, 168], [225, 168], [225, 180]]} />
        <Gnd at={[225, 180]} />
      </>
    );
  } else if (cfg === "int") {
    body = (
      <>
        <Terminal at={[40, 132]} label="Vin" />
        <Part a={[40, 132]} b={[200, 132]} kind="R" label="Rin" value={val("rin")} labelSide={-1} />
        {invIn}
        <Fb
          kind="C"
          label="C"
          value={val("c")}
          y={70}
          extra={
            withRf ? (
              <>
                <Wire pts={[[200, 70], [200, 20]]} />
                <Part a={[200, 20]} b={[340, 20]} kind="R" label="" value={`Rf ${val("rf")}`} labelSide={-1} />
                <Wire pts={[[340, 20], [340, 70]]} />
                <Dot at={[200, 70]} />
                <Dot at={[340, 70]} />
              </>
            ) : null
          }
        />
        {nonGnd}
      </>
    );
  } else {
    body = (
      <>
        <Terminal at={[30, 132]} label="Vin" />
        {withRs ? (
          <>
            <Part a={[30, 132]} b={[110, 132]} kind="R" label="Rs" value={val("rs")} labelSide={-1} />
            <Part a={[110, 132]} b={[200, 132]} kind="C" label="C" value={val("c")} labelSide={-1} />
          </>
        ) : (
          <Part a={[30, 132]} b={[200, 132]} kind="C" label="C" value={val("c")} labelSide={-1} />
        )}
        {invIn}
        <Fb kind="R" label="Rf" value={val("rf")} />
        {nonGnd}
      </>
    );
  }
  return (
    <Diagram width={460} height={H} ariaLabel={aria} exportName={`op-amp-${cfg}`}>
      {body}
      <OpAmp at={OUT} />
      <Out v="Vout" />
    </Diagram>
  );
}

const R0: Record<string, V> = {
  rin: { v: "10", u: "k" },
  rf: { v: "100", u: "k" },
  rg: { v: "10", u: "k" },
  r1: { v: "10", u: "k" },
  r2: { v: "47", u: "k" },
  r3: { v: "10", u: "k" },
  r4: { v: "47", u: "k" },
  rs: { v: "1", u: "k" },
  c: { v: "10", u: "n" },
};

export default function OpAmpCalc({ t, c }: ToolProps) {
  const [cfg, setCfg] = useState<Cfg>("inv");
  const [r, setR] = useState(R0);
  const [vin, setVin] = useState<string[]>(["0.5", "0.8", "-0.2"]);
  const [rail, setRail] = useState("15");
  const [f, setF] = useState("1");
  const [fu, setFu] = useState("k");
  const [withRf, setWithRf] = useState(true);
  const [withRs, setWithRs] = useState(true);
  const val = (k: string) => (k === "c" ? qv(r.c.v, U.farad, r.c.u) : qv(r[k].v, U.ohm, r[k].u));
  const sv = (k: string) => fmtSI(val(k), k === "c" ? "F" : "Ω", 3);
  const V = vin.map((x) => qv(x, U.volt, "1"));
  const Vs = qv(rail, U.volt, "1");
  const F = qv(f, U.hz, fu);
  const sat = Vs > 0 ? Vs : Infinity;

  const rIn = (k: string, label: string, hint?: string) => (
    <Qty
      key={k}
      label={label}
      value={r[k].v}
      onChange={(v) => setR((o) => ({ ...o, [k]: { ...o[k], v } }))}
      units={k === "c" ? U.farad : U.ohm}
      unit={r[k].u}
      onUnit={(u) => setR((o) => ({ ...o, [k]: { ...o[k], u } }))}
      hint={hint}
    />
  );
  const vIn = (i: number, label: string) => <Qty key={"v" + i} label={label} value={vin[i]} onChange={(v) => setVin((o) => o.map((x, j) => (j === i ? v : x)))} suffix="V" />;

  // ---- results
  let gain = NaN;
  let vout = NaN;
  let zin = "";
  let lines: (string | false)[] = [];
  let bode: ((f: number) => C) | null = null;
  let fMarks: { x: number; label: string }[] = [];
  const Rin = val("rin"),
    Rf = val("rf"),
    Cc = val("c");
  switch (cfg) {
    case "inv":
      gain = -Rf / Rin;
      vout = gain * V[0];
      zin = fmtSI(Rin, "Ω");
      lines = [`G = -Rf / Rin = -${fmtNum(Rf)} / ${fmtNum(Rin)} = ${fmtNum(gain)}`, `Vout = G × Vin = ${fmtNum(gain)} × ${fmtNum(V[0])} = ${fmtSI(vout, "V")}`];
      break;
    case "noninv": {
      const Rg = val("rg");
      gain = 1 + Rf / Rg;
      vout = gain * V[0];
      zin = t.veryHigh;
      lines = [`G = 1 + Rf / Rg = 1 + ${fmtNum(Rf)} / ${fmtNum(Rg)} = ${fmtNum(gain)}`, `Vout = ${fmtNum(gain)} × ${fmtNum(V[0])} = ${fmtSI(vout, "V")}`];
      break;
    }
    case "follower":
      gain = 1;
      vout = V[0];
      zin = t.veryHigh;
      lines = [`Vout = Vin = ${fmtSI(vout, "V")}`];
      break;
    case "diff": {
      const R1 = val("r1"),
        R2 = val("r2"),
        R3 = val("r3"),
        R4 = val("r4");
      const a2 = (R4 / (R3 + R4)) * (1 + R2 / R1);
      gain = R2 / R1;
      vout = V[1] * a2 - V[0] * (R2 / R1);
      zin = `${fmtSI(R1, "Ω")} / ${fmtSI(R3 + R4, "Ω")}`;
      const cm = a2 - R2 / R1;
      lines = [
        `Vout = V2 × R4/(R3+R4) × (1 + R2/R1) - V1 × R2/R1`,
        `     = ${fmtNum(V[1])} × ${fmtNum(a2)} - ${fmtNum(V[0])} × ${fmtNum(R2 / R1)} = ${fmtSI(vout, "V")}`,
        `${t.cmGain} = ${fmtNum(cm)}${Math.abs(cm) > 1e-9 ? `  (${t.mismatch})` : ""}`,
      ];
      break;
    }
    case "sum": {
      const Rs = [val("r1"), val("r2"), val("r3")];
      vout = -Rf * (V[0] / Rs[0] + V[1] / Rs[1] + V[2] / Rs[2]);
      gain = -Rf / Rs[0];
      zin = Rs.map((x) => fmtSI(x, "Ω", 3)).join(", ");
      lines = [`Vout = -Rf × (V1/R1 + V2/R2 + V3/R3)`, `     = -${fmtNum(Rf)} × (${V.map((v, i) => `${fmtNum(v)}/${fmtNum(Rs[i])}`).join(" + ")})`, `     = ${fmtSI(vout, "V")}`];
      break;
    }
    case "int": {
      const w = (fr: number) => 2 * Math.PI * fr;
      bode = (fr: number) => {
        const zc = cx(0, -1 / (w(fr) * Cc));
        const zf = withRf ? cinv(cadd(cinv(zc), cx(1 / Rf))) : zc;
        return cdiv(zf, cx(-Rin));
      };
      gain = cabs(bode(F));
      vout = gain * V[0];
      zin = fmtSI(Rin, "Ω");
      const fu1 = 1 / (2 * Math.PI * Rin * Cc);
      fMarks = [{ x: fu1, label: "f(unity)" }];
      if (withRf) fMarks.push({ x: 1 / (2 * Math.PI * Rf * Cc), label: "fc" });
      lines = [
        `Vout(t) = -1/(Rin C) ∫ Vin dt`,
        `f(unity) = 1 / (2π Rin C) = ${fmtSI(fu1, "Hz")}`,
        withRf && `fc = 1 / (2π Rf C) = ${fmtSI(1 / (2 * Math.PI * Rf * Cc), "Hz")}, DC gain = -Rf/Rin = ${fmtNum(-Rf / Rin)}`,
        `|G| at ${fmtSI(F, "Hz")} = ${fmtNum(gain)}  (${(20 * Math.log10(gain)).toFixed(2)} dB, ${deg(carg(bode(F))).toFixed(1)}°)`,
      ];
      break;
    }
    case "deriv": {
      const Rs = val("rs");
      const w = (fr: number) => 2 * Math.PI * fr;
      bode = (fr: number) => {
        const zi = cadd(cx(0, -1 / (w(fr) * Cc)), cx(withRs ? Rs : 0));
        return cdiv(cx(-Rf), zi);
      };
      gain = cabs(bode(F));
      vout = gain * V[0];
      zin = withRs ? `≥ ${fmtSI(Rs, "Ω")}` : t.falls;
      const fu1 = 1 / (2 * Math.PI * Rf * Cc);
      fMarks = [{ x: fu1, label: "f(unity)" }];
      if (withRs) fMarks.push({ x: 1 / (2 * Math.PI * Rs * Cc), label: "fc" });
      lines = [
        `Vout(t) = -Rf C × dVin/dt`,
        `f(unity) = 1 / (2π Rf C) = ${fmtSI(fu1, "Hz")}`,
        withRs && `fc = 1 / (2π Rs C) = ${fmtSI(1 / (2 * Math.PI * Rs * Cc), "Hz")}, HF gain = -Rf/Rs = ${fmtNum(-Rf / Rs)}`,
        `|G| at ${fmtSI(F, "Hz")} = ${fmtNum(gain)}  (${(20 * Math.log10(gain)).toFixed(2)} dB, ${deg(carg(bode(F))).toFixed(1)}°)`,
      ];
      break;
    }
  }
  const ac = cfg === "int" || cfg === "deriv";
  const ok = Number.isFinite(vout);
  const clipped = Math.abs(vout) > sat;
  const fc0 = fMarks[0]?.x ?? 1;

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select label={t.config} value={cfg} onChange={(v) => setCfg(v as Cfg)} options={CFGS.map((k) => ({ value: k, label: t["c_" + k] }))} />
        <Qty label={t.rail} value={rail} onChange={setRail} suffix="V" hint={t.railHint} />
        {ac && <Qty label={t.freq} value={f} onChange={setF} units={U.hz} unit={fu} onUnit={setFu} />}
        {cfg === "int" && <Check label={t.addRf} v={withRf} set={setWithRf} />}
        {cfg === "deriv" && <Check label={t.addRs} v={withRs} set={setWithRs} />}
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cfg === "diff" ? [vIn(0, "V1"), vIn(1, "V2")] : cfg === "sum" ? [vIn(0, "V1"), vIn(1, "V2"), vIn(2, "V3")] : vIn(0, ac ? t.vinPeak : "Vin")}
        {(cfg === "inv" || cfg === "int") && rIn("rin", "Rin")}
        {cfg === "noninv" && rIn("rg", "Rg", t.rgHint)}
        {cfg === "diff" && [rIn("r1", "R1"), rIn("r2", "R2"), rIn("r3", "R3"), rIn("r4", "R4")]}
        {cfg === "sum" && [rIn("r1", "R1"), rIn("r2", "R2"), rIn("r3", "R3")]}
        {(cfg === "int" || cfg === "deriv") && rIn("c", "C")}
        {cfg === "deriv" && withRs && rIn("rs", "Rs")}
        {cfg !== "follower" && cfg !== "diff" && (cfg !== "int" || withRf) && rIn("rf", "Rf")}
      </Controls>
      {ok ? (
        <>
          <Headline
            label={ac ? t.voutPeak : t.vout}
            value={clipped ? `${fmtSI(Math.sign(vout) * sat, "V")} (${t.clipped})` : fmtSI(vout, "V")}
            sub={clipped ? fmt(t.ideal, { v: fmtSI(vout, "V") }) : undefined}
            copy={String(vout)}
            c={c}
          />
          <Stats className={statFit}>
            {cfg !== "sum" && <Stat label={cfg === "diff" ? t.diffGain : t.gain} value={`${fmtNum(gain)} V/V`} hint={`${(20 * Math.log10(Math.abs(gain))).toFixed(2)} dB`} />}
            <Stat label={t.zin} value={zin} />
            {cfg === "inv" || cfg === "noninv" ? <Stat label={t.noiseGain} value={fmtNum(1 + Rf / (cfg === "inv" ? Rin : val("rg")))} hint={t.noiseHint} /> : null}
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel">
              <Schematic cfg={cfg} val={sv} aria={t["c_" + cfg]} withRf={withRf} withRs={withRs} />
            </div>
            <div className="space-y-4">
              <Working title={t.working} lines={lines} />
              {clipped && <Note tone="warn">{t.clipNote}</Note>}
            </div>
          </div>
          {bode && (
            <div className="panel">
              <Plot
                series={[{ points: sample((x) => 20 * Math.log10(cabs(bode!(x))), fc0 / 1000, fc0 * 1000, 300, true), label: t.magnitude }]}
                xLog
                xLabel={t.freqHz}
                yLabel={t.gainDb}
                vLines={fMarks.map((m) => ({ value: m.x, label: m.label }))}
                markers={[{ x: F, y: 20 * Math.log10(gain), label: fmtSI(F, "Hz") }]}
                hLines={[{ value: 0, label: "0 dB" }]}
                height={300}
                exportName={`op-amp-${cfg}-bode`}
                ariaLabel={t.magnitude}
              />
            </div>
          )}
        </>
      ) : (
        <Note tone="warn">{t.enter}</Note>
      )}
      <Note>{t.idealNote}</Note>
    </div>
  );
}
