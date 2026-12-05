"use client";
import { MonthPicker } from "@/components/ui/DatePicker";
import { useMemo, useState } from "react";
import { Check, Controls, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, nf, parseNum, plain, toCsv } from "./_finance/num";
import { Chips, DataTable, Headline, Num, SplitBar, StackedBars, statFit } from "./_finance/ui";

type Row = { n: number; interest: number; principal: number; balance: number };

function amortize(loan: number, r: number, n: number, pay: number, extra: number) {
  const rows: Row[] = [];
  let bal = loan;
  for (let i = 1; i <= n && bal > 0.005; i++) {
    const interest = bal * r;
    const principal = Math.min(bal, pay - interest + extra);
    bal -= principal;
    rows.push({ n: i, interest, principal, balance: Math.max(0, bal) });
  }
  return rows;
}

export default function AutoLoanCalculator({ t, c }: ToolProps) {
  const [price, setPrice] = useState("35000");
  const [down, setDown] = useState("5000");
  const [trade, setTrade] = useState("");
  const [owed, setOwed] = useState("");
  const [rebate, setRebate] = useState("");
  const [tax, setTax] = useState("7");
  const [fees, setFees] = useState("800");
  const [rate, setRate] = useState("6.9");
  const [term, setTerm] = useState("60");
  const [extra, setExtra] = useState("");
  const [taxTrade, setTaxTrade] = useState(true);
  const [finance, setFinance] = useState(true);
  const [view, setView] = useState<"year" | "month">("year");
  const [start, setStart] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });

  const r = useMemo(() => {
    const P = parseNum(price),
      D = parseNum(down) || 0,
      T = parseNum(trade) || 0,
      O = parseNum(owed) || 0,
      Rb = parseNum(rebate) || 0,
      tx = (parseNum(tax) || 0) / 100,
      F = parseNum(fees) || 0,
      R = parseNum(rate) / 100 / 12,
      N = Math.round(parseNum(term));
    if (!(P > 0) || !Number.isFinite(R) || R < 0 || !(N > 0) || N > 120) return null;
    const taxable = Math.max(0, P - (taxTrade ? T : 0));
    const salesTax = taxable * tx;
    const upfront = D + (finance ? 0 : salesTax + F);
    const loan = P - Rb - T + O + (finance ? salesTax + F : 0) - D;
    if (!(loan > 0)) return { none: true as const, salesTax, upfront };
    const pay = R === 0 ? loan / N : (loan * R) / (1 - Math.pow(1 + R, -N));
    const ex = parseNum(extra) || 0;
    const rows = amortize(loan, R, N, pay, ex);
    const base = ex > 0 ? amortize(loan, R, N, pay, 0) : rows;
    const interest = rows.reduce((a, x) => a + x.interest, 0);
    const baseInt = base.reduce((a, x) => a + x.interest, 0);
    return { none: false as const, loan, pay, rows, interest, salesTax, upfront, total: loan + interest + upfront, saved: baseInt - interest, monthsSaved: base.length - rows.length, ex };
  }, [price, down, trade, owed, rebate, tax, fees, rate, term, extra, taxTrade, finance]);

  const [sy, sm] = start.split("-").map(Number);
  const label = (n: number) => (sy ? new Date(sy, sm - 1 + n - 1, 1).toLocaleDateString(undefined, { year: "numeric", month: "short" }) : String(n));
  const years = r && !r.none ? Array.from({ length: Math.ceil(r.rows.length / 12) }, (_, y) => {
    const part = r.rows.slice(y * 12, y * 12 + 12);
    return { y: y + 1, interest: part.reduce((a, x) => a + x.interest, 0), principal: part.reduce((a, x) => a + x.principal, 0), balance: part[part.length - 1].balance };
  }) : [];

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 items-start gap-4 lg:grid-cols-4">
        <Num label={t.price} value={price} onChange={setPrice} className="col-span-2 sm:col-span-1" />
        <Num label={t.down} value={down} onChange={setDown} />
        <Num label={t.trade} value={trade} onChange={setTrade} />
        <Num label={t.owed} value={owed} onChange={setOwed} hint={t.owedHint} />
        <Num label={t.rebate} value={rebate} onChange={setRebate} />
        <Num label={t.tax} value={tax} onChange={setTax} suffix="%" />
        <Num label={t.fees} value={fees} onChange={setFees} hint={t.feesHint} />
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />
        <div className="col-span-2 space-y-2">
          <Num label={t.term} value={term} onChange={setTerm} suffix={t.months} />
          <Chips items={[36, 48, 60, 72, 84].map((m) => ({ label: `${m}`, value: String(m) }))} onPick={setTerm} label={t.months} />
        </div>
        <Num label={t.extra} value={extra} onChange={setExtra} hint={t.extraHint} />
        <Field label={t.start}>
          <MonthPicker value={start} onChange={setStart} aria-label={t.start} />
        </Field>
        <div className="col-span-2 flex flex-wrap gap-x-6 lg:col-span-4">
          <Check label={t.taxTrade} v={taxTrade} set={setTaxTrade} />
          <Check label={t.financeFees} v={finance} set={setFinance} />
        </div>
      </Controls>
      {r && r.none ? (
        <p className="text-sm text-text-secondary">{t.noLoan}</p>
      ) : r ? (
        <>
          <Headline label={t.monthly} value={money(r.pay + r.ex)} sub={fmt(t.monthlySub, { n: r.rows.length, d: label(r.rows.length) })} copy={plain(r.pay + r.ex)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.loanAmount} value={money(r.loan)} />
            <Stat label={t.totalInterest} value={money(r.interest)} />
            <Stat label={t.salesTax} value={money(r.salesTax)} />
            <Stat label={t.upfront} value={money(r.upfront)} hint={t.upfrontHint} />
            <Stat label={t.totalCost} value={money(r.total)} hint={t.totalCostHint} />
            {r.saved > 0.5 && <Stat label={t.saved} value={money(r.saved)} hint={fmt(t.monthsSaved, { n: r.monthsSaved })} />}
          </Stats>
          <Panel className="space-y-1.5 text-sm">
            {[
              [t.price, parseNum(price)],
              [t.rebate, -(parseNum(rebate) || 0)],
              [t.trade, -(parseNum(trade) || 0)],
              [t.owed, parseNum(owed) || 0],
              [t.salesTax, finance ? r.salesTax : 0],
              [t.fees, finance ? parseNum(fees) || 0 : 0],
              [t.down, -(parseNum(down) || 0)],
            ]
              .filter(([, v]) => (v as number) !== 0)
              .map(([k, v]) => (
                <div key={k as string} className="flex justify-between gap-3 text-text-secondary">
                  <span>{k}</span>
                  <span className="tabular-nums text-text-primary" dir="ltr">
                    {(v as number) < 0 ? `− ${money(-(v as number))}` : money(v as number)}
                  </span>
                </div>
              ))}
            <div className="flex justify-between gap-3 border-t border-border pt-1.5 font-medium text-text-primary">
              <span>{t.loanAmount}</span>
              <span className="tabular-nums" dir="ltr">{money(r.loan)}</span>
            </div>
          </Panel>
          <SplitBar a={r.loan} b={r.interest} aLabel={t.principal} bLabel={t.interest} />
          <StackedBars data={years.map((x) => ({ x: String(x.y), a: x.principal, b: x.interest }))} aLabel={t.principal} bLabel={t.interest} xLabel={t.year} />
          <DataTable
            c={c}
            title={
              <div className="flex flex-wrap items-center gap-3">
                <span>{t.schedule}</span>
                <Segmented value={view} onChange={setView} label={t.schedule} options={[{ value: "year", label: t.yearly }, { value: "month", label: t.monthlyView }]} />
              </div>
            }
            head={[view === "year" ? t.year : t.month, t.principal, t.interest, t.balance]}
            rows={view === "year" ? years.map((x) => [x.y, money(x.principal), money(x.interest), money(x.balance)]) : r.rows.map((x) => [label(x.n), money(x.principal), money(x.interest), money(x.balance)])}
            csv={toCsv([[t.month, t.principal, t.interest, t.balance], ...r.rows.map((x) => [label(x.n), x.principal.toFixed(2), x.interest.toFixed(2), x.balance.toFixed(2)])])}
            filename="auto-loan-schedule.csv"
          />
          <p className="text-sm text-text-tertiary">{fmt(t.formula, { r: nf(parseNum(rate), 3) })}</p>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
