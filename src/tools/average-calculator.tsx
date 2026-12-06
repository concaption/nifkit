"use client";
import { useState } from "react";
import { Field, Output, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, plain } from "./_utilities/num";
import { describe, numbersIn } from "./_utilities/stats";
import { Headline } from "./_utilities/ui";
import { Steps, stepsText, type StepLine } from "./_tk-math/ui";

/** Worked steps for mean, median, mode and range (lists up to 60 values are written out in full). */
function workSteps(t: Record<string, string>, sorted: number[], sum: number, mean: number, median: number, modes: number[]): StepLine[] {
  const n = sorted.length;
  const list = (xs: number[], sep = ", ") => (xs.length > 60 ? `${xs.slice(0, 60).map((x) => plain(x)).join(sep)}${sep}...` : xs.map((x) => plain(x)).join(sep));
  const out: StepLine[] = [];
  out.push({ title: t.stepMean, math: `(${list(sorted, " + ")}) / ${n} = ${plain(sum)} / ${n} = ${plain(mean)}` });
  out.push({ title: t.stepSort, math: list(sorted) });
  if (n % 2) out.push({ title: fmt(t.stepMedianOdd, { pos: (n + 1) / 2 }), math: `${t.median} = ${plain(median)}` });
  else out.push({ title: fmt(t.stepMedianEven, { a: n / 2, b: n / 2 + 1 }), math: `(${plain(sorted[n / 2 - 1])} + ${plain(sorted[n / 2])}) / 2 = ${plain(median)}` });
  const counts = new Map<number, number>();
  for (const x of sorted) counts.set(x, (counts.get(x) ?? 0) + 1);
  const top = Math.max(...counts.values());
  out.push({ title: modes.length ? fmt(t.stepMode, { n: top }) : t.stepNoMode, math: modes.length ? modes.slice(0, 10).map((x) => `${plain(x)} (×${top})`).join(", ") : undefined });
  out.push({ title: t.stepRange, math: `${plain(sorted[n - 1])} - ${plain(sorted[0])} = ${plain(sorted[n - 1] - sorted[0])}` });
  return out;
}

export default function AverageCalculator({ t, c }: ToolProps) {
  const [s, setS] = useState("12, 15, 18, 22, 22, 30");
  const { nums, bad } = numbersIn(s);
  const d = describe(nums);
  return (
    <div className="space-y-4">
      <Panel>
        <Field label={t.numbers} htmlFor="avg-in" hint={bad.length ? fmt(t.ignored, { list: bad.slice(0, 5).join(", ") + (bad.length > 5 ? " ..." : "") }) : t.numbersHint}>
          <textarea id="avg-in" className="code-field min-h-32" dir="ltr" value={s} onChange={(e) => setS(e.target.value)} placeholder="1, 2, 3" />
        </Field>
      </Panel>
      {d ? (
        <>
          <Headline label={t.mean} value={nf(d.mean, 10)} sub={fmt(t.meanSub, { sum: nf(d.sum, 10), n: d.n })} copy={plain(d.mean)} c={c} />
          <Stats>
            <Stat label={t.count} value={d.n.toLocaleString()} />
            <Stat label={t.sum} value={nf(d.sum, 10)} />
            <Stat label={t.median} value={nf(d.median, 10)} />
            <Stat label={t.mode} value={d.modes.length ? d.modes.slice(0, 4).map((x) => nf(x)).join(", ") + (d.modes.length > 4 ? " ..." : "") : t.noMode} />
            <Stat label={t.min} value={nf(d.min, 10)} />
            <Stat label={t.max} value={nf(d.max, 10)} />
            <Stat label={t.range} value={nf(d.range, 10)} />
            <Stat label={t.sampleSd} value={nf(d.sampleSd, 6)} hint={t.sampleSdHint} />
            <Stat label={t.popSd} value={nf(d.popSd, 6)} />
            <Stat label={t.variance} value={nf(d.sampleVar, 6)} hint={t.sampleSdHint} />
            <Stat label={t.geo} value={nf(d.geo, 6)} hint={Number.isFinite(d.geo) ? undefined : t.positiveOnly} />
            <Stat label={t.harmonic} value={nf(d.harm, 6)} hint={Number.isFinite(d.harm) ? undefined : t.positiveOnly} />
            <Stat label={t.q1} value={nf(d.q1, 6)} />
            <Stat label={t.q3} value={nf(d.q3, 6)} />
          </Stats>
          {(() => {
            const st = workSteps(t, d.sorted, d.sum, d.mean, d.median, d.modes);
            return <Steps title={t.steps} steps={st} copy={stepsText(st.map((x) => ({ title: String(x.title), math: x.math })))} c={c} />;
          })()}
          <Output label={t.sorted} value={d.sorted.map((x) => plain(x)).join(", ")} c={c} rows={3} />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
