"use client";
import { type ReactNode, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Diagram, SERIES_COLORS } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, Working } from "./_eng-civil-industrial/ui";
import * as MX from "./_eng-civil-industrial/mix";

type Method = "aci" | "is";
const f0 = (v: number) => (Number.isFinite(v) ? Math.round(v).toString() : "-");
const f2 = (v: number, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : "-");

/** A value read from a chart in the code: shows our estimate, lets the user type the code value instead. */
function Overridable({ label, auto, value, set, unit, resetLabel, hint, digits = 3 }: { label: string; auto: number; value: number | null; set: (v: number | null) => void; unit?: string; resetLabel: string; hint?: ReactNode; digits?: number }) {
  const shown = value ?? +auto.toFixed(digits);
  return (
    <div className="min-w-0">
      <NumIn label={label} value={shown} onChange={(v) => set(v)} unit={unit} min={0} hint={hint} />
      {value !== null && (
        <Button size="sm" variant="ghost" className="mt-1" onClick={() => set(null)}>
          {resetLabel}
        </Button>
      )}
    </div>
  );
}

const IS_EXPOSURE: Record<string, { wc: number; cement: number }> = {
  mild: { wc: 0.55, cement: 300 },
  moderate: { wc: 0.5, cement: 300 },
  severe: { wc: 0.45, cement: 320 },
  verySevere: { wc: 0.45, cement: 340 },
  extreme: { wc: 0.4, cement: 360 },
};

