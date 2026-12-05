"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, LineChart, Num, SplitBar, statFit } from "./_finance/ui";

type Row = { n: number; pay: number; interest: number; principal: number; balance: number };
const MAX = 1200; // 100 years

/** Simulate payoff. payFn returns the payment for a month given the balance and that month's interest. */
function simulate(balance: number, r: number, payFn: (bal: number, interest: number) => number, charges = 0) {
  const rows: Row[] = [];
  let bal = balance;
  for (let n = 1; n <= MAX && bal > 0.005; n++) {
    bal += charges;
    const interest = bal * r;
    const pay = Math.min(bal + interest, payFn(bal, interest));
    if (pay <= interest + 1e-9) return { rows, never: true };
    bal = bal + interest - pay;
    rows.push({ n, pay, interest, principal: pay - interest, balance: Math.max(0, bal) });
  }
  return { rows, never: bal > 0.005 };
}

export default function CreditCardPayoff({ t, c }: ToolProps) {
  const [balance, setBalance] = useState("5000");
  const [apr, setApr] = useState("22.9");
  const [mode, setMode] = useState<"payment" | "months">("payment");
  const [payment, setPayment] = useState("200");
  const [months, setMonths] = useState("24");
  const [charges, setCharges] = useState("");
  const [minPct, setMinPct] = useState("1");
  const [minFloor, setMinFloor] = useState("25");
  const [view, setView] = useState<"month" | "year">("month");

  const res = useMemo(() => {
    const B = parseNum(balance),
      R = parseNum(apr) / 100 / 12,
      ch = parseNum(charges) || 0;
    if (!(B > 0) || !Number.isFinite(R) || R < 0) return null;
    let pay: number;
    if (mode === "payment") {
      pay = parseNum(payment);
      if (!(pay > 0)) return null;
    } else {
      const N = Math.round(parseNum(months));
      if (!(N > 0) || N > MAX) return null;
      // Payment that clears the balance in N months, with new charges added each month.
      pay = R === 0 ? B / N + ch : (B * R) / (1 - Math.pow(1 + R, -N)) + ch * (1 + R);
    }
    const plan = simulate(B, R, () => pay, ch);
    const mp = parseNum(minPct) / 100 || 0.01,
      mf = parseNum(minFloor) || 0;
    // Typical minimum: interest + a % of the balance, or a floor amount, whichever is higher.
    const min = simulate(B, R, (bal, i) => Math.max(mf, i + bal * mp), ch);
    const sum = (rows: Row[], k: "interest" | "pay") => rows.reduce((a, x) => a + x[k], 0);
    return { B, R, pay, plan, min, interest: sum(plan.rows, "interest"), paid: sum(plan.rows, "pay"), minInterest: sum(min.rows, "interest"), minFirst: Math.max(mf, B * R + B * mp), monthlyInterest: B * R };
  }, [balance, apr, mode, payment, months, charges, minPct, minFloor]);

  const when = (n: number) => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth() + n, 1).toLocaleDateString(undefined, { year: "numeric", month: "short" });
  };
  const dur = (n: number) => (n >= 12 ? fmt(t.ym, { y: Math.floor(n / 12), m: n % 12 }) : fmt(t.mOnly, { m: n }));
  const yearly = res && !res.plan.never
    ? Array.from({ length: Math.ceil(res.plan.rows.length / 12) }, (_, y) => {
        const p = res.plan.rows.slice(y * 12, y * 12 + 12);
        return [y + 1, money(p.reduce((a, x) => a + x.pay, 0)), money(p.reduce((a, x) => a + x.interest, 0)), money(p[p.length - 1].balance)];
      })
    : [];

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 items-start gap-4 lg:grid-cols-4">
        <Num label={t.balance} value={balance} onChange={setBalance} />
        <Num label={t.apr} value={apr} onChange={setApr} suffix="%" />
        <Field label={t.mode} className="col-span-2">
          <Segmented value={mode} onChange={setMode} label={t.mode} options={[{ value: "payment", label: t.byPayment }, { value: "months", label: t.byDate }]} />
        </Field>
        {mode === "payment" ? <Num label={t.payment} value={payment} onChange={setPayment} hint={t.perMonth} /> : <Num label={t.months} value={months} onChange={setMonths} hint={t.monthsHint} />}
        <Num label={t.charges} value={charges} onChange={setCharges} hint={t.chargesHint} />
        <Num label={t.minPct} value={minPct} onChange={setMinPct} suffix="%" hint={t.minPctHint} />
        <Num label={t.minFloor} value={minFloor} onChange={setMinFloor} hint={t.minFloorHint} />
      </Controls>
      {res && res.plan.never ? (
        <p role="alert" className="text-sm text-semantic-error">
          {fmt(t.never, { i: money(res.monthlyInterest + (parseNum(charges) || 0)) })}
        </p>
      ) : res ? (
        <>
          {mode === "payment" ? (
            <Headline label={t.payoffIn} value={dur(res.plan.rows.length)} sub={fmt(t.payoffSub, { d: when(res.plan.rows.length), p: money(res.pay) })} copy={String(res.plan.rows.length)} c={c} />
          ) : (
            <Headline label={t.needed} value={money(res.pay)} sub={fmt(t.neededSub, { n: res.plan.rows.length, d: when(res.plan.rows.length) })} copy={plain(res.pay)} c={c} />
          )}
          <Stats className={statFit}>
            <Stat label={t.totalInterest} value={money(res.interest)} />
            <Stat label={t.totalPaid} value={money(res.paid)} />
            <Stat label={t.firstInterest} value={money(res.monthlyInterest)} hint={t.firstInterestHint} />
            <Stat
              label={t.minOnly}
              value={res.min.never ? t.neverShort : dur(res.min.rows.length)}
              hint={res.min.never ? t.minNeverHint : fmt(t.minOnlyHint, { i: money(res.minInterest), p: money(res.minFirst) })}
            />
            {!res.min.never && res.minInterest > res.interest && <Stat label={t.saves} value={money(res.minInterest - res.interest)} hint={t.savesHint} />}
          </Stats>
          <SplitBar a={res.paid - res.interest} b={res.interest} aLabel={t.principal} bLabel={t.interest} />
          <LineChart
            ariaLabel={t.chart}
            xLabels={Array.from({ length: Math.max(res.plan.rows.length, res.min.never ? 0 : res.min.rows.length) + 1 }, (_, i) => String(i))}
            series={[
              { label: t.yourPlan, values: [res.B, ...res.plan.rows.map((r) => r.balance)] },
              ...(!res.min.never ? [{ label: t.minOnly, values: [res.B, ...res.min.rows.map((r) => r.balance)], dashed: true }] : []),
            ].map((s, _, all) => {
              const n = Math.max(...all.map((x) => x.values.length));
              return { ...s, values: [...s.values, ...Array(n - s.values.length).fill(0)] };
            })}
          />
          <DataTable
            c={c}
            title={
              <div className="flex flex-wrap items-center gap-3">
                <span>{t.schedule}</span>
                <Segmented value={view} onChange={setView} label={t.schedule} options={[{ value: "month", label: t.monthlyView }, { value: "year", label: t.yearly }]} />
              </div>
            }
            head={[view === "month" ? t.month : t.year, t.paymentCol, t.interest, t.balanceCol]}
            rows={view === "month" ? res.plan.rows.map((r) => [when(r.n), money(r.pay), money(r.interest), money(r.balance)]) : yearly}
            csv={toCsv([[t.month, t.paymentCol, t.interest, t.principal, t.balanceCol], ...res.plan.rows.map((r) => [when(r.n), r.pay.toFixed(2), r.interest.toFixed(2), r.principal.toFixed(2), r.balance.toFixed(2)])])}
            filename="credit-card-payoff.csv"
          />
          <p className="text-sm text-text-tertiary">{t.note}</p>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
