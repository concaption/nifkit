"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { Diagram, Plot, fmtEng } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, Working } from "./_eng-structures/ui";
import { meyerhofFactors, meyerhofMods, terzaghiFactors } from "./_eng-structures/bearing";

type Shape = "strip" | "square" | "circle" | "rect";
type Sys = "si" | "us";
const UN = {
  si: { p: "kPa", g: "kN/m³", l: "m", F: "kN", Fl: "kN/m", gw: 9.81 },
  us: { p: "psf", g: "pcf", l: "ft", F: "lb", Fl: "lb/ft", gw: 62.4 },
};

export default function BearingCapacityCalculator({ t }: ToolProps) {
  const [method, setMethod] = useState<"terzaghi" | "meyerhof">("terzaghi");
  const [sys, setSys] = useState<Sys>("si");
  const [shape, setShape] = useState<Shape>("square");
  const [local, setLocal] = useState(false);
  const [c, setC] = useState(10);
  const [phi, setPhi] = useState(30);
  const [gamma, setGamma] = useState(18);
  const [gsat, setGsat] = useState(20);
  const [Df, setDf] = useState(1.5);
  const [B, setB] = useState(2);
  const [L, setL] = useState(3);
  const [theta, setTheta] = useState(0);
  const [wt, setWt] = useState(false);
  const [Dw, setDw] = useState(2);
  const [fs, setFs] = useState(3);
  const u = UN[sys];

  const switchSys = (v: Sys) => {
    if (v === sys) return;
    const toUS = v === "us";
    const p = toUS ? 1 / 0.04788026 : 0.04788026; // kPa <-> psf
    const g = toUS ? 1 / 0.157087 : 0.157087; // kN/m³ <-> pcf
    const l = toUS ? 1 / 0.3048 : 0.3048;
    const r = (x: number) => +x.toPrecision(4);
    setC(r(c * p));
    setGamma(r(gamma * g));
    setGsat(r(gsat * g));
    setDf(r(Df * l));
    setB(r(B * l));
    setL(r(L * l));
    setDw(r(Dw * l));
    setSys(v);
  };

  const shapeOpts = [
    { value: "strip", label: t.strip },
    { value: "square", label: t.square },
    { value: "circle", label: t.circle },
    ...(method === "meyerhof" ? [{ value: "rect", label: t.rect }] : []),
  ];
  const sh: Shape = method === "terzaghi" && shape === "rect" ? "square" : shape;

  const r = useMemo(() => {
    // Effective unit weights with the water table.
    const gPrime = gsat - u.gw;
    let q = gamma * Df, gEff = gamma, wcase = 0;
    if (wt) {
      if (Dw <= Df) {
        q = gamma * Math.max(0, Dw) + gPrime * (Df - Math.max(0, Dw));
        gEff = gPrime;
        wcase = 1;
      } else if (Dw < Df + B) {
        gEff = gPrime + ((Dw - Df) / B) * (gamma - gPrime);
        wcase = 2;
      } else wcase = 3;
    }
    const lines: string[] = [];
    let qu: number, N: { Nc: number; Nq: number; Ng: number }, cUsed = c, phiUsed = phi;
    let terms: [number, number, number];
    if (method === "terzaghi") {
      if (local) {
        cUsed = (2 / 3) * c;
        phiUsed = (Math.atan((2 / 3) * Math.tan((phi * Math.PI) / 180)) * 180) / Math.PI;
      }
      N = terzaghiFactors(phiUsed);
      const [kc, kg] = sh === "strip" ? [1, 0.5] : sh === "square" ? [1.3, 0.4] : [1.3, 0.3];
      terms = [kc * cUsed * N.Nc, q * N.Nq, kg * gEff * B * N.Ng];
      qu = terms[0] + terms[1] + terms[2];
      lines.push(`qu = ${kc}·c·Nc + q·Nq + ${kg}·γ·B·Nγ`);
      lines.push(`qu = ${kc} × ${fmtEng(cUsed)} × ${fmtEng(N.Nc)} + ${fmtEng(q)} × ${fmtEng(N.Nq)} + ${kg} × ${fmtEng(gEff)} × ${fmtEng(B)} × ${fmtEng(N.Ng)}`);
      lines.push(`qu = ${fmtEng(terms[0])} + ${fmtEng(terms[1])} + ${fmtEng(terms[2])} = ${fmtEng(qu)} ${u.p}`);
      return { q, gEff, wcase, N, qu, terms, lines, mods: null, cUsed, phiUsed };
    }
    N = meyerhofFactors(phi);
    const BL = sh === "strip" ? 0 : sh === "rect" ? Math.min(1, B / L) : 1;
    const m = meyerhofMods(phi, BL, Df / B, theta);
    terms = [c * N.Nc * m.sc * m.dc * m.ic, q * N.Nq * m.sq * m.dq * m.iq, 0.5 * gEff * B * N.Ng * m.sg * m.dg * m.ig];
    qu = terms[0] + terms[1] + terms[2];
    lines.push(`Kp = tan²(45° + φ/2) = ${fmtEng(m.Kp)},  B/L = ${fmtEng(BL)},  Df/B = ${fmtEng(Df / B)}`);
    lines.push(`sc = 1 + 0.2·Kp·B/L = ${fmtEng(m.sc)},  sq = sγ = ${fmtEng(m.sq)},  dc = 1 + 0.2·√Kp·Df/B = ${fmtEng(m.dc)},  dq = dγ = ${fmtEng(m.dq)}`);
    lines.push(`ic = iq = (1 - θ/90°)² = ${fmtEng(m.ic)},  iγ = (1 - θ/φ)² = ${fmtEng(m.ig)}`);
    lines.push(`qu = c·Nc·sc·dc·ic + q·Nq·sq·dq·iq + 0.5·γ·B·Nγ·sγ·dγ·iγ`);
    lines.push(`qu = ${fmtEng(terms[0])} + ${fmtEng(terms[1])} + ${fmtEng(terms[2])} = ${fmtEng(qu)} ${u.p}`);
    return { q, gEff, wcase, N, qu, terms, lines, mods: m, cUsed, phiUsed };
  }, [method, local, c, phi, gamma, gsat, Df, B, L, theta, wt, Dw, sh, u.gw, u.p]);

  const valid = B > 0 && Df >= 0 && gamma > 0 && phi >= 0 && phi <= 50 && c >= 0 && fs > 0 && (sh !== "rect" || L >= B);
  const area = sh === "strip" ? B : sh === "circle" ? (Math.PI * B * B) / 4 : sh === "rect" ? B * L : B * B;
  const qall = r.qu / fs;
  const qnet = (r.qu - r.q) / fs;
  const Q = qall * area;

  const curves = useMemo(() => {
    const f = method === "terzaghi" ? terzaghiFactors : meyerhofFactors;
    const nc: [number, number][] = [], nq: [number, number][] = [], ng: [number, number][] = [];
    for (let p = 0; p <= 45; p += 0.5) {
      const v = f(p);
      nc.push([p, v.Nc]);
      nq.push([p, v.Nq]);
      ng.push([p, Math.max(v.Ng, 1e-3)]);
    }
    return { nc, nq, ng };
  }, [method]);

  // Footing sketch.
  const sketch = (() => {
    const W = 360, H = 200, gy = 60;
    const s = Math.min(150 / Math.max(B, 1e-9), 110 / Math.max(Df + B, 1e-9));
    const fw = B * s, fd = Df * s;
    const cx = W / 2;
    return (
      <Diagram width={W} height={H} ariaLabel={t.sketch}>
        <rect x={0} y={gy} width={W} height={H - gy} fill="#a16207" fillOpacity={0.08} />
        <line x1={0} x2={W} y1={gy} y2={gy} stroke="var(--color-text-primary)" strokeWidth={1.5} />
        {wt && <line x1={0} x2={W} y1={gy + Dw * s} y2={gy + Dw * s} stroke="#0ea5e9" strokeWidth={1.5} strokeDasharray="6 4" />}
        {wt && (
          <text x={W - 6} y={gy + Dw * s - 4} textAnchor="end" fontSize="10" fill="#0ea5e9">
            {t.waterTable}
          </text>
        )}
        <rect x={cx - fw / 2} y={gy + fd - 14} width={fw} height={14} fill="var(--color-text-tertiary)" />
        <rect x={cx - 8} y={gy - 30} width={16} height={fd + 16} fill="var(--color-text-tertiary)" opacity={0.7} />
        <path d={`M${cx},${gy - 46} L${cx},${gy - 32}`} stroke="var(--color-brand-primary)" strokeWidth={2.5} />
        <path d={`M${cx - 5},${gy - 38} L${cx},${gy - 31} L${cx + 5},${gy - 38}`} fill="none" stroke="var(--color-brand-primary)" strokeWidth={2.5} />
        <text x={cx + 10} y={gy - 36} fontSize="11" fill="var(--color-text-primary)">
          Q
        </text>
        <line x1={cx - fw / 2} x2={cx + fw / 2} y1={gy + fd + 12} y2={gy + fd + 12} stroke="var(--color-text-tertiary)" />
        <text x={cx} y={gy + fd + 26} textAnchor="middle" fontSize="11" fill="var(--color-text-secondary)">
          B = {fmtEng(B)} {u.l}
        </text>
        <line x1={cx + fw / 2 + 16} x2={cx + fw / 2 + 16} y1={gy} y2={gy + fd} stroke="var(--color-text-tertiary)" />
        <text x={cx + fw / 2 + 22} y={gy + fd / 2 + 4} fontSize="11" fill="var(--color-text-secondary)">
          Df = {fmtEng(Df)} {u.l}
        </text>
      </Diagram>
    );
  })();

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={method}
          onChange={setMethod}
          options={[
            { value: "terzaghi" as const, label: "Terzaghi" },
            { value: "meyerhof" as const, label: "Meyerhof" },
          ]}
          label={t.method}
          showLabel
        />
        <Segmented
          value={sys}
          onChange={switchSys}
          options={[
            { value: "si" as Sys, label: "SI" },
            { value: "us" as Sys, label: "US" },
          ]}
          label={t.units}
          showLabel
        />
        <div className="w-44">
          <Select label={t.shape} value={sh} onChange={(v) => setShape(v as Shape)} options={shapeOpts} />
        </div>
        {method === "terzaghi" && <Check label={t.localShear} v={local} set={setLocal} />}
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
        <Panel className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumIn label={t.cohesion} value={c} onChange={setC} unit={u.p} min={0} />
          <NumIn label={t.phi} value={phi} onChange={setPhi} unit="°" min={0} max={50} />
          <NumIn label={t.gamma} value={gamma} onChange={setGamma} unit={u.g} min={0} />
          <NumIn label={t.fs} value={fs} onChange={setFs} min={0} />
          <NumIn label={t.width} value={B} onChange={setB} unit={u.l} min={0} />
          {sh === "rect" && <NumIn label={t.length} value={L} onChange={setL} unit={u.l} min={0} />}
          <NumIn label={t.depth} value={Df} onChange={setDf} unit={u.l} min={0} />
          {method === "meyerhof" && <NumIn label={t.inclination} value={theta} onChange={setTheta} unit="°" min={0} max={89} />}
          <div className="col-span-2 flex items-end">
            <Check label={t.water} v={wt} set={setWt} />
          </div>
          {wt && <NumIn label={t.dw} value={Dw} onChange={setDw} unit={u.l} min={0} />}
          {wt && <NumIn label={t.gsat} value={gsat} onChange={setGsat} unit={u.g} min={0} />}
        </Panel>
        <Panel className="flex items-center lg:w-96">{sketch}</Panel>
      </div>
      {!valid ? (
        <ErrorText msg={t.errInput} />
      ) : (
        <>
          <Stats>
            <Stat label={t.ultimate} value={`${fmtEng(r.qu)} ${u.p}`} />
            <Stat label={t.allowable} value={`${fmtEng(qall)} ${u.p}`} hint={`qu / ${fmtEng(fs)}`} />
            <Stat label={t.netAllowable} value={`${fmtEng(qnet)} ${u.p}`} hint="(qu - q) / FS" />
            <Stat label={sh === "strip" ? t.loadPerLength : t.allowLoad} value={`${fmtEng(Q)} ${sh === "strip" ? u.Fl : u.F}`} hint={`q_all × ${sh === "strip" ? "B" : t.area}`} />
            <Stat label="Nc / Nq / Nγ" value={`${fmtEng(r.N.Nc, 3)} / ${fmtEng(r.N.Nq, 3)} / ${fmtEng(r.N.Ng, 3)}`} hint={local ? `φ* = ${fmtEng(r.phiUsed, 3)}°` : `φ = ${fmtEng(phi)}°`} />
            <Stat label={t.overburden} value={`${fmtEng(r.q)} ${u.p}`} hint={wt ? `${t.wtCase} ${r.wcase}` : undefined} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <ResultTable
              className="self-start"
              head={[t.term, `${u.p}`, "%"]}
              rows={[
                [t.termC, fmtEng(r.terms[0]), fmtEng((r.terms[0] / r.qu) * 100, 3)],
                [t.termQ, fmtEng(r.terms[1]), fmtEng((r.terms[1] / r.qu) * 100, 3)],
                [t.termG, fmtEng(r.terms[2]), fmtEng((r.terms[2] / r.qu) * 100, 3)],
              ]}
            />
            <Panel>
              <h3 className="mb-2 text-sm font-semibold text-text-primary">{t.factorsChart}</h3>
              <Plot
                series={[
                  { points: curves.nc, label: "Nc" },
                  { points: curves.nq, label: "Nq" },
                  { points: curves.ng, label: "Nγ" },
                ]}
                yLog
                yDomain={[0.5, 1000]}
                xDomain={[0, 45]}
                vLines={[{ value: r.phiUsed }]}
                xLabel="φ (°)"
                yLabel={t.factor}
                height={280}
                exportName={`bearing-capacity-factors-${method}`}
              />
            </Panel>
          </div>
          <Working
            title={t.working}
            lines={[
              ...(method === "terzaghi"
                ? [
                    ...(local ? [`c* = 2/3·c = ${fmtEng(r.cUsed)} ${u.p},  φ* = atan(2/3·tanφ) = ${fmtEng(r.phiUsed)}°`] : []),
                    `Nq = e^{2(3π/4 - φ/2)tanφ} / (2cos²(45° + φ/2)) = ${fmtEng(r.N.Nq)}`,
                    `Nc = (Nq - 1)·cotφ = ${fmtEng(r.N.Nc)},   Nγ ≈ 2(Nq + 1)tanφ / (1 + 0.4·sin4φ) = ${fmtEng(r.N.Ng)}`,
                  ]
                : [`Nq = e^{π·tanφ}·tan²(45° + φ/2) = ${fmtEng(r.N.Nq)},  Nc = (Nq - 1)·cotφ = ${fmtEng(r.N.Nc)},  Nγ = (Nq - 1)·tan(1.4φ) = ${fmtEng(r.N.Ng)}`]),
              `q = ${wt && r.wcase === 1 ? "γ·Dw + γ'·(Df - Dw)" : "γ·Df"} = ${fmtEng(r.q)} ${u.p},   γ (in Nγ term) = ${fmtEng(r.gEff)} ${u.g}`,
              ...r.lines,
              `q_all = qu / FS = ${fmtEng(r.qu)} / ${fmtEng(fs)} = ${fmtEng(qall)} ${u.p}`,
            ]}
          />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
