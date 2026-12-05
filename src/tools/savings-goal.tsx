"use client";
import { useMemo, useState } from "react";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, parseNum, plain } from "./_utilities/num";
import { Headline, ModeSwitch, Num, StackedBars } from "./_utilities/ui";

type Mode = "time" | "deposit";

export default function SavingsGoal({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("time");
  const [goal, setGoal] = useState("20000");
  const [current, setCurrent] = useState("2000");
  const [monthly, setMonthly] = useState("400");
  const [rate, setRate] = useState("4");
  const [years, setYears] = useState("3");

  const G = parseNum(goal),
    C0 = parseNum(current) || 0,
    M = parseNum(monthly),
    R = (parseNum(rate) || 0) / 100,
    Y = parseNum(years);
  const i = Math.pow(1 + R, 1 / 12) - 1; // monthly rate equivalent to the annual rate

  const r = useMemo(() => {
    if (!(G > 0) || C0 < 0) return null;
    if (mode === "time") {
      if (C0 >= G) return { months: 0, deposits: C0, bal: C0, rows: [] as { x: string; a: number; b: number }[] };
      if (!(M >= 0)) return null;
      let bal = C0,
        dep = C0,
        m = 0;
      const rows: { x: string; a: number; b: number }[] = [];
      while (bal < G && m < 1200) {
        bal = bal * (1 + i) + M;
        dep += M;
        m++;
        if (m % 12 === 0) rows.push({ x: String(m / 12), a: dep, b: Math.max(0, bal - dep) });
      }
      if (bal < G) return { never: true as const };
      if (m % 12) rows.push({ x: String(Math.ceil(m / 12)), a: dep, b: Math.max(0, bal - dep) });
      return { months: m, deposits: dep, bal, rows };
    }
    if (!(Y > 0) || Y > 100) return null;
    const n = Math.round(Y * 12);
    const fvCurrent = C0 * Math.pow(1 + i, n);
    const need = G - fvCurrent;
    const pmt = need <= 0 ? 0 : i === 0 ? need / n : (need * i) / (Math.pow(1 + i, n) - 1);
    return { pmt, n, deposits: C0 + pmt * n, interest: G - (C0 + pmt * n), fvCurrent };
  }, [mode, G, C0, M, i, Y]);

  const target = new Date();
  if (r && "months" in r && r.months !== undefined) target.setMonth(target.getMonth() + r.months);

  return (
    <div className="space-y-4">
      <ModeSwitch
        value={mode}
        onChange={setMode}
        label={t.mode}
        options={[
          { value: "time", label: t.modeTime },
          { value: "deposit", label: t.modeDeposit },
        ]}
      />
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Num label={t.goal} value={goal} onChange={setGoal} />
        <Num label={t.current} value={current} onChange={setCurrent} />
        {mode === "time" ? <Num label={t.monthly} value={monthly} onChange={setMonthly} /> : <Num label={t.years} value={years} onChange={setYears} />}
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" hint={t.rateHint} />
      </Controls>
      {!r ? (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      ) : "never" in r ? (
        <p className="text-sm text-semantic-error">{t.never}</p>
      ) : "pmt" in r && r.pmt !== undefined ? (
        <>
          <Headline label={t.monthlyNeeded} value={money(r.pmt)} sub={fmt(t.forMonths, { n: r.n })} copy={plain(r.pmt, 15)} c={c} />
          <Stats>
            <Stat label={t.youDeposit} value={money(r.deposits)} />
            <Stat label={t.interestEarned} value={money(Math.max(0, r.interest ?? 0))} />
          </Stats>
        </>
      ) : "months" in r && r.months !== undefined ? (
        <>
          <Headline
            label={t.timeNeeded}
            value={r.months === 0 ? t.alreadyThere : fmt(t.yearsMonths, { y: Math.floor(r.months / 12), m: r.months % 12 })}
            sub={r.months > 0 ? fmt(t.reachBy, { date: target.toLocaleDateString(undefined, { year: "numeric", month: "long" }) }) : undefined}
          />
          <Stats>
            <Stat label={t.youDeposit} value={money(r.deposits)} />
            <Stat label={t.interestEarned} value={money(Math.max(0, r.bal - r.deposits))} />
            <Stat label={t.finalBalance} value={money(r.bal)} />
          </Stats>
          {r.rows.length > 1 && <StackedBars data={r.rows} aLabel={t.youDeposit} bLabel={t.interestEarned} xLabel={t.year} />}
        </>
      ) : null}
    </div>
  );
}
