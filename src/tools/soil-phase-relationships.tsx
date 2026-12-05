"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Diagram, fmtEng } from "./eng-plot";
import { CodeNote, NumIn, Working } from "./_eng-civil-industrial/ui";
import { type PhaseIn, solvePhase } from "./_eng-civil-industrial/soil";

type Mode = PhaseIn["mode"];
type Sys = "si" | "us";

export default function SoilPhaseRelationships({ t }: ToolProps) {
  const [mode, setMode] = useState<Mode>("e-w");
  const [sys, setSys] = useState<Sys>("si");
  const [Gs, setGs] = useState(2.66);
  const [e, setE] = useState(0.75);
  const [w, setW] = useState(22);
  const [S, setS] = useState(78);
  const [n, setN] = useState(42.86);
  const [gamma, setGamma] = useState(18.19);
  const [gd, setGd] = useState(14.91);
  const [M, setM] = useState(1850);
  const [Ms, setMs] = useState(1600);
  const [V, setV] = useState(1000);
  const [emax, setEmax] = useState(0.9);
  const [emin, setEmin] = useState(0.45);

  const gw = sys === "si" ? 9.81 : 62.4;
  const gu = sys === "si" ? "kN/m³" : "lb/ft³";

  const switchSys = (s: Sys) => {
    if (s === sys) return;
    const f = s === "si" ? 9.81 / 62.4 : 62.4 / 9.81;
    setGamma((g) => +(g * f).toPrecision(5));
    setGd((g) => +(g * f).toPrecision(5));
    setSys(s);
  };

  const input: PhaseIn = useMemo(() => {
    switch (mode) {
      case "e-w": return { mode, Gs, e, w: w / 100 };
      case "e-S": return { mode, Gs, e, S: S / 100 };
      case "w-S": return { mode, Gs, w: w / 100, S: S / 100 };
      case "n-w": return { mode, Gs, n: n / 100, w: w / 100 };
      case "gamma-w": return { mode, Gs, gamma, w: w / 100 };
      case "gd-w": return { mode, Gs, gd, w: w / 100 };
      default: return { mode: "lab", Gs, M, Ms, V };
    }
  }, [mode, Gs, e, w, S, n, gamma, gd, M, Ms, V]);
  const r = useMemo(() => solvePhase(input, gw), [input, gw]);

  const modeOpts: { value: Mode; label: string }[] = [
    { value: "e-w", label: t.mode_ew },
    { value: "e-S", label: t.mode_eS },
    { value: "w-S", label: t.mode_wS },
    { value: "n-w", label: t.mode_nw },
    { value: "gamma-w", label: t.mode_gw },
    { value: "gd-w", label: t.mode_gdw },
    { value: "lab", label: t.mode_lab },
  ];
  const p = (v: number, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : "-");
  const dr = emax > emin ? (emax - r.e) / (emax - emin) : NaN;

  const lines = useMemo(() => {
    if (!r.ok) return [];
    const L: string[] = ["# " + t.wStart];
    if (mode === "e-S") L.push(`w = S·e / Gs = ${p(S / 100, 4)} × ${e} / ${Gs} = ${p(r.w, 4)}`);
    if (mode === "w-S") L.push(`e = w·Gs / S = ${p(w / 100, 4)} × ${Gs} / ${p(S / 100, 4)} = ${p(r.e, 4)}`);
    if (mode === "n-w") L.push(`e = n / (1 - n) = ${p(n / 100, 4)} / (1 - ${p(n / 100, 4)}) = ${p(r.e, 4)}`);
    if (mode === "gamma-w") {
      L.push(`γd = γ / (1 + w) = ${gamma} / (1 + ${p(w / 100, 4)}) = ${p(r.gd, 3)} ${gu}`);
      L.push(`e = Gs·γw / γd - 1 = ${Gs} × ${gw} / ${p(r.gd, 3)} - 1 = ${p(r.e, 4)}`);
    }
    if (mode === "gd-w") L.push(`e = Gs·γw / γd - 1 = ${Gs} × ${gw} / ${gd} - 1 = ${p(r.e, 4)}`);
    if (mode === "lab") {
      L.push(`w = (M - Ms) / Ms = (${M} - ${Ms}) / ${Ms} = ${p(r.w, 4)}`);
      L.push(`Vs = Ms / (Gs·ρw) = ${Ms} / (${Gs} × 1) = ${p(Ms / Gs, 2)} cm³`);
      L.push(`e = (V - Vs) / Vs = (${V} - ${p(Ms / Gs, 2)}) / ${p(Ms / Gs, 2)} = ${p(r.e, 4)}`);
    }
    L.push(`e = ${p(r.e, 4)},  w = ${p(r.w, 4)},  Gs = ${Gs},  γw = ${gw} ${gu}`);
    L.push("# " + t.wDerived);
    L.push(`n = e / (1 + e) = ${p(r.e, 4)} / ${p(1 + r.e, 4)} = ${p(r.n, 4)}`);
    L.push(`S = w·Gs / e = ${p(r.w, 4)} × ${Gs} / ${p(r.e, 4)} = ${p(r.S, 4)}`);
    L.push(`γ = (1 + w)·Gs·γw / (1 + e) = ${p(1 + r.w, 4)} × ${Gs} × ${gw} / ${p(1 + r.e, 4)} = ${p(r.gamma, 3)} ${gu}`);
    L.push(`γd = Gs·γw / (1 + e) = ${Gs} × ${gw} / ${p(1 + r.e, 4)} = ${p(r.gd, 3)} ${gu}`);
    L.push(`γsat = (Gs + e)·γw / (1 + e) = (${Gs} + ${p(r.e, 4)}) × ${gw} / ${p(1 + r.e, 4)} = ${p(r.gsat, 3)} ${gu}`);
    L.push(`γ' = γsat - γw = ${p(r.gsat, 3)} - ${gw} = ${p(r.gsub, 3)} ${gu}`);
    L.push(`${t.airContent}: A = n·(1 - S) = ${p(r.n, 4)} × (1 - ${p(r.S, 4)}) = ${p(r.va, 4)}`);
    if (Number.isFinite(dr)) L.push(`Dr = (emax - e) / (emax - emin) = (${emax} - ${p(r.e, 4)}) / (${emax} - ${emin}) = ${p(dr, 4)}`);
    return L;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, t, mode, dr]);

  // Phase diagram: unit total volume, heights proportional to volume.
  const H = 220, X0 = 150, BW = 150, Y0 = 20;
  const parts = r.ok
    ? [
        { k: t.air, v: r.va, wgt: 0, fill: "var(--color-surface-section)" },
        { k: t.water, v: r.vw, wgt: r.vw * gw, fill: "#0ea5e9" },
        { k: t.solids, v: r.vs, wgt: r.vs * r.Gs * gw, fill: "#a16207" },
      ]
    : [];
  let yy = Y0;

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-56 flex-1">
          <Select label={t.known} value={mode} onChange={(v) => setMode(v as Mode)} options={modeOpts} />
        </div>
        <Segmented value={sys} onChange={switchSys} label={t.units} showLabel options={[{ value: "si", label: "SI (kN/m³)" }, { value: "us", label: "US (lb/ft³)" }]} />
      </Controls>

      <Panel className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumIn label={t.gs} value={Gs} onChange={setGs} min={0.1} />
          {(mode === "e-w" || mode === "e-S") && <NumIn label={t.e} value={e} onChange={setE} min={0} />}
          {mode !== "e-S" && mode !== "lab" && <NumIn label={t.w} value={w} onChange={setW} unit="%" min={0} />}
          {(mode === "e-S" || mode === "w-S") && <NumIn label={t.S} value={S} onChange={setS} unit="%" min={0} max={100} />}
          {mode === "n-w" && <NumIn label={t.n} value={n} onChange={setN} unit="%" min={0} max={99.9} />}
          {mode === "gamma-w" && <NumIn label={t.gamma} value={gamma} onChange={setGamma} unit={gu} min={0} />}
          {mode === "gd-w" && <NumIn label={t.gd} value={gd} onChange={setGd} unit={gu} min={0} />}
          {mode === "lab" && (
            <>
              <NumIn label={t.M} value={M} onChange={setM} unit="g" min={0} />
              <NumIn label={t.Ms} value={Ms} onChange={setMs} unit="g" min={0} />
              <NumIn label={t.V} value={V} onChange={setV} unit="cm³" min={0} />
            </>
          )}
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-text-secondary">{t.relDensity}</summary>
          <div className="mt-3 grid max-w-md grid-cols-2 gap-3">
            <NumIn label="emax" value={emax} onChange={setEmax} min={0} />
            <NumIn label="emin" value={emin} onChange={setEmin} min={0} />
          </div>
        </details>
      </Panel>

      <ErrorText msg={!r.ok ? (r.err === "oversat" ? fmt(t.errOversat, { s: p(r.S * 100, 1) }) : t.errRange) : null} />

      {r.ok && (
        <>
          <Stats>
            <Stat label={t.e} value={p(r.e, 4)} live />
            <Stat label={t.n} value={`${p(r.n * 100, 2)} %`} />
            <Stat label={t.w} value={`${p(r.w * 100, 2)} %`} />
            <Stat label={t.S} value={`${p(r.S * 100, 1)} %`} />
            <Stat label={t.gamma} value={`${p(r.gamma, 3)} ${gu}`} hint={sys === "si" ? `ρ = ${p(r.gamma / 9.81, 3)} Mg/m³` : undefined} />
            <Stat label={t.gd} value={`${p(r.gd, 3)} ${gu}`} hint={sys === "si" ? `ρd = ${p(r.gd / 9.81, 3)} Mg/m³` : undefined} />
            <Stat label={t.gsat} value={`${p(r.gsat, 3)} ${gu}`} />
            <Stat label={t.gsub} value={`${p(r.gsub, 3)} ${gu}`} />
            <Stat label={t.airContent} value={`${p(r.va * 100, 2)} %`} />
            {Number.isFinite(dr) && <Stat label={t.dr} value={`${p(dr * 100, 1)} %`} hint={dr < 0.15 ? t.dr1 : dr < 0.35 ? t.dr2 : dr < 0.65 ? t.dr3 : dr < 0.85 ? t.dr4 : t.dr5} />}
          </Stats>

          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.diagram}</h3>
            <Diagram width={520} height={H + 40} ariaLabel={t.diagram} exportName="phase-diagram">
              <text x={X0 - 70} y={12} fontSize="11" textAnchor="middle" fill="var(--color-text-secondary)">{t.volume}</text>
              <text x={X0 + BW + 90} y={12} fontSize="11" textAnchor="middle" fill="var(--color-text-secondary)">{fmt(t.weightPer, { u: gu })}</text>
              {parts.map((q) => {
                const h = q.v * H;
                const y = yy;
                yy += h;
                if (h < 0.5) return null;
                return (
                  <g key={q.k}>
                    <rect x={X0} y={y} width={BW} height={h} fill={q.fill} opacity={q.fill.startsWith("#") ? 0.35 : 1} stroke="var(--color-text-primary)" strokeWidth={1.2} />
                    {h > 14 && <text x={X0 + BW / 2} y={y + h / 2 + 4} textAnchor="middle" fontSize="12" fill="var(--color-text-primary)">{q.k}</text>}
                    <text x={X0 - 10} y={y + h / 2 + 4} textAnchor="end" fontSize="11" fill="var(--color-text-primary)">{`V = ${fmtEng(q.v, 3)}`}</text>
                    <text x={X0 + BW + 10} y={y + h / 2 + 4} fontSize="11" fill="var(--color-text-primary)">{`W = ${fmtEng(q.wgt, 4)}`}</text>
                  </g>
                );
              })}
              <text x={X0 + BW / 2} y={H + Y0 + 18} textAnchor="middle" fontSize="11" fill="var(--color-text-tertiary)">{fmt(t.diagramNote, { e: p(r.e, 3) })}</text>
            </Diagram>
          </Panel>

          <Working title={t.working} lines={lines} />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
