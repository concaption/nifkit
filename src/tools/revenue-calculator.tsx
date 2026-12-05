"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, nf, parseNum, plain, toCsv } from "./_business/num";
import { DataTable, Headline, LineChart, Num, statFit } from "./_business/ui";

export default function RevenueCalculator({ t, c }: ToolProps) {
  const [units, setUnits] = useState("120");
  const [price, setPrice] = useState("49");
  const [period, setPeriod] = useState("month");
  const [growth, setGrowth] = useState("5");
  const [months, setMonths] = useState("12");
  const [costPct, setCostPct] = useState("");

  const r = useMemo(() => {
    const U = parseNum(units),
      P = parseNum(price),
      G = (parseNum(growth) || 0) / 100,
      N = Math.round(parseNum(months));
    if (!Number.isFinite(U) || !Number.isFinite(P) || !(N >= 1) || N > 240) return null;
    const perPeriod = U * P;
    const monthly = period === "month" ? perPeriod : period === "week" ? (perPeriod * 52) / 12 : period === "day" ? (perPeriod * 365) / 12 : perPeriod / 12;
    const cp = (parseNum(costPct) || 0) / 100;
    const rows: { m: number; rev: number; cum: number; gp: number }[] = [];
    let cum = 0;
    for (let i = 1; i <= N; i++) {
      const rev = monthly * Math.pow(1 + G, i - 1);
      cum += rev;
      rows.push({ m: i, rev, cum, gp: rev * (1 - cp) });
    }
    return { perPeriod, monthly, rows, total: cum, last: rows[rows.length - 1].rev, cp, annualGrowth: Math.pow(1 + G, 12) - 1 };
  }, [units, price, period, growth, months, costPct]);

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Num label={t.units} value={units} onChange={setUnits} hint={t.unitsHint} />
        <Num label={t.price} value={price} onChange={setPrice} />
        <Select
          label={t.period}
          value={period}
          onChange={setPeriod}
          options={[
            { value: "day", label: t.perDay },
            { value: "week", label: t.perWeek },
            { value: "month", label: t.perMonth },
            { value: "year", label: t.perYear },
          ]}
        />
        <Num label={t.growth} value={growth} onChange={setGrowth} suffix="%" hint={t.growthHint} />
        <Num label={t.months} value={months} onChange={setMonths} />
        <Num label={t.costPct} value={costPct} onChange={setCostPct} suffix="%" hint={t.costHint} />
      </Controls>
      {r ? (
        <>
          <Headline label={t.monthly} value={money(r.monthly)} sub={fmt(t.runRate, { v: money(r.monthly * 12) })} copy={plain(r.monthly)} c={c} />
          <Stats className={statFit}>
            <Stat label={fmt(t.totalOver, { n: r.rows.length })} value={money(r.total)} />
            <Stat label={fmt(t.lastMonth, { n: r.rows.length })} value={money(r.last)} />
            <Stat label={t.annualGrowth} value={`${nf(r.annualGrowth * 100, 1)}%`} />
            {r.cp > 0 && <Stat label={t.grossProfit} value={money(r.total * (1 - r.cp))} />}
          </Stats>
          {r.rows.length > 1 && <LineChart ariaLabel={t.chart} xLabels={r.rows.map((x) => String(x.m))} series={[{ label: t.revenue, values: r.rows.map((x) => x.rev) }, ...(r.cp > 0 ? [{ label: t.grossProfit, values: r.rows.map((x) => x.gp), dashed: true }] : [])]} />}
          <DataTable
            c={c}
            title={t.byMonth}
            head={[t.month, t.revenue, t.cumulative, ...(r.cp > 0 ? [t.grossProfit] : [])]}
            rows={r.rows.map((x) => [x.m, money(x.rev), money(x.cum), ...(r.cp > 0 ? [money(x.gp)] : [])])}
            csv={toCsv([[t.month, t.revenue, t.cumulative, t.grossProfit], ...r.rows.map((x) => [x.m, x.rev.toFixed(2), x.cum.toFixed(2), x.gp.toFixed(2)])])}
            filename="revenue-projection.csv"
          />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
