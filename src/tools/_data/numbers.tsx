"use client";
// Number-list input and a small histogram for the statistics tools.
// Reads t keys: openFile, numbers, numbersHint, parsed ("{n} numbers found").
import { PaneHeader, fmt, type Common } from "../kit";
import { histogram, nice } from "./stats";
import { ClearOrExample, DropTextarea, OpenFileButton } from "./ui";

type T = Record<string, string>;

export function NumbersInput({ t, c, value, onChange, count, sample }: { t: T; c: Common; value: string; onChange: (s: string) => void; count: number; sample?: string }) {
  return (
    <div className="min-w-0">
      <PaneHeader label={t.numbers}>
        <OpenFileButton label={t.openFile} accept=".txt,.csv,.tsv" onText={(s) => onChange(s)} />
        <ClearOrExample empty={!value} sample={sample} t={t} c={c} onClear={() => onChange("")} onSample={() => sample && onChange(sample)} />
      </PaneHeader>
      <DropTextarea className="min-h-36" value={value} onChange={onChange} label={t.numbers} placeholder="4, 8, 15, 16, 23, 42" onFile={(s) => onChange(s)} dir="ltr" />
      <p className="mt-1 text-xs text-text-tertiary">
        {t.numbersHint} {fmt(t.parsed, { n: count })}
      </p>
    </div>
  );
}

/** Vertical bar histogram in SVG. Colours come from the theme tokens. */
export function Histogram({ values, label, bins }: { values: number[]; label: string; bins?: number }) {
  const hs = histogram(values, bins);
  if (hs.length < 1) return null;
  const max = Math.max(...hs.map((b) => b.count));
  const W = 600;
  const H = 180;
  const bw = W / hs.length;
  return (
    <figure className="min-w-0">
      <svg viewBox={`0 0 ${W} ${H + 24}`} className="h-auto w-full" role="img" aria-label={label} style={{ direction: "ltr" }}>
        <line x1={0} x2={W} y1={H} y2={H} className="stroke-border" strokeWidth={1} />
        {hs.map((b, i) => {
          const h = max ? (b.count / max) * (H - 8) : 0;
          return (
            <g key={i}>
              <rect x={i * bw + 1} y={H - h} width={Math.max(1, bw - 2)} height={h} rx={2} className="fill-brand-primary">
                <title>{`${nice(b.from, 4)} - ${nice(b.to, 4)}: ${b.count}`}</title>
              </rect>
            </g>
          );
        })}
        <text x={0} y={H + 16} className="fill-text-tertiary text-[11px]">
          {nice(hs[0].from, 4)}
        </text>
        <text x={W} y={H + 16} textAnchor="end" className="fill-text-tertiary text-[11px]">
          {nice(hs[hs.length - 1].to, 4)}
        </text>
      </svg>
    </figure>
  );
}
