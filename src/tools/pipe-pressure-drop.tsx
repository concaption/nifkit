"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Plot, type Series } from "./eng-plot";
import { Controls, ErrorText, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import * as F from "./_eng-thermofluids/fluids";
import { fmtEng, NumField, numStr, parseNum, QtyField, showQ, SysToggle, useNum, useQty, Working } from "./_eng-thermofluids/ui";
import type { Sys } from "./_eng-thermofluids/units";

const FITTINGS: { id: string; k: number }[] = [
  { id: "elbow90", k: 0.75 },
  { id: "elbow90lr", k: 0.45 },
  { id: "elbow45", k: 0.35 },
  { id: "teeLine", k: 0.4 },
  { id: "teeBranch", k: 1.0 },
  { id: "gate", k: 0.17 },
  { id: "globe", k: 6.0 },
  { id: "ball", k: 0.05 },
  { id: "butterfly", k: 0.5 },
  { id: "check", k: 2.0 },
  { id: "entrance", k: 0.5 },
  { id: "entranceRound", k: 0.04 },
  { id: "exit", k: 1.0 },
  { id: "custom", k: 1.0 },
];
const MOODY_RR = [0, 1e-6, 1e-5, 5e-5, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 0.01, 0.02, 0.05];

type Fit = { id: string; n: string; k: string };

export default function PipePressureDrop({ t }: ToolProps) {
  const [sys, setSys] = useState<Sys>("si");
  const [fluid, setFluid] = useState<F.FluidId>("water");
  const temp = useQty("T", 293.15, sys);
  const rhoC = useQty("rho", 998, sys);
  const muC = useQty("mu", 1.0e-3, sys, ["mPa·s", "cP"]);
  const [by, setBy] = useState<"Q" | "V">("Q");
  const Q = useQty("Q", 0.01, sys, ["L/s", "gpm"]);
  const Vin = useQty("V", 2, sys);
  const D = useQty("L", 0.08, sys, ["mm", "in"]);
  const L = useQty("L", 100, sys);
  const dz = useQty("L", 5, sys);
  const [mat, setMat] = useState("steel");
  const epsC = useQty("Lsmall", 4.5e-5, sys, ["mm", "in"]);
  const eta = useNum(70);
  const [fits, setFits] = useState<Fit[]>([
    { id: "elbow90", n: "4", k: "0.75" },
    { id: "gate", n: "2", k: "0.17" },
    { id: "entrance", n: "1", k: "0.5" },
    { id: "exit", n: "1", k: "1" },
  ]);

  const props = fluid === "custom" ? { rho: rhoC.si, mu: muC.si } : F.fluidProps(fluid, temp.si)!;
  const eps = mat === "custom" ? epsC.si : F.ROUGH.find((r) => r.id === mat)!.eps;

  const r = useMemo(() => {
    const { rho, mu } = props;
    const d = D.si;
    if (![rho, mu, d, L.si, eps, dz.si].every(Number.isFinite) || rho <= 0 || mu <= 0 || d <= 0 || L.si < 0 || eps < 0) return { err: t.errInput };
    const A = (Math.PI * d * d) / 4;
    const q = by === "Q" ? Q.si : Vin.si * A;
    const V = q / A;
    if (!(V > 0)) return { err: t.errInput };
    const Re = (rho * V * d) / mu;
    const rr = eps / d;
    const f = F.darcyF(Re, rr);
    const fc = F.colebrook(Re, rr), fh = F.haaland(Re, rr), fs = F.swameeJain(Re, rr), fch = F.churchill(Re, rr);
    const hv = (V * V) / (2 * F.G0);
    const K = fits.reduce((s, x) => s + (parseNum(x.n) || 0) * (parseNum(x.k) || 0), 0);
    const hf = (f * L.si * hv) / d;
    const hm = K * hv;
    const hl = hf + hm;
    const dp = rho * F.G0 * hl;
    const H = hl + dz.si;
    const Ph = rho * F.G0 * q * H;
    const e = eta.v / 100;
    return { rho, mu, A, q, V, Re, rr, f, fc, fh, fs, fch, hv, K, hf, hm, hl, dp, H, Ph, Ps: e > 0 ? Ph / e : NaN, reg: F.regime(Re), dpL: (rho * F.G0 * hf) / Math.max(L.si, 1e-12) };
  }, [props.rho, props.mu, D.si, L.si, eps, dz.si, by, Q.si, Vin.si, fits, eta.v, t]);

  const moody = useMemo(() => {
    const s: Series[] = [];
    const lam: [number, number][] = [];
    for (let i = 0; i <= 40; i++) {
      const Re = 600 * (2300 / 600) ** (i / 40);
      lam.push([Re, 64 / Re]);
    }
    s.push({ points: lam, color: "var(--color-text-primary)", width: 1.5, label: t.laminar });
    MOODY_RR.forEach((rr) => {
      const pts: [number, number][] = [];
      for (let i = 0; i <= 80; i++) {
        const Re = 4000 * (1e8 / 4000) ** (i / 80);
        pts.push([Re, F.colebrook(Re, rr)]);
      }
      s.push({ points: pts, color: "#64748b", width: 0.8 });
    });
    return s;
  }, [t]);

  const ok = r && !("err" in r) ? r : null;
  const series = [...moody];
  if (ok && ok.Re >= 4000) {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 80; i++) {
      const Re = 4000 * (1e8 / 4000) ** (i / 80);
      pts.push([Re, F.colebrook(Re, ok.rr)]);
    }
    series.push({ points: pts, color: "var(--color-brand-primary)", width: 2, label: fmt(t.yourRR, { rr: fmtEng(ok.rr, 3) }) });
  }
  const regLabel = ok ? t["reg_" + ok.reg] : "";
  const fluidOpts = F.FLUID_IDS.map((id) => ({ value: id, label: t["fluid_" + id] }));
  const matOpts = F.ROUGH.map((m) => ({ value: m.id, label: m.id === "custom" ? t.custom : `${t["mat_" + m.id]} (${numStr(m.eps * (sys === "si" ? 1000 : 1 / 0.0254))} ${sys === "si" ? "mm" : "in"})` }));

  return (
    <div className="space-y-4">
      <Controls>
        <SysToggle sys={sys} set={setSys} t={t} />
        <Select label={t.fluid} value={fluid} onChange={(v) => setFluid(v as F.FluidId)} options={fluidOpts} containerClassName="w-full sm:w-64" />
        {(fluid === "water" || fluid === "air") && <QtyField q={temp} label={t.temperature} />}
        {fluid === "custom" && (
          <>
            <QtyField q={rhoC} label={t.density} />
            <QtyField q={muC} label={t.viscosity} />
          </>
        )}
        {fluid !== "custom" && <p className="w-full text-xs text-text-tertiary">{fmt(t.fluidIs, { rho: showQ("rho", props.rho, sys), mu: showQ("mu", props.mu, sys, ["mPa·s", "cP"]) })} {fluid === "water" || fluid === "air" ? t.fluidModel : t.fluidTypical}</p>}
      </Controls>

      <Controls>
        <Segmented
          value={by}
          onChange={setBy}
          label={t.flowBy}
          showLabel
          options={[
            { value: "Q", label: t.flowRate },
            { value: "V", label: t.velocity },
          ]}
        />
        {by === "Q" ? <QtyField q={Q} label={t.flowRate} /> : <QtyField q={Vin} label={t.velocity} />}
        <QtyField q={D} label={t.diameter} hint={t.diameterHint} />
        <QtyField q={L} label={t.length} />
        <QtyField q={dz} label={t.elevation} hint={t.elevationHint} />
        <Select label={t.material} value={mat} onChange={setMat} options={matOpts} containerClassName="w-full sm:w-64" />
        {mat === "custom" && <QtyField q={epsC} label={t.roughness} />}
        <NumField n={eta} label={t.pumpEff} suffix="%" />
      </Controls>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{t.fittings}</h2>
          <Button size="sm" variant="secondary" onClick={() => setFits((f) => [...f, { id: "elbow90", n: "1", k: "0.75" }])}>
            <Plus size={14} aria-hidden="true" />
            {t.addFitting}
          </Button>
        </div>
        {fits.map((x, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_5rem_5rem_auto] items-end gap-2">
            <Select
              size="md"
              value={x.id}
              aria-label={t.fitting}
              onChange={(id) => setFits((f) => f.map((y, j) => (j === i ? { ...y, id, k: id === "custom" ? y.k : String(FITTINGS.find((z) => z.id === id)!.k) } : y)))}
              options={FITTINGS.map((z) => ({ value: z.id, label: t["fit_" + z.id] }))}
            />
            <label className="min-w-0">
              <span className="label">{t.count}</span>
              <input className="field" inputMode="numeric" dir="ltr" value={x.n} onChange={(e) => setFits((f) => f.map((y, j) => (j === i ? { ...y, n: e.target.value } : y)))} />
            </label>
            <label className="min-w-0">
              <span className="label">K</span>
              <input className="field" inputMode="decimal" dir="ltr" value={x.k} readOnly={x.id !== "custom"} onChange={(e) => setFits((f) => f.map((y, j) => (j === i ? { ...y, k: e.target.value } : y)))} />
            </label>
            <IconButton label={t.removeFitting} onClick={() => setFits((f) => f.filter((_, j) => j !== i))}>
              <Trash2 size={16} />
            </IconButton>
          </div>
        ))}
        <p className="text-xs text-text-tertiary">{ok ? fmt(t.kTotal, { k: fmtEng(ok.K) }) : ""} {t.kNote}</p>
      </Panel>

      {r && "err" in r && <ErrorText msg={r.err} />}
      {ok && (
        <>
          <Stats>
            <Stat label={t.velocity} value={showQ("V", ok.V, sys)} live />
            <Stat label={t.reynolds} value={fmtEng(ok.Re)} hint={regLabel} />
            <Stat label={t.friction} value={fmtEng(ok.f)} hint={ok.Re < 2300 ? "64/Re" : "Colebrook"} />
            <Stat label={t.relRough} value={fmtEng(ok.rr)} />
            <Stat label={t.majorLoss} value={showQ("L", ok.hf, sys)} />
            <Stat label={t.minorLoss} value={showQ("L", ok.hm, sys)} />
            <Stat label={t.pressureDrop} value={showQ("P", ok.dp, sys)} hint={fmt(t.perLength, { v: showQ("P", ok.dpL * (sys === "si" ? 100 : 30.48), sys), l: sys === "si" ? "100 m" : "100 ft" })} />
            <Stat label={t.flowRate} value={showQ("Q", ok.q, sys, ["L/s", "gpm"])} />
            <Stat label={t.pumpHead} value={showQ("L", ok.H, sys)} />
            <Stat label={t.hydPower} value={showQ("pow", ok.Ph, sys)} />
            <Stat label={t.shaftPower} value={showQ("pow", ok.Ps, sys)} />
          </Stats>
          {ok.reg === "transitional" && <p className="text-sm text-semantic-warning">{t.transWarn}</p>}
          <Panel className="text-sm">
            <h2 className="mb-2 text-sm font-semibold text-text-primary">{t.compare}</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" dir="ltr">
              <span>Colebrook: {fmtEng(ok.fc, 5)}</span>
              <span>Haaland: {fmtEng(ok.fh, 5)} ({fmtEng(((ok.fh - ok.fc) / ok.fc) * 100, 2)}%)</span>
              <span>Swamee-Jain: {fmtEng(ok.fs, 5)} ({fmtEng(((ok.fs - ok.fc) / ok.fc) * 100, 2)}%)</span>
              <span>Churchill: {fmtEng(ok.fch, 5)} ({fmtEng(((ok.fch - ok.fc) / ok.fc) * 100, 2)}%)</span>
            </div>
          </Panel>
        </>
      )}

      <Panel>
        <h2 className="mb-2 text-sm font-semibold text-text-primary">{t.moody}</h2>
        <Plot
          series={series}
          xLog
          yLog
          xDomain={[600, 1e8]}
          yDomain={[0.008, 0.1]}
          xLabel={t.reynolds}
          yLabel={t.friction}
          markers={ok && ok.Re >= 600 && ok.Re <= 1e8 ? [{ x: ok.Re, y: Math.min(Math.max(ok.f, 0.008), 0.1), label: t.yourPoint }] : []}
          exportName="moody-diagram"
          height={400}
          overlay={(s) => (
            <g>
              {[0.009, 0.015, 0.02, 0.025, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08].map((v) => (
                <g key={v}>
                  <line x1={s.inner.left} x2={s.inner.left + s.inner.width} y1={s.y(v)} y2={s.y(v)} stroke="var(--color-border)" strokeWidth={0.4} />
                  <text x={s.inner.left - 6} y={s.y(v) + 3} textAnchor="end" fontSize="9" fill="var(--color-text-tertiary)">
                    {v}
                  </text>
                </g>
              ))}
              {MOODY_RR.slice(1).map((rr) => (
                <text key={rr} x={s.x(1e8) - 3} y={s.y(F.colebrook(1e8, rr)) - 2} textAnchor="end" fontSize="8" fill="var(--color-text-tertiary)">
                  {rr}
                </text>
              ))}
            </g>
          )}
        />
        <p className="mt-1 text-xs text-text-tertiary">{t.moodyHint}</p>
      </Panel>

      {ok && (
        <Working
          title={t.working}
          lines={[
            { eq: `A = πD²/4 = π·${fmtEng(D.si)}²/4 = ${fmtEng(ok.A)} m²` },
            { eq: `V = Q/A = ${fmtEng(ok.q)}/${fmtEng(ok.A)} = ${fmtEng(ok.V)} m/s` },
            { eq: `Re = ρVD/μ = ${fmtEng(ok.rho)}·${fmtEng(ok.V)}·${fmtEng(D.si)}/${fmtEng(ok.mu)} = ${fmtEng(ok.Re)}` },
            ok.Re < 2300
              ? { eq: `f = 64/Re = ${fmtEng(ok.f, 5)}` }
              : { eq: `1/√f = -2·log10(ε/(3.7D) + 2.51/(Re√f))  →  f = ${fmtEng(ok.f, 5)}  (ε/D = ${fmtEng(ok.rr)})` },
            { eq: `hf = f·(L/D)·V²/2g = ${fmtEng(ok.f, 4)}·(${fmtEng(L.si)}/${fmtEng(D.si)})·${fmtEng(ok.hv)} = ${fmtEng(ok.hf)} m` },
            { eq: `hm = ΣK·V²/2g = ${fmtEng(ok.K)}·${fmtEng(ok.hv)} = ${fmtEng(ok.hm)} m` },
            { eq: `Δp = ρg(hf + hm) = ${fmtEng(ok.rho)}·9.80665·${fmtEng(ok.hl)} = ${fmtEng(ok.dp)} Pa` },
            { eq: `H = Δz + hf + hm = ${fmtEng(dz.si)} + ${fmtEng(ok.hl)} = ${fmtEng(ok.H)} m` },
            { eq: `P = ρgQH/η = ${fmtEng(ok.Ph)} W / ${fmtEng(eta.v / 100)} = ${fmtEng(ok.Ps)} W` },
          ]}
        />
      )}
    </div>
  );
}
