"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, LineChart, Num, statFit } from "./_finance/ui";
import { monthsToTarget } from "./_finance-2/calc";
import { CurrencySelect, Note, RowsEditor, currencySymbol, newRow, useCurrency, type Row } from "./_finance-2/money";

export default function EmergencyFundCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [rows, setRows] = useState<Row[]>(() => [
    newRow(t.exHousing, "1400"),
    newRow(t.exFood, "500"),
    newRow(t.exUtilities, "200"),
    newRow(t.exTransport, "250"),
    newRow(t.exInsurance, "180"),
    newRow(t.exDebt, "150"),
  ]);
  const [months, setMonths] = useState("6");
  const [custom, setCustom] = useState("6");
  const [saved, setSaved] = useState("3000");
  const [monthly, setMonthly] = useState("400");
  const [rate, setRate] = useState("4");

  const r = useMemo(() => {
    const essentials = rows.reduce((s, x) => s + (parseNum(x.amount) || 0), 0);
    const n = months === "custom" ? parseNum(custom) : Number(months);
    if (!(essentials > 0) || !(n > 0)) return null;
    const target = essentials * n;
    const have = Math.max(0, parseNum(saved) || 0);
    const add = Math.max(0, parseNum(monthly) || 0);
    const apr = (parseNum(rate) || 0) / 100;
    const m = monthsToTarget(have, add, target, apr);
    const path: number[] = [have];
    let b = have;
    const horizon = Number.isFinite(m) ? Math.max(1, m) : 0;
    for (let i = 1; i <= horizon; i++) {
      b = b * (1 + apr / 12) + add;
      path.push(b);
    }
    return { essentials, n, target, have, gap: Math.max(0, target - have), m, path, covered: have / essentials, add };
  }, [rows, months, custom, saved, monthly, rate]);

  const sym = currencySymbol(cur.code);
  const when = (m: number) => {
    const d = new Date();
    d.setMonth(d.getMonth() + m);
    return d.toLocaleDateString(undefined, { year: "numeric", month: "long" });
  };

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        <Num label={t.saved} value={saved} onChange={setSaved} prefix={sym} />
        <Num label={t.monthly} value={monthly} onChange={setMonthly} prefix={sym} hint={t.perMonth} />
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" hint={t.rateHint} />
        <Field label={t.months} className="col-span-2">
          <Segmented
            value={months}
            onChange={setMonths}
            label={t.months}
            options={[
              { value: "3", label: "3" },
              { value: "6", label: "6" },
              { value: "9", label: "9" },
              { value: "12", label: "12" },
              { value: "custom", label: t.custom },
            ]}
          />
        </Field>
        {months === "custom" && <Num label={t.customMonths} value={custom} onChange={setCustom} />}
      </Controls>
      <RowsEditor title={t.essentials} rows={rows} setRows={setRows} nameLabel={t.expense} amountLabel={t.amountMonth} addLabel={t.add} removeLabel={c.remove} prefix={sym} />
      {r ? (
        <>
          <Headline label={fmt(t.target, { n: r.n })} value={cur.m(r.target)} sub={fmt(t.targetSub, { e: cur.m(r.essentials) })} copy={plain(r.target)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.gap} value={cur.m(r.gap)} hint={r.gap === 0 ? t.done : undefined} />
            <Stat label={t.covered} value={fmt(t.monthsVal, { n: r.covered.toFixed(1) })} hint={t.coveredHint} />
            <Stat label={t.timeTo} value={r.m === 0 ? t.done : Number.isFinite(r.m) ? fmt(t.monthsVal, { n: r.m }) : t.never} hint={Number.isFinite(r.m) && r.m > 0 ? when(r.m) : undefined} />
            <Stat label={t.progress} value={`${Math.min(100, (r.have / r.target) * 100).toFixed(0)}%`} />
          </Stats>
          <div className="panel space-y-2">
            <div className="flex h-3 overflow-hidden rounded-full bg-surface-section" dir="ltr" role="progressbar" aria-label={t.progress} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(100, (r.have / r.target) * 100))}>
              <div className="bg-brand-primary" style={{ width: `${Math.min(100, (r.have / r.target) * 100)}%` }} />
            </div>
          </div>
          {r.path.length > 2 && (
            <>
              <LineChart
                ariaLabel={t.chart}
                xLabels={r.path.map((_, i) => String(i))}
                series={[
                  { label: t.balance, values: r.path },
                  { label: t.targetLine, values: r.path.map(() => r.target), dashed: true },
                ]}
              />
              <DataTable
                c={c}
                title={t.table}
                head={[t.monthCol, t.balance]}
                rows={r.path.slice(1).map((v, i) => [i + 1, cur.m(v)])}
                csv={toCsv([[t.monthCol, t.balance], ...r.path.slice(1).map((v, i) => [i + 1, v.toFixed(2)])])}
                filename="emergency-fund-plan.csv"
              />
            </>
          )}
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
