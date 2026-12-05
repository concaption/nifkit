"use client";
import { useMemo, useState } from "react";
import { Output, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { NumbersInput } from "./_data/numbers";
import { mean, nice, parseNumbers } from "./_data/stats";
import { Seg, useDeferredText } from "./_data/ui";

const MAX_ROWS = 500;

const SAMPLE = "2, 4, 4, 4, 5, 5, 7, 9";

export default function StandardDeviation({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [kind, setKind] = useState<"sample" | "population">("sample");
  const deferred = useDeferredText(text, 100_000);
  const nums = useMemo(() => parseNumbers(deferred), [deferred]);
  const n = nums.length;
  const mu = mean(nums);
  const ss = nums.reduce((s, x) => s + (x - mu) ** 2, 0);
  const varP = n ? ss / n : NaN;
  const varS = n > 1 ? ss / (n - 1) : NaN;
  const sample = kind === "sample";
  const v = sample ? varS : varP;
  const sd = Math.sqrt(v);
  const div = sample ? n - 1 : n;
  const steps = [
    fmt(t.step1, { n, sum: nice(nums.reduce((s, x) => s + x, 0)), mean: nice(mu) }),
    fmt(t.step2, { ss: nice(ss) }),
    fmt(sample ? t.step3s : t.step3p, { ss: nice(ss), d: div, v: nice(v) }),
    fmt(t.step4, { v: nice(v), sd: nice(sd) }),
  ];
  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <Seg
          label={t.kind}
          value={kind}
          onChange={setKind}
          options={[
            { value: "sample", label: t.sample },
            { value: "population", label: t.population },
          ]}
        />
        <NumbersInput t={t} c={c} value={text} onChange={setText} count={n} sample={SAMPLE} />
        {sample && n === 1 && <p className="text-sm text-semantic-warning">{t.needTwo}</p>}
      </Panel>
      {n > 0 && (
        <>
          <Stats>
            <Stat label={sample ? t.sdSample : t.sdPop} value={nice(sd, 6)} />
            <Stat label={sample ? t.varSample : t.varPop} value={nice(v, 6)} />
            <Stat label={t.mean} value={nice(mu, 6)} />
            <Stat label={t.count} value={n} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel className="min-w-0 space-y-3">
              <h2 className="text-sm font-medium text-text-primary">{t.formula}</h2>
              <p className="rounded-xl bg-surface-section px-3 py-2 font-mono text-sm text-text-primary" dir="ltr">
                {sample ? "s = √( Σ(xᵢ − x̄)² / (n − 1) )" : "σ = √( Σ(xᵢ − μ)² / N )"}
              </p>
              <ol className="list-decimal space-y-1.5 ps-5 text-sm text-text-secondary">
                {steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
              <table className="w-full text-sm">
                <tbody>
                  {[
                    [t.sdSample, sdLabel(Math.sqrt(varS))],
                    [t.sdPop, sdLabel(Math.sqrt(varP))],
                    [t.varSample, sdLabel(varS)],
                    [t.varPop, sdLabel(varP)],
                    [t.sumSquares, sdLabel(ss)],
                  ].map(([k, val]) => (
                    <tr key={k} className="border-b border-border last:border-0">
                      <th scope="row" className="py-1.5 pe-3 text-start font-normal text-text-secondary">
                        {k}
                      </th>
                      <td className="py-1.5 text-end font-mono tabular-nums text-text-primary" dir="ltr">
                        {val}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
            <Panel className="min-w-0 space-y-2">
              <h2 className="text-sm font-medium text-text-primary">{t.table}</h2>
              <div className="max-h-[28rem] overflow-auto rounded-xl border border-border">
                <table className="w-full text-sm" dir="ltr">
                  <thead className="sticky top-0 bg-surface-section">
                    <tr>
                      <th className="px-3 py-2 text-end font-medium">#</th>
                      <th className="px-3 py-2 text-end font-medium">x</th>
                      <th className="px-3 py-2 text-end font-medium">x − x̄</th>
                      <th className="px-3 py-2 text-end font-medium">(x − x̄)²</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono tabular-nums">
                    {nums.slice(0, MAX_ROWS).map((x, i) => (
                      <tr key={i} className="border-t border-border">
                        <td className="px-3 py-1 text-end text-text-muted">{i + 1}</td>
                        <td className="px-3 py-1 text-end">{nice(x)}</td>
                        <td className="px-3 py-1 text-end">{nice(x - mu)}</td>
                        <td className="px-3 py-1 text-end">{nice((x - mu) ** 2)}</td>
                      </tr>
                    ))}
                    <tr className="border-t border-border font-semibold">
                      <td className="px-3 py-1.5 text-end">Σ</td>
                      <td className="px-3 py-1.5 text-end">{nice(nums.reduce((s, x) => s + x, 0))}</td>
                      <td className="px-3 py-1.5 text-end">0</td>
                      <td className="px-3 py-1.5 text-end">{nice(ss)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {n > MAX_ROWS && <p className="text-xs text-text-tertiary">{fmt(t.rowsShown, { shown: MAX_ROWS, total: n })}</p>}
            </Panel>
          </div>
          <Panel>
            <Output c={c} label={t.steps} value={steps.map((s, i) => `${i + 1}. ${s}`).join("\n")} rows={4} />
          </Panel>
        </>
      )}
    </div>
  );
}

function sdLabel(x: number) {
  return nice(x, 8);
}
