"use client";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps, ErrorText } from "./kit";
import { useState } from "react";
import { money, nf, parseNum } from "./_business/num";
import { Headline, LineChart, Num } from "./_business/ui";

export default function BreakEvenCalculator({ t, c }: ToolProps) {
  const [kind, setKind] = useState<"units" | "subs">("units");
  return (
    <div className="space-y-4">
      <Field label={t.kind}>
        <Segmented value={kind} onChange={setKind} label={t.kind} options={[{ value: "units", label: t.kindUnits }, { value: "subs", label: t.kindSubs }]} />
      </Field>
      {kind === "units" ? <Units t={t} c={c} /> : <Subscribers t={t} c={c} />}
    </div>
  );
}

/** Subscription business: customers needed so monthly gross profit covers monthly fixed costs. */
function Subscribers({ t, c }: ToolProps) {
  const [fixed, setFixed] = useState("18000");
  const [price, setPrice] = useState("49");
  const [variable, setVariable] = useState("9");
  const [now, setNow] = useState("150");
  const [adds, setAdds] = useState("20");
  const F = parseNum(fixed),
    P = parseNum(price),
    V = parseNum(variable) || 0,
    N = parseNum(now) || 0,
    A = parseNum(adds) || 0;
  const cm = P - V;
  const valid = F >= 0 && P > 0;
  const need = cm > 0 ? Math.ceil(F / cm - 1e-9) : NaN;
  const gap = need - N;
  const months = gap > 0 && A > 0 ? Math.ceil(gap / A) : gap <= 0 ? 0 : NaN;
  return (
    <>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Num label={t.subFixed} value={fixed} onChange={setFixed} hint={t.subFixedHint} />
        <Num label={t.subPrice} value={price} onChange={setPrice} hint={t.subPriceHint} />
        <Num label={t.subVariable} value={variable} onChange={setVariable} hint={t.subVariableHint} />
        <Num label={t.subNow} value={now} onChange={setNow} />
        <Num label={t.subAdds} value={adds} onChange={setAdds} hint={t.subAddsHint} />
      </Controls>
      {!valid ? (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      ) : cm <= 0 ? (
        <ErrorText variant="panel" msg={t.never} />
      ) : (
        <>
          <Headline label={t.subNeed} value={nf(need, 0)} sub={fmt(t.subNeedSub, { mrr: money(need * P), m: money(cm) })} copy={String(need)} c={c} />
          <Stats>
            <Stat label={t.subGap} value={gap > 0 ? nf(gap, 0) : t.subThere} />
            <Stat label={t.subMonths} value={Number.isFinite(months) ? nf(months, 0) : "-"} hint={t.subMonthsHint} />
            <Stat label={t.subProfit} value={money(N * cm - F)} hint={t.subProfitHint} />
            <Stat label={t.cmRatio} value={`${nf((cm / P) * 100, 1)}%`} />
          </Stats>
          <p className="text-xs text-text-tertiary">{t.subNote}</p>
        </>
      )}
    </>
  );
}

function Units({ t, c }: ToolProps) {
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
        <ErrorText variant="panel" msg={t.never} />
      ) : (
        <>
          <Headline label={t.beUnits} value={nf(beUnitsWhole, 0)} sub={fmt(t.beSub, { rev: money(beRevenue), exact: nf(beUnits, 2) })} copy={String(beUnitsWhole)} c={c} />
          <Stats>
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
