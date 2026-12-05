"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { CopyButton, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Scales, type Series } from "./eng-plot";
import { KEY, LABELS, LINES, XMAX, analyse } from "./_eng-reference/ironcarbon";

const T_DOMAIN: [number, number] = [400, 1600];
const PHASE_SYM: Record<string, string> = { L: "L", delta: "δ", gamma: "γ", alpha: "α", Fe3C: "Fe₃C" };
const symKey = (k: string) => k.split("+").map((p) => PHASE_SYM[p]).join(" + ");
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

export default function IronCarbonPhaseDiagram({ t, c }: ToolProps) {
  const [zoom, setZoom] = useState<"full" | "steel">("full");
  const [C, setC] = useState<number | null>(0.4);
  const [T, setT] = useState<number | null>(760);

  const xDomain: [number, number] = zoom === "full" ? [0, XMAX] : [0, 2.2];
  const c0 = Math.min(XMAX, Math.max(0, C ?? 0));
  const t0 = Math.min(T_DOMAIN[1], Math.max(T_DOMAIN[0], T ?? 700));
  const a = analyse(c0, t0);

  const series: Series[] = LINES.map((pts) => ({ points: pts, color: "var(--color-text-primary)", width: 1.6 }));

  const overlay = (s: Scales) => {
    const { inner } = s;
    const pick = (e: React.PointerEvent<SVGRectElement>) => {
      const svg = (e.currentTarget as SVGRectElement).ownerSVGElement!;
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
      const x = xDomain[0] + ((p.x - inner.left) / inner.width) * (xDomain[1] - xDomain[0]);
      const y = T_DOMAIN[0] + (1 - (p.y - inner.top) / inner.height) * (T_DOMAIN[1] - T_DOMAIN[0]);
      setC(+Math.min(XMAX, Math.max(0, x)).toFixed(zoom === "steel" ? 3 : 2));
      setT(Math.round(Math.min(T_DOMAIN[1], Math.max(T_DOMAIN[0], y))));
    };
    const tie = a.phases.length === 2 ? a.phases : null;
    return (
      <g>
        {LABELS.filter((l) => zoom === "full" || l.x <= 2.2 || l.steel).map((l) => (
          <text key={l.key} x={s.x(zoom === "steel" && l.x > 2.2 ? 1.6 : l.x)} y={s.y(l.y)} fontSize={zoom === "steel" && l.steel ? 11 : 13} textAnchor="middle" fill="var(--color-text-secondary)">
            {symKey(l.key)}
          </text>
        ))}
        <text x={s.x(zoom === "full" ? 0.25 : 0.16)} y={s.y(560)} fontSize={11} textAnchor="middle" fill="var(--color-text-tertiary)">α</text>
        <line x1={s.x(2.14)} x2={s.x(2.14)} y1={s.y(T_DOMAIN[0])} y2={s.y(727)} stroke="var(--color-text-tertiary)" strokeDasharray="3 4" />
        {[
          [KEY.S, "S 0.76%, 727 °C"],
          [KEY.C, "C 4.30%, 1147 °C"],
          [KEY.E, "E 2.14%"],
          [KEY.J, "J 0.17%, 1495 °C"],
        ].map(([p, label]) => {
          const [x, y] = p as [number, number];
          if (x > xDomain[1]) return null;
          return (
            <g key={label as string}>
              <circle cx={s.x(x)} cy={s.y(y)} r={3} fill="var(--color-text-primary)" />
              <text x={s.x(x) + 5} y={s.y(y) + 14} fontSize={10} fill="var(--color-text-tertiary)">{label as string}</text>
            </g>
          );
        })}
        {tie && (
          <line x1={s.x(tie[0].comp)} x2={s.x(Math.min(tie[1].comp, xDomain[1]))} y1={s.y(t0)} y2={s.y(t0)} stroke="var(--color-brand-primary)" strokeWidth={2.5} />
        )}
        {tie?.map((p, i) => p.comp <= xDomain[1] && <circle key={i} cx={s.x(p.comp)} cy={s.y(t0)} r={4} fill="var(--color-surface-card)" stroke="var(--color-brand-primary)" strokeWidth={2} />)}
        <circle cx={s.x(Math.min(c0, xDomain[1]))} cy={s.y(t0)} r={5.5} fill="var(--color-brand-primary)" stroke="var(--color-surface-card)" strokeWidth={2} />
        <rect x={inner.left} y={inner.top} width={inner.width} height={inner.height} fill="transparent" style={{ cursor: "crosshair" }} onPointerDown={pick} onPointerMove={(e) => e.buttons === 1 && e.pointerType === "mouse" && pick(e)} />
      </g>
    );
  };

  const summary = [
    `${c0}% C, ${t0} °C: ${symKey(a.seg.phases.join("+"))}`,
    ...a.phases.map((p) => `${PHASE_SYM[p.id]}: ${p.comp.toFixed(3)}% C, ${pct(p.frac)}`),
    ...a.constituents.map((k) => `${t[`k_${k.id}`]}: ${pct(k.frac)}`),
    t[`m_${a.micro}`],
  ].join("\n");

  return (
    <div className="space-y-4">
      <div className="panel grid gap-4 sm:grid-cols-3">
        <NumberField label={t.carbon} value={C} onChange={setC} min={0} max={6.67} step={0.01} suffix="% C" />
        <NumberField label={t.temperature} value={T} onChange={setT} min={400} max={1600} step={1} suffix="°C" />
        <Segmented label={t.zoom} showLabel value={zoom} onChange={setZoom} options={[{ value: "full", label: t.zoomFull }, { value: "steel", label: t.zoomSteel }]} />
      </div>
      <div className="panel">
        <Plot series={series} xDomain={xDomain} yDomain={T_DOMAIN} xLabel={t.xLabel} yLabel={t.yLabel} height={460} legend={false} overlay={overlay} exportName="iron-carbon-phase-diagram" ariaLabel={t.diagram} />
        <p className="mt-2 text-xs text-text-tertiary">{t.clickHint}</p>
      </div>

      <Stats>
        <Stat label={t.field} value={<span dir="ltr">{symKey(a.seg.phases.join("+"))}</span>} live />
        <Stat label={t.alloyType} value={t[`a_${a.alloy}`]} />
        {a.phases.map((p) => (
          <Stat key={p.id} label={fmt(t.phaseFrac, { p: t[`p_${p.id}`] })} value={<span dir="ltr">{pct(p.frac)}</span>} hint={<span dir="ltr">{fmt(t.phaseComp, { c: p.comp.toFixed(3) })}</span>} />
        ))}
      </Stats>

      <div className="panel space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.microstructure}</h2>
        <p className="text-sm text-text-secondary">{t[`m_${a.micro}`]}</p>
        {a.constituents.length > 0 && (
          <div className="space-y-2">
            {a.constituents.map((k) => (
              <div key={k.id} className="flex items-center gap-3 text-sm">
                <span className="w-44 shrink-0 text-text-secondary">{t[`k_${k.id}`]}</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-section">
                  <div className="h-full rounded-full bg-brand-primary" style={{ width: pct(k.frac) }} />
                </div>
                <span className="w-14 text-end tabular-nums" dir="ltr">{pct(k.frac)}</span>
              </div>
            ))}
            <p className="text-xs text-text-tertiary">{t.constituentNote}</p>
          </div>
        )}
        {a.phases.length === 2 && (
          <p className="font-mono text-xs text-text-secondary" dir="ltr">
            {fmt(t.lever, { a: PHASE_SYM[a.phases[0].id], b: PHASE_SYM[a.phases[1].id], x0: a.phases[0].comp.toFixed(3), x1: a.phases[1].comp.toFixed(3), c: c0 })}
          </p>
        )}
        <div className="flex justify-end">
          <CopyButton text={summary} c={c} />
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.sources}</p>
    </div>
  );
}
