"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain, toCsv } from "./_finance/num";
import { Chips, DataTable, Headline, Num, SplitBar, statFit } from "./_finance/ui";
import { pmt } from "./_finance-2/calc";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

const PRESETS = [3, 3.5, 5, 10, 15, 20, 25];

export default function DownPaymentCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [price, setPrice] = useState("400000");
  const [mode, setMode] = useState<"pct" | "amt">("pct");
  const [pctIn, setPct] = useState("10");
  const [amtIn, setAmt] = useState("40000");
  const [rate, setRate] = useState("6.5");
  const [years, setYears] = useState("30");
  const [closing, setClosing] = useState("3");
  const [tax, setTax] = useState("1.1");
  const [ins, setIns] = useState("1500");
  const [pmiRate, setPmiRate] = useState("0.6");

  const calc = (P: number, down: number) => {
    const loan = Math.max(0, P - down);
    const n = (parseNum(years) || 0) * 12;
    const i = (parseNum(rate) || 0) / 100 / 12;
    const pi = loan > 0 && n > 0 ? pmt(loan, i, n) : 0;
    const ltv = P > 0 ? loan / P : 0;
    const pmi = ltv > 0.8 ? (loan * (parseNum(pmiRate) || 0)) / 100 / 12 : 0;
    const taxM = (P * (parseNum(tax) || 0)) / 100 / 12;
    const insM = (parseNum(ins) || 0) / 12;
    const close = (P * (parseNum(closing) || 0)) / 100;
    return { loan, pi, ltv, pmi, taxM, insM, total: pi + pmi + taxM + insM, close, cash: down + close, interest: pi * n - loan };
  };

  const r = useMemo(() => {
    const P = parseNum(price);
    if (!(P > 0)) return null;
    const down = mode === "pct" ? (P * (parseNum(pctIn) || 0)) / 100 : Math.min(P, parseNum(amtIn) || 0);
    return { P, down, pct: (down / P) * 100, ...calc(P, down) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [price, mode, pctIn, amtIn, rate, years, closing, tax, ins, pmiRate]);

  const sym = currencySymbol(cur.code);
  const compare = r ? PRESETS.map((p) => ({ p, ...calc(r.P, (r.P * p) / 100) })) : [];

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        <Num label={t.price} value={price} onChange={setPrice} prefix={sym} />
        <Field label={t.downAs}>
          <Segmented value={mode} onChange={setMode} label={t.downAs} options={[{ value: "pct", label: "%" }, { value: "amt", label: t.amount }]} />
        </Field>
        {mode === "pct" ? <Num label={t.down} value={pctIn} onChange={setPct} suffix="%" /> : <Num label={t.down} value={amtIn} onChange={setAmt} prefix={sym} />}
        <div className="col-span-2 lg:col-span-4">
          <Chips label={t.quick} items={PRESETS.map((p) => ({ label: `${p}%`, value: String(p) }))} onPick={(v) => (setMode("pct"), setPct(v))} />
        </div>
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />
        <Num label={t.years} value={years} onChange={setYears} suffix={t.yr} />
        <Num label={t.closing} value={closing} onChange={setClosing} suffix="%" hint={t.closingHint} />
        <Num label={t.pmiRate} value={pmiRate} onChange={setPmiRate} suffix="%" hint={t.pmiHint} />
        <Num label={t.tax} value={tax} onChange={setTax} suffix="%" hint={t.taxHint} />
        <Num label={t.ins} value={ins} onChange={setIns} prefix={sym} hint={t.perYear} />
      </Controls>
      {r ? (
        <>
          <Headline label={fmt(t.downHead, { p: nf(r.pct, 2) })} value={cur.m(r.down)} sub={fmt(t.cashSub, { v: cur.m(r.cash) })} copy={plain(r.down)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.loan} value={cur.m(r.loan)} hint={fmt(t.ltv, { v: nf(r.ltv * 100, 1) })} />
            <Stat label={t.monthlyTotal} value={cur.m(r.total)} hint={fmt(t.piHint, { v: cur.m(r.pi) })} />
            <Stat label={t.pmi} value={r.pmi > 0 ? cur.m(r.pmi) : t.noPmi} hint={r.pmi > 0 ? t.pmiYes : t.pmiNo} />
            <Stat label={t.interest} value={cur.m(r.interest)} hint={t.interestHint} />
          </Stats>
          <SplitBar a={r.down} b={r.loan} aLabel={t.downShort} bLabel={t.loan} />
          <DataTable
            c={c}
            title={t.compare}
            head={[t.downCol, t.amount, t.loan, t.pmi, t.monthlyTotal, t.cashCol]}
            rows={compare.map((x) => [`${x.p}%`, cur.m((r.P * x.p) / 100), cur.m(x.loan), x.pmi > 0 ? cur.m(x.pmi) : "-", cur.m(x.total), cur.m(x.cash)])}
            csv={toCsv([[t.downCol, t.amount, t.loan, t.pmi, t.monthlyTotal, t.cashCol], ...compare.map((x) => [x.p, ((r.P * x.p) / 100).toFixed(2), x.loan.toFixed(2), x.pmi.toFixed(2), x.total.toFixed(2), x.cash.toFixed(2)])])}
            filename="down-payment-comparison.csv"
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
