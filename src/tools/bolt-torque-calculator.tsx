"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { fmtEng } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, Working } from "./_eng-structures/ui";

/** Metric coarse thread: [d, pitch, width across flats s, medium clearance hole dh], mm. */
const THREADS: Record<string, [number, number, number, number]> = {
  M3: [3, 0.5, 5.5, 3.4],
  M4: [4, 0.7, 7, 4.5],
  M5: [5, 0.8, 8, 5.5],
  M6: [6, 1, 10, 6.6],
  M8: [8, 1.25, 13, 9],
  M10: [10, 1.5, 16, 11],
  M12: [12, 1.75, 18, 13.5],
  M14: [14, 2, 21, 15.5],
  M16: [16, 2, 24, 17.5],
  M18: [18, 2.5, 27, 20],
  M20: [20, 2.5, 30, 22],
  M22: [22, 2.5, 34, 24],
  M24: [24, 3, 36, 26],
  M27: [27, 3, 41, 30],
  M30: [30, 3.5, 46, 33],
  M33: [33, 3.5, 50, 36],
  M36: [36, 4, 55, 39],
};
const CLASSES = ["4.6", "4.8", "5.6", "5.8", "6.8", "8.8", "9.8", "10.9", "12.9"];
/** Nominal tensile and yield strength from the property class designation (a.b: Rm = 100a, Re = Rm·b/10). */
const classStrength = (c: string): [number, number] => {
  const [a, b] = c.split(".").map(Number);
  return [a * 100, a * 100 * (b / 10)];
};
const FRICTION: Record<string, [number, number]> = {
  oiled: [0.12, 0.12],
  dry: [0.14, 0.14],
  zinc: [0.16, 0.16],
  mos2: [0.08, 0.08],
  wax: [0.1, 0.1],
  custom: [0.12, 0.12],
};

function calc(d: number, P: number, Re: number, pct: number, mt: number, mb: number, dw: number, dh: number) {
  const d2 = d - 0.649519 * P, d3 = d - 1.226869 * P;
  const ds = (d2 + d3) / 2;
  const As = (Math.PI / 4) * ds * ds;
  const F = (pct / 100) * Re * As; // N
  const Dkm = (dw + dh) / 2;
  const Tp = (F * P) / (2 * Math.PI) / 1000; // N·m
  const Tt = (F * mt * d2) / (2 * Math.cos(Math.PI / 6)) / 1000;
  const Tb = (F * mb * Dkm) / 2 / 1000;
  const T = Tp + Tt + Tb;
  const sigma = F / As;
  const tau = ((Tp + Tt) * 1000) / ((Math.PI * ds ** 3) / 16);
  const vm = Math.sqrt(sigma * sigma + 3 * tau * tau);
  return { d2, d3, ds, As, F, Dkm, Tp, Tt, Tb, T, sigma, tau, vm, K: (T * 1000) / (F * d) };
}

