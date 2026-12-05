"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, ErrorText, Panel, PaneHeader, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { Plot, fmtEng } from "./eng-plot";
import { NumIn, Working } from "./_eng-structures/ui";
import { analyzeTensile, parsePairs } from "./_eng-structures/tensile";

const SAMPLE = `strain %, stress MPa
0, 0
0.0571, 40
0.1143, 80
0.1714, 120
0.2288, 160
0.2892, 200
0.3474, 230
0.4085, 250
0.4819, 265
0.554, 275
0.6207, 282
0.719, 290
0.8863, 300
1.1212, 310
1.3753, 318
1.6603, 325
1.9079, 330
2.1371, 334
3.5, 339
6, 343
9, 345.5
12, 346
14, 344.5
16, 340
18, 331
19.5, 315
20.5, 295`;

/** E (GPa), Poisson's ratio, alpha (1e-6 per K), yield (MPa). */
const MATERIALS: Record<string, [number, number, number, number]> = {
  steel: [200, 0.3, 12, 250],
  stainless: [193, 0.29, 17.3, 215],
  aluminium: [69, 0.33, 23.1, 276],
  copper: [117, 0.34, 16.6, 70],
  brass: [100, 0.34, 19, 200],
  titanium: [114, 0.34, 8.6, 880],
  castIron: [100, 0.26, 10.8, 0],
  concrete: [30, 0.2, 10, 0],
  custom: [200, 0.3, 12, 250],
};

export default function StressStrainCalculator({ t }: ToolProps) {
  const [tab, setTab] = useState<"axial" | "curve">("axial");
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "axial" as const, label: t.tabAxial },
            { value: "curve" as const, label: t.tabCurve },
          ]}
          label={t.mode}
        />
      </Controls>
      {tab === "axial" ? <Axial t={t} /> : <Curve t={t} />}
    </div>
  );
}

function Axial({ t }: { t: Record<string, string> }) {
  const [mat, setMat] = useState("steel");
  const [E, setE] = useState(200);
  const [nu, setNu] = useState(0.3);
  const [alpha, setAlpha] = useState(12);
  const [fy, setFy] = useState(250);
  const [P, setP] = useState(50);
  const [areaMode, setAreaMode] = useState<"d" | "A">("d");
  const [d, setD] = useState(20);
  const [A, setA] = useState(314.16);
  const [L, setL] = useState(1000);
  const [dT, setDT] = useState(40);
  const [restrained, setRestrained] = useState(false);
  const pick = (m: string) => {
    setMat(m);
    const v = MATERIALS[m];
    setE(v[0]);
    setNu(v[1]);
    setAlpha(v[2]);
    setFy(v[3]);
  };
  const Am = areaMode === "d" ? (Math.PI * d * d) / 4 : A; // mm²
  const sigma = (P * 1e3) / Am; // MPa
  const eps = sigma / (E * 1e3);
  const delta = eps * L; // mm
  const epsLat = -nu * eps;
  const epsT = alpha * 1e-6 * dT;
  const deltaT = epsT * L;
  const sigmaT = -E * 1e3 * epsT; // fully restrained
  const total = restrained ? sigmaT : sigma;
  const ok = Am > 0 && E > 0 && L > 0;
  const lines: (string | [string, string])[] = [
    "# " + t.mech,
    ...(areaMode === "d" ? [`A = πd²/4 = π × ${fmtEng(d)}² / 4 = ${fmtEng(Am)} mm²`] : []),
    `σ = P/A = ${fmtEng(P)} kN × 1000 / ${fmtEng(Am)} mm² = ${fmtEng(sigma)} MPa`,
    `ε = σ/E = ${fmtEng(sigma)} / ${fmtEng(E * 1000)} = ${fmtEng(eps)}  (${fmtEng(eps * 1e6)} µε)`,
    `δ = PL/(AE) = ε·L = ${fmtEng(eps)} × ${fmtEng(L)} = ${fmtEng(delta)} mm`,
    `ε_lat = -ν·ε = -${fmtEng(nu)} × ${fmtEng(eps)} = ${fmtEng(epsLat)}${areaMode === "d" ? `,  Δd = ε_lat·d = ${fmtEng(epsLat * d)} mm` : ""}`,
    "# " + t.thermal,
    `ε_T = α·ΔT = ${fmtEng(alpha)}e-6 × ${fmtEng(dT)} = ${fmtEng(epsT)}`,
    restrained ? `σ_T = -E·α·ΔT = -${fmtEng(E * 1000)} × ${fmtEng(epsT)} = ${fmtEng(sigmaT)} MPa  (${t.restrainedNote})` : `δ_T = α·ΔT·L = ${fmtEng(deltaT)} mm,  δ_total = δ + δ_T = ${fmtEng(delta + deltaT)} mm`,
  ];
  return (
    <>
      <Panel className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="col-span-2">
            <Select label={t.material} value={mat} onChange={pick} options={Object.keys(MATERIALS).map((k) => ({ value: k, label: t["mat_" + k] }))} />
          </div>
          <NumIn label="E" value={E} onChange={setE} unit="GPa" min={0} />
          <NumIn label={t.poisson} value={nu} onChange={setNu} min={-1} max={0.5} />
          <NumIn label="α" value={alpha} onChange={setAlpha} unit="µ/°C" />
          <NumIn label={t.yieldStrength} value={fy} onChange={setFy} unit="MPa" min={0} />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumIn label={t.force} value={P} onChange={setP} unit="kN" hint={t.forceHint} />
          <div className="min-w-0">
            <Segmented
              value={areaMode}
              onChange={setAreaMode}
              options={[
                { value: "d" as const, label: t.diameter },
                { value: "A" as const, label: t.area },
              ]}
              label={t.sectionInput}
              showLabel
            />
          </div>
          {areaMode === "d" ? <NumIn label="d" value={d} onChange={setD} unit="mm" min={0} /> : <NumIn label="A" value={A} onChange={setA} unit="mm²" min={0} />}
          <NumIn label={t.length} value={L} onChange={setL} unit="mm" min={0} />
          <NumIn label="ΔT" value={dT} onChange={setDT} unit="°C" />
          <div className="col-span-2 flex items-end">
            <Check label={t.restrained} v={restrained} set={setRestrained} />
          </div>
        </div>
      </Panel>
      {!ok ? (
        <ErrorText msg={t.errInput} />
      ) : (
        <>
          <Stats>
            <Stat label={t.stress} value={`${fmtEng(sigma)} MPa`} hint={sigma >= 0 ? t.tension : t.compression} />
            <Stat label={t.strain} value={fmtEng(eps)} hint={`${fmtEng(eps * 1e6)} µε`} />
            <Stat label={t.elongation} value={`${fmtEng(delta)} mm`} />
            <Stat label={t.lateral} value={fmtEng(epsLat)} />
            <Stat label={t.thermalStrain} value={fmtEng(epsT)} />
            {restrained ? <Stat label={t.thermalStress} value={`${fmtEng(sigmaT)} MPa`} /> : <Stat label={t.totalElong} value={`${fmtEng(delta + deltaT)} mm`} hint={`δ_T = ${fmtEng(deltaT)} mm`} />}
            {fy > 0 && <Stat label={t.yieldFs} value={fmtEng(fy / Math.abs(total), 3)} hint={Math.abs(total) > fy ? t.yields : t.elastic} />}
            <Stat label={t.energy} value={`${fmtEng((sigma * eps) / 2)} MJ/m³`} hint="σε/2" />
          </Stats>
          <Working title={t.working} lines={lines} />
        </>
      )}
    </>
  );
}

