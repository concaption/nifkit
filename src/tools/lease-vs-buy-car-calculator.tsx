"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum } from "./_finance/num";
import { DataTable, Headline, Num, statFit } from "./_finance/ui";
import { balanceAfter, pmt } from "./_finance-2/calc";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

export default function LeaseVsBuyCarCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [price, setPrice] = useState("35000");
  const [months, setMonths] = useState("36");
  const [salesTax, setSalesTax] = useState("7");
  // Lease
  const [leaseMode, setLeaseMode] = useState<"known" | "estimate">("estimate");
  const [leasePay, setLeasePay] = useState("450");
  const [residual, setResidual] = useState("58");
  const [mf, setMf] = useState("0.0025");
  const [leaseDown, setLeaseDown] = useState("2000");
  const [leaseFees, setLeaseFees] = useState("1000");
  const [dispo, setDispo] = useState("400");
  const [extraMiles, setExtraMiles] = useState("0");
  // Buy
  const [buyDown, setBuyDown] = useState("5000");
  const [rate, setRate] = useState("6.5");
  const [loanMonths, setLoanMonths] = useState("60");
  const [buyFees, setBuyFees] = useState("800");
  const [resale, setResale] = useState("55");
  const [opp, setOpp] = useState("4");

  const r = useMemo(() => {
    const P = parseNum(price),
      n = Math.round(parseNum(months));
    if (!(P > 0 && n > 0)) return null;
    const tx = (parseNum(salesTax) || 0) / 100;
    const ld = parseNum(leaseDown) || 0;
    let monthly: number;
    let parts: { dep: number; fin: number } | null = null;
    if (leaseMode === "known") monthly = parseNum(leasePay) || 0;
    else {
      // Monthly lease = depreciation fee + rent charge, sales tax on the payment (the common US method).
      const cap = P - ld;
      const res = (P * (parseNum(residual) || 0)) / 100;
      const dep = (cap - res) / n;
      const fin = (cap + res) * (parseNum(mf) || 0);
      parts = { dep, fin };
      monthly = (dep + fin) * (1 + tx);
    }
    const leaseTotal = ld + (parseNum(leaseFees) || 0) + monthly * n + (parseNum(dispo) || 0) + (parseNum(extraMiles) || 0);

    const bd = parseNum(buyDown) || 0;
    const financed = Math.max(0, P * (1 + tx) + (parseNum(buyFees) || 0) - bd);
    const lm = Math.max(1, Math.round(parseNum(loanMonths) || n));
    const i = (parseNum(rate) || 0) / 100 / 12;
    const loanPay = financed > 0 ? pmt(financed, i, lm) : 0;
    const paid = Math.min(n, lm);
    const owed = balanceAfter(financed, i, loanPay, paid);
    const resaleV = (P * (parseNum(resale) || 0)) / 100;
    const equity = resaleV - owed;
    const buyOut = bd + loanPay * paid;
    const buyTotal = buyOut - equity;
    // Opportunity cost: the extra cash buying ties up up front, invested over the term.
    const o = (parseNum(opp) || 0) / 100;
    const extraUpfront = bd - ld - (parseNum(leaseFees) || 0);
    const oppCost = extraUpfront * (Math.pow(1 + o, n / 12) - 1);
    return { n, monthly, parts, leaseTotal, loanPay, owed, resaleV, equity, buyOut, buyTotal, oppCost, buyAdj: buyTotal + oppCost, financed, lm };
  }, [price, months, salesTax, leaseMode, leasePay, residual, mf, leaseDown, leaseFees, dispo, extraMiles, buyDown, rate, loanMonths, buyFees, resale, opp]);

  const sym = currencySymbol(cur.code);
  const leaseWins = r ? r.leaseTotal < r.buyAdj : false;

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        <Num label={t.price} value={price} onChange={setPrice} prefix={sym} />
        <Num label={t.months} value={months} onChange={setMonths} hint={t.monthsHint} />
        <Num label={t.salesTax} value={salesTax} onChange={setSalesTax} suffix="%" />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel space-y-4">
          <div className="text-sm font-medium text-text-primary">{t.lease}</div>
          <Field label={t.leasePayment}>
            <Segmented value={leaseMode} onChange={setLeaseMode} label={t.leasePayment} options={[{ value: "estimate", label: t.estimate }, { value: "known", label: t.known }]} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            {leaseMode === "known" ? (
              <Num label={t.leasePay} value={leasePay} onChange={setLeasePay} prefix={sym} hint={t.perMonth} />
            ) : (
              <>
                <Num label={t.residual} value={residual} onChange={setResidual} suffix="%" hint={t.residualHint} />
                <Num label={t.mf} value={mf} onChange={setMf} hint={fmt(t.mfHint, { a: nf((parseNum(mf) || 0) * 2400, 2) })} />
              </>
            )}
            <Num label={t.leaseDown} value={leaseDown} onChange={setLeaseDown} prefix={sym} />
            <Num label={t.leaseFees} value={leaseFees} onChange={setLeaseFees} prefix={sym} hint={t.leaseFeesHint} />
            <Num label={t.dispo} value={dispo} onChange={setDispo} prefix={sym} />
            <Num label={t.extraMiles} value={extraMiles} onChange={setExtraMiles} prefix={sym} hint={t.extraMilesHint} />
          </div>
        </div>
        <div className="panel space-y-4">
          <div className="text-sm font-medium text-text-primary">{t.buy}</div>
          <div className="grid grid-cols-2 gap-4">
            <Num label={t.buyDown} value={buyDown} onChange={setBuyDown} prefix={sym} />
            <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />
            <Num label={t.loanMonths} value={loanMonths} onChange={setLoanMonths} />
            <Num label={t.buyFees} value={buyFees} onChange={setBuyFees} prefix={sym} hint={t.buyFeesHint} />
            <Num label={t.resale} value={resale} onChange={setResale} suffix="%" hint={t.resaleHint} />
            <Num label={t.opp} value={opp} onChange={setOpp} suffix="%" hint={t.oppHint} />
          </div>
        </div>
      </div>
      {r ? (
        <>
          <Headline label={leaseWins ? t.leaseCheaper : t.buyCheaper} value={cur.m(Math.abs(r.leaseTotal - r.buyAdj))} sub={fmt(t.overTerm, { n: r.n })} />
          <Stats className={statFit}>
            <Stat label={t.leaseMonthly} value={cur.m(r.monthly)} hint={r.parts ? fmt(t.leaseParts, { d: cur.m(r.parts.dep), f: cur.m(r.parts.fin) }) : undefined} />
            <Stat label={t.loanMonthly} value={cur.m(r.loanPay)} hint={fmt(t.loanHint, { v: cur.m(r.financed), n: r.lm })} />
            <Stat label={t.leaseCost} value={cur.m(r.leaseTotal)} />
            <Stat label={t.buyCost} value={cur.m(r.buyAdj)} hint={t.buyCostHint} />
          </Stats>
          <DataTable
            c={c}
            title={t.breakdown}
            head={[t.item, t.lease, t.buy]}
            rows={[
              [t.rowUpfront, cur.m((parseNum(leaseDown) || 0) + (parseNum(leaseFees) || 0)), cur.m(parseNum(buyDown) || 0)],
              [fmt(t.rowPayments, { n: r.n }), cur.m(r.monthly * r.n), cur.m(r.loanPay * Math.min(r.n, r.lm))],
              [t.rowEnd, cur.m((parseNum(dispo) || 0) + (parseNum(extraMiles) || 0)), "-"],
              [t.rowResale, "-", `-${cur.m(r.resaleV)}`],
              [t.rowOwed, "-", cur.m(r.owed)],
              [t.rowOpp, "-", cur.m(r.oppCost)],
              [t.rowTotal, cur.m(r.leaseTotal), cur.m(r.buyAdj)],
            ]}
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
