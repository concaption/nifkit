"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Diagram } from "./eng-plot";
import { Controls, ErrorText, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import * as F from "./_eng-thermofluids/fluids";
import { fmtEng, NumField, QtyField, showQ, SysToggle, useNum, useQty, Working, type Qty } from "./_eng-thermofluids/ui";
import type { Sys } from "./_eng-thermofluids/units";

type Mode = "bern" | "meter" | "pitot";
type Unk = "p1" | "V1" | "z1" | "p2" | "V2" | "z2";
type Meter = "venturi" | "orifice" | "nozzle";
const CD: Record<Meter, number> = { venturi: 0.985, orifice: 0.61, nozzle: 0.96 };
const g = F.G0;

export default function BernoulliCalculator({ t }: ToolProps) {
  const [sys, setSys] = useState<Sys>("si");
  const [mode, setMode] = useState<Mode>("bern");
  const [fluid, setFluid] = useState<F.FluidId>("water");
  const temp = useQty("T", 293.15, sys);
  const rhoC = useQty("rho", 1000, sys);
  const rho = fluid === "custom" ? rhoC.si : F.fluidProps(fluid, temp.si)!.rho;

  // Bernoulli
  const [unk, setUnk] = useState<Unk>("p2");
  const q: Record<Unk, Qty> = {
    p1: useQty("P", 200e3, sys),
    V1: useQty("V", 2, sys),
    z1: useQty("L", 0, sys),
    p2: useQty("P", 150e3, sys),
    V2: useQty("V", 5, sys),
    z2: useQty("L", 3, sys),
  };
  const hL = useQty("L", 0, sys);
  const hP = useQty("L", 0, sys);
  const [link, setLink] = useState(false);
  const D1 = useQty("L", 0.1, sys, ["mm", "in"]);
  const D2 = useQty("L", 0.0632, sys, ["mm", "in"]);

  // Meter
  const [meter, setMeter] = useState<Meter>("venturi");
  const [meterFind, setMeterFind] = useState<"Q" | "dp">("Q");
  const Dm = useQty("L", 0.1, sys, ["mm", "in"]);
  const dm = useQty("L", 0.05, sys, ["mm", "in"]);
  const dp = useQty("P", 20e3, sys);
  const Qm = useQty("Q", 0.01, sys, ["L/s", "gpm"]);
  const cd = useNum(CD.venturi);
  const [dpBy, setDpBy] = useState<"dp" | "mano">("dp");
  const hm = useQty("L", 0.15, sys, ["mm", "in"]);
  const rhoM = useQty("rho", 13546, sys);

  // Pitot
  const dpP = useQty("P", 500, sys, ["Pa", "psi"]);

  const bern = useMemo(() => {
    if (mode !== "bern") return null;
    if (!(rho > 0)) return { err: t.errRho };
    const v: Record<Unk, number> = { p1: q.p1.si, V1: q.V1.si, z1: q.z1.si, p2: q.p2.si, V2: q.V2.si, z2: q.z2.si };
    let area = NaN;
    if (link) {
      if (!(D1.si > 0 && D2.si > 0)) return { err: t.errInput };
      area = (D1.si / D2.si) ** 2; // V2 = V1 * area
      if (unk === "V1") v.V2 = NaN;
    }
    const extraH = (hP.si || 0) - (hL.si || 0);
    const H1 = (p: number, V: number, z: number) => p / (rho * g) + (V * V) / (2 * g) + z;
    const known = (k: Unk) => k !== unk && !(link && ((unk === "V1" && k === "V2") || (unk === "V2" && k === "V1")));
    for (const k of Object.keys(v) as Unk[]) if (known(k) && !Number.isFinite(v[k])) return { err: t.errInput };
    if (link && unk !== "V1" && unk !== "V2") v.V2 = v.V1 * area;
    if (link && unk === "V2") v.V2 = v.V1 * area;
    let res = NaN;
    // Energy: H1 + hP - hL = H2
    switch (unk) {
      case "p1":
        res = rho * g * (H1(v.p2, v.V2, v.z2) - extraH - (v.V1 ** 2) / (2 * g) - v.z1);
        break;
      case "p2":
        res = rho * g * (H1(v.p1, v.V1, v.z1) + extraH - (v.V2 ** 2) / (2 * g) - v.z2);
        break;
      case "z1":
        res = H1(v.p2, v.V2, v.z2) - extraH - v.p1 / (rho * g) - (v.V1 ** 2) / (2 * g);
        break;
      case "z2":
        res = H1(v.p1, v.V1, v.z1) + extraH - v.p2 / (rho * g) - (v.V2 ** 2) / (2 * g);
        break;
      case "V1": {
        if (link) {
          // V1²(area² - 1)/2g = p1/ρg + z1 - p2/ρg - z2 + extra
          const rhs = (v.p1 - v.p2) / (rho * g) + v.z1 - v.z2 + extraH;
          const k = (area * area - 1) / (2 * g);
          res = k !== 0 && rhs / k >= 0 ? Math.sqrt(rhs / k) : NaN;
          v.V2 = res * area;
        } else {
          const s = 2 * g * (H1(v.p2, v.V2, v.z2) - extraH - v.p1 / (rho * g) - v.z1);
          res = s >= 0 ? Math.sqrt(s) : NaN;
        }
        break;
      }
      case "V2": {
        const s = 2 * g * (H1(v.p1, v.V1, v.z1) + extraH - v.p2 / (rho * g) - v.z2);
        res = link ? v.V1 * area : s >= 0 ? Math.sqrt(s) : NaN;
        break;
      }
    }
    if (!Number.isFinite(res)) return { err: t.errNoSolution };
    v[unk] = res;
    const head = (i: 1 | 2) => {
      const p = i === 1 ? v.p1 : v.p2, V = i === 1 ? v.V1 : v.V2, z = i === 1 ? v.z1 : v.z2;
      return { p: p / (rho * g), v: (V * V) / (2 * g), z, H: H1(p, V, z) };
    };
    const balance = head(1).H + extraH - head(2).H;
    return { v, res, h1: head(1), h2: head(2), extraH, balance, Q: link ? (Math.PI * D1.si ** 2 * v.V1) / 4 : NaN };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, rho, unk, q.p1.si, q.V1.si, q.z1.si, q.p2.si, q.V2.si, q.z2.si, hL.si, hP.si, link, D1.si, D2.si, t]);

  const met = useMemo(() => {
    if (mode !== "meter") return null;
    const D = Dm.si, d = dm.si, C = cd.v;
    if (!(rho > 0 && D > 0 && d > 0 && C > 0 && C <= 1.2)) return { err: t.errInput };
    if (d >= D) return { err: t.errBeta };
    const beta = d / D;
    const A2 = (Math.PI * d * d) / 4;
    const k = C * A2 * Math.sqrt(2 / (rho * (1 - beta ** 4)));
    let dP: number, Q: number;
    if (meterFind === "Q") {
      dP = dpBy === "mano" ? (rhoM.si - rho) * g * hm.si : dp.si;
      if (!(dP > 0)) return { err: dpBy === "mano" ? t.errMano : t.errInput };
      Q = k * Math.sqrt(dP);
    } else {
      Q = Qm.si;
      if (!(Q > 0)) return { err: t.errInput };
      dP = (Q / k) ** 2;
    }
    const s = Math.sqrt(1 - beta ** 4 * (1 - C * C));
    const loss = meter === "venturi" ? 0.12 * dP : ((s - C * beta * beta) / (s + C * beta * beta)) * dP;
    const V1 = Q / ((Math.PI * D * D) / 4), V2 = Q / A2;
    return { beta, A2, dP, Q, V1, V2, loss, mdot: rho * Q, Re: NaN, manoH: dP / ((rhoM.si - rho) * g) };
  }, [mode, rho, Dm.si, dm.si, cd.v, meterFind, dpBy, rhoM.si, hm.si, dp.si, Qm.si, meter, t]);

  const pit = useMemo(() => (mode === "pitot" && rho > 0 && dpP.si >= 0 ? { V: Math.sqrt((2 * dpP.si) / rho) } : null), [mode, rho, dpP.si]);

  const fluidOpts = F.FLUID_IDS.map((id) => ({ value: id, label: t["fluid_" + id] }));
  const unkOpts = (["p1", "V1", "z1", "p2", "V2", "z2"] as Unk[]).filter((k) => !(link && k === "V2")).map((k) => ({ value: k, label: t["u_" + k] }));
  const grpOf = (k: Unk) => (k[0] === "p" ? "P" : k[0] === "V" ? "V" : "L") as "P" | "V" | "L";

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
            { value: "bern", label: t.m_bern },
            { value: "meter", label: t.m_meter },
            { value: "pitot", label: t.m_pitot },
          ]}
        />
        <Select label={t.fluid} value={fluid} onChange={(v) => setFluid(v as F.FluidId)} options={fluidOpts} containerClassName="w-full sm:w-56" />
        {(fluid === "water" || fluid === "air") && <QtyField q={temp} label={t.temperature} />}
        {fluid === "custom" ? <QtyField q={rhoC} label={t.density} /> : <p className="w-full text-xs text-text-tertiary">{fmt(t.rhoIs, { rho: showQ("rho", rho, sys) })}</p>}
      </Controls>

      {mode === "bern" && (
        <>
          <Controls>
            <Select label={t.solveFor} value={unk} onChange={(v) => setUnk(v as Unk)} options={unkOpts} containerClassName="w-full sm:w-56" searchable={false} />
            <QtyField q={hL} label={t.headLoss} />
            <QtyField q={hP} label={t.pumpHead} hint={t.pumpHint} />
          </Controls>
          <div className="grid gap-4 lg:grid-cols-2">
            {([1, 2] as const).map((i) => (
              <Controls key={i}>
                <h2 className="w-full text-sm font-semibold text-text-primary">{fmt(t.point, { n: i })}</h2>
                {(["p", "V", "z"] as const).map((s) => {
                  const k = `${s}${i}` as Unk;
                  if (k === unk) return <p key={k} className="text-sm text-text-tertiary">{fmt(t.unknownIs, { k: t["u_" + k] })}</p>;
                  if (link && s === "V" && i === 2) return <p key={k} className="text-sm text-text-tertiary">{t.v2Linked}</p>;
                  return <QtyField key={k} q={q[k]} label={t["u_" + k]} />;
                })}
              </Controls>
            ))}
          </div>
          <Controls>
            <Segmented
              value={link ? "y" : "n"}
              onChange={(v) => {
                setLink(v === "y");
                if (v === "y" && unk === "V2") setUnk("p2");
              }}
              label={t.continuity}
              showLabel
              options={[
                { value: "n", label: t.contOff },
                { value: "y", label: t.contOn },
              ]}
            />
            {link && (
              <>
                <QtyField q={D1} label={t.D1} />
                <QtyField q={D2} label={t.D2} />
              </>
            )}
          </Controls>
          {bern && "err" in bern && <ErrorText msg={bern.err} />}
          {bern && !("err" in bern) && (
            <>
              <Stats>
                <Stat label={t["u_" + unk]} value={showQ(grpOf(unk), bern.res, sys)} live />
                {link && <Stat label={t.u_V2} value={showQ("V", bern.v.V2, sys)} />}
                {link && <Stat label={t.flow} value={showQ("Q", bern.Q, sys, ["L/s", "gpm"])} />}
                <Stat label={t.H1} value={showQ("L", bern.h1.H, sys)} />
                <Stat label={t.H2} value={showQ("L", bern.h2.H, sys)} />
                <Stat label={t.dp} value={showQ("P", bern.v.p1 - bern.v.p2, sys)} />
              </Stats>
              <Panel>
                <h2 className="mb-2 text-sm font-semibold text-text-primary">{t.heads}</h2>
                <HeadBars t={t} h1={bern.h1} h2={bern.h2} sys={sys} />
              </Panel>
              <Working
                title={t.working}
                lines={[
                  { eq: "p1/ρg + V1²/2g + z1 + hp = p2/ρg + V2²/2g + z2 + hL" },
                  { eq: `${fmtEng(bern.h1.p)} + ${fmtEng(bern.h1.v)} + ${fmtEng(bern.h1.z)} + ${fmtEng(hP.si || 0)} = ${fmtEng(bern.h2.p)} + ${fmtEng(bern.h2.v)} + ${fmtEng(bern.h2.z)} + ${fmtEng(hL.si || 0)}   (m)` },
                  ...(link ? [{ eq: `Continuity: V2 = V1·(D1/D2)² = ${fmtEng(bern.v.V1)}·${fmtEng((D1.si / D2.si) ** 2)} = ${fmtEng(bern.v.V2)} m/s` }] : []),
                  { eq: `${unk} = ${fmtEng(bern.res, 6)} ${unk[0] === "p" ? "Pa" : unk[0] === "V" ? "m/s" : "m"},  ρ = ${fmtEng(rho)} kg/m³, g = 9.80665 m/s²` },
                ]}
              />
            </>
          )}
        </>
      )}

      {mode === "meter" && (
        <>
          <Controls>
            <Segmented
              value={meter}
              onChange={(m) => {
                setMeter(m);
                cd.set(CD[m]);
              }}
              label={t.meterType}
              showLabel
              options={(["venturi", "orifice", "nozzle"] as Meter[]).map((m) => ({ value: m, label: t["mt_" + m] }))}
            />
            <Segmented
              value={meterFind}
              onChange={setMeterFind}
              label={t.find}
              showLabel
              options={[
                { value: "Q", label: t.findQ },
                { value: "dp", label: t.findDp },
              ]}
            />
          </Controls>
          <Controls>
            <QtyField q={Dm} label={t.pipeD} />
            <QtyField q={dm} label={t.throatD} />
            <NumField n={cd} label={t.cd} hint={t.cdHint} />
            {meterFind === "Q" ? (
              <>
                <Segmented
                  value={dpBy}
                  onChange={setDpBy}
                  label={t.dpBy}
                  showLabel
                  options={[
                    { value: "dp", label: t.dpDirect },
                    { value: "mano", label: t.manometer },
                  ]}
                />
                {dpBy === "dp" ? (
                  <QtyField q={dp} label={t.dp} />
                ) : (
                  <>
                    <QtyField q={hm} label={t.manoH} />
                    <QtyField q={rhoM} label={t.manoRho} hint={t.manoHint} />
                  </>
                )}
              </>
            ) : (
              <QtyField q={Qm} label={t.flow} />
            )}
          </Controls>
          {met && "err" in met && <ErrorText msg={met.err} />}
          {met && !("err" in met) && (
            <>
              <Stats>
                <Stat label={t.flow} value={showQ("Q", met.Q, sys, ["L/s", "gpm"])} live />
                <Stat label={t.massFlow} value={showQ("mdot", met.mdot, sys)} />
                <Stat label={t.dp} value={showQ("P", met.dP, sys)} />
                <Stat label="β = d/D" value={fmtEng(met.beta)} />
                <Stat label={t.vPipe} value={showQ("V", met.V1, sys)} />
                <Stat label={t.vThroat} value={showQ("V", met.V2, sys)} />
                <Stat label={t.permLoss} value={showQ("P", met.loss, sys)} hint={meter === "venturi" ? t.lossVenturi : t.lossIso} />
                {meterFind === "dp" && Number.isFinite(met.manoH) && met.manoH > 0 && <Stat label={t.manoH} value={showQ("Lsmall", met.manoH, sys, ["mm", "in"])} hint={t.manoReading} />}
              </Stats>
              <Panel>
                <MeterDrawing beta={met.beta} meter={meter} />
              </Panel>
              <Working
                title={t.working}
                lines={[
                  ...(meterFind === "Q" && dpBy === "mano" ? [{ eq: `Δp = (ρm - ρ)·g·h = (${fmtEng(rhoM.si)} - ${fmtEng(rho)})·9.80665·${fmtEng(hm.si)} = ${fmtEng(met.dP)} Pa` }] : []),
                  { eq: `β = d/D = ${fmtEng(dm.si)}/${fmtEng(Dm.si)} = ${fmtEng(met.beta)},  A2 = πd²/4 = ${fmtEng(met.A2)} m²` },
                  { eq: `Q = Cd·A2·√(2Δp/(ρ(1 - β⁴))) = ${fmtEng(cd.v)}·${fmtEng(met.A2)}·√(2·${fmtEng(met.dP)}/(${fmtEng(rho)}·(1 - ${fmtEng(met.beta ** 4)}))) = ${fmtEng(met.Q)} m³/s` },
                ]}
              />
              <p className="text-xs text-text-tertiary">{t.meterNote}</p>
            </>
          )}
        </>
      )}

      {mode === "pitot" && (
        <>
          <Controls>
            <QtyField q={dpP} label={t.dynP} hint={t.dynHint} />
          </Controls>
          {pit && (
            <>
              <Stats>
                <Stat label={t.velocity} value={showQ("V", pit.V, sys)} live />
                <Stat label={t.velocity} value={showQ("V", pit.V, sys, ["km/h", "kn"])} />
              </Stats>
              <Working title={t.working} lines={[{ eq: `V = √(2(p0 - p)/ρ) = √(2·${fmtEng(dpP.si)}/${fmtEng(rho)}) = ${fmtEng(pit.V)} m/s` }, t.pitotNote]} />
            </>
          )}
        </>
      )}
    </div>
  );
}

