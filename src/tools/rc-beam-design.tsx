"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Diagram, fmtEng } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, Working } from "./_eng-civil-industrial/ui";
import { BAR_DIAS, type Code, type RcInput, analyse, barArea, barOptions, design, params } from "./_eng-civil-industrial/rcbeam";

const DEFAULTS: Record<Code, { fc: number; fy: number }> = { aci: { fc: 28, fy: 420 }, is: { fc: 25, fy: 500 }, ec2: { fc: 30, fy: 500 } };
const n0 = (v: number) => (Number.isFinite(v) ? Math.round(v).toLocaleString("en-US") : "-");
const r2 = (v: number, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : "-");

export default function RcBeamDesign({ t }: ToolProps) {
  const [code, setCode] = useState<Code>("aci");
  const [b, setB] = useState(300);
  const [h, setH] = useState(550);
  const [d, setD] = useState(490);
  const [dc, setDc] = useState(60);
  const [fc, setFc] = useState(28);
  const [fy, setFy] = useState(420);
  const [alphaCC, setAlphaCC] = useState(0.85);
  const [hysd, setHysd] = useState(true);
  const [Mu, setMu] = useState(320);
  const [cover, setCover] = useState(30);
  const [stirrup, setStirrup] = useState(10);
  const [agg, setAgg] = useState(20);
  const [nT, setNT] = useState(4);
  const [dbT, setDbT] = useState(25);
  const [nC, setNC] = useState(2);
  const [dbC, setDbC] = useState(16);

  const switchCode = (c: Code) => {
    setCode(c);
    setFc(DEFAULTS[c].fc);
    setFy(DEFAULTS[c].fy);
  };
  const inp: RcInput = { code, b, h, d, dc, fc, fy, Es: 200000, alphaCC, hysd };
  const valid = b > 0 && h > 0 && d > 0 && d <= h && dc >= 0 && dc < d && fc > 0 && fy > 0;
  const p = params(inp);
  const des = useMemo(() => (valid ? design(inp, Mu * 1e6) : null), [code, b, h, d, dc, fc, fy, alphaCC, hysd, Mu, valid]); // eslint-disable-line react-hooks/exhaustive-deps
  const AsProv = nT * barArea(dbT), AscProv = nC * barArea(dbC);
  const ana = useMemo(() => (valid && AsProv > 0 ? analyse(inp, AsProv, AscProv) : null), [code, b, h, d, dc, fc, fy, alphaCC, hysd, AsProv, AscProv, valid]); // eslint-disable-line react-hooks/exhaustive-deps
  const opts = des ? barOptions(des.AsReq, b, cover, stirrup, agg) : [];
  const optsC = des && des.doubly && Number.isFinite(des.Asc) ? barOptions(des.Asc, b, cover, stirrup, agg) : [];

  const fcName = code === "aci" ? "f'c" : "fck";
  const fyName = code === "aci" ? "fy" : code === "is" ? "fy" : "fyk";
  const capName = code === "aci" ? "φMn" : code === "is" ? "Mu,R" : "MRd";
  const codeOpts = [
    { value: "aci" as Code, label: "ACI 318" },
    { value: "is" as Code, label: "IS 456" },
    { value: "ec2" as Code, label: "Eurocode 2" },
  ];
  const barSel = BAR_DIAS.map((v) => ({ value: String(v), label: `${v} mm` }));
  const modeLabel = ana ? (ana.mode === "tension" ? t.modeTension : ana.mode === "transition" ? t.modeTransition : t.modeCompression) : "";
  const util = ana ? (Mu * 1e6) / ana.Mcap : NaN;

  // Working lines
  const steps = useMemo(() => {
    if (!des || !valid) return [] as string[];
    const L: string[] = [];
    const kN = (v: number) => fmtEng(v / 1e6);
    L.push("# " + t.stepParams);
    if (code === "aci") {
      L.push(`β1 = 0.85 - 0.05 (f'c - 28)/7 = ${r2(p.beta1 ?? 0, 3)}  (0.65 ≤ β1 ≤ 0.85)`);
      L.push(`C = 0.85 f'c b a,  a = β1 c,  εcu = 0.003`);
      L.push(`c,lim = 0.003/(0.003 + 0.005) d = 0.375 × ${d} = ${r2(des.xlim, 1)} mm  (εt = 0.005, φ = 0.90)`);
      L.push(`Mn,req = Mu / φ = ${Mu} / 0.90 = ${kN(des.Mt)} kN·m`);
    } else if (code === "is") {
      L.push(`C = 0.36 fck b xu,  lever arm d - 0.42 xu,  εcu = 0.0035,  fyd = 0.87 fy = ${r2(p.fyd, 1)} MPa`);
      L.push(`xu,max/d = 0.0035 / (0.0055 + 0.87 fy / Es) = ${r2(p.xlimRatio, 3)}  ->  xu,max = ${r2(des.xlim, 1)} mm`);
    } else {
      L.push(`fcd = αcc fck / γc = ${alphaCC} × ${fc} / 1.5 = ${r2((alphaCC * fc) / 1.5, 2)} MPa,  λ = 0.8,  η = 1,  εcu = 0.0035`);
      L.push(`fyd = fyk / 1.15 = ${r2(p.fyd, 1)} MPa,  x,lim = 0.45 d = ${r2(des.xlim, 1)} mm`);
      L.push(`K = M / (b d² fck) = ${r2(des.Mt / (b * d * d * fc), 4)},  K' = ${r2(des.Mlim / (b * d * d * fc), 4)}`);
    }
    L.push("# " + t.stepLimit);
    L.push(`M,lim = k1 b x,lim (d - k2 x,lim) = ${r2(p.k1, 3)} × ${b} × ${r2(des.xlim, 1)} × (${d} - ${r2(p.k2, 3)} × ${r2(des.xlim, 1)}) = ${kN(des.Mlim)} kN·m`);
    if (!des.doubly) {
      L.push(`${kN(des.Mt)} ≤ ${kN(des.Mlim)}  ->  ${t.singly}`);
      L.push("# " + t.stepSteel);
      L.push(`k1 b x (d - k2 x) = M  ->  x = [d - √(d² - 4 k2 M / (k1 b))] / (2 k2) = ${r2(des.x, 1)} mm`);
      L.push(`As = k1 b x / fyd = ${r2(p.k1, 3)} × ${b} × ${r2(des.x, 1)} / ${r2(p.fyd, 1)} = ${n0(des.As)} mm²`);
    } else {
      L.push(`${kN(des.Mt)} > ${kN(des.Mlim)}  ->  ${t.doubly}`);
      L.push("# " + t.stepSteel);
      L.push(`As1 = k1 b x,lim / fyd = ${n0(des.As1)} mm²`);
      L.push(`M2 = M - M,lim = ${kN(des.Mt - des.Mlim)} kN·m`);
      L.push(`εsc = εcu (x,lim - d') / x,lim = ${r2((p.ecu * (des.xlim - dc)) / des.xlim, 5)}  ->  fsc = ${r2(des.fsc, 1)} MPa`);
      L.push(`Asc = M2 / ((fsc - ${r2(p.blockStress, 2)}) (d - d')) = ${n0(des.Asc)} mm²`);
      L.push(`As2 = M2 / (fyd (d - d')) = ${n0(des.As2)} mm²,  As = As1 + As2 = ${n0(des.As)} mm²`);
    }
    L.push(`As,min = ${n0(des.AsMin)} mm²  ${code === "aci" ? "(max(0.25√f'c, 1.4) b d / fy)" : code === "is" ? "(0.85 b d / fy)" : "(max(0.26 fctm/fyk, 0.0013) b d)"}`);
    if (ana) {
      L.push("# " + fmt(t.stepCheck, { bars: `${nT} × ${dbT} + ${nC} × ${dbC}` }));
      L.push(`${t.equilibrium}: C + Cs = T  ->  x = ${r2(ana.x, 1)} mm`);
      L.push(`C = ${fmtEng(ana.Cc / 1e3)} kN,  Cs = ${fmtEng(ana.Cs / 1e3)} kN,  T = ${fmtEng(ana.T / 1e3)} kN`);
      L.push(`εs = ${r2(ana.epsS, 5)}  fs = ${r2(ana.fs, 1)} MPa;  εsc = ${r2(ana.epsSc, 5)}  fsc = ${r2(ana.fsc, 1)} MPa`);
      L.push(`M = C (d - ${code === "aci" ? "a/2" : code === "is" ? "0.42 x" : "0.4 x"}) + Cs (d - d') = ${kN(ana.Mn)} kN·m`);
      if (code === "aci") L.push(`φ = 0.65 + 0.25 (εt - εty) / 0.003 = ${r2(ana.phi, 3)}  ->  φMn = ${kN(ana.Mcap)} kN·m`);
    }
    return L;
  }, [des, ana, valid, code, b, d, dc, fc, alphaCC, Mu, nT, dbT, nC, dbC, t]); // eslint-disable-line react-hooks/exhaustive-deps

  // Section, strain and force diagram
  const drawing = (() => {
    if (!ana || !valid) return null;
    const sc = Math.min(170 / b, 230 / h);
    const W = b * sc, H = h * sc;
    const x0 = 40 + (170 - W) / 2, y0 = 34;
    const nAx = ana.x * sc;
    const barsRow = (n: number, db: number, depth: number, key: string) => {
      const inner = W - 2 * (cover + stirrup + db / 2) * sc;
      return Array.from({ length: n }, (_, k) => {
        const cx = x0 + (cover + stirrup + db / 2) * sc + (n > 1 ? (inner * k) / (n - 1) : inner / 2);
        return <circle key={key + k} cx={cx} cy={y0 + depth * sc} r={Math.max(2.5, (db / 2) * sc)} fill="var(--color-text-primary)" />;
      });
    };
    const sx0 = 300, smax = Math.max(p.ecu, Math.abs(ana.epsS));
    const sw = (e: number) => (e / smax) * 70;
    const fx0 = 470;
    const a = Math.min(p.blockDepth * ana.x, h) * sc;
    const strainAtH = (p.ecu * (h - ana.x)) / ana.x;
    return (
      <Diagram width={640} height={300} exportName="rc-beam-section" ariaLabel={t.diagram}>
        <defs>
          <marker id="rc-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="var(--color-brand-primary)" />
          </marker>
        </defs>
        <text x={40 + 85} y={18} textAnchor="middle" fontSize="12" fill="var(--color-text-secondary)">{t.section}</text>
        <text x={sx0} y={18} textAnchor="middle" fontSize="12" fill="var(--color-text-secondary)">{t.strain}</text>
        <text x={fx0 + 40} y={18} textAnchor="middle" fontSize="12" fill="var(--color-text-secondary)">{t.forces}</text>
        <rect x={x0} y={y0} width={W} height={H} fill="var(--color-surface-section)" stroke="var(--color-text-primary)" strokeWidth={1.4} />
        <rect x={x0} y={y0} width={W} height={Math.min(nAx, H)} fill="var(--color-brand-primary)" opacity={0.12} />
        {barsRow(nT, dbT, d, "t")}
        {nC > 0 && barsRow(nC, dbC, dc, "c")}
        <line x1={x0 - 10} x2={fx0 + 110} y1={y0 + nAx} y2={y0 + nAx} stroke="var(--color-text-tertiary)" strokeDasharray="5 4" />
        <text x={x0 - 12} y={y0 + nAx + 4} textAnchor="end" fontSize="10" fill="var(--color-text-tertiary)">NA</text>
        <text x={x0 + W / 2} y={y0 + H + 16} textAnchor="middle" fontSize="11" fill="var(--color-text-secondary)">b = {b}</text>
        <text x={x0 + W + 6} y={y0 + H / 2} fontSize="11" fill="var(--color-text-secondary)">h = {h}</text>
        {/* strain */}
        <line x1={sx0} x2={sx0} y1={y0} y2={y0 + H} stroke="var(--color-text-primary)" />
        <path d={`M${sx0},${y0} L${sx0 - sw(p.ecu)},${y0} L${sx0 + sw(strainAtH)},${y0 + H} L${sx0},${y0 + H}`} fill="var(--color-brand-primary)" opacity={0.15} stroke="var(--color-brand-primary)" />
        <text x={sx0 - sw(p.ecu)} y={y0 - 4} textAnchor="middle" fontSize="10" fill="var(--color-text-primary)">εcu = {p.ecu}</text>
        <circle cx={sx0 + sw(ana.epsS)} cy={y0 + d * sc} r={3} fill="var(--color-brand-primary)" />
        <text x={sx0 + sw(ana.epsS) + 6} y={y0 + d * sc + 4} fontSize="10" fill="var(--color-text-primary)">εs = {r2(ana.epsS, 4)}</text>
        {nC > 0 && <text x={sx0 - sw(ana.epsSc) - 6} y={y0 + dc * sc + 4} textAnchor="end" fontSize="10" fill="var(--color-text-primary)">εsc = {r2(ana.epsSc, 4)}</text>}
        {/* forces */}
        <line x1={fx0} x2={fx0} y1={y0} y2={y0 + H} stroke="var(--color-text-primary)" />
        <rect x={fx0 - 40} y={y0} width={40} height={a} fill="var(--color-brand-primary)" opacity={0.25} />
        <line x1={fx0 - 70} x2={fx0 - 4} y1={y0 + p.k2 * ana.x * sc} y2={y0 + p.k2 * ana.x * sc} stroke="var(--color-brand-primary)" strokeWidth={2} markerEnd="url(#rc-ar)" />
        <text x={fx0 + 6} y={y0 + p.k2 * ana.x * sc + 4} fontSize="10" fill="var(--color-text-primary)">C = {fmtEng(ana.Cc / 1e3)} kN</text>
        {nC > 0 && ana.Cs !== 0 && (
          <>
            <line x1={fx0 - 50} x2={fx0 - 4} y1={y0 + dc * sc} y2={y0 + dc * sc} stroke="#0ea5e9" strokeWidth={2} markerEnd="url(#rc-ar)" />
            <text x={fx0 + 6} y={y0 + dc * sc + 14} fontSize="10" fill="var(--color-text-primary)">Cs = {fmtEng(ana.Cs / 1e3)} kN</text>
          </>
        )}
        <line x1={fx0 + 4} x2={fx0 + 70} y1={y0 + d * sc} y2={y0 + d * sc} stroke="#ef4444" strokeWidth={2} markerEnd="url(#rc-ar)" />
        <text x={fx0 + 6} y={y0 + d * sc + 14} fontSize="10" fill="var(--color-text-primary)">T = {fmtEng(ana.T / 1e3)} kN</text>
        <text x={320} y={292} textAnchor="middle" fontSize="10" fill="var(--color-text-tertiary)">
          x = {r2(ana.x, 1)} mm · {capName} = {fmtEng(ana.Mcap / 1e6)} kN·m
        </text>
      </Diagram>
    );
  })();

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={code} onChange={switchCode} options={codeOpts} label={t.code} showLabel />
        <NumIn className="w-40" label={t.mu} value={Mu} onChange={setMu} unit="kN·m" min={0} hint={t.muHint} />
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.geometry}</h3>
          <div className="grid grid-cols-2 gap-3">
            <NumIn label={t.width} value={b} onChange={setB} unit="mm" min={1} />
            <NumIn label={t.depth} value={h} onChange={setH} unit="mm" min={1} />
            <NumIn label={t.effDepth} value={d} onChange={setD} unit="mm" min={1} />
            <NumIn label={t.compDepth} value={dc} onChange={setDc} unit="mm" min={0} />
          </div>
        </Panel>
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.materials}</h3>
          <div className="grid grid-cols-2 gap-3">
            <NumIn label={fcName} value={fc} onChange={setFc} unit="MPa" min={1} />
            <NumIn label={fyName} value={fy} onChange={setFy} unit="MPa" min={1} />
            {code === "ec2" && <NumIn label="αcc" value={alphaCC} onChange={setAlphaCC} min={0.5} max={1} hint={t.alphaHint} />}
            {code === "is" && (
              <div className="col-span-2">
                <Check label={t.hysd} v={hysd} set={setHysd} />
              </div>
            )}
          </div>
          {code === "ec2" && fc > 50 && <p className="text-xs text-semantic-warning">{t.ecHighStrength}</p>}
        </Panel>
      </div>

      {!valid && <p className="text-sm text-semantic-error">{t.errGeometry}</p>}

      {des && (
        <>
          <Stats>
            <Stat live label={t.asReq} value={`${n0(des.AsReq)} mm²`} hint={des.As < des.AsMin ? t.minGoverns : `${t.rho} = ${r2((100 * des.AsReq) / (b * d), 2)} %`} />
            <Stat label={t.ascReq} value={des.doubly ? `${n0(des.Asc)} mm²` : "0"} hint={des.doubly ? t.doubly : t.singly} />
            <Stat label={t.mlim} value={`${fmtEng((code === "aci" ? 0.9 : 1) * des.Mlim / 1e6)} kN·m`} hint={code === "aci" ? "φ = 0.90" : undefined} />
            <Stat label={t.asMinMax} value={`${n0(des.AsMin)} / ${n0(des.AsMax)}`} hint="mm²" />
          </Stats>
          {des.invalid && <p className="text-sm text-semantic-error">{des.invalid === "dc" ? t.errDc : t.errFsc}</p>}
          {des.AsReq > des.AsMax && <p className="text-sm text-semantic-warning">{t.overMax}</p>}

          <Panel className="space-y-3">
            <h3 className="text-sm font-semibold text-text-primary">{t.barSuggest}</h3>
            <div className="grid grid-cols-3 gap-3 sm:max-w-md">
              <NumIn compact label={t.cover} value={cover} onChange={setCover} unit="mm" min={0} />
              <NumIn compact label={t.stirrup} value={stirrup} onChange={setStirrup} unit="mm" min={0} />
              <NumIn compact label={t.agg} value={agg} onChange={setAgg} unit="mm" min={0} />
            </div>
            <ResultTable
              head={[t.bars, t.areaProv, t.layers, t.clearSpacing, ""]}
              rows={opts.map((o) => [
                `${o.n} × ${o.db} mm`,
                `${n0(o.area)} mm²`,
                String(o.layers),
                o.layers === 1 ? `${r2(o.spacing, 0)} mm` : "-",
                <Button key="u" size="sm" variant="ghost" onClick={() => { setNT(o.n); setDbT(o.db); }}>
                  {t.use}
                </Button>,
              ])}
            />
            {optsC.length > 0 && (
              <>
                <p className="text-xs text-text-secondary">{t.compBars}</p>
                <ResultTable
                  head={[t.bars, t.areaProv, ""]}
                  rows={optsC.slice(0, 5).map((o) => [
                    `${o.n} × ${o.db} mm`,
                    `${n0(o.area)} mm²`,
                    <Button key="u" size="sm" variant="ghost" onClick={() => { setNC(o.n); setDbC(o.db); }}>
                      {t.use}
                    </Button>,
                  ])}
                />
              </>
            )}
            <p className="text-xs text-text-tertiary">{t.spacingHint}</p>
          </Panel>
        </>
      )}

      <Panel className="space-y-3">
        <h3 className="text-sm font-semibold text-text-primary">{t.provided}</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumIn compact label={t.nTension} value={nT} onChange={(v) => setNT(Math.round(v))} min={1} max={40} />
          <Select size="sm" label={t.dbTension} value={String(dbT)} onChange={(v) => setDbT(Number(v))} options={barSel} />
          <NumIn compact label={t.nComp} value={nC} onChange={(v) => setNC(Math.round(v))} min={0} max={40} />
          <Select size="sm" label={t.dbComp} value={String(dbC)} onChange={(v) => setDbC(Number(v))} options={barSel} />
        </div>
        {ana && (
          <Stats>
            <Stat live label={capName} value={`${fmtEng(ana.Mcap / 1e6)} kN·m`} hint={code === "aci" ? `φ = ${r2(ana.phi, 3)}, Mn = ${fmtEng(ana.Mn / 1e6)}` : undefined} />
            <Stat label={t.utilization} value={`${r2(util * 100, 1)} %`} hint={util <= 1 ? t.ok : t.notOk} className={util <= 1 ? "" : "[&_.tabular-nums]:text-semantic-error"} />
            <Stat label={t.naDepth} value={`${r2(ana.x, 1)} mm`} hint={`x/d = ${r2(ana.x / d, 3)} (${t.limit} ${r2(p.xlimRatio, 3)})`} />
            <Stat label={t.steelStrain} value={r2(ana.epsS, 5)} hint={modeLabel} />
            <Stat label="As / Asc" value={`${n0(AsProv)} / ${n0(AscProv)}`} hint="mm²" />
          </Stats>
        )}
        {ana && des && AsProv < des.AsMin && <p className="text-sm text-semantic-warning">{t.belowMin}</p>}
        {drawing}
      </Panel>

      <Working title={t.working} lines={steps} />
      <CodeNote>{t.disclaimer}</CodeNote>
    </div>
  );
}