export default function ConcreteMixDesign({ t }: ToolProps) {
  const [method, setMethod] = useState<Method>("aci");
  // shared
  const [slump, setSlump] = useState(100);
  const [sgC, setSgC] = useState(3.15);
  const [sgCA, setSgCA] = useState(2.68);
  const [sgFA, setSgFA] = useState(2.64);
  const [mcCA, setMcCA] = useState(1);
  const [absCA, setAbsCA] = useState(0.5);
  const [mcFA, setMcFA] = useState(4);
  const [absFA, setAbsFA] = useState(0.7);
  const [vol, setVol] = useState(1);
  // ACI
  const [fc, setFc] = useState(28);
  const [sKnown, setSKnown] = useState(false);
  const [sd, setSd] = useState(3.5);
  const [dmaxA, setDmaxA] = useState("19");
  const [ae, setAe] = useState(false);
  const [fm, setFm] = useState(2.7);
  const [druw, setDruw] = useState(1600);
  const [wcMaxA, setWcMaxA] = useState(0.5);
  const [minCA, setMinCA] = useState(0);
  const [oWaterA, setOWaterA] = useState<number | null>(null);
  const [oAirA, setOAirA] = useState<number | null>(null);
  const [oWcA, setOWcA] = useState<number | null>(null);
  const [oCaA, setOCaA] = useState<number | null>(null);
  // IS
  const [fck, setFck] = useState(30);
  const [oS, setOS] = useState<number | null>(null);
  const [oX, setOX] = useState<number | null>(null);
  const [dmaxI, setDmaxI] = useState("20");
  const [zone, setZone] = useState("2");
  const [exposure, setExposure] = useState("severe");
  const [reduction, setReduction] = useState(20);
  const [admixPct, setAdmixPct] = useState(0.8);
  const [sgAd, setSgAd] = useState(1.145);
  const [pump, setPump] = useState(false);
  const [oAirI, setOAirI] = useState<number | null>(null);
  const [oWcI, setOWcI] = useState<number | null>(null);
  const [oCfI, setOCfI] = useState<number | null>(null);

  const res = useMemo(() => {
    const lines: string[] = [];
    if (method === "aci") {
      const D = Number(dmaxA);
      const fcr = MX.aciFcr(fc, sKnown ? sd : null);
      const waterAuto = MX.aciWater(slump, D, ae), water = oWaterA ?? waterAuto;
      const airAuto = MX.aciAir(D, ae), air = oAirA ?? airAuto;
      const wcStr = oWcA ?? MX.aciWc(fcr.fcr, ae);
      const wc = Math.min(wcStr, wcMaxA > 0 ? wcMaxA : Infinity);
      const caAuto = MX.aciCoarseVol(D, fm), ca = oCaA ?? caAuto;
      const m = MX.aciMix({ water, wc, air, coarseVol: ca, druw, sgCement: sgC, sgCoarse: sgCA, sgFine: sgFA, minCement: minCA });
      lines.push("# " + t.s1);
      const rule = fcr.rule.replace("0.90 f'c", `0.90 × ${fc}`).replace("1.10 f'c", `1.10 × ${fc}`).replace("f'c", String(fc)).replace(/ s\b/g, ` × ${sd}`);
      lines.push(`f'cr = ${fcr.rule} = ${rule} = ${f2(fcr.fcr, 1)} MPa`);
      lines.push("# " + t.s2);
      lines.push(`${t.water} = ${f0(water)} kg/m³ ${oWaterA === null ? t.estimated : t.userValue},  ${t.air} = ${f2(air, 1)} %`);
      lines.push("# " + t.s3);
      lines.push(`w/c (${t.strength}) = ${f2(wcStr, 3)},  w/c (${t.durability}) = ${wcMaxA > 0 ? f2(wcMaxA) : "-"}  ->  w/c = ${f2(wc, 3)}`);
      lines.push(`${t.cement} = ${f0(water)} / ${f2(wc, 3)} = ${f0(water / wc)} kg/m³${minCA > water / wc ? `  ->  ${t.minCement} ${minCA}` : ""}`);
      lines.push("# " + t.s4);
      lines.push(`${t.coarse} = ${f2(ca, 3)} × ${druw} = ${f0(m.batch.coarse)} kg/m³`);
      lines.push("# " + t.s5);
      lines.push(`V = 1 - ${f2(m.vol.water, 4)} (${t.water}) - ${f2(m.vol.cement, 4)} (${t.cement}) - ${f2(m.vol.air, 4)} (${t.air}) - ${f2(m.vol.coarse, 4)} (${t.coarse}) = ${f2(m.vol.fine, 4)} m³`);
      lines.push(`${t.fine} = ${f2(m.vol.fine, 4)} × ${sgFA} × 1000 = ${f0(m.batch.fine)} kg/m³`);
      return { ...m, lines, wc, extra: { fcr: fcr.fcr }, auto: { water: waterAuto, air: airAuto, wc: MX.aciWc(fcr.fcr, ae), ca: caAuto } };
    }
    const D = Number(dmaxI);
    const asm = MX.isAssumed(fck);
    const s = oS ?? asm.s, X = oX ?? asm.X;
    const tg = MX.isTarget(fck, s, X);
    const ex = IS_EXPOSURE[exposure];
    const wcAuto = Math.min(MX.isWc(tg.ft), ex.wc);
    const wc = oWcI ?? wcAuto;
    const w = MX.isWater(D, slump, reduction);
    const cementGuess = w.water / wc;
    const admixKg = (Math.max(cementGuess, ex.cement) * admixPct) / 100;
    const cfAuto = MX.isCoarseFrac(D, Number(zone) as 1 | 2 | 3 | 4, wc, pump);
    const cf = oCfI ?? cfAuto.frac;
    const airAuto = MX.isAir(D), air = oAirI ?? airAuto;
    const m = MX.isMix({ water: w.water, wc, air, coarseFrac: cf, admixKg, sgAdmix: sgAd, sgCement: sgC, sgCoarse: sgCA, sgFine: sgFA, minCement: ex.cement });
    lines.push("# " + t.s1);
    lines.push(`f'ck = max(fck + 1.65 s, fck + X) = max(${fck} + 1.65 × ${s}, ${fck} + ${X}) = max(${f2(tg.a)}, ${f2(tg.b)}) = ${f2(tg.ft)} MPa`);
    lines.push("# " + t.s3);
    lines.push(`w/c (${t.strength}) ≈ ${f2(MX.isWc(tg.ft), 3)},  ${t.durability} ≤ ${ex.wc}  ->  w/c = ${f2(wc, 3)}${oWcI !== null ? " " + t.userValue : ""}`);
    lines.push("# " + t.s2);
    lines.push(`${t.water} (${D} mm, 50 mm) = ${w.base} kg/m³;  ${t.slumpAdj}: ${w.base} × (1 + 0.03 × (${slump} - 50)/25) = ${f2(w.slumpAdj, 1)}`);
    if (reduction) lines.push(`${t.admixReduction} ${reduction} %: ${f2(w.slumpAdj, 1)} × ${f2(1 - reduction / 100)} = ${f2(w.water, 1)} kg/m³`);
    lines.push(`${t.cement} = ${f2(w.water, 1)} / ${f2(wc, 3)} = ${f0(m.cementByWc)} kg/m³  (${t.minCement} ${ex.cement})  ->  ${f0(m.batch.cement)}`);
    lines.push("# " + t.s4);
    lines.push(`${t.caFrac} = ${cfAuto.base} (${t.zone} ${["I", "II", "III", "IV"][Number(zone) - 1]}) + 0.01 × (0.50 - ${f2(wc, 3)})/0.05 = ${f2(cfAuto.adj, 3)}${pump ? ` × 0.9 = ${f2(cfAuto.frac, 3)}` : ""}${oCfI !== null ? `  ->  ${t.userValue} ${cf}` : ""}`);
    lines.push("# " + t.s5);
    lines.push(`V,agg = 1 - ${f2(m.vol.air, 4)} - ${f2(m.vol.cement, 4)} - ${f2(m.vol.water, 4)} - ${f2(m.vol.admix, 4)} = ${f2(m.vol.coarse + m.vol.fine, 4)} m³`);
    lines.push(`${t.coarse} = ${f2(m.vol.coarse + m.vol.fine, 4)} × ${f2(cf, 3)} × ${sgCA} × 1000 = ${f0(m.batch.coarse)} kg/m³`);
    lines.push(`${t.fine} = ${f2(m.vol.coarse + m.vol.fine, 4)} × ${f2(1 - cf, 3)} × ${sgFA} × 1000 = ${f0(m.batch.fine)} kg/m³`);
    return { ...m, lines, wc, extra: { fcr: tg.ft, s: asm.s, X: asm.X, cementHigh: m.batch.cement > 450 }, auto: { water: w.water, air: airAuto, wc: wcAuto, ca: cfAuto.frac } };
  }, [method, fc, sKnown, sd, dmaxA, ae, fm, druw, wcMaxA, minCA, oWaterA, oAirA, oWcA, oCaA, slump, sgC, sgCA, sgFA, fck, oS, oX, dmaxI, zone, exposure, reduction, admixPct, sgAd, pump, oAirI, oWcI, oCfI, t]);

  const field = MX.fieldBatch(res.batch, mcCA, absCA, mcFA, absFA);
  const okFine = res.vol.fine > 0 && res.batch.fine > 0;
  const B = res.batch;
  const rows: [string, number, number][] = [
    [t.cement, B.cement, field.cement],
    [t.water, B.water, field.water],
    [t.fine, B.fine, field.fine],
    [t.coarse, B.coarse, field.coarse],
  ];
  if (B.admix > 0) rows.push([t.admixture, B.admix, field.admix]);
  const density = B.cement + B.water + B.fine + B.coarse + B.admix;

  // Volume bar
  const segs = [
    { k: t.water, v: res.vol.water },
    { k: t.cement, v: res.vol.cement },
    { k: t.air, v: res.vol.air },
    { k: t.admixture, v: res.vol.admix },
    { k: t.fine, v: Math.max(0, res.vol.fine) },
    { k: t.coarse, v: res.vol.coarse },
  ].filter((s) => s.v > 0);
  let acc = 0;
  const bar = (
    <Diagram width={640} height={86} exportName="mix-volumes" ariaLabel={t.volumes}>
      {segs.map((s, i) => {
        const x = 10 + acc * 620;
        acc += s.v;
        const w = s.v * 620;
        return (
          <g key={s.k}>
            <rect x={x} y={10} width={w} height={34} fill={SERIES_COLORS[i % SERIES_COLORS.length]} opacity={0.8} />
            {w > 34 && (
              <text x={x + w / 2} y={32} textAnchor="middle" fontSize="11" fill="#fff">
                {(s.v * 100).toFixed(1)}%
              </text>
            )}
            <text x={x + w / 2} y={62 + (i % 2) * 14} textAnchor="middle" fontSize="10" fill="var(--color-text-secondary)">
              {s.k}
            </text>
          </g>
        );
      })}
    </Diagram>
  );

  const dOptsA = ["9.5", "12.5", "19", "25", "37.5", "50", "75"].map((v) => ({ value: v, label: `${v} mm` }));
  const dOptsI = ["10", "20", "40"].map((v) => ({ value: v, label: `${v} mm` }));
  const zoneOpts = ["1", "2", "3", "4"].map((v) => ({ value: v, label: `${t.zone} ${["I", "II", "III", "IV"][Number(v) - 1]}` }));
  const expOpts = Object.keys(IS_EXPOSURE).map((k) => ({ value: k, label: `${t["exp_" + k]} (w/c ≤ ${IS_EXPOSURE[k].wc}, ≥ ${IS_EXPOSURE[k].cement} kg)` }));

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={method} onChange={setMethod} options={[{ value: "aci" as Method, label: "ACI 211.1" }, { value: "is" as Method, label: "IS 10262" }]} label={t.method} showLabel />
        <NumIn className="w-32" label={t.slump} value={slump} onChange={setSlump} unit="mm" min={0} max={250} />
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.requirements}</h3>
          {method === "aci" ? (
            <div className="grid grid-cols-2 gap-3">
              <NumIn label="f'c" value={fc} onChange={setFc} unit="MPa" min={5} />
              <Select label={t.dmax} value={dmaxA} onChange={setDmaxA} options={dOptsA} />
              <div className="col-span-2 flex flex-wrap items-end gap-3">
                <Check label={t.sdKnown} v={sKnown} set={setSKnown} />
                {sKnown && <NumIn className="w-32" label="s" value={sd} onChange={setSd} unit="MPa" min={0} />}
              </div>
              <div className="col-span-2">
                <Check label={t.airEntrained} v={ae} set={setAe} />
              </div>
              <NumIn label={t.wcMax} value={wcMaxA} onChange={setWcMaxA} min={0} max={1} hint={t.wcMaxHint} />
              <NumIn label={t.minCement} value={minCA} onChange={setMinCA} unit="kg/m³" min={0} />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <NumIn label={t.grade} value={fck} onChange={setFck} unit="MPa" min={5} />
              <Select label={t.dmax} value={dmaxI} onChange={setDmaxI} options={dOptsI} />
              <Overridable label={t.sd} auto={MX.isAssumed(fck).s} value={oS} set={setOS} unit="MPa" resetLabel={t.reset} digits={2} />
              <Overridable label={t.factorX} auto={MX.isAssumed(fck).X} value={oX} set={setOX} unit="MPa" resetLabel={t.reset} digits={2} />
              <div className="col-span-2">
                <Select label={t.exposure} value={exposure} onChange={setExposure} options={expOpts} />
              </div>
              <Select label={t.fineZone} value={zone} onChange={setZone} options={zoneOpts} />
              <div className="flex items-end">
                <Check label={t.pumpable} v={pump} set={setPump} />
              </div>
              <NumIn label={t.reductionPct} value={reduction} onChange={setReduction} unit="%" min={0} max={50} hint={t.reductionHint} />
              <NumIn label={t.admixDose} value={admixPct} onChange={setAdmixPct} unit="%" min={0} max={5} hint={t.admixDoseHint} />
            </div>
          )}
        </Panel>

        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.materials}</h3>
          <div className="grid grid-cols-3 gap-3">
            <NumIn label={t.sgCement} value={sgC} onChange={setSgC} min={1} />
            <NumIn label={t.sgCoarse} value={sgCA} onChange={setSgCA} min={1} />
            <NumIn label={t.sgFine} value={sgFA} onChange={setSgFA} min={1} />
            {method === "aci" && <NumIn label={t.fm} value={fm} onChange={setFm} min={2} max={3.5} />}
            {method === "aci" && <NumIn label={t.druw} value={druw} onChange={setDruw} unit="kg/m³" min={500} />}
            {method === "is" && <NumIn label={t.sgAdmix} value={sgAd} onChange={setSgAd} min={0.5} />}
          </div>
          <h3 className="pt-1 text-sm font-semibold text-text-primary">{t.chartValues}</h3>
          <p className="text-xs text-text-tertiary">{t.chartHint}</p>
          {method === "aci" ? (
            <div className="grid grid-cols-2 gap-3">
              <Overridable label={t.water} auto={res.auto.water} value={oWaterA} set={setOWaterA} unit="kg/m³" resetLabel={t.reset} digits={0} />
              <Overridable label={t.air} auto={res.auto.air} value={oAirA} set={setOAirA} unit="%" resetLabel={t.reset} digits={1} />
              <Overridable label={t.wcStrength} auto={res.auto.wc} value={oWcA} set={setOWcA} resetLabel={t.reset} digits={3} />
              <Overridable label={t.caVol} auto={res.auto.ca} value={oCaA} set={setOCaA} resetLabel={t.reset} digits={3} hint={t.caVolHint} />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Overridable label="w/c" auto={res.auto.wc} value={oWcI} set={setOWcI} resetLabel={t.reset} digits={3} hint={t.wcIsHint} />
              <Overridable label={t.caFrac} auto={res.auto.ca} value={oCfI} set={setOCfI} resetLabel={t.reset} digits={3} />
              <Overridable label={t.air} auto={res.auto.air} value={oAirI} set={setOAirI} unit="%" resetLabel={t.reset} digits={1} />
            </div>
          )}
        </Panel>
      </div>

      <Stats>
        <Stat live label={method === "aci" ? "f'cr" : "f'ck"} value={`${f2(res.extra.fcr, 1)} MPa`} />
        <Stat label="w/c" value={f2(res.wc, 3)} />
        <Stat label={t.cement} value={`${f0(B.cement)} kg/m³`} />
        <Stat label={t.ratio} value={`1 : ${f2(B.fine / B.cement)} : ${f2(B.coarse / B.cement)}`} hint={t.ratioHint} />
        <Stat label={t.density} value={`${f0(density)} kg/m³`} />
      </Stats>
      {!okFine && <p className="text-sm text-semantic-error">{t.errNoFine}</p>}
      {method === "is" && "cementHigh" in res.extra && res.extra.cementHigh && <p className="text-sm text-semantic-warning">{t.cementHigh}</p>}

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.batch}</h3>
          <NumIn compact className="w-36" label={t.batchVol} value={vol} onChange={setVol} unit="m³" min={0} />
        </div>
        <ResultTable head={[t.material, t.ssd, fmt(t.forVol, { v: vol }), t.fieldVol]} rows={rows.map(([k, a, f]) => [k, `${f0(a)} kg`, `${f2(a * vol, 1)} kg`, `${f2(f * vol, 1)} kg`])} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumIn compact label={t.mcCoarse} value={mcCA} onChange={setMcCA} unit="%" min={0} />
          <NumIn compact label={t.absCoarse} value={absCA} onChange={setAbsCA} unit="%" min={0} />
          <NumIn compact label={t.mcFine} value={mcFA} onChange={setMcFA} unit="%" min={0} />
          <NumIn compact label={t.absFine} value={absFA} onChange={setAbsFA} unit="%" min={0} />
        </div>
        <p className="text-xs text-text-tertiary">{t.moistureHint}</p>
        <h3 className="pt-1 text-sm font-semibold text-text-primary">{t.volumes}</h3>
        {bar}
      </Panel>

      <Working title={t.working} lines={res.lines} />
      <CodeNote>{t.disclaimer}</CodeNote>
    </div>
  );
}