function HeadBars({ t, h1, h2, sys }: { t: Record<string, string>; h1: { p: number; v: number; z: number }; h2: { p: number; v: number; z: number }; sys: Sys }) {
  const W = 640, Hh = 240, base = 210, top = 20;
  const tot = Math.max(h1.p + h1.v + h1.z, h2.p + h2.v + h2.z, 1e-9);
  const minZ = Math.min(0, h1.z, h2.z, h1.p, h2.p);
  const sc = (base - top) / (tot - minZ);
  const Y = (v: number) => base - (v - minZ) * sc;
  const u = sys === "si" ? 1 : 1 / 0.3048;
  const lu = sys === "si" ? "m" : "ft";
  const bar = (x: number, h: { p: number; v: number; z: number }, label: string) => {
    const parts = [
      { v: h.z, c: "#64748b", n: t.elevHead },
      { v: h.p, c: "#0ea5e9", n: t.pressHead },
      { v: h.v, c: "#f59e0b", n: t.velHead },
    ];
    let acc = 0;
    return (
      <g>
        {parts.map((p, i) => {
          const y0 = Y(acc), y1 = Y(acc + p.v);
          acc += p.v;
          return (
            <g key={i}>
              <rect x={x} y={Math.min(y0, y1)} width={120} height={Math.abs(y1 - y0)} fill={p.c} opacity={0.6} />
              {Math.abs(y1 - y0) > 13 && (
                <text x={x + 60} y={(y0 + y1) / 2 + 4} textAnchor="middle" fontSize="10" fill="var(--color-text-primary)">
                  {p.n} {fmtEng(p.v * u, 3)} {lu}
                </text>
              )}
            </g>
          );
        })}
        <text x={x + 60} y={Hh - 8} textAnchor="middle" fontSize="11" fill="var(--color-text-secondary)">
          {label}
        </text>
      </g>
    );
  };
  return (
    <Diagram width={W} height={Hh} ariaLabel={t.heads} exportName="bernoulli-heads">
      <line x1={40} x2={600} y1={Y(0)} y2={Y(0)} stroke="var(--color-border)" />
      {bar(120, h1, fmt(t.point, { n: 1 }))}
      {bar(400, h2, fmt(t.point, { n: 2 }))}
      <line x1={180} x2={460} y1={Y(h1.p + h1.v + h1.z)} y2={Y(h2.p + h2.v + h2.z)} stroke="#ef4444" strokeDasharray="5 4" />
      <text x={470} y={Y(h2.p + h2.v + h2.z) - 4} fontSize="10" fill="#ef4444">
        EGL
      </text>
      <line x1={180} x2={460} y1={Y(h1.p + h1.z)} y2={Y(h2.p + h2.z)} stroke="#0ea5e9" strokeDasharray="3 3" />
      <text x={470} y={Y(h2.p + h2.z) + 12} fontSize="10" fill="#0ea5e9">
        HGL
      </text>
    </Diagram>
  );
}

