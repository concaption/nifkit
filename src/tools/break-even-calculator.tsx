"use client";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { useState } from "react";
import { money, nf, parseNum } from "./_business/num";
import { Headline, LineChart, Num, statFit } from "./_business/ui";

export default function BreakEvenCalculator({ t, c }: ToolProps) {
  const [fixed, setFixed] = useState("5000");
  const [price, setPrice] = useState("50");
  const [variable, setVariable] = useState("20");
  const [target, setTarget] = useState("");
  const [expected, setExpected] = useState("");

  const F = parseNum(fixed),
    P = parseNum(price),
    V = parseNum(variable);
  const T = parseNum(target) || 0;
  const E = parseNum(expected);
  const cm = P - V;
  const valid = [F, P, V].every(Number.isFinite) && F >= 0 && P > 0;
  const beUnits = cm > 0 ? F / cm : NaN;
  const beUnitsWhole = Math.ceil(beUnits - 1e-9);
  const cmRatio = cm / P;
  const beRevenue = beUnits * P;
  const targetUnits = cm > 0 ? (F + T) / cm : NaN;

  const maxU = Math.max(10, Math.ceil((Number.isFinite(E) && E > beUnits ? E : beUnits) * 2) || 10);
  const steps = 24;
  const xs = Array.from({ length: steps + 1 }, (_, i) => (maxU * i) / steps);

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Num label={t.fixed} value={fixed} onChange={setFixed} hint={t.fixedHint} />
        <Num label={t.price} value={price} onChange={setPrice} />
        <Num label={t.variable} value={variable} onChange={setVariable} hint={t.variableHint} />
        <Num label={t.target} value={target} onChange={setTarget} hint={t.optional} />
        <Num label={t.expected} value={expected} onChange={setExpected} hint={t.expectedHint} />
      </Controls>
      {!valid ? (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      ) : cm <= 0 ? (
        <p className="text-sm text-semantic-error">{t.never}</p>
      ) : (
        <>
          <Headline label={t.beUnits} value={nf(beUnitsWhole, 0)} sub={fmt(t.beSub, { rev: money(beRevenue), exact: nf(beUnits, 2) })} copy={String(beUnitsWhole)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.beRevenue} value={money(beRevenue)} />
            <Stat label={t.cm} value={money(cm)} />
            <Stat label={t.cmRatio} value={`${nf(cmRatio * 100, 2)}%`} />
            {T > 0 && <Stat label={t.targetUnits} value={nf(Math.ceil(targetUnits - 1e-9), 0)} hint={money(targetUnits * P)} />}
            {Number.isFinite(E) && E > 0 && <Stat label={t.profitAtExpected} value={money(E * cm - F)} />}
            {Number.isFinite(E) && E > 0 && <Stat label={t.safety} value={`${nf(((E - beUnits) / E) * 100, 1)}%`} hint={fmt(t.safetyHint, { u: nf(E - beUnits, 0) })} />}
          </Stats>
          <LineChart
            ariaLabel={t.chart}
            xLabels={xs.map((x) => nf(x, 0))}
            series={[
              { label: t.revenue, values: xs.map((x) => x * P) },
              { label: t.totalCost, values: xs.map((x) => F + x * V), dashed: true },
            ]}
            marker={{ x: (beUnits / maxU) * steps, label: t.bePoint }}
          />
          <p className="text-xs text-text-tertiary">{t.chartNote}</p>
        </>
      )}
    </div>
  );
}
