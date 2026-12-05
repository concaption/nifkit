"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ErrorText, fmt, type ToolProps } from "./kit";
import { nf, parseNum, pf } from "./_converters-2/num";
import { Num, Steps, ValueGrid } from "./_converters-2/ui";

type K = "r" | "d" | "C" | "A";

export default function CircleCalculator({ t, c }: ToolProps) {
  const [known, setKnown] = useState<K>("r");
  const [val, setVal] = useState("5");
  const [theta, setTheta] = useState("60");
  const [unit, setUnit] = useState("cm");
  const n = parseNum(val);
  const ok = Number.isFinite(n) && n > 0;
  const r = !ok ? NaN : known === "r" ? n : known === "d" ? n / 2 : known === "C" ? n / (2 * Math.PI) : Math.sqrt(n / Math.PI);
  const th = parseNum(theta);
  const thOk = Number.isFinite(th) && th > 0 && th <= 360;
  const rad = (th * Math.PI) / 180;
  const u = unit.trim();
  const L = (x: number, p = 1) => (Number.isFinite(x) ? `${nf(x, 8)}${u ? ` ${u}${p === 2 ? "²" : ""}` : ""}` : "-");
  const d = 2 * r,
    C = 2 * Math.PI * r,
    A = Math.PI * r * r;
  const arc = r * rad,
    sector = 0.5 * r * r * rad,
    chord = 2 * r * Math.sin(rad / 2),
    segment = 0.5 * r * r * (rad - Math.sin(rad));
  const first: Record<K, string> = {
    r: `r = ${pf(n)}`,
    d: `r = d / 2 = ${pf(n)} / 2 = ${pf(r)}`,
    C: `r = C / (2π) = ${pf(n)} / (2π) = ${pf(r)}`,
    A: `r = √(A / π) = √(${pf(n)} / π) = ${pf(r)}`,
  };
  // Sector drawing.
  const R = 110,
    cx = 140,
    cy = 130;
  const end: [number, number] = [cx + R * Math.cos(-rad), cy + R * Math.sin(-rad)];
  const large = rad > Math.PI ? 1 : 0;
  return (
    <div className="space-y-4">
      <div className="panel grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          className="py-2.5 text-sm"
          label={t.iKnow}
          value={known}
          onChange={(k) => setKnown(k as K)}
          options={[
            { value: "r", label: t.radius },
            { value: "d", label: t.diameter },
            { value: "C", label: t.circumference },
            { value: "A", label: t.area },
          ]}
        />
        <Num label={t.value} value={val} onChange={setVal} invalid={!!val.trim() && !ok} />
        <Num label={t.angle} value={theta} onChange={setTheta} suffix="°" hint={t.angleHint} invalid={!!theta.trim() && !thOk} />
        <div className="min-w-0">
          <Input label={t.unit} value={unit} onChange={(e) => setUnit(e.target.value)} dir="ltr" autoComplete="off" spellCheck={false} />
          <p className="mt-1 text-xs text-text-tertiary">{t.unitHint}</p>
        </div>
      </div>
      <ErrorText msg={val.trim() && !ok ? t.positive : !thOk && theta.trim() ? t.badAngle : null} />
      {ok && (
        <>
          <ValueGrid
            c={c}
            items={[
              { label: t.radius, value: L(r), copy: pf(r, 10) },
              { label: t.diameter, value: L(d), copy: pf(d, 10) },
              { label: t.circumference, value: L(C), copy: pf(C, 10) },
              { label: t.area, value: L(A, 2), copy: pf(A, 10) },
            ]}
          />
          {thOk && (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
              <div className="panel p-2" dir="ltr">
                <svg viewBox="0 0 280 260" className="mx-auto block h-auto w-full max-w-[320px]" role="img" aria-label={t.drawing}>
                  <circle cx={cx} cy={cy} r={R} className="fill-surface-section stroke-text-tertiary" strokeWidth={1.5} />
                  {th >= 360 ? (
                    <circle cx={cx} cy={cy} r={R} className="fill-brand-primary-light stroke-brand-primary" strokeWidth={2} />
                  ) : (
                    <>
                      <path d={`M ${cx} ${cy} L ${cx + R} ${cy} A ${R} ${R} 0 ${large} 0 ${end[0]} ${end[1]} Z`} className="fill-brand-primary-light stroke-brand-primary" strokeWidth={2} strokeLinejoin="round" />
                      <line x1={cx + R} y1={cy} x2={end[0]} y2={end[1]} className="stroke-semantic-warning" strokeWidth={1.5} strokeDasharray="4 3" />
                    </>
                  )}
                  <circle cx={cx} cy={cy} r={3} className="fill-text-primary" />
                  <text x={cx + R / 2} y={cy + 16} textAnchor="middle" className="fill-text-primary text-[12px]">
                    r
                  </text>
                  <text x={cx + 22 * Math.cos(-rad / 2)} y={cy + 22 * Math.sin(-rad / 2) + 4} textAnchor="middle" className="fill-text-secondary text-[11px]">
                    {`${nf(th, 2)}°`}
                  </text>
                </svg>
              </div>
              <ValueGrid
                c={c}
                items={[
                  { label: t.arc, value: L(arc), copy: pf(arc, 10) },
                  { label: t.sector, value: L(sector, 2), copy: pf(sector, 10) },
                  { label: t.chord, value: th >= 360 ? "-" : L(chord), copy: pf(chord, 10) },
                  { label: t.segment, value: L(segment, 2), copy: pf(segment, 10) },
                  { label: t.angleRad, value: `${nf(rad, 8)} rad` },
                  { label: t.fraction, value: `${nf((th / 360) * 100, 4)}%` },
                ]}
              />
            </div>
          )}
          <Steps
            title={t.formulas}
            steps={[
              { label: t.findRadius, math: first[known] },
              { label: t.diameter, math: `d = 2r = ${pf(d)}` },
              { label: t.circumference, math: `C = 2πr = 2π × ${pf(r)} = ${pf(C)}` },
              { label: t.area, math: `A = πr² = π × ${pf(r)}² = ${pf(A)}` },
              ...(thOk
                ? [
                    { label: t.arc, math: `s = r·θ = ${pf(r)} × ${pf(rad)} = ${pf(arc)}` },
                    { label: t.sector, math: `A = ½·r²·θ = ½ × ${pf(r)}² × ${pf(rad)} = ${pf(sector)}` },
                    { label: t.chord, math: `c = 2r·sin(θ/2) = ${pf(chord)}` },
                    { label: t.segment, math: `A = ½·r²·(θ − sin θ) = ${pf(segment)}` },
                  ]
                : []),
            ]}
          />
          <p className="text-xs text-text-tertiary">{fmt(t.thetaNote, {})}</p>
        </>
      )}
    </div>
  );
}
