"use client";
import { useState } from "react";
import { Controls, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Disclaimer, FormulaNote, Headline, HeightField, SexField, Table, UnitsField, WeightField, showKg, IN, type Sex, type Units } from "./_health/ui";

// kg at 5 ft, kg per inch over 5 ft.
const F: { key: string; year: number; m: [number, number]; f: [number, number] }[] = [
  { key: "Devine", year: 1974, m: [50, 2.3], f: [45.5, 2.3] },
  { key: "Robinson", year: 1983, m: [52, 1.9], f: [49, 1.7] },
  { key: "Miller", year: 1983, m: [56.2, 1.41], f: [53.1, 1.36] },
  { key: "Hamwi", year: 1964, m: [48, 2.7], f: [45.5, 2.2] },
];

export default function IdealWeightCalculator({ t, c }: ToolProps) {
  const [units, setUnits] = useState<Units>("metric");
  const [sex, setSex] = useState<Sex>("female");
  const [cm, setCm] = useState<number | null>(165);
  const [kg, setKg] = useState<number | null>(null);

  const h = cm ?? 0;
  const ok = h >= 120 && h <= 250;
  const over = h / IN - 60;
  const res = F.map((f) => {
    const [b, k] = sex === "male" ? f.m : f.f;
    return { ...f, v: b + k * over };
  });
  const avg = res.reduce((a, r) => a + r.v, 0) / res.length;
  const m2 = (h / 100) ** 2;
  const lo = 18.5 * m2,
    hi = 24.9 * m2;
  const all = [...res.map((r) => r.v), lo, hi];
  const min = Math.min(...all) * 0.9,
    max = Math.max(...all, kg ?? 0) * 1.08;
  const x = (v: number) => `${((v - min) / (max - min)) * 100}%`;

  return (
    <div className="space-y-4">
      <Controls>
        <UnitsField t={t} units={units} setUnits={setUnits} />
        <SexField t={t} sex={sex} setSex={setSex} />
        <HeightField t={t} units={units} cm={cm} setCm={setCm} />
        <WeightField t={t} units={units} kg={kg} setKg={setKg} label={t.current} />
      </Controls>
      {ok ? (
        <>
          <Headline label={t.idealRange} value={`${showKg(Math.min(...res.map((r) => r.v)), units)} - ${showKg(Math.max(...res.map((r) => r.v)), units)}`} sub={fmt(t.avgSub, { v: showKg(avg, units) })} copy={showKg(avg, units)} c={c} />
          <Stats>
            {res.map((r) => (
              <Stat key={r.key} label={`${r.key} (${r.year})`} value={showKg(r.v, units)} />
            ))}
            <Stat label={t.bmiRange} value={<span className="text-xl">{`${showKg(lo, units, 0)} - ${showKg(hi, units, 0)}`}</span>} hint={t.bmiRangeHint} />
            {kg ? (
              <Stat
                label={t.vsCurrent}
                value={<span className="text-xl">{kg < lo ? fmt(t.below, { v: showKg(lo - kg, units) }) : kg > hi ? fmt(t.above, { v: showKg(kg - hi, units) }) : t.within}</span>}
                hint={t.vsCurrentHint}
              />
            ) : null}
          </Stats>
          <Panel className="space-y-3">
            <p className="text-sm font-medium text-text-primary">{t.chart}</p>
            <div className="relative h-24" dir="ltr">
              <div className="absolute inset-x-0 top-10 h-3 rounded-full bg-surface-section" />
              <div className="absolute top-10 h-3 rounded-full bg-brand-primary-light" style={{ left: x(lo), width: `calc(${x(hi)} - ${x(lo)})` }} title={t.bmiRange} />
              {res.map((r, i) => (
                <div key={r.key} className="absolute flex -translate-x-1/2 flex-col items-center" style={{ left: x(r.v), top: i % 2 ? 26 : 0 }}>
                  <span className="whitespace-nowrap text-[11px] text-text-secondary">{r.key}</span>
                  <span className="h-2.5 w-2.5 rounded-full bg-brand-primary" />
                </div>
              ))}
              {kg ? (
                <div className="absolute top-14 flex -translate-x-1/2 flex-col items-center" style={{ left: x(Math.min(kg, max)) }}>
                  <span className="h-0 w-0 border-x-[6px] border-b-[8px] border-x-transparent border-b-text-primary" />
                  <span className="whitespace-nowrap text-[11px] font-medium text-text-primary">{t.you}</span>
                </div>
              ) : null}
            </div>
          </Panel>
          <Table
            caption={t.byHeight}
            head={[t.height, ...F.map((f) => f.key), t.bmiRange]}
            hl={4}
            rows={[-8, -6, -4, -2, 0, 2, 4, 6, 8].map((d) => {
              const hh = units === "metric" ? h + d * 2.5 : h + (d / 2) * IN;
              const o = hh / IN - 60;
              const mm = (hh / 100) ** 2;
              const label = units === "metric" ? `${Math.round(hh)} cm` : `${Math.floor(Math.round(hh / IN) / 12)}' ${Math.round(hh / IN) % 12}"`;
              return [
                <span key="h" dir="ltr">{label}</span>,
                ...F.map((f) => {
                  const [b, k] = sex === "male" ? f.m : f.f;
                  return <span key={f.key} dir="ltr">{showKg(b + k * o, units)}</span>;
                }),
                <span key="b" dir="ltr">{`${showKg(18.5 * mm, units, 0)} - ${showKg(24.9 * mm, units, 0)}`}</span>,
              ];
            })}
          />
          {over < 0 && <p className="text-sm text-semantic-warning">{t.shortNote}</p>}
          <FormulaNote
            title={t.formulasTitle}
            lines={[...res.map((r) => { const [b, k] = sex === "male" ? r.m : r.f; return `${r.key}: ${b} kg + ${k} kg × (inches over 5 ft)`; }), t.bmiFormula]}
          />
          <Disclaimer t={t} />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
