"use client";
import { useMemo, useState } from "react";
import { Check, Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, parseNum, toCsv } from "./_finance/num";
import { DataTable, Headline, LineChart, Num, statFit } from "./_finance/ui";
import { studentLoan, type LoanInput, type Plan } from "./_life-sc/loan";
import { monthLabel } from "./_life-sc/store";

const PLANS: Plan[] = ["standard", "extended", "graduated", "custom"];

export default function StudentLoanCalculator({ t, c }: ToolProps) {
  const [balance, setBalance] = useState("30000");
  const [apr, setApr] = useState("6.39");
  const [grace, setGrace] = useState("6");
  const [subsidized, setSubsidized] = useState(false);
  const [capitalize, setCapitalize] = useState(true);
  const [plan, setPlan] = useState<Plan>("standard");
  const [years, setYears] = useState("15");
  const [extra, setExtra] = useState("");
  const [view, setView] = useState<"month" | "year">("year");

  const base = useMemo((): Omit<LoanInput, "plan"> | null => {
    const b = parseNum(balance),
      a = parseNum(apr);
    if (!(b > 0) || !(a >= 0)) return null;
    return { balance: b, apr: a, graceMonths: Math.max(0, Math.round(parseNum(grace) || 0)), subsidized, capitalize, years: Math.max(1, parseNum(years) || 10), extra: Math.max(0, parseNum(extra) || 0) };
  }, [balance, apr, grace, subsidized, capitalize, years, extra]);

  const res = useMemo(() => (base ? studentLoan({ ...base, plan }) : null), [base, plan]);
  const compare = useMemo(() => (base ? PLANS.map((p) => ({ p, r: studentLoan({ ...base, plan: p }), r0: studentLoan({ ...base, plan: p, extra: 0 }) })) : []), [base]);
  const g = base?.graceMonths ?? 0;
  const dur = (n: number) => (n >= 12 ? fmt(t.ym, { y: Math.floor(n / 12), m: n % 12 }) : fmt(t.mOnly, { m: n }));
  const noExtra = compare.find((x) => x.p === plan)?.r0;

  const yearly = res
    ? Array.from({ length: Math.ceil(res.rows.length / 12) }, (_, y) => {
        const m = res.rows.slice(y * 12, y * 12 + 12);
        return [String(y + 1), money(m.reduce((a, x) => a + x.pay, 0)), money(m.reduce((a, x) => a + x.interest, 0)), money(m[m.length - 1].balance)];
      })
    : [];

  return (
    <div className="space-y-4">
      <Controls>
        <Num label={t.balance} value={balance} onChange={setBalance} className="w-full sm:w-44" />
        <Num label={t.apr} value={apr} onChange={setApr} suffix="%" className="w-full sm:w-36" />
        <Num label={t.grace} value={grace} onChange={setGrace} hint={t.graceHint} className="w-full sm:w-40" />
        <Num label={t.extra} value={extra} onChange={setExtra} hint={t.extraHint} className="w-full sm:w-40" />
        <div className="flex flex-wrap gap-x-5">
          <Check label={t.subsidized} v={subsidized} set={setSubsidized} />
          <Check label={t.capitalize} v={capitalize} set={setCapitalize} disabled={subsidized} />
        </div>
        <Field label={t.plan} className="basis-full">
          <Segmented value={plan} onChange={setPlan} label={t.plan} options={PLANS.map((p) => ({ value: p, label: t[p] }))} />
        </Field>
        {plan === "custom" && <Num label={t.years} value={years} onChange={setYears} className="w-full sm:w-36" />}
        <p className="basis-full text-xs text-text-tertiary">{t[`${plan}Hint`]}</p>
      </Controls>
      {!res ? (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      ) : res.never ? (
        <p role="alert" className="text-sm text-semantic-error">
          {t.never}
        </p>
      ) : (
        <>
          <Headline
            label={plan === "graduated" ? t.firstPayment : t.monthly}
            value={money(res.first)}
            sub={fmt(plan === "graduated" ? t.gradSub : t.monthlySub, { last: money(res.last), d: monthLabel(g + res.rows.length), n: dur(res.rows.length) })}
            copy={res.first.toFixed(2)}
            c={c}
          />
          <Stats className={statFit}>
            <Stat label={t.totalInterest} value={money(res.totalInterest)} />
            <Stat label={t.totalPaid} value={money(res.totalPaid)} />
            <Stat label={t.graceInterest} value={money(res.graceInterest)} hint={capitalize && !subsidized ? fmt(t.capitalized, { b: money(res.start) }) : t.notCapitalized} />
            {noExtra && base!.extra > 0 && !noExtra.never && <Stat label={t.extraSaves} value={money(noExtra.totalInterest - res.totalInterest)} hint={fmt(t.extraSavesHint, { d: dur(noExtra.rows.length - res.rows.length) })} />}
          </Stats>
          <DataTable
            c={c}
            title={t.comparePlans}
            head={[t.plan, t.monthly, t.months, t.totalInterest, t.totalPaid]}
            rows={compare.map(({ p, r }) => [p === plan ? `${t[p]} *` : t[p], r.never ? "-" : r.first === r.last ? money(r.first) : `${money(r.first)} - ${money(r.last)}`, r.never ? "-" : String(r.rows.length), r.never ? "-" : money(r.totalInterest), r.never ? "-" : money(r.totalPaid)])}
          />
          <LineChart ariaLabel={t.chart} xLabels={[0, ...res.rows.map((r) => r.n)].map(String)} series={[{ label: t.balanceLeft, values: [res.start, ...res.rows.map((r) => r.balance)] }]} />
          <DataTable
            c={c}
            title={
              <div className="flex flex-wrap items-center gap-3">
                <span>{t.schedule}</span>
                <Segmented value={view} onChange={setView} label={t.schedule} options={[{ value: "year", label: t.yearly }, { value: "month", label: t.monthlyView }]} />
              </div>
            }
            head={[view === "month" ? t.month : t.year, t.payment, t.interest, t.balanceLeft]}
            rows={view === "month" ? res.rows.map((r) => [monthLabel(g + r.n), money(r.pay), money(r.interest), money(r.balance)]) : yearly}
            csv={toCsv([[t.month, t.payment, t.interest, t.principal, t.balanceLeft], ...res.rows.map((r) => [monthLabel(g + r.n), r.pay.toFixed(2), r.interest.toFixed(2), r.principal.toFixed(2), r.balance.toFixed(2)])])}
            filename="student-loan-schedule.csv"
          />
          <p className="text-sm text-text-tertiary">{t.note}</p>
        </>
      )}
    </div>
  );
}
