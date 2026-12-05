"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { NumberField } from "@/components/ui/NumberField";
import { Plot, sample } from "./eng-plot";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, fmtSI } from "./_eng-electrical/num";
import { MM2, areaMm2, awgDiameter, awgName, rhoAt, vdrop } from "./_eng-electrical/circuits";
import { Headline, Note, Qty, U, Working, qv, statFit } from "./_eng-electrical/ui";

type Sys = "dc" | "1ph" | "3ph";
const AWGS = Array.from({ length: 24 }, (_, i) => i - 3); // 4/0 .. 20

export default function VoltageDrop({ t, c }: ToolProps) {
  const [sys, setSys] = useState<Sys>("1ph");
  const [v, setV] = useState("230");
  const [i, setI] = useState("32");
  const [len, setLen] = useState("40");
  const [lu, setLu] = useState("m");
  const [metal, setMetal] = useState<"cu" | "al">("cu");
  const [std, setStd] = useState<"mm2" | "awg">("mm2");
  const [mm2, setMm2] = useState("6");
  const [awg, setAwg] = useState("10");
  const [temp, setTemp] = useState("70");
  const [pf, setPf] = useState("0.9");
  const [x, setX] = useState("0.08");
  const [nPar, setNPar] = useState<number | null>(1);
  const [maxPct, setMaxPct] = useState("3");

  const V = qv(v, U.volt, "1"),
    I = qv(i, U.amp, "1"),
    Lm = qv(len, U.meter, lu);
  const PF = sys === "dc" ? 1 : Number(pf);
  const T = Number(temp);
  const n = nPar ?? 1;
  const A = std === "mm2" ? Number(mm2) : areaMm2(awgDiameter(Number(awg)));
  const rho = rhoAt(metal, T);
  const r = rho / (A * 1e-6) / n; // Ω/m per conductor path
  const xm = sys === "dc" ? 0 : (qv(x, undefined, undefined) * 1e-3) / n; // Ω/m
  const ok = V > 0 && I > 0 && Lm > 0 && A > 0 && PF > 0 && PF <= 1 && Number.isFinite(T) && Number.isFinite(xm);
  const vd = ok ? vdrop(sys, I, Lm, r, xm, PF) : NaN;
  const pct = (vd / V) * 100;
  const k = sys === "3ph" ? Math.sqrt(3) : 2;
  const loss = (sys === "3ph" ? 3 : 2) * I * I * r * Lm;
  const lim = Number(maxPct);

  // minimum area for the limit (includes reactance term, solved for r)
  const vdMax = (lim / 100) * V;
  const sin = Math.sqrt(Math.max(0, 1 - PF * PF));
  const rNeed = (vdMax / (k * I * Lm) - xm * sin) / PF; // Ω/m per path
  const aNeed = rNeed > 0 ? rho / rNeed / n / 1e-6 : Infinity;
  const mmPick = MM2.find((s) => s >= aNeed * 0.9999);
  const awgPick = [...AWGS].reverse().find((g) => areaMm2(awgDiameter(g)) >= aNeed * 0.9999);

  const unitLen = lu === "ft" ? 0.3048 : lu === "km" ? 1000 : 1;
  const curve = ok ? sample((L) => (vdrop(sys, I, L * unitLen, r, xm, PF) / V) * 100, 0, (Lm / unitLen) * 2, 60) : [];

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={sys}
          onChange={setSys}
          label={t.system}
          options={[
            { value: "dc", label: "DC" },
            { value: "1ph", label: t.single },
            { value: "3ph", label: t.three },
          ]}
        />
        <Segmented
          value={metal}
          onChange={setMetal}
          label={t.material}
          options={[
            { value: "cu", label: t.copper },
            { value: "al", label: t.aluminium },
          ]}
        />
        <Segmented
          value={std}
          onChange={setStd}
          label={t.sizeStd}
          options={[
            { value: "mm2", label: "mm²" },
            { value: "awg", label: "AWG" },
          ]}
        />
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Qty label={sys === "3ph" ? t.vl : t.v} value={v} onChange={setV} suffix="V" />
        <Qty label={t.current} value={i} onChange={setI} suffix="A" />
        <Qty label={t.length} value={len} onChange={setLen} units={U.meter} unit={lu} onUnit={setLu} hint={t.lengthHint} />
        {std === "mm2" ? (
          <Select label={t.size} value={mm2} onChange={setMm2} options={MM2.map((s) => ({ value: String(s), label: `${s} mm²` }))} />
        ) : (
          <Select label={t.size} value={awg} onChange={setAwg} options={AWGS.map((g) => ({ value: String(g), label: `${awgName(g)} AWG (${fmtNum(areaMm2(awgDiameter(g)), 3)} mm²)` }))} />
        )}
        <Qty label={t.temp} value={temp} onChange={setTemp} suffix="°C" hint={t.tempHint} />
        {sys !== "dc" && <Qty label={t.pf} value={pf} onChange={setPf} invalid={!(PF > 0 && PF <= 1)} />}
        {sys !== "dc" && <Qty label={t.reactance} value={x} onChange={setX} suffix="mΩ/m" hint={t.reactanceHint} />}
        <NumberField label={t.parallel} value={nPar} onChange={setNPar} min={1} max={20} />
        <Qty label={t.limit} value={maxPct} onChange={setMaxPct} suffix="%" />
      </Controls>
      {ok ? (
        <>
          <Headline label={t.drop} value={`${fmtSI(vd, "V")} (${pct.toFixed(2)}%)`} sub={fmt(pct <= lim ? t.within : t.over, { l: lim })} copy={String(vd)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.atLoad} value={fmtSI(V - vd, "V")} />
            <Stat label={t.loss} value={fmtSI(loss, "W")} hint={sys === "dc" ? undefined : t.lossHint} />
            <Stat label={t.rPer} value={`${fmtNum(r * 1000)} mΩ/m`} hint={fmt(t.atT, { t: T })} />
            <Stat label={t.minSize} value={mmPick ? `${mmPick} mm²` : t.none} hint={awgPick !== undefined ? fmt(t.orAwg, { g: awgName(awgPick), a: fmtNum(aNeed, 3) }) : fmt(t.need, { a: fmtNum(aNeed, 3) })} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel">
              <Plot
                series={[{ points: curve, label: t.drop }]}
                hLines={[{ value: lim, label: `${lim}%`, color: "#ef4444" }]}
                markers={[{ x: Lm / unitLen, y: pct }]}
                xLabel={fmt(t.lenAxis, { u: lu })}
                yLabel={t.pctAxis}
                height={280}
                exportName="voltage-drop"
                ariaLabel={t.drop}
              />
            </div>
            <Working
              title={t.working}
              lines={[
                `ρ(${T} °C) = ${fmtNum(rho * 1e8)} × 10⁻⁸ Ω·m`,
                `r = ρ / A${n > 1 ? " / n" : ""} = ${fmtNum(r * 1000)} mΩ/m`,
                sys === "dc" ? `Vd = 2 × I × L × r` : sys === "1ph" ? `Vd = 2 × I × L × (r cos φ + x sin φ)` : `Vd = √3 × I × L × (r cos φ + x sin φ)`,
                `   = ${fmtNum(k)} × ${fmtNum(I)} × ${fmtNum(Lm)} × (${fmtNum(r)}${sys === "dc" ? "" : ` × ${PF} + ${fmtNum(xm)} × ${fmtNum(sin)}`}) = ${fmtSI(vd, "V")}`,
                `%Vd = ${fmtNum(vd)} / ${fmtNum(V)} = ${pct.toFixed(2)}%`,
              ]}
            />
          </div>
        </>
      ) : (
        <Note tone="warn">{t.enter}</Note>
      )}
      <Note tone="warn">{t.disclaimer}</Note>
    </div>
  );
}
