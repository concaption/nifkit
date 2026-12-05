"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Plot, type Pt } from "./eng-plot";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, fmtSI } from "./_eng-systems/num";
import { type ModKind, type ModParams, besselJ, modSample, spectrum } from "./_eng-systems/comms";
import { Note, Qty, Table, U, Working, qv, statFit } from "./_eng-systems/ui";

const DIGITAL: ModKind[] = ["ask", "fsk", "psk"];

export default function Modulation({ t }: ToolProps) {
  const [kind, setKind] = useState<ModKind>("am");
  const [fc, setFc] = useState("10");
  const [fcu, setFcu] = useState("k");
  const [fm, setFm] = useState("1");
  const [fmu, setFmu] = useState("k");
  const [ac, setAc] = useState("1");
  const [m, setM] = useState(0.6);
  const [bits, setBits] = useState("1011001");
  const [rb, setRb] = useState("2");
  const [rbu, setRbu] = useState("k");
  const [dev, setDev] = useState("2");
  const [devu, setDevu] = useState("k");

  const dig = DIGITAL.includes(kind);
  const isAngle = kind === "fm" || kind === "pm";
  const p: ModParams = { kind, fc: qv(fc, U.hz, fcu), fm: qv(fm, U.hz, fmu), ac: Number(ac), m, bits: bits.replace(/[^01]/g, ""), rb: qv(rb, U.hz, rbu), dfsk: qv(dev, U.hz, devu) };
  const ok = p.fc > 0 && p.ac > 0 && (dig ? p.rb > 0 && p.bits.length > 0 && p.bits.length <= 64 && (kind !== "fsk" || (p.dfsk > 0 && p.dfsk < p.fc)) : p.fm > 0 && p.fm < p.fc);

  const res = useMemo(() => {
    if (!ok) return null;
    const window = dig ? p.bits.length / p.rb : 3 / p.fm;
    const nT = 2400;
    const msg: Pt[] = [],
      y: Pt[] = [],
      env: Pt[] = [];
    for (let i = 0; i <= nT; i++) {
      const tt = (window * i) / nT;
      const s = modSample(p, tt);
      msg.push([tt * 1e3, s.msg]);
      y.push([tt * 1e3, s.y]);
      if (kind === "am") env.push([tt * 1e3, p.ac * (1 + p.m * s.msg)]);
    }
    // bandwidth estimate for the spectrum span
    const beta = kind === "fm" || kind === "pm" ? p.m : 0;
    const bw = dig ? (kind === "fsk" ? 2 * p.dfsk + 2 * p.rb : 2 * p.rb) : isAngle ? 2 * (beta + 1) * p.fm : 2 * p.fm;
    const fMax = p.fc + Math.max(bw * 2.5, dig ? 6 * p.rb : 4 * p.fm);
    const N = 16384;
    const fs = 4 * fMax;
    const x = new Float64Array(N);
    for (let i = 0; i < N; i++) x[i] = modSample(p, i / fs).y;
    const sp = spectrum(x, fs);
    const peak = Math.max(...sp.map((s) => s.a)) || 1;
    const lo = Math.max(0, p.fc - (fMax - p.fc));
    const spec: Pt[] = sp.filter((s) => s.f >= lo && s.f <= fMax).map((s) => [s.f, Math.max(-80, 20 * Math.log10(s.a / peak + 1e-12))]);
    return { msg, y, env, spec, bw, lo, fMax };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok, kind, fc, fcu, fm, fmu, ac, m, bits, rb, rbu, dev, devu]);

  const indexLabel = kind === "am" ? t.mAm : kind === "fm" ? t.beta : kind === "pm" ? t.kp : "";
  const besselRows = isAngle ? Array.from({ length: 12 }, (_, n) => [n, besselJ(n, m)] as const).filter(([n, v]) => n < 3 || Math.abs(v) >= 0.01) : [];

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          label={t.scheme}
          value={kind}
          onChange={(v) => {
            setKind(v as ModKind);
            if (v === "fm" || v === "pm") setM(2);
            else if (v === "am") setM(0.6);
          }}
          options={(["am", "dsb", "fm", "pm", "ask", "fsk", "psk"] as ModKind[]).map((k) => ({ value: k, label: t["k_" + k] }))}
        />
        <Qty label={t.fc} value={fc} onChange={setFc} units={U.hz} unit={fcu} onUnit={setFcu} />
        <Qty label={t.ac} value={ac} onChange={setAc} suffix="V" />
        {!dig && <Qty label={t.fm} value={fm} onChange={setFm} units={U.hz} unit={fmu} onUnit={setFmu} />}
        {dig && <Qty label={t.rb} value={rb} onChange={setRb} units={U.hz.map((u) => ({ ...u, label: u.label.replace("Hz", "bit/s") }))} unit={rbu} onUnit={setRbu} />}
      </Controls>
      {(kind === "am" || isAngle || dig) && (
        <Controls className="grid items-start gap-4 sm:grid-cols-2">
          {(kind === "am" || isAngle) && (
            <Slider label={indexLabel} value={m} onChange={setM} min={kind === "am" ? 0 : 0} max={kind === "am" ? 1.5 : 10} step={0.05} showValue formatValue={(v) => fmtNum(v, 3)} />
          )}
          {dig && (
            <div className="min-w-0">
              <label className="label" htmlFor="mod-bits">
                {t.bits}
              </label>
              <input id="mod-bits" dir="ltr" className="field font-mono" value={bits} onChange={(e) => setBits(e.target.value)} maxLength={64} />
            </div>
          )}
          {kind === "fsk" && <Qty label={t.dev} value={dev} onChange={setDev} units={U.hz} unit={devu} onUnit={setDevu} hint={t.devHint} />}
        </Controls>
      )}
      {res ? (
        <>
          <Stats className={statFit}>
            <Stat label={t.bw} value={fmtSI(res.bw, "Hz")} hint={dig ? (kind === "fsk" ? t.bwFsk : t.bwNull) : isAngle ? t.carson : t.bwAm} />
            {kind === "am" && <Stat label={t.eff} value={`${fmtNum(((m * m) / (2 + m * m)) * 100)} %`} hint={t.effHint} />}
            {kind === "am" && <Stat label={t.sideband} value={`${fmtNum((p.ac * m) / 2)} V`} hint={t.sidebandHint} />}
            {isAngle && <Stat label={t.dfPeak} value={fmtSI(m * p.fm, "Hz")} hint={kind === "fm" ? "Δf = β fm" : "Δf = kp fm"} />}
            {kind === "fsk" && <Stat label={t.h} value={fmtNum((2 * p.dfsk) / p.rb)} hint="h = 2Δf / Rb" />}
            {dig && <Stat label={t.tb} value={fmtSI(1 / p.rb, "s")} />}
          </Stats>
          {kind === "am" && m > 1 && <Note tone="warn">{t.overmod}</Note>}
          <div className="panel space-y-4">
            <Plot series={[{ points: res.msg, label: dig ? t.data : t.message, color: "#64748b" }]} xLabel={t.timeMs} yLabel={t.amplitude} height={170} exportName={`modulation-${kind}-message`} ariaLabel={t.message} />
            <Plot
              series={[{ points: res.y, label: t.modulated, width: 1.4 }, ...(kind === "am" ? [{ points: res.env, label: t.envelope, color: "#f59e0b", dashed: true }] : [])]}
              xLabel={t.timeMs}
              yLabel={t.amplitude}
              height={240}
              exportName={`modulation-${kind}-waveform`}
              ariaLabel={t.modulated}
            />
            <Plot
              series={[{ points: res.spec, label: t.spectrum, color: "#0ea5e9", width: 1.4 }]}
              xLabel={t.freqHz}
              yLabel={t.relDb}
              yDomain={[-80, 5]}
              vLines={[{ value: p.fc, label: "fc" }]}
              height={240}
              exportName={`modulation-${kind}-spectrum`}
              ariaLabel={t.spectrum}
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Working
              title={t.working}
              lines={[
                kind === "am" && `s(t) = Ac [1 + m cos(2π fm t)] cos(2π fc t)`,
                kind === "am" && `${t.sidebandsAt} fc ± fm = ${fmtSI(p.fc - p.fm, "Hz")}, ${fmtSI(p.fc + p.fm, "Hz")}; ${t.amp} Ac m / 2`,
                kind === "am" && `Pt = Pc (1 + m²/2),  η = m² / (2 + m²)`,
                kind === "dsb" && `s(t) = Ac cos(2π fm t) cos(2π fc t)  (${t.noCarrier})`,
                kind === "fm" && `s(t) = Ac cos(2π fc t + β sin(2π fm t)),  β = Δf / fm`,
                kind === "pm" && `s(t) = Ac cos(2π fc t + kp cos(2π fm t))`,
                isAngle && `${t.carson}: B ≈ 2 (Δf + fm) = 2 (${fmtSI(m * p.fm, "Hz")} + ${fmtSI(p.fm, "Hz")})`,
                isAngle && `${t.lines}: Ac Jn(β) at fc ± n fm`,
                kind === "ask" && `s(t) = Ac b(t) cos(2π fc t),  b ∈ {0, 1}`,
                kind === "psk" && `s(t) = Ac cos(2π fc t + π (1 - b)),  b ∈ {0, 1}`,
                kind === "fsk" && `f = fc ± Δf  (${t.contPhase})`,
                dig && `${t.bwNull}: ${kind === "fsk" ? "2Δf + 2Rb" : "2Rb"} = ${fmtSI(res.bw, "Hz")}`,
              ]}
            />
            {isAngle && (
              <div className="panel min-w-0">
                <div className="mb-2 text-sm font-medium text-text-primary">{fmt(t.besselTitle, { b: fmtNum(m) })}</div>
                <Table head={["n", "Jn(β)", t.lineAmp]} rows={besselRows.map(([n, v]) => [String(n), fmtNum(v, 4), `${fmtNum(Math.abs(v * p.ac), 3)} V`])} />
              </div>
            )}
          </div>
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note tone="warn">{dig ? t.enterDig : t.enter}</Note>
      )}
    </div>
  );
}