function MeterDrawing({ beta, meter }: { beta: number; meter: Meter }) {
  const W = 640, H = 160, cy = 80, R = 55, r = R * beta;
  const path =
    meter === "venturi"
      ? `M 20 ${cy - R} L 220 ${cy - R} L 300 ${cy - r} L 340 ${cy - r} L 540 ${cy - R} L 620 ${cy - R}`
      : `M 20 ${cy - R} L 620 ${cy - R}`;
  const pathB =
    meter === "venturi"
      ? `M 20 ${cy + R} L 220 ${cy + R} L 300 ${cy + r} L 340 ${cy + r} L 540 ${cy + R} L 620 ${cy + R}`
      : `M 20 ${cy + R} L 620 ${cy + R}`;
  return (
    <Diagram width={W} height={H} ariaLabel={meter} exportName={`${meter}-meter`}>
      <path d={path} fill="none" stroke="var(--color-text-primary)" strokeWidth={2.5} />
      <path d={pathB} fill="none" stroke="var(--color-text-primary)" strokeWidth={2.5} />
      {meter === "orifice" && (
        <g stroke="var(--color-text-primary)" strokeWidth={4}>
          <line x1={320} x2={320} y1={cy - R} y2={cy - r} />
          <line x1={320} x2={320} y1={cy + r} y2={cy + R} />
        </g>
      )}
      {meter === "nozzle" && (
        <g fill="none" stroke="var(--color-text-primary)" strokeWidth={2.5}>
          <path d={`M 300 ${cy - R} Q 315 ${cy - r} 345 ${cy - r}`} />
          <path d={`M 300 ${cy + R} Q 315 ${cy + r} 345 ${cy + r}`} />
        </g>
      )}
      <line x1={40} x2={600} y1={cy} y2={cy} stroke="var(--color-text-tertiary)" strokeDasharray="8 5" />
      <text x={120} y={cy - R - 8} textAnchor="middle" fontSize="11" fill="var(--color-text-secondary)">
        D, p1
      </text>
      <text x={320} y={cy - R - 8} textAnchor="middle" fontSize="11" fill="var(--color-text-secondary)">
        d, p2
      </text>
      <path d={`M 60 ${cy} l 40 0 m -8 -5 l 8 5 l -8 5`} stroke="var(--color-brand-primary)" fill="none" strokeWidth={2} />
    </Diagram>
  );
}
