"use client";
import { useState } from "react";
import { Plot, sample } from "./eng-plot";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, parseNum } from "./_eng-systems/num";
import { doSat, spCritical, spDeficit } from "./_eng-systems/sci";
import { Headline, Note, Qty, Working, statFit } from "./_eng-systems/ui";

const n = parseNum;

export default function StreeterPhelps({ t, c }: ToolProps) {
  const [qr, setQr] = useState("10");
  const [dor, setDor] = useState("8.0");
  const [lr, setLr] = useState("3");
  const [tr, setTr] = useState("20");
  const [qw, setQw] = useState("0.5");
  const [dow, setDow] = useState("1.0");
  const [lw, setLw] = useState("160");
  const [tw, setTw] = useState("25");
  const [bodType, setBodType] = useState<"ult" | "bod5">("ult");
  const [kd, setKd] = useState("0.23");
  const [kaMode, setKaMode] = useState<"given" | "oconnor">("given");
  const [ka, setKa] = useState("0.5");
  const [u, setU] = useState("0.3");
  const [depth, setDepth] = useState("2");
  const [std, setStd] = useState("5");
  const [axis, setAxis] = useState<"km" | "day">("km");

  const Qr = n(qr),
    Qw = n(qw),
    U = n(u);
  const Q = Qr + Qw;
  const Tm = (Qr * n(tr) + Qw * n(tw)) / Q;
  const kd20 = n(kd);
  const ka20 = kaMode === "given" ? n(ka) : (3.93 * Math.sqrt(U)) / n(depth) ** 1.5;
  const kdT = kd20 * 1.047 ** (Tm - 20);
  const kaT = ka20 * 1.024 ** (Tm - 20);
  const conv = (bod: number) => (bodType === "ult" ? bod : bod / (1 - Math.exp(-5 * kd20)));
  const L0 = (Qr * conv(n(lr)) + Qw * conv(n(lw))) / Q;
  const DOmix = (Qr * n(dor) + Qw * n(dow)) / Q;
  const sat = doSat(Tm);
  const D0 = sat - DOmix;
  const ok = Qr > 0 && Qw >= 0 && [n(dor), n(dow), n(lr), n(lw), n(tr), n(tw)].every((v) => Number.isFinite(v) && v >= 0) && kd20 > 0 && ka20 > 0 && U > 0 && Tm < 50;

  const res = (() => {
    if (!ok) return null;
    const p = { L0, D0, kd: kdT, ka: kaT };
    const cr = spCritical(p);
    const tEnd = Math.max(cr.tc * 4, 5 / kaT, 2);
    const toX = (d: number) => (axis === "km" ? U * 86.4 * d : d);
    const doCurve = sample((d) => sat - spDeficit(p, d), 0, tEnd, 300).map(([d, v]) => [toX(d), v] as [number, number]);
    const bodCurve = sample((d) => L0 * Math.exp(-kdT * d), 0, tEnd, 120).map(([d, v]) => [toX(d), v] as [number, number]);
    // where DO crosses the standard
    const S = n(std);
    let below: [number, number] | null = null;
    if (Number.isFinite(S) && sat - cr.dc < S) {
      const f = (d: number) => sat - spDeficit(p, d) - S;
      const bis = (a: number, b: number) => {
        for (let i = 0; i < 80; i++) {
          const m = (a + b) / 2;
          if (Math.sign(f(m)) === Math.sign(f(a))) a = m;
          else b = m;
        }
        return (a + b) / 2;
      };
      const t1 = f(0) > 0 ? bis(0, cr.tc) : 0;
      const t2 = bis(cr.tc, tEnd * 3);
      below = [t1, t2];
    }
    return { p, cr, doCurve, bodCurve, below, toX, S };
  })();

  return (
    <div className="space-y-4">
      <div className="text-sm font-medium text-text-primary">{t.river}</div>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Qty label={t.flow} value={qr} onChange={setQr} suffix="m³/s" />
        <Qty label={t.do} value={dor} onChange={setDor} suffix="mg/L" />
        <Qty label={bodType === "ult" ? t.bodU : t.bod5} value={lr} onChange={setLr} suffix="mg/L" />
        <Qty label={t.temp} value={tr} onChange={setTr} suffix="°C" />
      </Controls>
      <div className="text-sm font-medium text-text-primary">{t.waste}</div>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Qty label={t.flow} value={qw} onChange={setQw} suffix="m³/s" />
        <Qty label={t.do} value={dow} onChange={setDow} suffix="mg/L" />
        <Qty label={bodType === "ult" ? t.bodU : t.bod5} value={lw} onChange={setLw} suffix="mg/L" />
        <Qty label={t.temp} value={tw} onChange={setTw} suffix="°C" />
      </Controls>
      <Controls className="items-end">
        <Segmented value={bodType} onChange={setBodType} label={t.bodType} options={[{ value: "ult", label: t.ultimate }, { value: "bod5", label: "BOD5" }]} />
        <Segmented value={kaMode} onChange={setKaMode} label={t.kaFrom} options={[{ value: "given", label: t.given }, { value: "oconnor", label: "O'Connor-Dobbins" }]} />
        <Segmented value={axis} onChange={setAxis} label={t.axis} options={[{ value: "km", label: t.distance }, { value: "day", label: t.time }]} />
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Qty label={t.kd} value={kd} onChange={setKd} suffix="1/d" hint={t.kdHint} />
        {kaMode === "given" ? <Qty label={t.ka} value={ka} onChange={setKa} suffix="1/d" hint={t.kaHint} /> : <Qty label={t.depth} value={depth} onChange={setDepth} suffix="m" />}
        <Qty label={t.velocity} value={u} onChange={setU} suffix="m/s" />
        <Qty label={t.std} value={std} onChange={setStd} suffix="mg/L" />
      </Controls>
      {res ? (
        <>
          <Headline
            label={t.minDo}
            value={`${fmtNum(sat - res.cr.dc)} mg/L`}
            sub={fmt(t.minAt, { x: fmtNum(U * 86.4 * res.cr.tc), t: fmtNum(res.cr.tc) })}
            copy={String(sat - res.cr.dc)}
            c={c}
          />
          <Stats className={statFit}>
            <Stat label={t.dc} value={`${fmtNum(res.cr.dc)} mg/L`} />
            <Stat label="L0" value={`${fmtNum(L0)} mg/L`} hint={t.mixed} />
            <Stat label="D0" value={`${fmtNum(D0)} mg/L`} hint={fmt(t.doMix, { d: fmtNum(DOmix) })} />
            <Stat label={t.sat} value={`${fmtNum(sat)} mg/L`} hint={fmt(t.atT, { t: fmtNum(Tm) })} />
            <Stat label="kd, ka" value={`${fmtNum(kdT, 3)}, ${fmtNum(kaT, 3)}`} hint={fmt(t.ratio, { f: fmtNum(kaT / kdT) })} />
            {res.below && <Stat label={t.belowStd} value={`${fmtNum(U * 86.4 * res.below[0])} - ${fmtNum(U * 86.4 * res.below[1])} km`} />}
          </Stats>
          {res.below ? <Note tone="warn">{fmt(t.violates, { s: fmtNum(res.S) })}</Note> : null}
          {sat - res.cr.dc < 0 && <Note tone="warn">{t.anoxic}</Note>}
          <div className="panel space-y-4">
            <Plot
              series={[{ points: res.doCurve, label: t.doLine }]}
              xLabel={axis === "km" ? t.xKm : t.xDay}
              yLabel={t.doAxis}
              yDomain={[0, Math.max(sat, n(dor), DOmix) * 1.1]}
              hLines={[{ value: sat, label: t.sat }, ...(Number.isFinite(res.S) ? [{ value: res.S, label: t.std, color: "#ef4444" }] : [])]}
              markers={[{ x: res.toX(res.cr.tc), y: sat - res.cr.dc, label: t.critical }]}
              height={300}
              exportName="streeter-phelps-do-sag"
              ariaLabel={t.doLine}
            />
            <Plot series={[{ points: res.bodCurve, label: t.bodLine, color: "#a855f7" }]} xLabel={axis === "km" ? t.xKm : t.xDay} yLabel={t.bodAxis} height={200} exportName="streeter-phelps-bod" ariaLabel={t.bodLine} />
          </div>
          <Working
            title={t.working}
            lines={[
              bodType === "bod5" && `L = BOD5 / (1 - e^(-5 kd)) (${t.at20})`,
              `L0 = (Qr Lr + Qw Lw) / (Qr + Qw) = ${fmtNum(L0)} mg/L,  DO = ${fmtNum(DOmix)} mg/L,  T = ${fmtNum(Tm)} °C`,
              `DOsat(${fmtNum(Tm)} °C) = ${fmtNum(sat)} mg/L  (Benson-Krause),  D0 = ${fmtNum(D0)} mg/L`,
              kaMode === "oconnor" && `ka,20 = 3.93 u^0.5 / H^1.5 = ${fmtNum(ka20)} 1/d`,
              `kd = ${fmtNum(kd20)} × 1.047^(T - 20) = ${fmtNum(kdT)} 1/d,  ka = ${fmtNum(ka20)} × 1.024^(T - 20) = ${fmtNum(kaT)} 1/d`,
              `D(t) = kd L0 / (ka - kd) (e^(-kd t) - e^(-ka t)) + D0 e^(-ka t)`,
              `tc = 1/(ka - kd) ln[(ka/kd)(1 - D0 (ka - kd) / (kd L0))] = ${fmtNum(res.cr.tc)} d`,
              `Dc = (kd/ka) L0 e^(-kd tc) = ${fmtNum(res.cr.dc)} mg/L,  xc = u tc = ${fmtNum(U * 86.4 * res.cr.tc)} km`,
            ]}
          />
          {res.cr.tc === 0 && <Note>{t.noSag}</Note>}
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note tone="warn">{t.enter}</Note>
      )}
    </div>
  );
}
