"use client";
import { useMemo, useState } from "react";
import { DataTable, KeyValue, Output, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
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
              <p className="subpanel px-3 py-2 font-mono text-sm text-text-primary" dir="ltr">
                {sample ? "s = √( Σ(xᵢ − x̄)² / (n − 1) )" : "σ = √( Σ(xᵢ − μ)² / N )"}
              </p>
              <ol className="list-decimal space-y-1.5 ps-5 text-sm text-text-secondary">
                {steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
              <KeyValue
                mono
                items={[
                  [t.sdSample, sdLabel(Math.sqrt(varS))],
                  [t.sdPop, sdLabel(Math.sqrt(varP))],
                  [t.varSample, sdLabel(varS)],
                  [t.varPop, sdLabel(varP)],
                  [t.sumSquares, sdLabel(ss)],
                ]}
              />
            </Panel>
            <Panel className="min-w-0 space-y-2">
              <h2 className="text-sm font-medium text-text-primary">{t.table}</h2>
              <DataTable
                framed={false}
                dense
                maxHeight="28rem"
                className="overflow-hidden rounded-xl border border-border"
                rows={[...nums.slice(0, MAX_ROWS).map((x, i) => ({ k: String(i + 1), x, d: x - mu, total: false })), { k: "Σ", x: nums.reduce((s, x) => s + x, 0), d: 0, total: true }]}
                rowClassName={(r) => (r.total ? "font-semibold" : undefined)}
                columns={[
                  { key: "k", header: "#", numeric: true, render: (r) => <span className={r.total ? undefined : "text-text-muted"}>{r.k}</span> },
                  { key: "x", header: "x", numeric: true, mono: true, render: (r) => nice(r.x) },
                  { key: "d", header: "x − x̄", numeric: true, mono: true, render: (r) => (r.total ? "0" : nice(r.d)) },
                  { key: "d2", header: "(x − x̄)²", numeric: true, mono: true, render: (r) => (r.total ? nice(ss) : nice(r.d ** 2)) },
                ]}
              />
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
