"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Diagram, Plot } from "./eng-plot";
import { Controls, ErrorText, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import * as O from "./_eng-thermofluids/orbit";
import { DataTable, fmtEng, QtyField, showQ, SysInput, SysToggle, useQty, Working } from "./_eng-thermofluids/ui";
import type { Sys } from "./_eng-thermofluids/units";

type Mode = "tsio" | "stage" | "hohmann";
type Unk = "dv" | "isp" | "m0" | "mf";

export default function RocketEquation({ t }: ToolProps) {
  const [sys, setSys] = useState<Sys>("si");
  const [mode, setMode] = useState<Mode>("tsio");
  // Tsiolkovsky
  const [unk, setUnk] = useState<Unk>("dv");
  const dv = useQty("Vfast", 9400, sys, ["m/s", "ft/s"]);
  const isp = useQty("isp", 311, sys);
  const m0 = useQty("mass", 549000, sys, ["kg", "lb"]);
  const mf = useQty("mass", 150000, sys, ["kg", "lb"]);
  // Staging
  const [stages, setStages] = useState<O.Stage[]>([
    { isp: 282, prop: 395700, dry: 25600 },
    { isp: 348, prop: 92670, dry: 3900 },
  ]);
  const payload = useQty("mass", 15000, sys, ["kg", "lb"]);
  // Hohmann
  const [body, setBody] = useState("earth");
  const [rBy, setRBy] = useState<"alt" | "rad">("alt");
  const r1 = useQty("alt", 400e3, sys, ["km", "mi"]);
  const r2 = useQty("alt", 35786e3, sys, ["km", "mi"]);

  const ts = useMemo(() => {
    if (mode !== "tsio") return null;
    const ve = isp.si * O.G0;
    let v = { dv: dv.si, isp: isp.si, m0: m0.si, mf: mf.si };
    const pos = (x: number) => Number.isFinite(x) && x > 0;
    if (unk === "dv") {
      if (!pos(ve) || !pos(m0.si) || !pos(mf.si) || mf.si > m0.si) return { err: t.errMass };
      v.dv = ve * Math.log(m0.si / mf.si);
    } else if (unk === "isp") {
      if (!pos(dv.si) || !pos(m0.si) || !pos(mf.si) || mf.si >= m0.si) return { err: t.errMass };
      v.isp = dv.si / (O.G0 * Math.log(m0.si / mf.si));
    } else if (unk === "m0") {
      if (!pos(dv.si) || !pos(ve) || !pos(mf.si)) return { err: t.errInput };
      v.m0 = mf.si * Math.exp(dv.si / ve);
    } else {
      if (!pos(dv.si) || !pos(ve) || !pos(m0.si)) return { err: t.errInput };
      v.mf = m0.si / Math.exp(dv.si / ve);
    }
    v = { ...v };
    return { ...v, ve: v.isp * O.G0, R: v.m0 / v.mf, prop: v.m0 - v.mf, pf: (v.m0 - v.mf) / v.m0 };
  }, [mode, unk, dv.si, isp.si, m0.si, mf.si, t]);

  const st = useMemo(() => {
    if (mode !== "stage") return null;
    if (!stages.length || stages.some((s) => !(s.isp > 0 && s.prop >= 0 && s.dry > 0)) || !(payload.si >= 0)) return { err: t.errStages };
    return O.staging(stages, payload.si);
  }, [mode, stages, payload.si, t]);

  const bodyObj = O.BODIES.find((b) => b.id === body)!;
  const ho = useMemo(() => {
    if (mode !== "hohmann") return null;
    const a = rBy === "alt" ? bodyObj.R + r1.si : r1.si;
    const b = rBy === "alt" ? bodyObj.R + r2.si : r2.si;
    if (!(a > 0 && b > 0) || a < bodyObj.R * 0.999 || b < bodyObj.R * 0.999) return { err: t.errOrbit };
    return { ...O.hohmann(bodyObj.mu, a, b), ra: a, rb: b };
  }, [mode, rBy, r1.si, r2.si, bodyObj, t]);

  const upd = (i: number, p: Partial<O.Stage>) => setStages((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const dvCurve = useMemo(() => {
    if (!ts || "err" in ts) return null;
    const pts: [number, number][] = [];
    for (let i = 1; i <= 100; i++) {
      const R = 1 + (19 * i) / 100;
      pts.push([R, (ts.ve * Math.log(R)) / (sys === "si" ? 1000 : 0.3048)]);
    }
    return pts;
  }, [ts, sys]);
  const vU = sys === "si" ? "km/s" : "ft/s";
  const vConv = (v: number) => (sys === "si" ? v / 1000 : v / 0.3048);
  const time = (s: number) => (s < 7200 ? `${fmtEng(s / 60, 4)} min` : s < 3 * 86400 ? `${fmtEng(s / 3600, 4)} h` : `${fmtEng(s / 86400, 4)} d`);

  return (
    <div className="space-y-4">
      <Controls>
        <SysToggle sys={sys} set={setSys} t={t} />
        <Segmented
          value={mode}
          onChange={setMode}
          label={t.mode}
          showLabel
          options={[
            { value: "tsio", label: t.m_tsio },
            { value: "stage", label: t.m_stage },
            { value: "hohmann", label: t.m_hohmann },
          ]}
        />
      </Controls>

      {mode === "tsio" && (
        <>
          <Controls>
            <Select
              label={t.solveFor}
              value={unk}
              onChange={(v) => setUnk(v as Unk)}
              options={(["dv", "isp", "m0", "mf"] as Unk[]).map((k) => ({ value: k, label: t["u_" + k] }))}
              containerClassName="w-full sm:w-56"
              searchable={false}
            />
            {unk !== "dv" && <QtyField q={dv} label={t.u_dv} />}
            {unk !== "isp" && <QtyField q={isp} label={t.u_isp} hint={t.ispHint} />}
            {unk !== "m0" && <QtyField q={m0} label={t.u_m0} />}
            {unk !== "mf" && <QtyField q={mf} label={t.u_mf} />}
          </Controls>
          {ts && "err" in ts && <ErrorText msg={ts.err} />}
          {ts && !("err" in ts) && (
            <>
              <Stats>
                <Stat label={t["u_" + unk]} value={unk === "dv" ? showQ("Vfast", ts.dv, sys, ["m/s", "ft/s"]) : unk === "isp" ? `${fmtEng(ts.isp)} s` : showQ("mass", unk === "m0" ? ts.m0 : ts.mf, sys, ["kg", "lb"])} live />
                <Stat label={t.ve} value={showQ("Vfast", ts.ve, sys, ["m/s", "ft/s"])} />
                <Stat label={t.massRatio} value={fmtEng(ts.R)} />
                <Stat label={t.propMass} value={showQ("mass", ts.prop, sys, ["kg", "lb"])} />
                <Stat label={t.propFrac} value={`${fmtEng(ts.pf * 100)} %`} />
              </Stats>
              {dvCurve && (
                <Panel>
                  <Plot series={[{ points: dvCurve }]} markers={ts.R <= 20 ? [{ x: ts.R, y: vConv(ts.dv), label: t.you }] : []} xLabel={t.massRatio} yLabel={`Δv (${vU})`} legend={false} exportName="rocket-equation" height={280} />
                </Panel>
              )}
              <Working
                title={t.working}
                lines={[
                  { eq: `ve = Isp·g0 = ${fmtEng(ts.isp)}·9.80665 = ${fmtEng(ts.ve)} m/s` },
                  { eq: `Δv = ve·ln(m0/mf) = ${fmtEng(ts.ve)}·ln(${fmtEng(ts.m0)}/${fmtEng(ts.mf)}) = ${fmtEng(ts.dv)} m/s` },
                  ...(unk === "m0" ? [{ eq: `m0 = mf·exp(Δv/ve) = ${fmtEng(ts.m0)} kg` }] : unk === "mf" ? [{ eq: `mf = m0·exp(-Δv/ve) = ${fmtEng(ts.mf)} kg` }] : unk === "isp" ? [{ eq: `Isp = Δv/(g0·ln(m0/mf)) = ${fmtEng(ts.isp)} s` }] : []),
                ]}
              />
            </>
          )}
        </>
      )}

      {mode === "stage" && (
        <>
          <Panel className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">{t.stagesTitle}</h2>
              <Button size="sm" variant="secondary" disabled={stages.length >= 6} onClick={() => setStages((s) => [...s, { isp: 340, prop: 10000, dry: 1500 }])}>
                <Plus size={14} aria-hidden="true" />
                {t.addStage}
              </Button>
            </div>
            {stages.map((s, i) => (
              <div key={i} className="grid items-end gap-2 sm:grid-cols-[3rem_1fr_1fr_1fr_auto]">
                <span className="text-sm font-semibold text-text-primary">{fmt(t.stageN, { n: i + 1 })}</span>
                <SysInput group="isp" si={s.isp} onSI={(v) => upd(i, { isp: v })} sys={sys} label={t.u_isp} />
                <SysInput group="mass" si={s.prop} onSI={(v) => upd(i, { prop: v })} sys={sys} unit={sys === "si" ? "kg" : "lb"} label={t.propMass} />
                <SysInput group="mass" si={s.dry} onSI={(v) => upd(i, { dry: v })} sys={sys} unit={sys === "si" ? "kg" : "lb"} label={t.dryMass} />
                <IconButton label={fmt(t.removeStage, { n: i + 1 })} disabled={stages.length <= 1} onClick={() => setStages((x) => x.filter((_, j) => j !== i))}>
                  <Trash2 size={16} />
                </IconButton>
              </div>
            ))}
            <QtyField q={payload} label={t.payload} />
            <p className="text-xs text-text-tertiary">{t.stageHint}</p>
          </Panel>
          {st && "err" in st && <ErrorText msg={st.err} />}
          {st && !("err" in st) && (
            <>
              <Stats>
                <Stat label={t.totalDv} value={showQ("Vfast", st.total, sys, ["m/s", "ft/s"])} live />
                <Stat label={t.glom} value={showQ("mass", st.gLOM, sys, ["kg", "lb"])} />
                <Stat label={t.payloadFrac} value={`${fmtEng(st.payloadFrac * 100)} %`} />
              </Stats>
              <Panel>
                <DataTable
                  caption={t.stagesTitle}
                  head={[t.stage, "m0", "mf", "m0/mf", "Δv"]}
                  rows={st.stages.map((x, i) => [fmt(t.stageN, { n: i + 1 }), showQ("mass", x.m0, sys, ["kg", "lb"]), showQ("mass", x.mf, sys, ["kg", "lb"]), fmtEng(x.m0 / x.mf), showQ("Vfast", x.dv, sys, ["m/s", "ft/s"])])}
                />
              </Panel>
              <Working
                title={t.working}
                lines={[
                  t.stageWork,
                  ...st.stages.map((x, i) => ({ eq: `Δv${i + 1} = ${fmtEng(stages[i].isp)}·9.80665·ln(${fmtEng(x.m0)}/${fmtEng(x.mf)}) = ${fmtEng(x.dv)} m/s` })),
                  { eq: `Δv total = ${fmtEng(st.total)} m/s` },
                ]}
              />
            </>
          )}
        </>
      )}

      {mode === "hohmann" && (
        <>
          <Controls>
            <Select label={t.body} value={body} onChange={setBody} options={O.BODIES.map((b) => ({ value: b.id, label: t["b_" + b.id] }))} containerClassName="w-full sm:w-48" searchable={false} />
            <Segmented
              value={rBy}
              onChange={setRBy}
              label={t.orbitBy}
              showLabel
              options={[
                { value: "alt", label: t.altitude },
                { value: "rad", label: t.radius },
              ]}
            />
            <QtyField q={r1} label={rBy === "alt" ? t.alt1 : t.rad1} />
            <QtyField q={r2} label={rBy === "alt" ? t.alt2 : t.rad2} />
          </Controls>
          {ho && "err" in ho && <ErrorText msg={ho.err} />}
          {ho && !("err" in ho) && (
            <>
              <Stats>
                <Stat label={t.dvTotal} value={showQ("Vfast", ho.total, sys, ["km/s", "ft/s"])} live />
                <Stat label={t.dv1} value={showQ("Vfast", ho.dv1, sys, ["km/s", "ft/s"])} />
                <Stat label={t.dv2} value={showQ("Vfast", ho.dv2, sys, ["km/s", "ft/s"])} />
                <Stat label={t.tof} value={time(ho.tof)} />
                <Stat label={t.vc1} value={showQ("Vfast", ho.v1, sys, ["km/s", "ft/s"])} hint={fmt(t.period, { T: time(ho.T1) })} />
                <Stat label={t.vc2} value={showQ("Vfast", ho.v2, sys, ["km/s", "ft/s"])} hint={fmt(t.period, { T: time(ho.T2) })} />
                <Stat label={t.ecc} value={fmtEng(ho.e)} />
                <Stat label={t.sma} value={showQ("alt", ho.a, sys, ["km", "mi"])} />
              </Stats>
              <Panel>
                <OrbitDrawing r1={ho.ra} r2={ho.rb} R={bodyObj.R} t={t} />
              </Panel>
              <Working
                title={t.working}
                lines={[
                  { eq: `μ = ${fmtEng(bodyObj.mu)} m³/s²,  r1 = ${fmtEng(ho.ra)} m,  r2 = ${fmtEng(ho.rb)} m` },
                  { eq: `v1 = √(μ/r1) = ${fmtEng(ho.v1)} m/s,  v2 = √(μ/r2) = ${fmtEng(ho.v2)} m/s` },
                  { eq: `a = (r1 + r2)/2 = ${fmtEng(ho.a)} m` },
                  { eq: `Δv1 = |√(μ(2/r1 - 1/a)) - v1| = |${fmtEng(ho.vp)} - ${fmtEng(ho.v1)}| = ${fmtEng(ho.dv1)} m/s` },
                  { eq: `Δv2 = |v2 - √(μ(2/r2 - 1/a))| = |${fmtEng(ho.v2)} - ${fmtEng(ho.va)}| = ${fmtEng(ho.dv2)} m/s` },
                  { eq: `t = π√(a³/μ) = ${fmtEng(ho.tof)} s` },
                ]}
              />
            </>
          )}
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}

function OrbitDrawing({ r1, r2, R, t }: { r1: number; r2: number; R: number; t: Record<string, string> }) {
  const W = 640, H = 340, cx = 320, cy = 170;
  const rmax = Math.max(r1, r2);
  const s = 150 / rmax;
  const a = ((r1 + r2) / 2) * s;
  const c = (Math.abs(r2 - r1) / 2) * s;
  const b = Math.sqrt(Math.max(a * a - c * c, 0));
  // Periapsis on the right at r1 (if r1 < r2), apoapsis on the left
  const inner = Math.min(r1, r2) * s;
  const ex = cx + inner - a; // ellipse centre
  return (
    <Diagram width={W} height={H} ariaLabel={t.m_hohmann} exportName="hohmann-transfer">
      <circle cx={cx} cy={cy} r={Math.max(R * s, 3)} fill="#0ea5e9" opacity={0.35} />
      <circle cx={cx} cy={cy} r={r1 * s} fill="none" stroke="var(--color-text-secondary)" strokeWidth={1.5} />
      <circle cx={cx} cy={cy} r={r2 * s} fill="none" stroke="var(--color-text-secondary)" strokeWidth={1.5} />
      <path d={`M ${ex + a} ${cy} A ${a} ${b} 0 0 0 ${ex - a} ${cy}`} fill="none" stroke="var(--color-brand-primary)" strokeWidth={2.5} />
      <path d={`M ${ex - a} ${cy} A ${a} ${b} 0 0 0 ${ex + a} ${cy}`} fill="none" stroke="var(--color-brand-primary)" strokeWidth={1} strokeDasharray="4 4" />
      <circle cx={ex + a} cy={cy} r={5} fill="#ef4444" />
      <circle cx={ex - a} cy={cy} r={5} fill="#ef4444" />
      <text x={ex + a + 8} y={cy - 8} fontSize="12" fill="var(--color-text-primary)">{r1 <= r2 ? "Δv1" : "Δv2"}</text>
      <text x={ex - a - 8} y={cy - 8} textAnchor="end" fontSize="12" fill="var(--color-text-primary)">{r1 <= r2 ? "Δv2" : "Δv1"}</text>
    </Diagram>
  );
}
