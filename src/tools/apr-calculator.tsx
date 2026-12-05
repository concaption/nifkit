"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain } from "./_finance/num";
import { Headline, Num, SplitBar, statFit } from "./_finance/ui";
import { aprFromLoan } from "./_finance-2/calc";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

export default function AprCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [amount, setAmount] = useState("200000");
  const [rate, setRate] = useState("6");
  const [years, setYears] = useState("30");
  const [unit, setUnit] = useState<"years" | "months">("years");
  const [fees, setFees] = useState("5000");
  const [points, setPoints] = useState("0");
  const [how, setHow] = useState<"cash" | "financed">("cash");

  const r = useMemo(() => {
    const A = parseNum(amount),
      i = (parseNum(rate) || 0) / 100,
      n = Math.round(unit === "years" ? (parseNum(years) || 0) * 12 : parseNum(years) || 0);
    if (!(A > 0 && n > 0)) return null;
    const F = (parseNum(fees) || 0) + (A * (parseNum(points) || 0)) / 100;
    if (how === "cash" && F >= A) return null;
    const res = aprFromLoan(A, i, n, F, how === "financed");
    const ear = Math.pow(1 + res.apr / 12, 12) - 1;
    return { ...res, F, n, ear, i };
  }, [amount, rate, years, unit, fees, points, how]);

  const sym = currencySymbol(cur.code);

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        <Num label={t.amount} value={amount} onChange={setAmount} prefix={sym} />
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" hint={t.rateHint} />
        <div className="grid grid-cols-[1fr_auto] items-end gap-2">
          <Num label={t.term} value={years} onChange={setYears} />
          <Segmented value={unit} onChange={setUnit} label={t.termUnit} options={[{ value: "years", label: t.yrs }, { value: "months", label: t.mos }]} />
        </div>
        <Num label={t.fees} value={fees} onChange={setFees} prefix={sym} hint={t.feesHint} />
        <Num label={t.points} value={points} onChange={setPoints} suffix="%" hint={t.pointsHint} />
        <Field label={t.how} className="col-span-2">
          <Segmented value={how} onChange={setHow} label={t.how} options={[{ value: "cash", label: t.cash }, { value: "financed", label: t.financed }]} />
        </Field>
      </Controls>
      {r ? (
        <>
          <Headline label={t.apr} value={`${nf(r.apr * 100, 3)}%`} sub={fmt(t.aprSub, { r: nf(r.i * 100, 3), d: nf((r.apr - r.i) * 100, 3) })} copy={plain(r.apr * 100, 8)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.payment} value={cur.m(r.payment)} hint={fmt(t.paymentHint, { n: r.n })} />
            <Stat label={t.financeCharge} value={cur.m(r.financeCharge)} hint={t.financeChargeHint} />
            <Stat label={t.amountFinanced} value={cur.m(r.received)} hint={t.amountFinancedHint} />
            <Stat label={t.ear} value={`${nf(r.ear * 100, 3)}%`} hint={t.earHint} />
          </Stats>
          <SplitBar a={r.received} b={r.financeCharge} aLabel={t.amountFinanced} bLabel={t.financeCharge} />
          <Note>{fmt(t.note, { f: cur.m(r.F) })}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
