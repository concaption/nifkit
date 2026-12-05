"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Plus, Trash2 } from "@/components/icons";
import { Controls, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Diagram, Plot, fmtEng } from "./eng-plot";
import { NumIn, ResultTable, Working } from "./_eng-structures/ui";
import { type Load, type Support, type SupportType, resultant, solveBeam } from "./_eng-structures/beam";
import { UNITS, type UnitKey, type UnitSys, convertUnit } from "./_eng-structures/units";

type LoadKind = "point" | "moment" | "udl" | "uvl";
type SRow = { id: number; type: SupportType; x: number; k: number };
type LRow = { id: number; kind: LoadKind; x: number; P: number; M: number; a: number; b: number; w1: number; w2: number };
type Model = { L: number; E: number; I: number; supports: SRow[]; loads: LRow[] };

let uid = 100;
const sr = (type: SupportType, x: number, k = 5000): SRow => ({ id: uid++, type, x, k });
const lp = (x: number, P: number): LRow => ({ id: uid++, kind: "point", x, P, M: 0, a: 0, b: 0, w1: 0, w2: 0 });
const lm = (x: number, M: number): LRow => ({ id: uid++, kind: "moment", x, P: 0, M, a: 0, b: 0, w1: 0, w2: 0 });
const lu = (a: number, b: number, w: number): LRow => ({ id: uid++, kind: "udl", x: 0, P: 0, M: 0, a, b, w1: w, w2: w });
const lv = (a: number, b: number, w1: number, w2: number): LRow => ({ id: uid++, kind: "uvl", x: 0, P: 0, M: 0, a, b, w1, w2 });

/** Presets in SI display units (m, kN, kN/m, kN·m, GPa, mm⁴). */
const PRESETS: Record<string, () => Model> = {
  simple: () => ({ L: 6, E: 200, I: 80e6, supports: [sr("pin", 0), sr("roller", 6)], loads: [lu(0, 6, 10), lp(2, 20)] }),
  cantilever: () => ({ L: 3, E: 200, I: 80e6, supports: [sr("fixed", 0)], loads: [lp(3, 20), lu(0, 3, 5)] }),
  overhang: () => ({ L: 8, E: 200, I: 80e6, supports: [sr("pin", 0), sr("roller", 6)], loads: [lu(0, 6, 10), lp(8, 15)] }),
  propped: () => ({ L: 6, E: 200, I: 80e6, supports: [sr("fixed", 0), sr("roller", 6)], loads: [lu(0, 6, 10)] }),
  fixed: () => ({ L: 6, E: 200, I: 80e6, supports: [sr("fixed", 0), sr("fixed", 6)], loads: [lu(0, 6, 10), lp(2, 20)] }),
  continuous: () => ({ L: 12, E: 200, I: 80e6, supports: [sr("pin", 0), sr("roller", 5), sr("roller", 12)], loads: [lu(0, 12, 8), lp(8.5, 30)] }),
  triangular: () => ({ L: 6, E: 200, I: 80e6, supports: [sr("pin", 0), sr("roller", 6)], loads: [lv(0, 6, 0, 12)] }),
  gerber: () => ({ L: 10, E: 200, I: 80e6, supports: [sr("fixed", 0), sr("hinge", 4), sr("roller", 10)], loads: [lu(0, 10, 6)] }),
  couple: () => ({ L: 6, E: 200, I: 80e6, supports: [sr("pin", 0), sr("roller", 6)], loads: [lm(3, 12)] }),
};

function convertModel(m: Model, from: UnitSys, to: UnitSys): Model {
  const c = (v: number, k: UnitKey) => convertUnit(v, k, from, to);
  return {
    L: c(m.L, "len"),
    E: c(m.E, "E"),
    I: c(m.I, "I"),
    supports: m.supports.map((s) => ({ ...s, x: c(s.x, "len"), k: c(s.k, "spring") })),
    loads: m.loads.map((l) => ({ ...l, x: c(l.x, "len"), a: c(l.a, "len"), b: c(l.b, "len"), P: c(l.P, "force"), M: c(l.M, "moment"), w1: c(l.w1, "dist"), w2: c(l.w2, "dist") })),
  };
}

const X0 = 72, XW = 552;

