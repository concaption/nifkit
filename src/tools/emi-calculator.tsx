"use client";
import { useMemo, useState } from "react";
import { Controls, PresetCards, Presets, Segmented, Stat, Stats, fmt, usePresets, type ToolProps } from "./kit";
import { money, nf, parseNum, plain, toCsv } from "./_utilities/num";
import { payment, schedule } from "./_utilities/loan";
import { DataTable, Headline, Num, SplitBar } from "./_utilities/ui";

export default function EmiCalculator({ t, c }: ToolProps) {
  const [amount, setAmount] = useState("500000");
  const [rate, setRate] = useState("9");
  const [tenure, setTenure] = useState("5");
  const [unit, setUnit] = useState<"years" | "months">("years");
  const [method, setMethod] = useState<"reducing" | "flat">("reducing");

  const r = useMemo(() => {
    const P = parseNum(amount),
      R = parseNum(rate) / 100,
      T = parseNum(tenure);
    if (!(P > 0) || !(R >= 0) || !(T > 0)) return null;
    const n = Math.round(unit === "years" ? T * 12 : T);
    if (n < 1 || n > 1200) return null;
    if (method === "flat") {
      // Flat rate: interest on the full amount for the whole term, spread evenly.
      const interest = P * R * (n / 12);
      const emi = (P + interest) / n;
      const rows = Array.from({ length: n }, (_, k) => ({ n: k + 1, payment: emi, principal: P / n, interest: interest / n, balance: P - (P / n) * (k + 1) }));
      // Equivalent reducing-balance APR, by bisection.
      let lo = 0,
        hi = 5;
      for (let it = 0; it < 100; it++) {
        const mid = (lo + hi) / 2;
        if (payment(P, mid / 12, n) > emi) hi = mid;
        else lo = mid;
      }
      return { emi, interest, rows, n, P, apr: lo };
    }
    const emi = payment(P, R / 12, n);
    const rows = schedule(P, R / 12, n);
    const interest = rows.reduce((s, x) => s + x.interest, 0);
    return { emi, interest, rows, n, P, apr: R };
  }, [amount, rate, tenure, unit, method]);

  // Typical loans (amounts and rates are rough examples in rupees; edit them to your quote).
  const presets = usePresets(
    [
      { id: "home", label: t.pHome, hint: t.pHomeHint, values: { amount: "5000000", rate: "8.5", tenure: "20", unit: "years", method: "reducing" } },
      { id: "car", label: t.pCar, hint: t.pCarHint, values: { amount: "800000", rate: "9", tenure: "5", unit: "years", method: "reducing" } },
      { id: "personal", label: t.pPersonal, hint: t.pPersonalHint, values: { amount: "500000", rate: "11", tenure: "3", unit: "years", method: "reducing" } },
      { id: "education", label: t.pEducation, hint: t.pEducationHint, values: { amount: "1000000", rate: "10", tenure: "7", unit: "years", method: "reducing" } },
    ],
    { amount: [amount, setAmount], rate: [rate, setRate], tenure: [tenure, setTenure], unit: [unit, setUnit], method: [method, setMethod] },
  );

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Num label={t.amount} value={amount} onChange={setAmount} />
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />
        <div className="flex min-w-0 items-end gap-2">
          <Num label={t.tenure} value={tenure} onChange={setTenure} className="flex-1" />
          <div className="shrink-0 pb-1">
            <Segmented
              value={unit}
              onChange={setUnit}
              label={t.tenure}
              options={[
                { value: "years", label: t.years },
                { value: "months", label: t.months },
              ]}
            />
          </div>
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <span className="label">{t.method}</span>
          <Segmented
            value={method}
            onChange={setMethod}
            label={t.method}
            options={[
              { value: "reducing", label: t.reducing },
              { value: "flat", label: t.flat },
            ]}
          />
          <p className="mt-1 text-xs text-text-tertiary">{method === "flat" ? t.flatHint : t.reducingHint}</p>
        </div>
      </Controls>
      {r ? (
        <>
          <Headline label={t.emi} value={money(r.emi)} sub={fmt(t.forMonths, { n: r.n })} copy={plain(r.emi, 15)} c={c} />
          <Stats>
            <Stat label={t.totalInterest} value={money(r.interest)} />
            <Stat label={t.totalPayment} value={money(r.P + r.interest)} />
            {method === "flat" && <Stat label={t.effectiveApr} value={`${nf(r.apr * 100, 2)}%`} hint={t.effectiveAprHint} />}
          </Stats>
          <SplitBar a={r.P} b={r.interest} aLabel={t.principal} bLabel={t.interest} />
          <DataTable
            c={c}
            title={t.schedule}
            head={[t.month, t.emi, t.principal, t.interest, t.balance]}
            rows={r.rows.map((x) => [x.n, money(x.payment), money(x.principal), money(x.interest), money(Math.max(0, x.balance))])}
            csv={toCsv([[t.month, t.emi, t.principal, t.interest, t.balance], ...r.rows.map((x) => [x.n, x.payment.toFixed(2), x.principal.toFixed(2), x.interest.toFixed(2), Math.max(0, x.balance).toFixed(2)])])}
            filename="emi-schedule.csv"
          />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
      <PresetCards ctl={presets} c={c} className="pt-4" />
    </div>
  );
}
