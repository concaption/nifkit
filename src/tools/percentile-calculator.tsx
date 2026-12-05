"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Output, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { NumbersInput } from "./_data/numbers";
import { nice, parseNumbers, percentile, percentileRank, sorted, type PctMethod } from "./_data/stats";
import { useDeferredText } from "./_data/ui";

const TABLE = [1, 5, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95, 99];

const SAMPLE = "3, 7, 8, 5, 12, 14, 21, 13, 18, 22, 9, 11, 16, 25, 30";

export default function PercentileCalculator({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [method, setMethod] = useState<PctMethod>("linear");
  const [p, setP] = useState<number | null>(90);
  const [x, setX] = useState<number | null>(15);
  const deferred = useDeferredText(text, 100_000);
  const s = useMemo(() => sorted(parseNumbers(deferred)), [deferred]);
  const q = (k: number) => percentile(s, k, method);
  const q1 = q(25);
  const q3 = q(75);
  const csv = ["percentile,value", ...TABLE.map((k) => `P${k},${nice(q(k))}`)].join("\n");
  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <NumbersInput t={t} c={c} value={text} onChange={setText} count={s.length} sample={SAMPLE} />
        <div className="flex flex-wrap items-end gap-4">
          <Select
            label={t.method}
            size="sm"
            containerClassName="w-72"
            value={method}
            onChange={(v) => setMethod(v as PctMethod)}
            options={[
              { value: "linear", label: t.mLinear },
              { value: "exclusive", label: t.mExclusive },
              { value: "nearest", label: t.mNearest },
              { value: "lower", label: t.mLower },
              { value: "higher", label: t.mHigher },
            ]}
          />
        </div>
      </Panel>
      {s.length > 0 && (
        <>
          <Stats className="lg:grid-cols-5">
            <Stat label={t.q1} value={nice(q1, 4)} />
            <Stat label={t.median} value={nice(q(50), 4)} />
            <Stat label={t.q3} value={nice(q3, 4)} />
            <Stat label={t.iqr} value={nice(q3 - q1, 4)} />
            <Stat label={t.count} value={s.length} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel className="min-w-0 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <NumberField label={t.customP} value={p} onChange={setP} min={0} max={100} step={0.1} suffix="%" />
                <div className="self-end rounded-xl bg-surface-section px-3 py-2.5">
                  <p className="text-xs text-text-tertiary">{fmt(t.pIs, { p: p ?? 0 })}</p>
                  <p className="font-mono text-lg tabular-nums text-text-primary" dir="ltr">
                    {p === null ? "-" : nice(q(p))}
                  </p>
                </div>
                <NumberField label={t.rankOf} value={x} onChange={setX} step={0.01} allowEmpty />
                <div className="self-end rounded-xl bg-surface-section px-3 py-2.5">
                  <p className="text-xs text-text-tertiary">{t.rank}</p>
                  <p className="font-mono text-lg tabular-nums text-text-primary" dir="ltr">
                    {x === null ? "-" : `${nice(percentileRank(s, x), 2)}%`}
                  </p>
                </div>
              </div>
              <p className="text-xs text-text-tertiary">{t.rankHint}</p>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <dt className="text-text-secondary">{t.min}</dt>
                <dd className="text-end font-mono" dir="ltr">{nice(s[0])}</dd>
                <dt className="text-text-secondary">{t.max}</dt>
                <dd className="text-end font-mono" dir="ltr">{nice(s[s.length - 1])}</dd>
                <dt className="text-text-secondary">{t.fences}</dt>
                <dd className="text-end font-mono" dir="ltr">
                  {nice(q1 - 1.5 * (q3 - q1))} / {nice(q3 + 1.5 * (q3 - q1))}
                </dd>
              </dl>
            </Panel>
            <Panel className="min-w-0 space-y-3">
              <h2 className="text-sm font-medium text-text-primary">{t.table}</h2>
              <div className="overflow-auto rounded-xl border border-border">
                <table className="w-full text-sm" dir="ltr">
                  <thead className="bg-surface-section">
                    <tr>
                      <th className="px-3 py-2 text-start font-medium">{t.percentile}</th>
                      <th className="px-3 py-2 text-end font-medium">{t.value}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {TABLE.map((k) => (
                      <tr key={k} className="border-t border-border">
                        <td className="px-3 py-1.5">P{k}</td>
                        <td className="px-3 py-1.5 text-end font-mono tabular-nums">{nice(q(k))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Output c={c} label={t.export} value={csv} rows={3} filename="percentiles.csv" />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
