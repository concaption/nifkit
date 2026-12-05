"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, LineChart, Num, statFit } from "./_finance/ui";
import { fvAnnuity, pvAnnuity } from "./_finance-2/calc";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

type Solve = "fv" | "pv" | "pmtPv" | "pmtFv";

export default function AnnuityCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [solve, setSolve] = useState<Solve>("fv");
  const [pay, setPay] = useState("500");
  const [amount, setAmount] = useState("250000");
  const [rate, setRate] = useState("6");
  const [years, setYears] = useState("20");
  const [ppy, setPpy] = useState("12");
  const [due, setDue] = useState<"end" | "begin">("end");

  const r = useMemo(() => {
    const p = Number(ppy),
      Y = parseNum(years),
      i = (parseNum(rate) || 0) / 100 / p;
    const n = Math.round(Y * p);
    if (!(n > 0)) return null;
    const isDue = due === "begin";
    let P: number, result: number;
    if (solve === "fv" || solve === "pv") {
      P = parseNum(pay);
      if (!(P > 0)) return null;
      result = solve === "fv" ? fvAnnuity(P, i, n, isDue) : pvAnnuity(P, i, n, isDue);
    } else {
      const A = parseNum(amount);
      if (!(A > 0)) return null;
      P = solve === "pmtPv" ? A / pvAnnuity(1, i, n, isDue) : A / fvAnnuity(1, i, n, isDue);
      result = P;
    }
    const total = P * n;
    // Balance path by year: savings (FV-style) grows from 0; payout (PV-style) runs down from the present value.
    const accumulate = solve === "fv" || solve === "pmtFv";
    let bal = accumulate ? 0 : pvAnnuity(P, i, n, isDue);
    const start = bal;
    const rows: { y: number; paid: number; interest: number; end: number }[] = [];
    let k = 0;
    for (let y = 1; k < n; y++) {
      let paid = 0,
        int = 0;
      for (let j = 0; j < p && k < n; j++, k++) {
        if (isDue) bal += accumulate ? P : -P;
        const it = bal * i;
        bal += it;
        int += it;
        if (!isDue) bal += accumulate ? P : -P;
        paid += P;
      }
      rows.push({ y, paid, interest: int, end: Math.abs(bal) < 1e-6 ? 0 : bal });
    }
    return { P, n, result, total, accumulate, rows, start, interest: accumulate ? (solve === "fv" ? result : parseNum(amount)) - total : total - (solve === "pv" ? result : parseNum(amount)) };
  }, [solve, pay, amount, rate, years, ppy, due]);

  const sym = currencySymbol(cur.code);
  const freq = [
    { value: "12", label: t.monthly },
    { value: "4", label: t.quarterly },
    { value: "2", label: t.half },
    { value: "1", label: t.yearly },
  ];
  const head = { fv: t.fvHead, pv: t.pvHead, pmtPv: t.pmtPvHead, pmtFv: t.pmtFvHead }[solve];

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Select
          label={t.solve}
          containerClassName="col-span-2"
          options={[
            { value: "fv", label: t.solveFv },
            { value: "pv", label: t.solvePv },
            { value: "pmtPv", label: t.solvePmtPv },
            { value: "pmtFv", label: t.solvePmtFv },
          ]}
          value={solve}
          onChange={(v) => setSolve(v as Solve)}
        />
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        {solve === "fv" || solve === "pv" ? (
          <Num label={t.payment} value={pay} onChange={setPay} prefix={sym} hint={t.perPayment} />
        ) : (
          <Num label={solve === "pmtPv" ? t.pvIn : t.fvIn} value={amount} onChange={setAmount} prefix={sym} hint={solve === "pmtPv" ? t.pvInHint : t.fvInHint} />
        )}
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" hint={t.rateHint} />
        <Num label={t.years} value={years} onChange={setYears} />
        <Select label={t.freq} options={freq} value={ppy} onChange={setPpy} />
        <Field label={t.timing}>
          <Segmented value={due} onChange={setDue} label={t.timing} options={[{ value: "end", label: t.ordinary }, { value: "begin", label: t.due }]} />
        </Field>
      </Controls>
      {r ? (
        <>
          <Headline label={head} value={cur.m(r.result)} sub={fmt(t.sub, { n: r.n })} copy={plain(r.result)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.payments} value={cur.m(r.P)} hint={fmt(t.paymentsHint, { n: r.n })} />
            <Stat label={t.totalPaid} value={cur.m(r.total)} />
            <Stat label={r.accumulate ? t.interestEarned : t.interestPart} value={cur.m(r.interest)} />
          </Stats>
          <LineChart ariaLabel={t.chart} xLabels={["0", ...r.rows.map((x) => String(x.y))]} series={[{ label: t.balance, values: [r.start, ...r.rows.map((x) => x.end)] }]} />
          <DataTable
            c={c}
            title={t.table}
            head={[t.yearCol, r.accumulate ? t.depositCol : t.withdrawCol, t.intCol, t.balance]}
            rows={r.rows.map((x) => [x.y, cur.m(x.paid), cur.m(x.interest), cur.m(x.end)])}
            csv={toCsv([[t.yearCol, r.accumulate ? t.depositCol : t.withdrawCol, t.intCol, t.balance], ...r.rows.map((x) => [x.y, x.paid.toFixed(2), x.interest.toFixed(2), x.end.toFixed(2)])])}
            filename="annuity-schedule.csv"
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
