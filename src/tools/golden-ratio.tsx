"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, Stat, Stats, type ToolProps } from "./kit";
import { CodeOut } from "./_design/ui";
import { DataTable, num } from "./_design/c-ui";

const PHI = (1 + Math.sqrt(5)) / 2;

/** Golden rectangle subdivision with quarter-circle arcs. */
function Spiral() {
  const squares: { x: number; y: number; s: number; d: string }[] = [];
  let x = 0, y = 0, w = 610, h = 377;
  for (let i = 0; i < 9; i++) {
    const dir = i % 4;
    let q: { x: number; y: number; s: number; d: string };
    if (dir === 0) {
      const s = h;
      q = { x, y, s, d: `M${x} ${y + s} A${s} ${s} 0 0 1 ${x + s} ${y}` };
      x += s; w -= s;
    } else if (dir === 1) {
      const s = w;
      q = { x, y, s, d: `M${x} ${y} A${s} ${s} 0 0 1 ${x + s} ${y + s}` };
      y += s; h -= s;
    } else if (dir === 2) {
      const s = h, sx = x + w - s;
      q = { x: sx, y, s, d: `M${x + w} ${y} A${s} ${s} 0 0 1 ${sx} ${y + s}` };
      w -= s;
    } else {
      const s = w, sy = y + h - s;
      q = { x, y: sy, s, d: `M${x + s} ${y + h} A${s} ${s} 0 0 1 ${x} ${sy}` };
      h -= s;
    }
    squares.push(q);
  }
  return (
    <svg viewBox="-2 -2 614 381" className="h-auto w-full text-brand-primary" role="img" aria-hidden="true">
      {squares.map((q, i) => (
        <g key={i}>
          <rect x={q.x} y={q.y} width={q.s} height={q.s} fill="currentColor" fillOpacity={0.06 + (i % 3) * 0.05} stroke="currentColor" strokeOpacity={0.4} />
          <path d={q.d} fill="none" stroke="currentColor" strokeWidth={2.5} />
        </g>
      ))}
    </svg>
  );
}

export default function GoldenRatio({ t, c }: ToolProps) {
  const [v, setV] = useState<number | null>(960);
  const [base, setBase] = useState(16);
  const x = v ?? 0;
  const large = x / PHI, small = x - large;
  const steps = [-2, -1, 0, 1, 2, 3, 4, 5];
  const css = `:root {\n  --phi: ${PHI.toFixed(6)};\n${steps.map((s) => `  --golden-${s < 0 ? "n" + -s : s}: ${num((base * PHI ** s) / 16)}rem; /* ${num(base * PHI ** s, 2)}px */`).join("\n")}\n  --golden-line-height: ${num(PHI, 3)};\n}\n\n.layout {\n  display: grid;\n  grid-template-columns: ${num(large / x * 100 || 0, 3)}% ${num(small / x * 100 || 0, 3)}%;\n}`;

  return (
    <div className="space-y-4">
      <Controls>
        <NumberField label={t.value} value={v} allowEmpty onChange={setV} min={0} step={1} className="w-44" />
        <NumberField label={t.baseFont} value={base} onChange={(n) => setBase(n ?? 16)} min={6} max={64} suffix="px" className="w-36" />
      </Controls>
      <Stats>
        <Stat label={t.larger} value={num(large, 3)} hint={`${t.value} / φ`} />
        <Stat label={t.smaller} value={num(small, 3)} hint={`${t.value} - ${t.larger}`} />
        <Stat label={t.times} value={num(x * PHI, 3)} hint={`${t.value} × φ`} />
        <Stat label={t.divided} value={num(x / PHI / PHI, 3)} hint={`${t.value} / φ²`} />
      </Stats>
      <div className="panel space-y-3">
        <h2 className="text-sm font-medium text-text-primary">{t.split}</h2>
        <div className="flex h-12 overflow-hidden rounded-xl border border-border text-[12px] font-medium">
          <div className="flex items-center justify-center bg-brand-primary text-brand-on-primary" style={{ width: `${100 / PHI}%` }}>{num(large, 1)}</div>
          <div className="flex flex-1 items-center justify-center bg-brand-primary-light text-text-primary">{num(small, 1)}</div>
        </div>
        <Spiral />
        <p className="text-xs text-text-tertiary" dir="ltr">φ = {PHI.toFixed(10)}</p>
      </div>
      <DataTable
        head={[t.step, "px", "rem", t.preview]}
        rows={steps.slice().reverse().map((s) => {
          const px = base * PHI ** s;
          return [String(s), num(px, 2), num(px / 16), <span key="p" className="whitespace-nowrap" style={{ fontSize: Math.min(px, 48), lineHeight: 1.1 }}>Aa</span>];
        })}
      />
      <CodeOut code={css} c={c} filename="golden.css" />
    </div>
  );
}
