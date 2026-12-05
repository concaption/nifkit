"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Diagram } from "./eng-plot";
import { Controls, Stat, Stats, type ToolProps } from "./kit";
import { fmtNum, fmtSI } from "./_eng-electrical/num";
import { ACC, INK, SUB } from "./_eng-electrical/draw";
import { Note, Qty, U, Working, qv, statFit } from "./_eng-electrical/ui";

type Q = "V" | "I" | "R" | "P";
const PAIRS = ["VI", "VR", "VP", "IR", "IP", "RP"] as const;
type Pair = (typeof PAIRS)[number];

/** All four from any two. */
export function solve(pair: Pair, a: number, b: number): Record<Q, number> {
  switch (pair) {
    case "VI":
      return { V: a, I: b, R: a / b, P: a * b };
    case "VR":
      return { V: a, R: b, I: a / b, P: (a * a) / b };
    case "VP":
      return { V: a, P: b, I: b / a, R: (a * a) / b };
    case "IR":
      return { I: a, R: b, V: a * b, P: a * a * b };
    case "IP":
      return { I: a, P: b, V: b / a, R: b / (a * a) };
    case "RP":
      return { R: a, P: b, V: Math.sqrt(a * b), I: Math.sqrt(b / a) };
  }
}

// formulas for each quantity from each pair (as shown on the classic wheel)
const F: Record<Q, Record<string, string>> = {
  V: { IR: "I × R", IP: "P / I", RP: "√(P × R)" },
  I: { VR: "V / R", VP: "P / V", RP: "√(P / R)" },
  R: { VI: "V / I", VP: "V² / P", IP: "P / I²" },
  P: { VI: "V × I", VR: "V² / R", IR: "I² × R" },
};
const UNIT: Record<Q, string> = { V: "V", I: "A", R: "Ω", P: "W" };

function Wheel({ pair, label }: { pair: Pair; label: string }) {
  const cx = 200,
    cy = 200;
  const quads: { q: Q; a0: number }[] = [
    { q: "P", a0: -90 },
    { q: "V", a0: 0 },
    { q: "I", a0: 90 },
    { q: "R", a0: 180 },
  ];
  const pt = (r: number, a: number) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
  const arc = (r0: number, r1: number, a0: number, a1: number) => {
    const [x0, y0] = pt(r1, a0),
      [x1, y1] = pt(r1, a1),
      [x2, y2] = pt(r0, a1),
      [x3, y3] = pt(r0, a0);
    return `M${x0},${y0} A${r1},${r1} 0 0 1 ${x1},${y1} L${x2},${y2} A${r0},${r0} 0 0 0 ${x3},${y3} Z`;
  };
  return (
    <Diagram width={400} height={400} ariaLabel={label} exportName="ohms-law-wheel">
      {quads.map(({ q, a0 }) => {
        const known = pair.includes(q);
        const fs = Object.entries(F[q]);
        return (
          <g key={q}>
            <path d={arc(0, 70, a0, a0 + 90)} fill={known ? "var(--color-surface-section)" : ACC} fillOpacity={known ? 1 : 0.18} stroke="var(--color-border)" strokeWidth={1.5} />
            {(() => {
              const [x, y] = pt(40, a0 + 45);
              return (
                <text x={x} y={y} textAnchor="middle" dominantBaseline="middle" fontSize={26} fontWeight={700} fill={INK}>
                  {q}
                </text>
              );
            })()}
            {fs.map(([k, f], i) => {
              const a = a0 + 15 + i * 30;
              const used = !known && k === pair;
              const [x, y] = pt(132, a + 0);
              return (
                <g key={k}>
                  <path d={arc(74, 190, a0 + i * 30, a0 + (i + 1) * 30)} fill={used ? ACC : "var(--color-surface-card)"} fillOpacity={used ? 0.28 : 1} stroke="var(--color-border)" strokeWidth={1} />
                  <text x={x} y={y} textAnchor="middle" dominantBaseline="middle" fontSize={13} fontWeight={used ? 700 : 400} fill={used ? INK : SUB}>
                    {f}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}
    </Diagram>
  );
}

export default function OhmsLaw({ t }: ToolProps) {
  const [pair, setPair] = useState<Pair>("VR");
  const [txt, setTxt] = useState<Record<Q, string>>({ V: "12", I: "20", R: "470", P: "250" });
  const [unit, setUnit] = useState<Record<Q, string>>({ V: "1", I: "m", R: "1", P: "m" });
  const units = { V: U.volt, I: U.amp, R: U.ohm, P: U.watt };
  const [qa, qb] = [pair[0] as Q, pair[1] as Q];
  const a = qv(txt[qa], units[qa], unit[qa]);
  const b = qv(txt[qb], units[qb], unit[qb]);
  const ok = Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0;
  const r = ok ? solve(pair, a, b) : null;
  const names: Record<Q, string> = { V: t.voltage, I: t.current, R: t.resistance, P: t.power };
  const field = (q: Q) => (
    <Qty
      key={q}
      label={names[q]}
      value={txt[q]}
      onChange={(s) => setTxt((o) => ({ ...o, [q]: s }))}
      units={units[q]}
      unit={unit[q]}
      onUnit={(s) => setUnit((o) => ({ ...o, [q]: s }))}
    />
  );
  const unknown = (["V", "I", "R", "P"] as Q[]).filter((q) => !pair.includes(q));

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        <Select label={t.known} value={pair} onChange={(v) => setPair(v as Pair)} options={PAIRS.map((p) => ({ value: p, label: `${names[p[0] as Q]} + ${names[p[1] as Q]}` }))} />
        {field(qa)}
        {field(qb)}
      </Controls>
      {r ? (
        <>
          <Stats className={statFit}>
            {(["V", "I", "R", "P"] as Q[]).map((q) => (
              <Stat key={q} label={names[q]} value={fmtSI(r[q], UNIT[q])} hint={pair.includes(q) ? t.given : t.calculated} />
            ))}
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel">
              <Wheel pair={pair} label={t.wheel} />
            </div>
            <div className="space-y-4">
              <Working
                title={t.working}
                lines={unknown.map((q) => {
                  const f = F[q][pair];
                  const sub = f.replace(/[VIRP]/g, (k) => fmtNum((r as Record<string, number>)[k]));
                  return `${q} = ${f}\n  = ${sub}\n  = ${fmtSI(r[q], UNIT[q])}`;
                })}
              />
              <Note>{t.note}</Note>
            </div>
          </div>
        </>
      ) : (
        <Note tone="warn">{t.enter}</Note>
      )}
    </div>
  );
}
