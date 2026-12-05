"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, DownloadButton, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, statFit } from "./_finance/ui";
import { CurrencySelect, Note, RowsEditor, currencySymbol, newRow, useCurrency, type Row } from "./_finance-2/money";

const CATS = ["needs", "wants", "savings"] as const;
const TARGET: Record<(typeof CATS)[number], number> = { needs: 50, wants: 30, savings: 20 };

export default function BudgetCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [income, setIncome] = useState<Row[]>(() => [newRow(t.exSalary, "4200"), newRow(t.exSide, "400")]);
  const [spend, setSpend] = useState<Row[]>(() => [
    newRow(t.exRent, "1500", "needs"),
    newRow(t.exGroceries, "450", "needs"),
    newRow(t.exUtilities, "220", "needs"),
    newRow(t.exTransport, "300", "needs"),
    newRow(t.exInsurance, "150", "needs"),
    newRow(t.exDining, "300", "wants"),
    newRow(t.exSubs, "60", "wants"),
    newRow(t.exFun, "250", "wants"),
    newRow(t.exSavings, "500", "savings"),
    newRow(t.exDebt, "200", "savings"),
  ]);

  const r = useMemo(() => {
    const sum = (rs: Row[]) => rs.reduce((s, x) => s + (parseNum(x.amount) || 0), 0);
    const I = sum(income),
      E = sum(spend);
    const by = CATS.map((k) => {
      const v = sum(spend.filter((x) => (x.group ?? "needs") === k));
      return { k, v, pct: I > 0 ? (v / I) * 100 : 0, target: (I * TARGET[k]) / 100 };
    });
    return { I, E, left: I - E, by };
  }, [income, spend]);

  const sym = currencySymbol(cur.code);
  const cat = (row: Row, update: (p: Partial<Row>) => void) => (
    <Select size="sm" aria-label={t.category} options={CATS.map((k) => ({ value: k, label: t[k] }))} value={row.group ?? "needs"} onChange={(v) => update({ group: v })} />
  );
  const csv = toCsv([
    [t.kind, t.category, t.item, t.amount],
    ...income.map((x) => [t.income, "", x.name, parseNum(x.amount) || 0]),
    ...spend.map((x) => [t.spending, t[x.group ?? "needs"], x.name, parseNum(x.amount) || 0]),
    [t.left, "", "", r.left.toFixed(2)],
  ]);

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full max-w-xs">
          <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        </div>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
        <RowsEditor title={t.incomeTitle} rows={income} setRows={setIncome} nameLabel={t.item} amountLabel={t.amount} addLabel={t.addIncome} removeLabel={c.remove} prefix={sym} />
        <RowsEditor title={t.spendTitle} rows={spend} setRows={setSpend} nameLabel={t.item} amountLabel={t.amount} addLabel={t.addExpense} removeLabel={c.remove} prefix={sym} extra={cat} />
      </div>
      <Headline label={r.left >= 0 ? t.surplus : t.deficit} value={cur.m(Math.abs(r.left))} sub={fmt(t.leftSub, { i: cur.m(r.I), e: cur.m(r.E) })} copy={plain(r.left)} c={c} />
      <Stats className={statFit}>
        {r.by.map((x) => (
          <Stat key={x.k} label={t[x.k]} value={cur.m(x.v)} hint={fmt(t.ofIncome, { p: nf(x.pct, 1), t: TARGET[x.k] })} />
        ))}
        <Stat label={t.yearly} value={cur.m(r.left * 12)} hint={t.yearlyHint} />
      </Stats>
      {r.I > 0 && (
        <div className="panel space-y-3">
          <div className="text-sm font-medium text-text-primary">{t.compare}</div>
          {r.by.map((x) => (
            <div key={x.k} className="space-y-1">
              <div className="flex justify-between gap-2 text-xs text-text-secondary">
                <span>{t[x.k]}</span>
                <span dir="ltr" className="tabular-nums">
                  {nf(x.pct, 1)}% / {TARGET[x.k]}%
                </span>
              </div>
              <div className="relative h-3 overflow-hidden rounded-full bg-surface-section" dir="ltr">
                <div className={x.k === "savings" ? (x.pct >= TARGET[x.k] ? "h-full bg-semantic-success" : "h-full bg-semantic-warning") : x.pct > TARGET[x.k] ? "h-full bg-semantic-warning" : "h-full bg-brand-primary"} style={{ width: `${Math.min(100, x.pct)}%` }} />
                <div className="absolute inset-y-0 w-0.5 bg-text-primary" style={{ left: `${TARGET[x.k]}%` }} aria-hidden="true" />
              </div>
            </div>
          ))}
        </div>
      )}
      <DataTable
        c={c}
        title={t.table}
        head={[t.category, t.actual, t.target, t.diff]}
        rows={r.by.map((x) => [t[x.k], cur.m(x.v), cur.m(x.target), cur.m(x.v - x.target)])}
      />
      <div className="flex justify-end">
        <DownloadButton data={csv} filename="budget.csv" type="text/csv;charset=utf-8" c={c} label="CSV" />
      </div>
      <Note>{t.note}</Note>
    </div>
  );
}