export default function BeamCalculator({ t }: ToolProps) {
  const [sys, setSys] = useState<UnitSys>("si");
  const [preset, setPreset] = useState("simple");
  const [m, setM] = useState<Model>(PRESETS.simple);
  const [qx, setQx] = useState(3);
  const U = UNITS[sys];
  const set = (p: Partial<Model>) => setM((o) => ({ ...o, ...p }));
  const setS = (id: number, p: Partial<SRow>) => setM((o) => ({ ...o, supports: o.supports.map((s) => (s.id === id ? { ...s, ...p } : s)) }));
  const setL = (id: number, p: Partial<LRow>) => setM((o) => ({ ...o, loads: o.loads.map((s) => (s.id === id ? { ...s, ...p } : s)) }));

  const switchSys = (v: UnitSys) => {
    setM((o) => convertModel(o, sys, v));
    setQx((q) => convertUnit(q, "len", sys, v));
    setSys(v);
  };
  const applyPreset = (p: string) => {
    setPreset(p);
    const base = PRESETS[p]();
    setM(sys === "si" ? base : convertModel(base, "si", sys));
    setQx(convertUnit(base.L / 2, "len", "si", sys));
  };

  // Convert to SI and solve.
  const fL = U.len.f;
  const toLoad = (l: LRow): Load =>
    l.kind === "point"
      ? { type: "point", x: l.x * fL, P: l.P * U.force.f }
      : l.kind === "moment"
        ? { type: "moment", x: l.x * fL, M: l.M * U.moment.f }
        : { type: "dist", a: l.a * fL, b: l.b * fL, w1: l.w1 * U.dist.f, w2: (l.kind === "udl" ? l.w1 : l.w2) * U.dist.f };
  const res = useMemo(() => {
    const sup: Support[] = m.supports.map((s) => ({ type: s.type, x: s.x * fL, k: s.k * U.spring.f }));
    return solveBeam(m.L * fL, m.E * U.E.f * m.I * U.I.f, sup, m.loads.map(toLoad));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, sys]);

  const err = !res.ok ? (res.error === "unstable" ? t.errUnstable : res.error === "range" ? t.errRange : t.errLength) : null;
  // Display conversions.
  const dX = (v: number) => v / fL;
  const dF = (v: number) => v / U.force.f;
  const dM = (v: number) => v / U.moment.f;
  const dD = (v: number) => v / U.defl.f;
  const pts = (arr: [number, number][], g: (v: number) => number): [number, number][] => arr.map(([x, v]) => [dX(x), g(v)]);

  const supportName: Record<SupportType, string> = { pin: t.pin, roller: t.roller, fixed: t.fixed, hinge: t.hinge, spring: t.spring };
  const supportOpts = (Object.keys(supportName) as SupportType[]).map((k) => ({ value: k, label: supportName[k] }));
  const loadOpts = [
    { value: "point", label: t.pointLoad },
    { value: "udl", label: t.udl },
    { value: "uvl", label: t.uvl },
    { value: "moment", label: t.moment },
  ];
  const presetOpts = Object.keys(PRESETS).map((k) => ({ value: k, label: t["preset_" + k] ?? k }));
  const sysOpts = [
    { value: "si" as UnitSys, label: "SI (kN, m)" },
    { value: "imp" as UnitSys, label: "US (kip, ft)" },
  ];

  // Hand-calculation steps for statically determinate beams without hinges.
  const steps = useMemo(() => {
    if (!res.ok) return [] as (string | [string, string])[];
    const real = m.supports.filter((s) => s.type !== "hinge");
    const hasHinge = m.supports.some((s) => s.type === "hinge");
    const lines: (string | [string, string])[] = [];
    const n = (v: number) => fmtEng(v);
    const loads = m.loads.map((l) => ({ l, r: resultant(toLoad(l)) }));
    if (!hasHinge && real.length === 2 && real.every((s) => s.type === "pin" || s.type === "roller")) {
      const [A, B] = [...real].sort((a, b) => a.x - b.x);
      lines.push("# " + t.stepResultants);
      for (const { l, r } of loads) {
        if (!r) continue;
        if (l.kind === "point") lines.push(`P = ${n(l.P)} ${U.force.u} at x = ${n(l.x)} ${U.len.u}`);
        else if (l.kind === "udl") lines.push(`W = w·(b - a) = ${n(l.w1)} × ${n(l.b - l.a)} = ${n(dF(r.F))} ${U.force.u} at x = ${n(dX(r.x))} ${U.len.u}`);
        else lines.push(`W = (w1 + w2)/2·(b - a) = (${n(l.w1)} + ${n(l.w2)})/2 × ${n(l.b - l.a)} = ${n(dF(r.F))} ${U.force.u} at x̄ = ${n(dX(r.x))} ${U.len.u}`);
      }
      lines.push("# " + fmt(t.stepSumM, { p: "A" }));
      const terms: string[] = [];
      let sum = 0;
      for (const { l, r } of loads) {
        if (r) {
          const F = dF(r.F), x = dX(r.x);
          terms.push(`${n(F)} × (${n(x)} - ${n(A.x)})`);
          sum += F * (x - A.x);
        } else if (l.kind === "moment") {
          terms.push(`- (${n(l.M)})`);
          sum -= l.M;
        }
      }
      const span = B.x - A.x;
      lines.push(`R_B × (${n(B.x)} - ${n(A.x)}) = ${terms.join(" + ").replace(/\+ -/g, "-") || "0"}`);
      lines.push(`R_B = ${n(sum)} / ${n(span)} = ${n(sum / span)} ${U.force.u}`);
      lines.push("# " + t.stepSumF);
      const tot = loads.reduce((s, { r }) => s + (r ? dF(r.F) : 0), 0);
      lines.push(`R_A = ΣW - R_B = ${n(tot)} - ${n(sum / span)} = ${n(tot - sum / span)} ${U.force.u}`);
    } else if (!hasHinge && real.length === 1 && real[0].type === "fixed") {
      const A = real[0];
      lines.push("# " + t.stepSumF);
      const tot = loads.reduce((s, { r }) => s + (r ? dF(r.F) : 0), 0);
      lines.push(`R_A = ΣW = ${loads.filter((x) => x.r).map((x) => n(dF(x.r!.F))).join(" + ") || "0"} = ${n(tot)} ${U.force.u}`);
      lines.push("# " + fmt(t.stepSumM, { p: "A" }));
      let sum = 0;
      const terms: string[] = [];
      for (const { l, r } of loads) {
        if (r) {
          terms.push(`${n(dF(r.F))} × (${n(dX(r.x))} - ${n(A.x)})`);
          sum += dF(r.F) * (dX(r.x) - A.x);
        } else if (l.kind === "moment") {
          terms.push(`- (${n(l.M)})`);
          sum -= l.M;
        }
      }
      lines.push(`M_A = ${terms.join(" + ").replace(/\+ -/g, "-") || "0"} = ${n(sum)} ${U.moment.u} ${t.ccw}`);
    } else {
      lines.push(res.degree > 0 ? fmt(t.indeterminate, { n: res.degree }) : t.generalCase);
    }
    lines.push("# " + t.stepInternal);
    lines.push("V(x) = " + t.stepV);
    lines.push("M(x) = Σ F·(x - xᵢ) - Σ M_ccw   " + t.stepM);
    lines.push("EI·v''(x) = M(x)   ->   " + t.stepStiffness);
    return lines;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res, m, sys, t]);

  // Beam drawing.
  const L = m.L;
  const X = (x: number) => X0 + (Math.min(Math.max(x, 0), L) / (L || 1)) * XW;
  const BY = 92;
  const maxW = Math.max(1e-12, ...m.loads.filter((l) => l.kind === "udl" || l.kind === "uvl").flatMap((l) => [Math.abs(l.w1), Math.abs(l.kind === "udl" ? l.w1 : l.w2)]));
  const drawing = (
    <Diagram width={640} height={168} ariaLabel={t.beamDrawing} exportName="beam">
      <defs>
        <marker id="bc-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--color-text-primary)" />
        </marker>
        <marker id="bc-arrow-b" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--color-brand-primary)" />
        </marker>
      </defs>
      {/* distributed loads */}
      {m.loads
        .filter((l) => l.kind === "udl" || l.kind === "uvl")
        .map((l) => {
          const w2 = l.kind === "udl" ? l.w1 : l.w2;
          const h1 = (Math.abs(l.w1) / maxW) * 34, h2 = (Math.abs(w2) / maxW) * 34;
          const xa = X(l.a), xb = X(l.b);
          const top = BY - 8;
          const nArr = Math.max(2, Math.round((xb - xa) / 22));
          return (
            <g key={l.id}>
              <path d={`M${xa},${top - h1} L${xb},${top - h2} L${xb},${top} L${xa},${top} Z`} fill="var(--color-brand-primary)" opacity={0.12} />
              <line x1={xa} y1={top - h1} x2={xb} y2={top - h2} stroke="var(--color-brand-primary)" strokeWidth={1.5} />
              {Array.from({ length: nArr + 1 }, (_, i) => {
                const xx = xa + ((xb - xa) * i) / nArr;
                const hh = h1 + ((h2 - h1) * i) / nArr;
                if (hh < 3) return null;
                const up = (l.w1 + ((w2 - l.w1) * i) / nArr) < 0;
                return <line key={i} x1={xx} y1={up ? top : top - hh} x2={xx} y2={up ? top - hh : top} stroke="var(--color-brand-primary)" strokeWidth={1.2} markerEnd="url(#bc-arrow-b)" />;
              })}
              <text x={(xa + xb) / 2} y={top - Math.max(h1, h2) - 5} textAnchor="middle" fontSize="11" fill="var(--color-brand-primary)">
                {l.kind === "udl" ? `${fmtEng(l.w1)} ${U.dist.u}` : `${fmtEng(l.w1)} to ${fmtEng(w2)} ${U.dist.u}`}
              </text>
            </g>
          );
        })}
      {/* beam */}
      <rect x={X0} y={BY - 5} width={XW} height={10} rx={2} fill="var(--color-surface-section)" stroke="var(--color-text-primary)" strokeWidth={1.4} />
      {/* point loads and moments */}
      {m.loads.map((l) => {
        if (l.kind === "point") {
          const x = X(l.x);
          const down = l.P >= 0;
          return (
            <g key={l.id}>
              <line x1={x} y1={down ? BY - 58 : BY - 8} x2={x} y2={down ? BY - 8 : BY - 58} stroke="var(--color-text-primary)" strokeWidth={2} markerEnd="url(#bc-arrow)" />
              <text x={x + 5} y={BY - 60} fontSize="11" fill="var(--color-text-primary)">
                {fmtEng(Math.abs(l.P))} {U.force.u}
              </text>
            </g>
          );
        }
        if (l.kind === "moment") {
          const x = X(l.x), r = 15;
          const ccw = l.M >= 0;
          // arc from bottom-right going over the top
          const d = ccw ? `M${x + r},${BY + 6} A${r},${r} 0 1 0 ${x - r},${BY + 6}` : `M${x - r},${BY + 6} A${r},${r} 0 1 1 ${x + r},${BY + 6}`;
          return (
            <g key={l.id}>
              <path d={d} fill="none" stroke="var(--color-text-primary)" strokeWidth={1.8} markerEnd="url(#bc-arrow)" />
              <text x={x} y={BY - r - 8} textAnchor="middle" fontSize="11" fill="var(--color-text-primary)">
                {fmtEng(Math.abs(l.M))} {U.moment.u}
              </text>
            </g>
          );
        }
        return null;
      })}
      {/* supports */}
      {m.supports.map((s) => {
        const x = X(s.x);
        const y = BY + 5;
        if (s.type === "hinge") return <circle key={s.id} cx={x} cy={BY} r={5} fill="var(--color-surface-card)" stroke="var(--color-text-primary)" strokeWidth={1.6} />;
        if (s.type === "fixed") {
          const atEnd = s.x <= L * 0.001 || s.x >= L * 0.999;
          const side = s.x <= L / 2 ? -1 : 1;
          if (atEnd) {
            const wx = x + side * 0;
            return (
              <g key={s.id}>
                <line x1={wx} y1={BY - 26} x2={wx} y2={BY + 26} stroke="var(--color-text-primary)" strokeWidth={2.2} />
                {Array.from({ length: 7 }, (_, i) => (
                  <line key={i} x1={wx} y1={BY - 24 + i * 8} x2={wx + side * 8} y2={BY - 30 + i * 8} stroke="var(--color-text-tertiary)" strokeWidth={1} />
                ))}
              </g>
            );
          }
          return <rect key={s.id} x={x - 8} y={BY - 14} width={16} height={28} fill="var(--color-text-tertiary)" opacity={0.6} />;
        }
        if (s.type === "spring") {
          const zig = Array.from({ length: 7 }, (_, i) => `L${x + (i % 2 ? 6 : -6)},${y + 6 + i * 4}`).join(" ");
          return (
            <g key={s.id}>
              <path d={`M${x},${y} L${x},${y + 4} ${zig} L${x},${y + 36}`} fill="none" stroke="var(--color-text-primary)" strokeWidth={1.4} />
              <line x1={x - 12} y1={y + 36} x2={x + 12} y2={y + 36} stroke="var(--color-text-primary)" strokeWidth={1.6} />
            </g>
          );
        }
        return (
          <g key={s.id}>
            <path d={`M${x},${y} L${x - 11},${y + 18} L${x + 11},${y + 18} Z`} fill="var(--color-surface-card)" stroke="var(--color-text-primary)" strokeWidth={1.5} />
            {s.type === "roller" ? (
              <>
                <circle cx={x - 6} cy={y + 22.5} r={3.5} fill="none" stroke="var(--color-text-primary)" strokeWidth={1.3} />
                <circle cx={x + 6} cy={y + 22.5} r={3.5} fill="none" stroke="var(--color-text-primary)" strokeWidth={1.3} />
                <line x1={x - 15} y1={y + 27} x2={x + 15} y2={y + 27} stroke="var(--color-text-primary)" strokeWidth={1.5} />
              </>
            ) : (
              <>
                <line x1={x - 15} y1={y + 18} x2={x + 15} y2={y + 18} stroke="var(--color-text-primary)" strokeWidth={1.5} />
                {[-12, -6, 0, 6, 12].map((o) => (
                  <line key={o} x1={x + o} y1={y + 18} x2={x + o - 5} y2={y + 24} stroke="var(--color-text-tertiary)" strokeWidth={1} />
                ))}
              </>
            )}
          </g>
        );
      })}
      {/* dimension line */}
      <line x1={X0} y1={152} x2={X0 + XW} y2={152} stroke="var(--color-border)" />
      {[...new Set([0, L, ...m.supports.map((s) => s.x), ...m.loads.flatMap((l) => (l.kind === "udl" || l.kind === "uvl" ? [l.a, l.b] : [l.x]))])]
        .filter((v) => v >= 0 && v <= L)
        .map((v) => (
          <g key={v}>
            <line x1={X(v)} y1={148} x2={X(v)} y2={156} stroke="var(--color-text-tertiary)" />
            <text x={X(v)} y={166} textAnchor="middle" fontSize="10" fill="var(--color-text-tertiary)">
              {fmtEng(v)}
            </text>
          </g>
        ))}
    </Diagram>
  );

  const xDomain: [number, number] = [0, L || 1];
  const ok = res.ok ? res : null;
  const q = ok && qx >= 0 && qx <= L ? { V1: ok.shearAt(qx * fL, -1), V2: ok.shearAt(qx * fL, 1), M: ok.momentAt(qx * fL, 1), d: ok.deflAt(qx * fL) } : null;

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={sys} onChange={switchSys} options={sysOpts} label={t.units} showLabel />
        <div className="min-w-48 flex-1">
          <Select label={t.preset} value={preset} onChange={applyPreset} options={presetOpts} />
        </div>
      </Controls>

      <Panel className="space-y-3">
        <h3 className="text-sm font-semibold text-text-primary">{t.beam}</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumIn label={t.length} value={m.L} onChange={(v) => set({ L: v })} unit={U.len.u} min={0} />
          <NumIn label={t.modulus} value={m.E} onChange={(v) => set({ E: v })} unit={U.E.u} min={0} />
          <NumIn label={t.inertia} value={m.I} onChange={(v) => set({ I: v })} unit={U.I.u} min={0} />
          <div className="min-w-0">
            <span className="label">EI</span>
            <p className="field bg-surface-section tabular-nums" dir="ltr">
              {fmtEng((m.E * U.E.f * m.I * U.I.f) / (U.force.f * U.len.f * U.len.f))} {U.force.u}·{U.len.u}²
            </p>
          </div>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.supports}</h3>
            <Button size="sm" variant="secondary" onClick={() => setM((o) => ({ ...o, supports: [...o.supports, sr("roller", o.L)] }))}>
              <Plus size={14} aria-hidden="true" />
              {t.addSupport}
            </Button>
          </div>
          {m.supports.map((s, i) => (
            <div key={s.id} className="flex flex-wrap items-end gap-2">
              <Select containerClassName="w-32" size="sm" aria-label={fmt(t.supportN, { n: i + 1 })} value={s.type} onChange={(v) => setS(s.id, { type: v as SupportType })} options={supportOpts} />
              <NumIn compact className="w-28" label="x" ariaLabel={t.position} value={s.x} onChange={(v) => setS(s.id, { x: v })} unit={U.len.u} min={0} />
              {s.type === "spring" && <NumIn compact className="w-32" label="k" ariaLabel={t.stiffness} value={s.k} onChange={(v) => setS(s.id, { k: v })} unit={U.spring.u} min={0} />}
              <IconButton label={t.remove} onClick={() => setM((o) => ({ ...o, supports: o.supports.filter((x) => x.id !== s.id) }))}>
                <Trash2 size={15} />
              </IconButton>
            </div>
          ))}
          <p className="text-xs text-text-tertiary">{t.supportHint}</p>
        </Panel>

        <Panel className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.loads}</h3>
            <Button size="sm" variant="secondary" onClick={() => setM((o) => ({ ...o, loads: [...o.loads, lp(o.L / 2, 10)] }))}>
              <Plus size={14} aria-hidden="true" />
              {t.addLoad}
            </Button>
          </div>
          {m.loads.map((l, i) => (
            <div key={l.id} className="flex flex-wrap items-end gap-2 border-b border-border pb-2 last:border-0">
              <Select
                containerClassName="w-40"
                size="sm"
                aria-label={fmt(t.loadN, { n: i + 1 })}
                value={l.kind}
                onChange={(v) => {
                  const kind = v as LoadKind;
                  const p: Partial<LRow> = { kind };
                  if ((kind === "udl" || kind === "uvl") && !(l.b > l.a)) Object.assign(p, { a: 0, b: m.L, w1: l.w1 || 10, w2: l.w2 || 10 });
                  if (kind === "point" && !l.P) p.P = 10;
                  if (kind === "moment" && !l.M) p.M = 10;
                  setL(l.id, p);
                }}
                options={loadOpts}
              />
              {l.kind === "point" && (
                <>
                  <NumIn compact className="w-28" label="P" value={l.P} onChange={(v) => setL(l.id, { P: v })} unit={U.force.u} />
                  <NumIn compact className="w-24" label="x" value={l.x} onChange={(v) => setL(l.id, { x: v })} unit={U.len.u} min={0} />
                </>
              )}
              {l.kind === "moment" && (
                <>
                  <NumIn compact className="w-32" label={t.momentCcw} value={l.M} onChange={(v) => setL(l.id, { M: v })} unit={U.moment.u} />
                  <NumIn compact className="w-24" label="x" value={l.x} onChange={(v) => setL(l.id, { x: v })} unit={U.len.u} min={0} />
                </>
              )}
              {(l.kind === "udl" || l.kind === "uvl") && (
                <>
                  <NumIn compact className="w-28" label={l.kind === "udl" ? "w" : "w₁"} value={l.w1} onChange={(v) => setL(l.id, { w1: v })} unit={U.dist.u} />
                  {l.kind === "uvl" && <NumIn compact className="w-28" label="w₂" value={l.w2} onChange={(v) => setL(l.id, { w2: v })} unit={U.dist.u} />}
                  <NumIn compact className="w-24" label={t.from} value={l.a} onChange={(v) => setL(l.id, { a: v })} unit={U.len.u} min={0} />
                  <NumIn compact className="w-24" label={t.to} value={l.b} onChange={(v) => setL(l.id, { b: v })} unit={U.len.u} min={0} />
                </>
              )}
              <IconButton label={t.remove} onClick={() => setM((o) => ({ ...o, loads: o.loads.filter((x) => x.id !== l.id) }))}>
                <Trash2 size={15} />
              </IconButton>
            </div>
          ))}
          <p className="text-xs text-text-tertiary">{t.loadHint}</p>
        </Panel>
      </div>

      {!ok && <Panel>{drawing}</Panel>}
      <ErrorText msg={err} />

      {ok && (
        <>
          <ResultTable
            head={[t.support, "x", t.reaction, t.reactionMoment]}
            rows={ok.reactions.map((r) => [supportName[r.type], `${fmtEng(dX(r.x))} ${U.len.u}`, `${fmtEng(dF(r.R))} ${U.force.u} ${r.R >= 0 ? "↑" : "↓"}`, r.type === "fixed" ? `${fmtEng(dM(r.M))} ${U.moment.u} ${r.M >= 0 ? t.ccwShort : t.cwShort}` : "-"])}
          />
          <Stats>
            <Stat label={t.maxShear} value={`${fmtEng(dF(ok.maxV.v))} ${U.force.u}`} hint={`x = ${fmtEng(dX(ok.maxV.x))} ${U.len.u}`} />
            <Stat label={t.maxPosM} value={`${fmtEng(dM(Math.max(0, ok.maxM.v)))} ${U.moment.u}`} hint={`x = ${fmtEng(dX(ok.maxM.x))} ${U.len.u}`} />
            <Stat label={t.maxNegM} value={`${fmtEng(dM(Math.min(0, ok.minM.v)))} ${U.moment.u}`} hint={`x = ${fmtEng(dX(ok.minM.x))} ${U.len.u}`} />
            <Stat label={t.maxDefl} value={`${fmtEng(dD(ok.maxD.v))} ${U.defl.u}`} hint={`x = ${fmtEng(dX(ok.maxD.x))} ${U.len.u} · L/${fmtEng(Math.abs(ok.maxD.v) > 0 ? (m.L * fL) / Math.abs(ok.maxD.v) : Infinity, 3)}`} />
            <Stat label={t.maxSlope} value={`${fmtEng(ok.maxS.v)} rad`} hint={`${fmtEng((ok.maxS.v * 180) / Math.PI)}° · x = ${fmtEng(dX(ok.maxS.x))} ${U.len.u}`} />
          </Stats>

          <Panel className="space-y-1">
            {drawing}
            <h3 className="pt-2 text-sm font-semibold text-text-primary">{t.sfd}</h3>
            <Plot height={220} xDomain={xDomain} series={[{ points: pts(ok.V, dF), area: true, color: "#0ea5e9" }]} yLabel={`V (${U.force.u})`} exportName="shear-force-diagram" markers={[{ x: dX(ok.maxV.x), y: dF(ok.maxV.v), label: fmtEng(dF(ok.maxV.v)) }]} />
            <h3 className="pt-2 text-sm font-semibold text-text-primary">{t.bmd}</h3>
            <Plot
              height={220}
              xDomain={xDomain}
              series={[{ points: pts(ok.M, dM), area: true }]}
              yLabel={`M (${U.moment.u})`}
              exportName="bending-moment-diagram"
              markers={[
                ...(ok.maxM.v > 0 ? [{ x: dX(ok.maxM.x), y: dM(ok.maxM.v), label: fmtEng(dM(ok.maxM.v)) }] : []),
                ...(ok.minM.v < 0 ? [{ x: dX(ok.minM.x), y: dM(ok.minM.v), label: fmtEng(dM(ok.minM.v)) }] : []),
              ]}
            />
            <h3 className="pt-2 text-sm font-semibold text-text-primary">{t.deflection}</h3>
            <Plot height={200} xDomain={xDomain} series={[{ points: pts(ok.defl, dD), color: "#22c55e", area: true }]} yLabel={`v (${U.defl.u})`} exportName="deflection" markers={[{ x: dX(ok.maxD.x), y: dD(ok.maxD.v), label: fmtEng(dD(ok.maxD.v)), color: "#22c55e" }]} />
            <h3 className="pt-2 text-sm font-semibold text-text-primary">{t.slope}</h3>
            <Plot height={200} xDomain={xDomain} series={[{ points: pts(ok.slope, (v) => v * 1000), color: "#a855f7" }]} yLabel="θ (mrad)" xLabel={`x (${U.len.u})`} exportName="slope" />
          </Panel>

          <Panel className="space-y-3">
            <h3 className="text-sm font-semibold text-text-primary">{t.valuesAt}</h3>
            <div className="flex flex-wrap items-end gap-4">
              <NumIn className="w-36" label="x" value={qx} onChange={setQx} unit={U.len.u} min={0} max={m.L} />
              {q && (
                <Stats className="flex-1">
                  <Stat label="V" value={Math.abs(q.V1 - q.V2) > 1e-9 * (Math.abs(q.V1) + 1) ? `${fmtEng(dF(q.V1))} / ${fmtEng(dF(q.V2))} ${U.force.u}` : `${fmtEng(dF(q.V2))} ${U.force.u}`} />
                  <Stat label="M" value={`${fmtEng(dM(q.M))} ${U.moment.u}`} />
                  <Stat label="v" value={`${fmtEng(dD(q.d))} ${U.defl.u}`} />
                </Stats>
              )}
            </div>
          </Panel>

          <Working title={t.working} lines={steps} />
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.convention}</p>
    </div>
  );
}
