"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, fmtEng, sample } from "./eng-plot";
import { CodeNote, NumIn, Working } from "./_eng-civil-industrial/ui";
import { CM3_PER_IN3, FT_PER_M, KW_PER_HP, MATERIALS, MM_PER_IN, NM_PER_LBFFT, type MachIn, type Op, machining } from "./_eng-civil-industrial/machining";

type Sys = "metric" | "imperial";
type Tool = "carbide" | "hss";
const PSI_PER_NMM2 = 145.0377377;

const DEFAULTS: Record<Op, Partial<MachIn>> = {
  turning: { D: 50, f: 0.2, ap: 2, L: 100, approach: 2, r: 0.8 },
  milling: { D: 20, f: 0.08, z: 4, ap: 5, ae: 10, L: 150, approach: 20 },
  drilling: { D: 10, f: 0.15, L: 30, approach: 2 },
};

export default function MachiningSpeedsFeeds({ t }: ToolProps) {
  const [op, setOp] = useState<Op>("turning");
  const [sys, setSys] = useState<Sys>("metric");
  const [mat, setMat] = useState("lowCarbon");
  const [tool, setTool] = useState<Tool>("carbide");
  const [p, setP] = useState<MachIn>({ op: "turning", vc: 200, D: 50, f: 0.2, z: 4, ap: 2, ae: 10, L: 100, approach: 2, kc: 1800, r: 0.8, maxRpm: 4000, passes: 1 });
  const set = (q: Partial<MachIn>) => setP((o) => ({ ...o, ...q }));

  const applyMat = (m: string, tl: Tool = tool) => {
    setMat(m);
    if (m !== "custom") set({ vc: MATERIALS[m][tl], kc: MATERIALS[m].kc });
  };
  const applyTool = (tl: Tool) => {
    setTool(tl);
    if (mat !== "custom") set({ vc: MATERIALS[mat][tl] });
  };
  const applyOp = (o: Op) => {
    setOp(o);
    set({ op: o, ...DEFAULTS[o] });
  };

  const imp = sys === "imperial";
  // Display conversions (state is metric).
  const len = { to: (v: number) => (imp ? v / MM_PER_IN : v), from: (v: number) => (imp ? v * MM_PER_IN : v), u: imp ? "in" : "mm" };
  const spd = { to: (v: number) => (imp ? v * FT_PER_M : v), from: (v: number) => (imp ? v / FT_PER_M : v), u: imp ? "SFM" : "m/min" };
  const kcU = { to: (v: number) => (imp ? v * PSI_PER_NMM2 : v), from: (v: number) => (imp ? v / PSI_PER_NMM2 : v), u: imp ? "psi" : "N/mm²" };
  const fU = op === "milling" ? (imp ? "in/tooth" : "mm/tooth") : imp ? "in/rev" : "mm/rev";

  const r = useMemo(() => machining(p), [p]);
  const ok = [p.vc, p.D, p.f].every((v) => v > 0) && (op !== "milling" || (p.z > 0 && p.ap > 0 && p.ae > 0));

  const out = {
    vf: imp ? `${fmtEng(r.vf / MM_PER_IN)} in/min` : `${fmtEng(r.vf)} mm/min`,
    mrr: imp ? `${fmtEng(r.mrr / CM3_PER_IN3)} in³/min` : `${fmtEng(r.mrr)} cm³/min`,
    pc: imp ? `${fmtEng(r.pc / KW_PER_HP)} hp` : `${fmtEng(r.pc)} kW`,
    tq: imp ? `${fmtEng(r.torque / NM_PER_LBFFT)} lbf·ft` : `${fmtEng(r.torque)} N·m`,
  };
  const timeStr = (min: number) => (min < 1 ? `${fmtEng(min * 60)} s` : `${fmtEng(min)} min`);

  const steps = useMemo(() => {
    const n = (v: number) => fmtEng(v);
    const L: string[] = [];
    L.push("# " + t.stepSpeed);
    if (imp) L.push(`n = 12·Vc / (π·D) = 12 × ${n(spd.to(p.vc))} / (π × ${n(len.to(p.D))}) = ${n(r.rpmIdeal)} rpm`);
    else L.push(`n = 1000·Vc / (π·D) = 1000 × ${n(p.vc)} / (π × ${n(p.D)}) = ${n(r.rpmIdeal)} rpm`);
    if (r.limited) L.push(fmt(t.stepLimited, { n: n(p.maxRpm), v: n(spd.to(r.vcActual)) + " " + spd.u }));
    L.push("# " + t.stepFeed);
    if (op === "milling") L.push(`vf = fz·z·n = ${n(len.to(p.f))} × ${n(p.z)} × ${n(r.rpm)} = ${n(len.to(r.vf))} ${len.u}/min`);
    else L.push(`vf = f·n = ${n(len.to(p.f))} × ${n(r.rpm)} = ${n(len.to(r.vf))} ${len.u}/min`);
    L.push("# " + t.stepMrr);
    if (op === "turning") L.push(`Q = Vc·ap·f = ${n(r.vcActual)} × ${n(p.ap)} × ${n(p.f)} = ${n(r.mrr)} cm³/min`);
    else if (op === "milling") L.push(`Q = ap·ae·vf / 1000 = ${n(p.ap)} × ${n(p.ae)} × ${n(r.vf)} / 1000 = ${n(r.mrr)} cm³/min`);
    else L.push(`Q = (π·D²/4)·vf / 1000 = π × ${n(p.D)}² / 4 × ${n(r.vf)} / 1000 = ${n(r.mrr)} cm³/min`);
    L.push("# " + t.stepTime);
    if (op === "drilling") L.push(`${t.tipLen} = (D/2) / tan(59°) = ${n(r.tipLen)} mm`);
    const len_ = p.L + p.approach + (op === "drilling" ? r.tipLen : 0);
    L.push(`Tc = (L + ${op === "drilling" ? "tip + " : ""}approach) / vf × passes = ${n(len_)} / ${n(r.vf)} × ${n(Math.max(1, Math.round(p.passes)))} = ${n(r.time)} min`);
    L.push("# " + t.stepPower);
    if (op === "turning") L.push(`Pc = Vc·ap·f·kc / 60000 = ${n(r.vcActual)} × ${n(p.ap)} × ${n(p.f)} × ${n(p.kc)} / 60000 = ${n(r.pc)} kW`);
    else if (op === "milling") L.push(`Pc = ap·ae·vf·kc / (60 × 10⁶) = ${n(p.ap)} × ${n(p.ae)} × ${n(r.vf)} × ${n(p.kc)} / 6e7 = ${n(r.pc)} kW`);
    else L.push(`Pc = f·Vc·D·kc / 240000 = ${n(p.f)} × ${n(r.vcActual)} × ${n(p.D)} × ${n(p.kc)} / 240000 = ${n(r.pc)} kW`);
    L.push(`M = Pc·60000 / (2π·n) = ${n(r.pc)} × 60000 / (2π × ${n(r.rpm)}) = ${n(r.torque)} N·m`);
    if (op === "turning" && p.r > 0) {
      L.push("# " + t.stepFinish);
      L.push(`Rt = f² / (8·r) = ${n(p.f)}² / (8 × ${n(p.r)}) × 1000 = ${n(r.rmax)} µm,   Ra ≈ f² / (32·r) = ${n(r.ra)} µm`);
    }
    if (op === "milling") {
      L.push("# " + t.stepChip);
      L.push(`φ = arccos(1 - 2·ae/D) = ${n((Math.acos(1 - 2 * Math.min(1, p.ae / p.D)) * 180) / Math.PI)}°,   hm = fz·(1 - cos φ) / φ = ${n(r.hm)} mm`);
    }
    if (imp) L.push(t.stepMetricNote);
    return L;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, r, op, imp, t]);

  // Spindle speed against diameter at the chosen cutting speed.
  const Dmax = Math.max(p.D * 2, 1);
  const curve = sample((d) => Math.min((1000 * p.vc) / (Math.PI * len.from(d)), 60000), len.to(Dmax) / 60, len.to(Dmax), 200);

  const fLabel = op === "milling" ? t.feedTooth : t.feedRev;
  const dLabel = op === "turning" ? t.workDia : op === "milling" ? t.cutterDia : t.drillDia;
  const matOpts = [...Object.keys(MATERIALS), "custom"].map((k) => ({ value: k, label: t["mat_" + k] }));

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={op} onChange={applyOp} options={[{ value: "turning", label: t.turning }, { value: "milling", label: t.milling }, { value: "drilling", label: t.drilling }]} label={t.operation} showLabel />
        <Segmented value={sys} onChange={setSys} options={[{ value: "metric", label: t.metric }, { value: "imperial", label: t.imperial }]} label={t.units} showLabel />
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.materialTool}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label={t.material} value={mat} onChange={(v) => applyMat(v)} options={matOpts} />
            <Segmented value={tool} onChange={applyTool} options={[{ value: "carbide", label: t.carbide }, { value: "hss", label: t.hss }]} label={t.toolMaterial} showLabel />
            <NumIn label={t.cuttingSpeed} value={spd.to(p.vc)} onChange={(v) => set({ vc: spd.from(v) })} unit={spd.u} min={0} />
            <NumIn label={t.kc} value={kcU.to(p.kc)} onChange={(v) => set({ kc: kcU.from(v) })} unit={kcU.u} min={0} hint={t.kcHint} />
          </div>
        </Panel>
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.cut}</h3>
          <div className="grid grid-cols-2 gap-3">
            <NumIn label={dLabel} value={len.to(p.D)} onChange={(v) => set({ D: len.from(v) })} unit={len.u} min={0} />
            <NumIn label={fLabel} value={len.to(p.f)} onChange={(v) => set({ f: len.from(v) })} unit={fU} min={0} />
            {op === "milling" && <NumIn label={t.teeth} value={p.z} onChange={(v) => set({ z: v })} min={1} />}
            {op !== "drilling" && <NumIn label={op === "milling" ? t.axialDepth : t.depthCut} value={len.to(p.ap)} onChange={(v) => set({ ap: len.from(v) })} unit={len.u} min={0} />}
            {op === "milling" && <NumIn label={t.radialWidth} value={len.to(p.ae)} onChange={(v) => set({ ae: len.from(v) })} unit={len.u} min={0} />}
            {op === "turning" && <NumIn label={t.noseRadius} value={len.to(p.r)} onChange={(v) => set({ r: len.from(v) })} unit={len.u} min={0} />}
            <NumIn label={op === "drilling" ? t.holeDepth : t.cutLength} value={len.to(p.L)} onChange={(v) => set({ L: len.from(v) })} unit={len.u} min={0} />
            <NumIn label={t.approach} value={len.to(p.approach)} onChange={(v) => set({ approach: len.from(v) })} unit={len.u} min={0} />
            <NumIn label={t.passes} value={p.passes} onChange={(v) => set({ passes: v })} min={1} />
            <NumIn label={t.maxRpm} value={p.maxRpm} onChange={(v) => set({ maxRpm: v })} unit="rpm" min={0} hint={t.maxRpmHint} />
          </div>
        </Panel>
      </div>

      {ok && (
        <>
          <Stats>
            <Stat label={t.spindle} value={`${Math.round(r.rpm)} rpm`} hint={r.limited ? fmt(t.limitedHint, { n: Math.round(r.rpmIdeal), v: fmtEng(spd.to(r.vcActual)) + " " + spd.u }) : undefined} live />
            <Stat label={t.feedRate} value={out.vf} />
            <Stat label={t.mrr} value={out.mrr} />
            <Stat label={t.cycleTime} value={timeStr(r.time)} />
            <Stat label={t.power} value={out.pc} hint={t.powerHint} />
            <Stat label={t.torque} value={out.tq} />
            {op === "turning" && p.r > 0 && <Stat label={t.roughness} value={imp ? `${fmtEng(r.ra * 39.37)} µin` : `${fmtEng(r.ra)} µm`} hint={`Rt ${imp ? fmtEng(r.rmax * 39.37) + " µin" : fmtEng(r.rmax) + " µm"}`} />}
            {op === "milling" && <Stat label={t.chipThickness} value={`${fmtEng(len.to(r.hm))} ${len.u}`} hint={fmt(t.engagement, { p: Math.round(r.engage * 100) })} />}
          </Stats>
          {op === "milling" && r.engage < 0.5 && <CodeNote>{t.thinChip}</CodeNote>}

          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.chart}</h3>
            <Plot
              height={260}
              series={[{ points: curve, label: `Vc = ${fmtEng(spd.to(p.vc))} ${spd.u}` }]}
              xLabel={`${t.diameter} (${len.u})`}
              yLabel="n (rpm)"
              yDomain={[0, Math.max(r.rpmIdeal * 2.2, p.maxRpm * 1.2, 100)]}
              hLines={p.maxRpm > 0 ? [{ value: p.maxRpm, label: t.machineLimit, color: "#ef4444" }] : []}
              markers={[{ x: len.to(p.D), y: r.rpm, label: `${Math.round(r.rpm)} rpm` }]}
              exportName="spindle-speed-vs-diameter"
            />
          </Panel>
          <Working title={t.working} lines={steps} />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
