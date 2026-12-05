"use client";
import { DatePicker } from "@/components/ui/DatePicker";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { toInput, today } from "./dates";
import { money, parseNum, plain, toCsv } from "./_utilities/num";
import { schedule, payment } from "./_utilities/loan";
import { DataTable, Headline, Num, SplitBar } from "./_utilities/ui";

const PER_YEAR: Record<string, number> = { "12": 12, "26": 26, "52": 52 };

export default function LoanCalculator({ t, c }: ToolProps) {
  const [amount, setAmount] = useState("250000");
  const [rate, setRate] = useState("6.5");
  const [years, setYears] = useState("30");
  const [freq, setFreq] = useState("12");
  const [extra, setExtra] = useState("0");
  const [start, setStart] = useState(toInput(today()));
  const [view, setView] = useState<"year" | "period">("year");

  const r = useMemo(() => {
    const P = parseNum(amount),
      R = parseNum(rate) / 100,
      Y = parseNum(years),
      X = parseNum(extra) || 0;
    const k = PER_YEAR[freq];
    if (!(P > 0) || !(R >= 0) || !(Y > 0) || Y > 100 || X < 0) return null;
    const n = Math.round(Y * k);
    const i = R / k;
    const pay = payment(P, i, n);
    const rows = schedule(P, i, n, X);
    const base = X > 0 ? schedule(P, i, n, 0) : rows;
    const sum = (rs: typeof rows) => rs.reduce((s, x) => s + x.interest, 0);
    const interest = sum(rows);
    return { pay, rows, interest, total: P + interest, saved: sum(base) - interest, periodsSaved: base.length - rows.length, P, k };
  }, [amount, rate, years, freq, extra]);

  const startDate = new Date(start + "T00:00:00");
  const dateOf = (n: number, k: number) => {
    if (isNaN(startDate.getTime())) return "";
    const d = new Date(startDate);
    if (k === 12) d.setMonth(d.getMonth() + n);
    else d.setDate(d.getDate() + Math.round((n * 364) / k));
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: k === 12 ? undefined : "numeric" });
  };

  const yearly = useMemo(() => {
    if (!r) return [];
    const out: { y: number; principal: number; interest: number; balance: number }[] = [];
    r.rows.forEach((x) => {
      const y = Math.ceil(x.n / r.k);
      const last = out[out.length - 1];
      if (last && last.y === y) {
        last.principal += x.principal;
        last.interest += x.interest;
        last.balance = x.balance;
      } else out.push({ y, principal: x.principal, interest: x.interest, balance: x.balance });
    });
    return out;
  }, [r]);

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Num label={t.amount} value={amount} onChange={setAmount} />
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />
        <Num label={t.years} value={years} onChange={setYears} />
        <Select className="py-2.5 text-sm"
          label={t.frequency}
          value={freq}
          onChange={setFreq}
          options={[
            { value: "12", label: t.monthly },
            { value: "26", label: t.biweekly },
            { value: "52", label: t.weekly },
          ]}
        />
        <Num label={t.extra} value={extra} onChange={setExtra} hint={t.extraHint} />
        <Field label={t.startDate} htmlFor="loan-start">
          <DatePicker id="loan-start" value={start} onChange={setStart} />
        </Field>
      </Controls>
      {r ? (
        <>
          <Headline label={t.payment} value={money(r.pay + (parseNum(extra) || 0))} sub={parseNum(extra) > 0 ? fmt(t.includesExtra, { base: money(r.pay) }) : undefined} copy={plain(r.pay, 15)} c={c} />
          <Stats>
            <Stat label={t.totalInterest} value={money(r.interest)} />
            <Stat label={t.totalPaid} value={money(r.total)} />
            <Stat label={t.payments} value={r.rows.length.toLocaleString()} />
            <Stat label={t.payoff} value={dateOf(r.rows.length, r.k)} />
            {r.saved > 0.005 && <Stat label={t.interestSaved} value={money(r.saved)} hint={fmt(t.paymentsSaved, { n: r.periodsSaved })} />}
          </Stats>
          <SplitBar a={r.P} b={r.interest} aLabel={t.principal} bLabel={t.interest} />
          {(() => {
            const title = (
              <div className="flex flex-wrap items-center gap-3">
                <span>{t.schedule}</span>
                <Segmented
                  value={view}
                  onChange={setView}
                  label={t.schedule}
                  options={[
                    { value: "year", label: t.byYear },
                    { value: "period", label: t.byPayment },
                  ]}
                />
              </div>
            );
            return view === "year" ? (
            <DataTable
              c={c}
              title={title}
              head={[t.year, t.principal, t.interest, t.balance]}
              rows={yearly.map((x) => [x.y, money(x.principal), money(x.interest), money(x.balance)])}
              csv={toCsv([[t.year, t.principal, t.interest, t.balance], ...yearly.map((x) => [x.y, x.principal.toFixed(2), x.interest.toFixed(2), x.balance.toFixed(2)])])}
              filename="loan-schedule-yearly.csv"
            />
          ) : (
            <DataTable
              c={c}
              title={title}
              head={["#", t.date, t.paymentCol, t.principal, t.interest, t.balance]}
              rows={r.rows.map((x) => [x.n, dateOf(x.n, r.k), money(x.payment), money(x.principal), money(x.interest), money(x.balance)])}
              csv={toCsv([["#", t.date, t.paymentCol, t.principal, t.interest, t.balance], ...r.rows.map((x) => [x.n, dateOf(x.n, r.k), x.payment.toFixed(2), x.principal.toFixed(2), x.interest.toFixed(2), x.balance.toFixed(2)])])}
              filename="loan-schedule.csv"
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
