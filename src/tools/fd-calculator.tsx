"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, Num, SplitBar, statFit } from "./_finance/ui";
import { fdMaturity } from "./_finance-2/calc";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

export default function FdCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [p, setP] = useState("100000");
  const [rate, setRate] = useState("7");
  const [yrs, setYrs] = useState("5");
  const [mos, setMos] = useState("0");
  const [days, setDays] = useState("0");
  const [comp, setComp] = useState("4");
  const [type, setType] = useState<"cum" | "payout">("cum");
  const [taxPct, setTaxPct] = useState("0");

  const r = useMemo(() => {
    const P = parseNum(p),
      i = (parseNum(rate) || 0) / 100;
    const T = (parseNum(yrs) || 0) + (parseNum(mos) || 0) / 12 + (parseNum(days) || 0) / 365;
    if (!(P > 0 && T > 0)) return null;
    const m = Number(comp);
    const tax = (parseNum(taxPct) || 0) / 100;
    if (type === "payout") {
      const per = m === 0 ? (P * i) / 12 : (P * i) / m;
      const total = P * i * T;
      return { kind: "payout" as const, P, T, per, total, afterTax: total * (1 - tax), m };
    }
    // Indian banks pay simple interest on deposits under 6 months; we follow that when compounding is chosen.
    const simple = m === 0 || T < 0.5;
    const end = fdMaturity(P, i, T, simple ? 0 : m);
    const ey = Math.pow(end / P, 1 / T) - 1;
    const rows: { y: number; end: number; int: number }[] = [];
    let prev = P;
    for (let y = 1; y <= Math.ceil(T - 1e-9); y++) {
      const tt = Math.min(y, T);
      const v = fdMaturity(P, i, tt, simple ? 0 : m);
      rows.push({ y: tt, end: v, int: v - prev });
      prev = v;
    }
    const interest = end - P;
    return { kind: "cum" as const, P, T, end, interest, ey, simple, rows, afterTax: P + interest * (1 - tax) };
  }, [p, rate, yrs, mos, days, comp, type, taxPct]);

  const sym = currencySymbol(cur.code);
  const freq = [
    { value: "12", label: t.monthly },
    { value: "4", label: t.quarterly },
    { value: "2", label: t.half },
    { value: "1", label: t.yearlyC },
    { value: "0", label: t.simple },
  ];

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        <Num label={t.principal} value={p} onChange={setP} prefix={sym} />
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" hint={t.rateHint} />
        <Select label={type === "cum" ? t.comp : t.payoutFreq} options={type === "cum" ? freq : freq.slice(0, 4)} value={comp === "0" && type === "payout" ? "12" : comp} onChange={setComp} />
        <Num label={t.years} value={yrs} onChange={setYrs} />
        <Num label={t.months} value={mos} onChange={setMos} />
        <Num label={t.days} value={days} onChange={setDays} />
        <Num label={t.tax} value={taxPct} onChange={setTaxPct} suffix="%" hint={t.taxHint} />
        <Field label={t.type} className="col-span-2">
          <Segmented value={type} onChange={setType} label={t.type} options={[{ value: "cum", label: t.cum }, { value: "payout", label: t.payout }]} />
        </Field>
      </Controls>
      {r && r.kind === "cum" && (
        <>
          <Headline label={t.maturity} value={cur.m(r.end)} sub={fmt(t.maturitySub, { v: cur.m(r.interest) })} copy={plain(r.end)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.interest} value={cur.m(r.interest)} />
            <Stat label={t.yield} value={`${nf(r.ey * 100, 3)}%`} hint={t.yieldHint} />
            <Stat label={t.afterTax} value={cur.m(r.afterTax)} hint={fmt(t.afterTaxHint, { t: nf(parseNum(taxPct) || 0, 2) })} />
            <Stat label={t.tenure} value={fmt(t.yearsVal, { n: nf(r.T, 2) })} />
          </Stats>
          {r.simple && Number(comp) !== 0 && <p className="text-sm text-text-secondary">{t.shortSimple}</p>}
          <SplitBar a={r.P} b={r.interest} aLabel={t.principal} bLabel={t.interest} />
          <DataTable
            c={c}
            title={t.table}
            head={[t.yearCol, t.intCol, t.balCol]}
            rows={r.rows.map((x) => [nf(x.y, 2), cur.m(x.int), cur.m(x.end)])}
            csv={toCsv([[t.yearCol, t.intCol, t.balCol], ...r.rows.map((x) => [x.y, x.int.toFixed(2), x.end.toFixed(2)])])}
            filename="fd-schedule.csv"
          />
        </>
      )}
      {r && r.kind === "payout" && (
        <>
          <Headline label={fmt(t.perPayout, { f: freq.find((f) => f.value === comp)?.label ?? t.monthly })} value={cur.m(r.per)} sub={fmt(t.payoutSub, { v: cur.m(r.total), p: cur.m(r.P) })} copy={plain(r.per)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.totalInterest} value={cur.m(r.total)} />
            <Stat label={t.afterTaxInt} value={cur.m(r.afterTax)} />
          </Stats>
        </>
      )}
      {!r && <Note>{t.enterValues}</Note>}
      <Note>{t.note}</Note>
    </div>
  );
}
