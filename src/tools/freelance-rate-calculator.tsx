"use client";
import { useState } from "react";
import { Controls, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, nf, parseNum, plain } from "./_business/num";
import { Headline, Num } from "./_business/ui";
import { useUrlFields } from "./_tk-finance/ui";

export default function FreelanceRateCalculator({ t, c }: ToolProps) {
  const [income, setIncome] = useState("60000");
  const [expenses, setExpenses] = useState("8000");
  const [tax, setTax] = useState("25");
  const [buffer, setBuffer] = useState("10");
  const [weeksOff, setWeeksOff] = useState("6");
  const [days, setDays] = useState("5");
  const [hours, setHours] = useState("8");
  const [billable, setBillable] = useState("65");
  // Shareable link: the inputs live in the query string.
  useUrlFields({ inc: [income, setIncome], exp: [expenses, setExpenses], tax: [tax, setTax], buf: [buffer, setBuffer], off: [weeksOff, setWeeksOff], d: [days, setDays], h: [hours, setHours], bill: [billable, setBillable] });

  const Inc = parseNum(income),
    Exp = parseNum(expenses) || 0,
    Tx = (parseNum(tax) || 0) / 100,
    Bf = (parseNum(buffer) || 0) / 100,
    Wo = parseNum(weeksOff) || 0,
    D = parseNum(days),
    H = parseNum(hours),
    Bl = parseNum(billable) / 100;
  const valid = Inc >= 0 && Tx < 1 && Wo >= 0 && Wo < 52 && D > 0 && D <= 7 && H > 0 && H <= 24 && Bl > 0 && Bl <= 1;
  const preTax = Inc / (1 - Tx);
  const revenue = (preTax + Exp) * (1 + Bf);
  const workHours = (52 - Wo) * D * H;
  const billHours = workHours * Bl;
  const hourly = revenue / billHours;

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Num label={t.income} value={income} onChange={setIncome} hint={t.incomeHint} />
        <Num label={t.expenses} value={expenses} onChange={setExpenses} hint={t.expensesHint} />
        <Num label={t.tax} value={tax} onChange={setTax} suffix="%" />
        <Num label={t.buffer} value={buffer} onChange={setBuffer} suffix="%" hint={t.bufferHint} />
        <Num label={t.weeksOff} value={weeksOff} onChange={setWeeksOff} hint={t.weeksOffHint} />
        <Num label={t.days} value={days} onChange={setDays} />
        <Num label={t.hours} value={hours} onChange={setHours} />
        <Num label={t.billable} value={billable} onChange={setBillable} suffix="%" hint={t.billableHint} />
      </Controls>
      {valid && Number.isFinite(hourly) ? (
        <>
          <Headline label={t.hourly} value={money(hourly)} sub={fmt(t.hourlySub, { h: nf(billHours, 0) })} copy={plain(hourly)} c={c} />
          <Stats>
            <Stat label={t.dayRate} value={money(hourly * H)} hint={fmt(t.dayHint, { h: nf(H, 1) })} />
            <Stat label={t.weekly} value={money(revenue / (52 - Wo))} />
            <Stat label={t.monthly} value={money(revenue / 12)} />
            <Stat label={t.revenue} value={money(revenue)} />
          </Stats>
          <Panel className="space-y-1.5 text-sm">
            {[
              [t.income, Inc],
              [t.taxes, preTax - Inc],
              [t.expenses, Exp],
              [t.bufferAmt, revenue - preTax - Exp],
              [t.revenue, revenue],
            ].map(([k, v], i, a) => (
              <div key={k as string} className={i === a.length - 1 ? "flex justify-between gap-3 border-t border-border pt-1.5 font-semibold text-text-primary" : "flex justify-between gap-3 text-text-secondary"}>
                <span>{k}</span>
                <span className="tabular-nums" dir="ltr">
                  {money(v as number)}
                </span>
              </div>
            ))}
          </Panel>
          <p className="text-xs text-text-tertiary">{fmt(t.note, { w: nf(52 - Wo, 1), all: nf(workHours, 0) })}</p>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
