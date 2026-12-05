"use client";
// Shared UI for the volume and surface area calculators: shape picker, dimension inputs with unit,
// a labelled diagram, the result in many units and the substituted formula.
import { useState, type ReactNode } from "react";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { ErrorText, fmt, type Common } from "../kit";
import { nf, parseNum } from "../_converters-2/num";
import { Headline, KV, Num, Steps, ValueGrid } from "../_converters-2/ui";
import { AREA, LEN, SOLIDS, VOL } from "./solids";

const S = "fill-brand-primary-light stroke-brand-primary";
const L = "stroke-brand-primary fill-none";
const D = "stroke-text-tertiary fill-none";
const T = "fill-text-primary text-[13px] font-medium";

function Diagram({ id }: { id: string }) {
  const g: Record<string, ReactNode> = {
    cube: (
      <>
        <path d="M60 50 h80 v80 h-80 Z" className={S} strokeWidth={2} />
        <path d="M60 50 l30 -25 h80 l-30 25 M140 130 l30 -25 v-80" className={L} strokeWidth={2} />
        <text x={100} y={148} textAnchor="middle" className={T}>a</text>
      </>
    ),
    box: (
      <>
        <path d="M40 60 h110 v70 h-110 Z" className={S} strokeWidth={2} />
        <path d="M40 60 l30 -25 h110 l-30 25 M150 130 l30 -25 v-70" className={L} strokeWidth={2} />
        <text x={95} y={148} textAnchor="middle" className={T}>l</text>
        <text x={174} y={132} className={T}>w</text>
        <text x={26} y={100} className={T}>h</text>
      </>
    ),
    cylinder: (
      <>
        <path d="M60 40 v90 a40 12 0 0 0 80 0 v-90" className={S} strokeWidth={2} />
        <ellipse cx={100} cy={40} rx={40} ry={12} className={S} strokeWidth={2} />
        <line x1={100} y1={40} x2={140} y2={40} className={D} strokeDasharray="4 3" />
        <text x={118} y={34} className={T}>r</text>
        <text x={148} y={90} className={T}>h</text>
      </>
    ),
    sphere: (
      <>
        <circle cx={100} cy={80} r={55} className={S} strokeWidth={2} />
        <ellipse cx={100} cy={80} rx={55} ry={14} className={D} strokeDasharray="4 3" />
        <line x1={100} y1={80} x2={155} y2={80} className={L} strokeWidth={1.5} />
        <text x={125} y={74} className={T}>r</text>
      </>
    ),
    hemisphere: (
      <>
        <path d="M45 100 a55 55 0 0 1 110 0" className={S} strokeWidth={2} />
        <ellipse cx={100} cy={100} rx={55} ry={14} className={S} strokeWidth={2} />
        <line x1={100} y1={100} x2={155} y2={100} className={L} strokeWidth={1.5} />
        <text x={125} y={94} className={T}>r</text>
      </>
    ),
    cone: (
      <>
        <path d="M100 25 L55 125 a45 12 0 0 0 90 0 Z" className={S} strokeWidth={2} />
        <ellipse cx={100} cy={125} rx={45} ry={12} className={D} strokeDasharray="4 3" />
        <line x1={100} y1={25} x2={100} y2={125} className={D} strokeDasharray="4 3" />
        <line x1={100} y1={125} x2={145} y2={125} className={L} strokeWidth={1.5} />
        <text x={120} y={120} className={T}>r</text>
        <text x={88} y={80} className={T}>h</text>
      </>
    ),
    frustum: (
      <>
        <path d="M75 40 L50 120 a50 13 0 0 0 100 0 L125 40" className={S} strokeWidth={2} />
        <ellipse cx={100} cy={40} rx={25} ry={7} className={S} strokeWidth={2} />
        <line x1={100} y1={40} x2={100} y2={120} className={D} strokeDasharray="4 3" />
        <text x={112} y={36} className={T}>r</text>
        <text x={122} y={118} className={T}>R</text>
        <text x={88} y={84} className={T}>h</text>
      </>
    ),
    pyramid: (
      <>
        <path d="M40 120 h100 l30 -25 M40 120 l60 -95 l40 95 M100 25 l70 70" className={L} strokeWidth={2} />
        <path d="M40 120 l30 -25 h100" className={D} strokeDasharray="4 3" />
        <line x1={105} y1={25} x2={105} y2={107} className={D} strokeDasharray="4 3" />
        <text x={90} y={138} textAnchor="middle" className={T}>l</text>
        <text x={160} y={120} className={T}>w</text>
        <text x={110} y={74} className={T}>h</text>
      </>
    ),
    triPrism: (
      <>
        <path d="M40 120 h50 l-25 -60 Z" className={S} strokeWidth={2} />
        <path d="M65 60 l95 -20 l25 60 h-95 M90 120 l95 -20 M40 120" className={L} strokeWidth={2} />
        <text x={60} y={138} className={T}>a</text>
        <text x={82} y={88} className={T}>b</text>
        <text x={40} y={88} className={T}>c</text>
        <text x={140} y={124} className={T}>L</text>
      </>
    ),
    capsule: (
      <>
        <rect x={45} y={50} width={110} height={60} rx={30} className={S} strokeWidth={2} />
        <line x1={75} y1={40} x2={125} y2={40} className={D} />
        <text x={100} y={34} textAnchor="middle" className={T}>h</text>
        <line x1={155} y1={80} x2={125} y2={80} className={L} strokeWidth={1.5} />
        <text x={138} y={74} className={T}>r</text>
      </>
    ),
    torus: (
      <>
        <ellipse cx={100} cy={80} rx={75} ry={38} className={S} strokeWidth={2} />
        <ellipse cx={100} cy={80} rx={30} ry={12} className="fill-surface-card stroke-brand-primary" strokeWidth={2} />
        <line x1={100} y1={80} x2={152} y2={80} className={D} strokeDasharray="4 3" />
        <text x={118} y={76} className={T}>R</text>
        <text x={160} y={60} className={T}>r</text>
      </>
    ),
    ellipsoid: (
      <>
        <ellipse cx={100} cy={80} rx={75} ry={45} className={S} strokeWidth={2} />
        <ellipse cx={100} cy={80} rx={75} ry={12} className={D} strokeDasharray="4 3" />
        <line x1={100} y1={80} x2={175} y2={80} className={L} strokeWidth={1.5} />
        <line x1={100} y1={80} x2={100} y2={35} className={L} strokeWidth={1.5} />
        <text x={140} y={74} className={T}>a</text>
        <text x={106} y={55} className={T}>c</text>
        <text x={84} y={98} className={T}>b</text>
      </>
    ),
  };
  return (
    <svg viewBox="0 0 200 160" className="mx-auto block h-40 w-auto" aria-hidden="true">
      {g[id]}
    </svg>
  );
}

