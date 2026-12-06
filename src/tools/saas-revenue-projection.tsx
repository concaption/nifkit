"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, MoreOptions, fmt, type ToolProps } from "./kit";
import { CurrencySelect, currencySymbol, useCurrency } from "./_finance-2/money";
import { DataTable, Headline, LineChart, Note, Num, nf, parseNum, pctOf, plain, toCsv, useUrlFields } from "./_tk-finance/ui";

type Row = { m: number; customers: number; mrr: number; newMrr: number; churned: number; revenue: number };

function projectSaas(o: { customers: number; arpu: number; newPerMonth: number; newGrowth: number; churn: number; expansion: number; months: number }): Row[] {
  const rows: Row[] = [];
  let cust = o.customers,
    arpu = o.arpu,
    adds = o.newPerMonth;
  for (let m = 1; m <= o.months; m++) {
    const lost = cust * o.churn;
    cust = cust - lost + adds;
    arpu *= 1 + o.expansion;
    const mrr = cust * arpu;
    rows.push({ m, customers: cust, mrr, newMrr: adds * arpu, churned: lost * arpu, revenue: mrr });
    adds *= 1 + o.newGrowth;
  }
  return rows;
}

export default function SaasRevenueProjection({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [customers, setCustomers] = useState("150");
  const [arpu, setArpu] = useState("49");
  const [adds, setAdds] = useState("25");
  const [growth, setGrowth] = useState("5");
  const [churn, setChurn] = useState("3");
  const [expansion, setExpansion] = useState("0.5");
  const [months, setMonths] = useState<"12" | "24" | "36">("24");
  useUrlFields({ cu: [customers, setCustomers], arpu: [arpu, setArpu], add: [adds, setAdds], g: [growth, setGrowth], ch: [churn, setChurn], ex: [expansion, setExpansion], mo: [months, (v) => ["12", "24", "36"].includes(v) && setMonths(v as "12")] });

  const r = useMemo(() => {
    const o = { customers: parseNum(customers) || 0, arpu: parseNum(arpu), newPerMonth: parseNum(adds) || 0, newGrowth: pctOf(growth) || 0, churn: pctOf(churn) || 0, expansion: pctOf(expansion) || 0, months: Number(months) };
    if (!(o.arpu > 0) || o.churn < 0 || o.churn >= 1 || (o.customers <= 0 && o.newPerMonth <= 0)) return null;
    const rows = projectSaas(o);
    const last = rows[rows.length - 1];
    const startMrr = o.customers * o.arpu;
    return { rows, last, startMrr, total: rows.reduce((a, x) => a + x.revenue, 0), cagr: startMrr > 0 ? Math.pow(last.mrr / startMrr, 1 / o.months) - 1 : NaN };
  }, [customers, arpu, adds, growth, churn, expansion, months]);

  const sym = currencySymbol(cur.code);
  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Num label={t.customers} value={customers} onChange={setCustomers} />
        <Num label={t.arpu} value={arpu} onChange={setArpu} prefix={sym} />
        <Num label={t.adds} value={adds} onChange={setAdds} />
        <Num label={t.growth} value={growth} onChange={setGrowth} suffix="%" hint={t.growthHint} />
        <Num label={t.churn} value={churn} onChange={setChurn} suffix="%" />
        <Field label={t.horizon}>
          <Segmented size="field" value={months} onChange={setMonths} label={t.horizon} options={[{ value: "12", label: t.m12 }, { value: "24", label: t.m24 }, { value: "36", label: t.m36 }]} />
        </Field>
      </Controls>
      <MoreOptions c={c}>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Num label={t.expansion} value={expansion} onChange={setExpansion} suffix="%" hint={t.expansionHint} />
          <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        </div>
      </MoreOptions>
      {r ? (
        <>
          <Headline label={fmt(t.endMrr, { n: months })} value={cur.m0(r.last.mrr)} sub={fmt(t.endSub, { arr: cur.m0(r.last.mrr * 12), x: r.startMrr > 0 ? nf(r.last.mrr / r.startMrr, 2) : "-" })} copy={plain(r.last.mrr)} c={c} />
          <Stats>
            <Stat label={t.customersEnd} value={nf(r.last.customers, 0)} />
            <Stat label={t.total} value={cur.m0(r.total)} hint={fmt(t.totalHint, { n: months })} />
            <Stat label={t.monthly} value={Number.isFinite(r.cagr) ? `${nf(r.cagr * 100, 2)}%` : "-"} hint={t.monthlyHint} />
            <Stat label={t.steady} value={pctOf(churn) > 0 ? nf((parseNum(adds) || 0) / pctOf(churn), 0) : "-"} hint={t.steadyHint} />
          </Stats>
          <LineChart
            ariaLabel={t.chart}
            xLabels={r.rows.map((x) => String(x.m))}
            series={[
              { label: "MRR", values: r.rows.map((x) => x.mrr) },
              { label: t.churnedMrr, values: r.rows.map((x) => x.churned), dashed: true },
            ]}
          />
          <DataTable
            c={c}
            title={t.table}
            head={[t.monthCol, t.customers, t.newMrr, t.churnedMrr, "MRR"]}
            rows={r.rows.map((x) => [x.m, nf(x.customers, 0), cur.m0(x.newMrr), cur.m0(x.churned), cur.m0(x.mrr)])}
            csv={toCsv([[t.monthCol, t.customers, t.newMrr, t.churnedMrr, "MRR", "ARR"], ...r.rows.map((x) => [x.m, x.customers.toFixed(1), x.newMrr.toFixed(2), x.churned.toFixed(2), x.mrr.toFixed(2), (x.mrr * 12).toFixed(2)])])}
            filename="saas-projection.csv"
          />
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
      <Note>{t.note}</Note>
    </div>
  );
}