function Curve({ t }: { t: Record<string, string> }) {
  const [text, setText] = useState(SAMPLE);
  const [kind, setKind] = useState<"ss" | "fe">("ss");
  const [pct, setPct] = useState(true);
  const [A0, setA0] = useState(78.54);
  const [L0, setL0] = useState(50);
  const [fitPct, setFitPct] = useState(40);
  const [offPct, setOffPct] = useState(0.2);
  const pts = useMemo(() => {
    const raw = parsePairs(text);
    return raw.map(([a, b]) => (kind === "ss" ? [pct ? a / 100 : a, b] : [a / L0, (b * 1e3) / A0]) as [number, number]);
  }, [text, kind, pct, A0, L0]);
  const r = useMemo(() => analyzeTensile(pts, fitPct / 100, offPct / 100), [pts, fitPct, offPct]);
  const sc = 100; // plot strain in %
  const e0 = r ? -r.intercept / r.E : 0;
  const series = r
    ? [
        { points: pts.map(([e, s]) => [e * sc, s] as [number, number]), label: t.data, width: 2.2 },
        { points: [[e0 * sc, 0], [(e0 + (r.uts.stress * 1.05) / r.E) * sc, r.uts.stress * 1.05]] as [number, number][], label: t.fitLine, color: "#0ea5e9", dashed: true, width: 1.4 },
        { points: [[(e0 + offPct / 100) * sc, 0], [(e0 + offPct / 100 + (r.uts.stress * 1.05) / r.E) * sc, r.uts.stress * 1.05]] as [number, number][], label: t.offsetLine, color: "#f59e0b", dashed: true, width: 1.4 },
      ]
    : [{ points: pts.map(([e, s]) => [e * sc, s] as [number, number]) }];
  const markers = r
    ? [
        ...(r.yield ? [{ x: r.yield.strain * sc, y: r.yield.stress, label: `σy ${fmtEng(r.yield.stress, 3)}`, color: "#f59e0b" }] : []),
        { x: r.uts.strain * sc, y: r.uts.stress, label: `UTS ${fmtEng(r.uts.stress, 3)}` },
        { x: r.fracture.strain * sc, y: r.fracture.stress, label: t.fractureShort, color: "#ef4444" },
      ]
    : [];
  const maxStrain = Math.max(1e-9, ...pts.map((p) => p[0]));
  const [zoom, setZoom] = useState(false);
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <Panel className="space-y-3">
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { value: "ss" as const, label: t.kindSS },
              { value: "fe" as const, label: t.kindFE },
            ]}
            label={t.dataKind}
            showLabel
          />
          {kind === "ss" ? (
            <Check label={t.strainPct} v={pct} set={setPct} />
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <NumIn label="A₀" value={A0} onChange={setA0} unit="mm²" min={0} />
              <NumIn label="L₀" value={L0} onChange={setL0} unit="mm" min={0} />
            </div>
          )}
          <div>
            <PaneHeader label={kind === "ss" ? t.dataSS : t.dataFE} htmlFor="ss-data" />
            <textarea id="ss-data" className="code-field" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} dir="ltr" />
          </div>
          <Slider label={t.fitRange} min={10} max={80} step={5} value={fitPct} onChange={setFitPct} formatValue={(v) => `${v}%`} />
          <Select
            label={t.offset}
            value={String(offPct)}
            onChange={(v) => setOffPct(Number(v))}
            options={["0.05", "0.1", "0.2", "0.5"].map((v) => ({ value: v, label: `${v}%` }))}
          />
        </Panel>
        <div className="space-y-4">
          {!r && <ErrorText msg={t.errData} />}
          {r && (
            <Stats>
              <Stat label={t.modulus} value={`${fmtEng(r.E / 1000)} GPa`} hint={`R² = ${r.r2.toFixed(5)}`} />
              <Stat label={`${t.yieldOffset} (${offPct}%)`} value={r.yield ? `${fmtEng(r.yield.stress)} MPa` : "-"} hint={r.yield ? `ε = ${fmtEng(r.yield.strain * 100)}%` : t.noYield} />
              <Stat label="UTS" value={`${fmtEng(r.uts.stress)} MPa`} hint={`${t.uniform} ${fmtEng(r.uts.strain * 100)}%`} />
              <Stat label={t.fracture} value={`${fmtEng(r.fracture.stress)} MPa`} hint={`ε = ${fmtEng(r.fracture.strain * 100)}%`} />
              <Stat label={t.elongBreak} value={`${fmtEng(r.plasticElong * 100)}%`} hint={t.plasticHint} />
              <Stat label={t.toughness} value={`${fmtEng(r.toughness)} MJ/m³`} />
              <Stat label={t.resilience} value={r.resilience !== null ? `${fmtEng(r.resilience)} MJ/m³` : "-"} hint="σy²/2E" />
              <Stat label={t.ratio} value={r.yield ? fmtEng(r.yield.stress / r.uts.stress, 3) : "-"} hint="σy / UTS" />
            </Stats>
          )}
          <Panel className="space-y-2">
            <Check label={t.zoom} v={zoom} set={setZoom} />
            <Plot
              series={series}
              markers={markers}
              xDomain={zoom && r?.yield ? [0, Math.min(maxStrain, r.yield.strain * 3) * sc] : [0, maxStrain * sc * 1.03]}
              yDomain={r ? [0, r.uts.stress * 1.12] : undefined}
              xLabel={t.strainAxis}
              yLabel={t.stressAxis}
              exportName="stress-strain-curve"
            />
          </Panel>
          {r && (
            <Working
              title={t.working}
              lines={[
                `${t.fitWorking} σ ≤ ${fitPct}% UTS (ε ≤ ${fmtEng(r.fitTo * 100)}%): σ = E·ε + b,  E = Σ(ε-ε̄)(σ-σ̄)/Σ(ε-ε̄)² = ${fmtEng(r.E)} MPa`,
                `${t.offsetWorking}: σ = E·(ε - ${offPct / 100} - ε₀),  ε₀ = -b/E = ${fmtEng(e0)}`,
                r.yield ? `${t.intersection}: ε = ${fmtEng(r.yield.strain)}, σy = ${fmtEng(r.yield.stress)} MPa` : t.noYield,
                `${t.toughness} = ∫σ dε ≈ Σ (σᵢ + σᵢ₊₁)/2 · Δε = ${fmtEng(r.toughness)} MJ/m³`,
                `${t.elongBreak} = ε_f - ε₀ - σ_f/E = ${fmtEng(r.fracture.strain)} - ${fmtEng(e0)} - ${fmtEng(r.fracture.stress)}/${fmtEng(r.E)} = ${fmtEng(r.plasticElong * 100)}%`,
              ]}
            />
          )}
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.curveNote}</p>
    </>
  );
}
