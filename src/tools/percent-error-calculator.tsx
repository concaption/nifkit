"use client";
import { useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps, ErrorText } from "./kit";
import { Headline, Num } from "./_utilities/ui";
import { parseNum, sig } from "./_utilities/num";

type Mode = "single" | "trials";

export default function PercentErrorCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("single");
  const [measured, setMeasured] = useState("9.67");
  const [trials, setTrials] = useState("9.72, 9.81, 9.69, 9.77, 9.85");
  const [accepted, setAccepted] = useState("9.81");
  const A = parseNum(accepted);
  const list = trials
    .split(/[\s,;]+/)
    .map(parseNum)
    .filter(Number.isFinite);
  const mean = list.length ? list.reduce((a, b) => a + b, 0) / list.length : NaN;
  const M = mode === "single" ? parseNum(measured) : mean;
  const ok = Number.isFinite(M) && Number.isFinite(A) && A !== 0;
  const abs = Math.abs(M - A);
  const signed = ((M - A) / Math.abs(A)) * 100;
  const pct = Math.abs(signed);
  const sd = list.length > 1 ? Math.sqrt(list.reduce((s, x) => s + (x - mean) ** 2, 0) / (list.length - 1)) : NaN;

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.mode}>
          <Segmented size="field"
            value={mode}
            onChange={setMode}
            label={t.mode}
            options={[
              { value: "single", label: t.single },
              { value: "trials", label: t.trials },
            ]}
          />
        </Field>
        {mode === "single" && <Num label={t.measured} value={measured} onChange={setMeasured} hint={t.measuredHint} className="w-[calc(50%-0.5rem)] sm:w-40" />}
        <Num label={t.accepted} value={accepted} onChange={setAccepted} hint={t.acceptedHint} className="w-[calc(50%-0.5rem)] sm:w-40" />
      </Controls>
      {mode === "trials" && (
        <div className="panel">
          <label className="label" htmlFor="pe-trials">
            {t.values}
          </label>
          <textarea id="pe-trials" className="code-field min-h-24" dir="ltr" value={trials} onChange={(e) => setTrials(e.target.value)} spellCheck={false} />
          <p className="mt-1 text-xs text-text-tertiary">{fmt(t.valuesHint, { n: list.length })}</p>
        </div>
      )}
      {!ok ? (
        <ErrorText variant="panel" msg={A === 0 ? t.zero : t.invalid} />
      ) : (
        <>
          <Headline label={t.percentError} value={`${sig(pct, 6)}%`} sub={signed > 0 ? t.over : signed < 0 ? t.under : t.exact} copy={`${sig(pct, 6)}%`} c={c} />
          <Stats>
            <Stat label={t.absError} value={sig(abs, 8)} hint="|measured - accepted|" />
            <Stat label={t.relError} value={sig(abs / Math.abs(A), 6)} hint={t.relHint} />
            <Stat label={t.signed} value={`${signed > 0 ? "+" : ""}${sig(signed, 6)}%`} />
            <Stat label={t.accuracy} value={`${sig(Math.max(0, 100 - pct), 6)}%`} />
            {mode === "trials" && <Stat label={t.mean} value={sig(mean, 8)} hint={fmt(t.nValues, { n: list.length })} />}
            {mode === "trials" && Number.isFinite(sd) && <Stat label={t.sd} value={sig(sd, 6)} hint={fmt(t.cv, { x: sig((sd / Math.abs(mean)) * 100, 4) })} />}
          </Stats>
          <div className="panel space-y-1 text-sm text-text-secondary">
            <p className="font-medium text-text-primary">{t.working}</p>
            <p dir="ltr" className="font-mono text-[13px]">
              % error = |measured - accepted| / |accepted| x 100
            </p>
            <p dir="ltr" className="font-mono text-[13px]">
              = |{sig(M, 10)} - {sig(A, 10)}| / |{sig(A, 10)}| x 100 = {sig(pct, 6)}%
            </p>
          </div>
        </>
      )}
    </div>
  );
}