export default function BoltTorqueCalculator({ t }: ToolProps) {
  const [size, setSize] = useState("M12");
  const [d, setD] = useState(12);
  const [pitch, setPitch] = useState(1.75);
  const [dw, setDw] = useState(18);
  const [dh, setDh] = useState(13.5);
  const [cls, setCls] = useState("8.8");
  const [Rm, setRm] = useState(800);
  const [Re, setRe] = useState(640);
  const [pct, setPct] = useState(75);
  const [fr, setFr] = useState("oiled");
  const [mt, setMt] = useState(0.12);
  const [mb, setMb] = useState(0.12);
  const [method, setMethod] = useState<"detailed" | "nut">("detailed");
  const [K, setK] = useState(0.2);

  const pickSize = (s: string) => {
    setSize(s);
    if (s !== "custom") {
      const [dd, pp, ss, hh] = THREADS[s];
      setD(dd);
      setPitch(pp);
      setDw(ss);
      setDh(hh);
    }
  };
  const pickClass = (c: string) => {
    setCls(c);
    if (c !== "custom") {
      const [a, b] = classStrength(c);
      setRm(a);
      setRe(b);
    }
  };
  const pickFr = (f: string) => {
    setFr(f);
    if (f !== "custom") {
      setMt(FRICTION[f][0]);
      setMb(FRICTION[f][1]);
    }
  };

  const r = useMemo(() => calc(d, pitch, Re, pct, mt, mb, dw, dh), [d, pitch, Re, pct, mt, mb, dw, dh]);
  const T = method === "nut" ? (K * r.F * d) / 1000 : r.T;
  const valid = d > 0 && pitch > 0 && pitch < d / 2 && Re > 0 && r.As > 0;
  const lbfft = (v: number) => v * 0.737562;

  const table = CLASSES.map((c) => {
    const [, ReC] = classStrength(c);
    const x = calc(d, pitch, ReC, pct, mt, mb, dw, dh);
    const Tc = method === "nut" ? (K * x.F * d) / 1000 : x.T;
    return [c, `${fmtEng(ReC)} MPa`, `${fmtEng(x.F / 1000)} kN`, `${fmtEng(Tc)} N·m`, `${fmtEng(lbfft(Tc))} lbf·ft`];
  });

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-36">
          <Select label={t.size} value={size} onChange={pickSize} options={[...Object.keys(THREADS).map((k) => ({ value: k, label: `${k} × ${THREADS[k][1]}` })), { value: "custom", label: t.custom }]} />
        </div>
        <div className="w-36">
          <Select label={t.propertyClass} value={cls} onChange={pickClass} options={[...CLASSES.map((c) => ({ value: c, label: c })), { value: "custom", label: t.custom }]} />
        </div>
        <div className="min-w-48 flex-1">
          <Select label={t.lubrication} value={fr} onChange={pickFr} options={Object.keys(FRICTION).map((k) => ({ value: k, label: t["fr_" + k] }))} />
        </div>
        <Segmented
          value={method}
          onChange={setMethod}
          options={[
            { value: "detailed" as const, label: t.methodDetailed },
            { value: "nut" as const, label: t.methodNut },
          ]}
          label={t.method}
          showLabel
        />
      </Controls>
      <Panel className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <NumIn label={t.diameter} value={d} onChange={(v) => (setD(v), setSize("custom"))} unit="mm" min={0} />
        <NumIn label={t.pitch} value={pitch} onChange={(v) => (setPitch(v), size !== "custom" && setSize("custom"))} unit="mm" min={0} hint={t.pitchHint} />
        <NumIn label="Rm" value={Rm} onChange={(v) => (setRm(v), setCls("custom"))} unit="MPa" min={0} />
        <NumIn label="Re (Rp0.2)" value={Re} onChange={(v) => (setRe(v), setCls("custom"))} unit="MPa" min={0} />
        <NumIn label={t.preloadPct} value={pct} onChange={setPct} unit="%" min={0} max={100} hint={t.preloadHint} />
        {method === "detailed" ? (
          <>
            <NumIn label={t.muThread} value={mt} onChange={(v) => (setMt(v), setFr("custom"))} min={0} />
            <NumIn label={t.muHead} value={mb} onChange={(v) => (setMb(v), setFr("custom"))} min={0} />
            <NumIn label={t.bearingD} value={dw} onChange={setDw} unit="mm" min={0} hint={fmtEng(dh) + " mm " + t.holeShort} />
          </>
        ) : (
          <NumIn label={t.nutFactor} value={K} onChange={setK} min={0} hint={t.nutHint} />
        )}
      </Panel>
      {valid && (
        <>
          <Stats>
            <Stat label={t.torque} value={`${fmtEng(T)} N·m`} hint={`${fmtEng(lbfft(T))} lbf·ft`} />
            <Stat label={t.preload} value={`${fmtEng(r.F / 1000)} kN`} hint={`${fmtEng(r.F / 4448.22)} kip`} />
            <Stat label={t.stressArea} value={`${fmtEng(r.As)} mm²`} />
            <Stat label={t.tensileStress} value={`${fmtEng(r.sigma)} MPa`} />
            {method === "detailed" && <Stat label={t.vonMises} value={`${fmtEng(r.vm)} MPa`} hint={`${fmtEng((r.vm / Re) * 100, 3)}% ${t.ofYield}`} />}
            {method === "detailed" && <Stat label={t.equivK} value={fmtEng(r.K, 3)} hint="T / (F·d)" />}
            <Stat label={t.breaking} value={`${fmtEng((Rm * r.As) / 1000)} kN`} hint="Rm·As" />
          </Stats>
          {method === "detailed" && (
            <Panel className="space-y-2">
              <h3 className="text-sm font-semibold text-text-primary">{t.split}</h3>
              <div className="flex h-6 w-full overflow-hidden rounded-lg" dir="ltr">
                {[
                  [r.Tp, "#0ea5e9", t.partPitch],
                  [r.Tt, "#f59e0b", t.partThread],
                  [r.Tb, "#a855f7", t.partHead],
                ].map(([v, c, l]) => (
                  <div key={l as string} style={{ width: `${((v as number) / r.T) * 100}%`, background: c as string }} title={`${l}: ${fmtEng(v as number)} N·m`} />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary">
                <span>{t.partPitch}: {fmtEng((r.Tp / r.T) * 100, 3)}%</span>
                <span>{t.partThread}: {fmtEng((r.Tt / r.T) * 100, 3)}%</span>
                <span>{t.partHead}: {fmtEng((r.Tb / r.T) * 100, 3)}%</span>
              </div>
            </Panel>
          )}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.allClasses}</h3>
            <ResultTable head={[t.propertyClass, "Re", t.preload, t.torque, ""]} rows={table} />
          </div>
          <Working
            title={t.working}
            lines={[
              `d₂ = d - 0.6495·P = ${fmtEng(d)} - 0.6495 × ${fmtEng(pitch)} = ${fmtEng(r.d2)} mm`,
              `d₃ = d - 1.2269·P = ${fmtEng(r.d3)} mm`,
              `As = π/4 · ((d₂ + d₃)/2)² = ${fmtEng(r.As)} mm²`,
              `F = ${fmtEng(pct)}% × Re × As = ${fmtEng(pct / 100)} × ${fmtEng(Re)} × ${fmtEng(r.As)} = ${fmtEng(r.F / 1000)} kN`,
              ...(method === "detailed"
                ? [
                    `T = F·[P/(2π) + μth·d₂/(2cos30°) + μb·Dkm/2],  Dkm = (dw + dh)/2 = ${fmtEng(r.Dkm)} mm`,
                    `T = ${fmtEng(r.F)} × [${fmtEng(pitch / (2 * Math.PI))} + ${fmtEng((mt * r.d2) / (2 * Math.cos(Math.PI / 6)))} + ${fmtEng((mb * r.Dkm) / 2)}] mm = ${fmtEng(r.T)} N·m`,
                    `τ = 16·T_thread/(π·ds³) = ${fmtEng(r.tau)} MPa,  σvm = √(σ² + 3τ²) = √(${fmtEng(r.sigma)}² + 3 × ${fmtEng(r.tau)}²) = ${fmtEng(r.vm)} MPa`,
                  ]
                : [`T = K·F·d = ${fmtEng(K)} × ${fmtEng(r.F)} N × ${fmtEng(d)} mm = ${fmtEng(T)} N·m`]),
            ]}
          />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
