"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Output, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Histogram, NumbersInput } from "./_data/numbers";
import { describe, nice, parseNumbers, type PctMethod } from "./_data/stats";
import { useDeferredText } from "./_data/ui";

const SAMPLE = "12, 15, 15, 18, 21, 22, 24, 24, 24, 27, 30, 31, 35, 38, 41, 95";

export default function StatisticsCalculator({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [method, setMethod] = useState<PctMethod>("linear");
  const deferred = useDeferredText(text, 100_000);
  const nums = useMemo(() => parseNumbers(deferred), [deferred]);
  const d = useMemo(() => (nums.length ? describe(nums, method) : null), [nums, method]);
  const rows: [string, string][] = d
    ? [
        [t.count, String(d.n)],
        [t.sum, nice(d.sum)],
        [t.mean, nice(d.mean)],
        [t.median, nice(d.median)],
        [t.mode, d.modes.values.length ? `${d.modes.values.slice(0, 10).map((x) => nice(x)).join(", ")} (${fmt(t.times, { n: d.modes.count })})` : t.noMode],
        [t.min, nice(d.min)],
        [t.max, nice(d.max)],
        [t.range, nice(d.range)],
        [t.sdSample, nice(d.sdS)],
        [t.sdPop, nice(d.sdP)],
        [t.varSample, nice(d.varS)],
        [t.varPop, nice(d.varP)],
        [t.se, nice(d.se)],
        [t.cv, Number.isNaN(d.cv) ? "-" : `${nice(d.cv, 2)}%`],
        [t.q1, nice(d.q1)],
        [t.q3, nice(d.q3)],
        [t.iqr, nice(d.iqr)],
        [t.fences, `${nice(d.lowFence)} / ${nice(d.highFence)}`],
        [t.outliers, d.outliers.length ? `${d.outliers.length}: ${d.outliers.slice(0, 20).map((x) => nice(x)).join(", ")}${d.outliers.length > 20 ? " …" : ""}` : t.none],
        [t.skewness, nice(d.skew, 4)],
        [t.kurtosis, nice(d.kurt, 4)],
        [t.geoMean, nice(d.geo)],
        [t.harmMean, nice(d.harm)],
      ]
    : [];
  const report = rows.map(([k, v]) => `${k}: ${v}`).join("\n");
  return (
    <div className="space-y-4">
      <Panel>
        <NumbersInput t={t} c={c} value={text} onChange={setText} count={nums.length} sample={SAMPLE} />
      </Panel>
      {d && (
        <>
          <Stats>
            <Stat label={t.mean} value={nice(d.mean, 4)} />
            <Stat label={t.median} value={nice(d.median, 4)} />
            <Stat label={t.sdSample} value={nice(d.sdS, 4)} />
            <Stat label={t.count} value={d.n} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <h2 className="text-sm font-medium text-text-primary">{t.results}</h2>
                <Select
                  label={t.quartileMethod}
                  size="sm"
                  containerClassName="w-60"
                  value={method}
                  onChange={(v) => setMethod(v as PctMethod)}
                  options={[
                    { value: "linear", label: t.mLinear },
                    { value: "exclusive", label: t.mExclusive },
                    { value: "nearest", label: t.mNearest },
                  ]}
                />
              </div>
              <table className="w-full text-sm">
                <tbody>
                  {rows.map(([k, v]) => (
                    <tr key={k} className="border-b border-border last:border-0">
                      <th scope="row" className="py-1.5 pe-3 text-start font-normal text-text-secondary">
                        {k}
                      </th>
                      <td className="break-all py-1.5 text-end font-mono tabular-nums text-text-primary" dir="ltr">
                        {v}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
            <div className="min-w-0 space-y-4">
              <Panel>
                <h2 className="mb-2 text-sm font-medium text-text-primary">{t.distribution}</h2>
                <Histogram values={nums} label={t.distribution} />
              </Panel>
              <Panel>
                <Output c={c} label={t.sorted} value={d.sortedValues.join(", ")} rows={4} />
              </Panel>
              <Panel>
                <Output c={c} label={t.report} value={report} rows={6} filename="statistics.txt" />
              </Panel>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