export function SolidTool({ t, c, mode }: { t: Record<string, string>; c: Common; mode: "volume" | "surface" }) {
  const [id, setId] = useState("cylinder");
  const [unit, setUnit] = useState("cm");
  const [vals, setVals] = useState<Record<string, string>>({ a: "3", l: "4", w: "3", h: "10", r: "5", R: "8", b: "4", c: "5", L: "10" });
  const shape = SOLIDS.find((s) => s.id === id)!;
  const ps = shape.params.map((k) => parseNum(vals[k] ?? ""));
  const bad = shape.params.map((k, i) => !!(vals[k] ?? "").trim() && !(ps[i] > 0));
  const ok = ps.every((x) => x > 0);
  const chk = ok && shape.check ? shape.check(ps) : null;
  const um = LEN.find((u) => u.id === unit)!.m;
  const v = ok && !chk ? shape.vol(ps) : null;
  const s = ok && !chk ? shape.surf(ps) : null;
  const main = mode === "volume" ? v?.v : s?.total;
  const sym = mode === "volume" ? `${unit}³` : `${unit}²`;
  const conv = mode === "volume" ? VOL.map((x) => ({ label: x.sym, value: nf(((main ?? NaN) * um ** 3) / x.m3, 6) })) : AREA.map((x) => ({ label: x.sym, value: nf(((main ?? NaN) * um ** 2) / x.m2, 6) }));
  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Select className="py-2.5 text-sm" label={t.shape} value={id} onChange={setId} options={SOLIDS.map((x) => ({ value: x.id, label: t["s_" + x.id] ?? x.id }))} />
          <Select className="py-2.5 text-sm" label={t.unit} value={unit} onChange={setUnit} options={LEN.map((u) => ({ value: u.id, label: t["u_" + u.id] ?? u.id }))} />
        </div>
        <div className="grid items-center gap-4 sm:grid-cols-[200px_minmax(0,1fr)]">
          <div className="rounded-xl bg-surface-section py-2" dir="ltr">
            <Diagram id={id} />
          </div>
          <div className={cn("grid gap-3", shape.params.length > 2 ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-2")}>
            {shape.params.map((k, i) => (
              <Num key={k} label={t["p_" + k + "_" + id] ?? t["p_" + k]} value={vals[k] ?? ""} onChange={(x) => setVals((o) => ({ ...o, [k]: x }))} suffix={unit} invalid={bad[i]} />
            ))}
          </div>
        </div>
      </div>
      <ErrorText msg={bad.some(Boolean) ? t.positive : chk ? t["e_" + chk] : null} />
      {v && s && main != null && (
        <>
          <Headline
            label={mode === "volume" ? t.volume : s.approx ? t.surfaceApprox : t.surface}
            value={`${nf(main, 8)} ${sym}`}
            sub={mode === "volume" ? fmt(t.alsoSurface, { v: `${nf(s.total, 6)} ${unit}²` }) : fmt(t.alsoVolume, { v: `${nf(v.v, 6)} ${unit}³` })}
            copy={String(Number(main.toPrecision(12)))}
            c={c}
          />
          {mode === "surface" && (s.lateral != null || s.base != null) && (
            <KV
              rows={[
                [t.total, `${nf(s.total, 8)} ${sym}`],
                ...(s.lateral != null ? ([[t.lateral, `${nf(s.lateral, 8)} ${sym}`]] as [string, string][]) : []),
                ...(s.base != null ? ([[t.base, `${nf(s.base, 8)} ${sym}`]] as [string, string][]) : []),
              ]}
            />
          )}
          <div>
            <h2 className="mb-2 text-sm font-medium text-text-primary">{t.inUnits}</h2>
            <ValueGrid c={c} items={conv} />
          </div>
          <Steps
            title={t.formula}
            steps={
              mode === "volume"
                ? [
                    { label: t.formulaLabel, math: v.formula },
                    { label: t.substitute, math: `${v.sub} = ${nf(v.v, 8)} ${sym}` },
                  ]
                : [
                    { label: t.formulaLabel, math: s.formula },
                    { label: t.substitute, math: s.approx ? s.sub : `${s.sub} = ${nf(s.total, 8)} ${sym}` },
                  ]
            }
          />
        </>
      )}
    </div>
  );
}
