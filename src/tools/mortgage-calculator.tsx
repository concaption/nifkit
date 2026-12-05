"use client";
import { MonthPicker } from "@/components/ui/DatePicker";
import { useMemo, useState } from "react";
import { Controls, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, nf, parseNum, plain, toCsv } from "./_business/num";
import { DataTable, Headline, Num, SplitBar, StackedBars, statFit } from "./_business/ui";

type Row = { n: number; interest: number; principal: number; balance: number; pmi: number };

function schedule(loan: number, r: number, months: number, pay: number, extra: number, pmiMonthly: number, pmiUntil: number) {
  const rows: Row[] = [];
  let bal = loan;
  for (let n = 1; n <= months && bal > 0.005; n++) {
    const interest = bal * r;
    const principal = Math.min(bal, pay - interest + extra);
    const pmi = bal > pmiUntil ? pmiMonthly : 0;
    bal -= principal;
    rows.push({ n, interest, principal, balance: Math.max(0, bal), pmi });
  }
  return rows;
}

export default function MortgageCalculator({ t, c }: ToolProps) {
  const [price, setPrice] = useState("400000");
  const [down, setDown] = useState("20");
  const [downUnit, setDownUnit] = useState<"pct" | "amt">("pct");
  const [rate, setRate] = useState("6.5");
  const [years, setYears] = useState("30");
  const [start, setStart] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [ptax, setPtax] = useState("4800");
  const [ins, setIns] = useState("1500");
  const [hoa, setHoa] = useState("");
  const [pmi, setPmi] = useState("0.5");
  const [extra, setExtra] = useState("");
  const [view, setView] = useState<"year" | "month">("year");

  const r = useMemo(() => {
    const P = parseNum(price),
      D = downUnit === "pct" ? (P * parseNum(down)) / 100 : parseNum(down),
      R = parseNum(rate) / 100 / 12,
      N = Math.round(parseNum(years) * 12);
    const loan = P - D;
    if (!Number.isFinite(loan) || loan <= 0 || !Number.isFinite(R) || R < 0 || !(N > 0) || N > 600) return null;
    const pay = R === 0 ? loan / N : (loan * R) / (1 - Math.pow(1 + R, -N));
    const ltv = loan / P;
    const pmiMonthly = ltv > 0.8 ? (loan * (parseNum(pmi) || 0)) / 100 / 12 : 0;
    const ex = parseNum(extra) || 0;
    const rows = schedule(loan, R, N, pay, ex, pmiMonthly, P * 0.8);
    const base = ex > 0 ? schedule(loan, R, N, pay, 0, 0, 0) : rows;
    const sum = (rs: Row[], k: "interest" | "pmi") => rs.reduce((a, x) => a + x[k], 0);
    const monthlyTax = (parseNum(ptax) || 0) / 12,
      monthlyIns = (parseNum(ins) || 0) / 12,
      monthlyHoa = parseNum(hoa) || 0;
    return { P, D, loan, ltv, pay, pmiMonthly, rows, interest: sum(rows, "interest"), saved: sum(base, "interest") - sum(rows, "interest"), monthsSaved: base.length - rows.length, pmiTotal: sum(rows, "pmi"), monthlyTax, monthlyIns, monthlyHoa, total: pay + ex + pmiMonthly + monthlyTax + monthlyIns + monthlyHoa };
  }, [price, down, downUnit, rate, years, pmi, extra, ptax, ins, hoa]);

  const [sy, sm] = start.split("-").map(Number);
  const label = (n: number) => {
    if (!sy) return String(n);
    const d = new Date(sy, sm - 1 + n - 1, 1);
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short" });
  };
  const years_ = r
    ? Array.from({ length: Math.ceil(r.rows.length / 12) }, (_, y) => {
        const part = r.rows.slice(y * 12, y * 12 + 12);
        return { y: y + 1, interest: part.reduce((a, x) => a + x.interest, 0), principal: part.reduce((a, x) => a + x.principal, 0), balance: part[part.length - 1].balance };
      })
    : [];

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 items-start gap-4 lg:grid-cols-4">
        <Num label={t.price} value={price} onChange={setPrice} className="col-span-2 sm:col-span-1" />
        <div className="col-span-2 flex min-w-0 items-end gap-2 sm:col-span-1">
          <div className="min-w-0 flex-1">
            <Num label={t.down} value={down} onChange={setDown} suffix={downUnit === "pct" ? "%" : undefined} />
          </div>
          <Segmented
            value={downUnit}
            onChange={setDownUnit}
            label={t.downUnit}
            options={[
              { value: "pct", label: "%" },
              { value: "amt", label: t.amount },
            ]}
          />
        </div>
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />
        <Num label={t.years} value={years} onChange={setYears} />
        <Field label={t.start} className="col-span-2 sm:col-span-1">
          <MonthPicker value={start} onChange={setStart} aria-label={t.start} />
        </Field>
        <Num label={t.ptax} value={ptax} onChange={setPtax} hint={t.perYear} />
        <Num label={t.ins} value={ins} onChange={setIns} hint={t.perYear} />
        <Num label={t.hoa} value={hoa} onChange={setHoa} hint={t.perMonth} />
        <Num label={t.pmi} value={pmi} onChange={setPmi} suffix="%" hint={t.pmiHint} className="col-span-2 sm:col-span-1" />
        <Num label={t.extra} value={extra} onChange={setExtra} hint={t.extraHint} className="col-span-2 sm:col-span-1" />
      </Controls>
      {r ? (
        <>
          <Headline label={t.monthly} value={money(r.total)} sub={fmt(t.piSub, { v: money(r.pay) })} copy={plain(r.total)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.loan} value={money(r.loan)} hint={fmt(t.ltv, { v: nf(r.ltv * 100, 1) })} />
            <Stat label={t.totalInterest} value={money(r.interest)} />
            <Stat label={t.payoff} value={label(r.rows.length)} hint={fmt(t.payments, { n: r.rows.length })} />
            <Stat label={t.totalCost} value={money(r.loan + r.interest + r.D)} hint={t.totalCostHint} />
            {r.saved > 0.5 && <Stat label={t.saved} value={money(r.saved)} hint={fmt(t.monthsSaved, { n: r.monthsSaved })} />}
            {r.pmiMonthly > 0 && <Stat label={t.pmiCost} value={money(r.pmiTotal)} hint={fmt(t.pmiMonths, { n: r.rows.filter((x) => x.pmi > 0).length })} />}
          </Stats>
          <Panel className="space-y-1.5 text-sm">
            {[
              [t.pi, r.pay + (parseNum(extra) || 0)],
              [t.ptax, r.monthlyTax],
              [t.ins, r.monthlyIns],
              [t.hoa, r.monthlyHoa],
              [t.pmiShort, r.pmiMonthly],
            ]
              .filter(([, v]) => (v as number) > 0)
              .map(([k, v]) => (
                <div key={k as string} className="flex justify-between gap-3 text-text-secondary">
                  <span>{k}</span>
                  <span className="tabular-nums text-text-primary" dir="ltr">
                    {money(v as number)}
                  </span>
                </div>
              ))}
          </Panel>
          <SplitBar a={r.loan} b={r.interest} aLabel={t.principal} bLabel={t.interest} />
          <StackedBars data={years_.map((x) => ({ x: String(x.y), a: x.principal, b: x.interest }))} aLabel={t.principal} bLabel={t.interest} xLabel={t.year} />
          {(() => {
            const title = (
              <div className="flex flex-wrap items-center gap-3">
                <span>{t.schedule}</span>
                <Segmented
                  value={view}
                  onChange={setView}
                  label={t.schedule}
                  options={[
                    { value: "year", label: t.yearly },
                    { value: "month", label: t.monthlyView },
                  ]}
                />
              </div>
            );
            return view === "year" ? (
            <DataTable
              c={c}
              title={title}
              head={[t.year, t.principal, t.interest, t.balance]}
              rows={years_.map((x) => [x.y, money(x.principal), money(x.interest), money(x.balance)])}
              csv={toCsv([[t.year, t.principal, t.interest, t.balance], ...years_.map((x) => [x.y, x.principal.toFixed(2), x.interest.toFixed(2), x.balance.toFixed(2)])])}
              filename="mortgage-yearly.csv"
            />
          ) : (
            <DataTable
              c={c}
              title={title}
              head={[t.month, t.principal, t.interest, t.balance]}
              rows={r.rows.map((x) => [label(x.n), money(x.principal), money(x.interest), money(x.balance)])}
              csv={toCsv([[t.month, t.principal, t.interest, "PMI", t.balance], ...r.rows.map((x) => [label(x.n), x.principal.toFixed(2), x.interest.toFixed(2), x.pmi.toFixed(2), x.balance.toFixed(2)])])}
              filename="mortgage-monthly.csv"
            />
          );
          })()}
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
