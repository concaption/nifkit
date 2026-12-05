"use client";
import { useMemo, useState } from "react";
import { Stat, Stats, Controls, fmt, type ToolProps } from "./kit";
import { parseNum, plain, toCsv } from "./_finance/num";
import { Chips, DataTable, Headline, Num, StackedBars, statFit } from "./_finance/ui";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

export default function NpsCalculator({ t, c }: ToolProps) {
  const cur = useCurrency("INR");
  const [age, setAge] = useState("30");
  const [retire, setRetire] = useState("60");
  const [monthly, setMonthly] = useState("5000");
  const [step, setStep] = useState("5");
  const [have, setHave] = useState("0");
  const [ret, setRet] = useState("10");
  const [annPct, setAnnPct] = useState("20");
  const [annRate, setAnnRate] = useState("6");

  const r = useMemo(() => {
    const A = Math.round(parseNum(age)),
      R = Math.round(parseNum(retire)),
      M = parseNum(monthly) || 0;
    if (!(A >= 18 && R > A && R <= 85) || !(M >= 0)) return null;
    const i = Math.pow(1 + (parseNum(ret) || 0) / 100, 1 / 12) - 1;
    const g = (parseNum(step) || 0) / 100;
    let bal = parseNum(have) || 0,
      contrib = M,
      invested = bal;
    const rows: { age: number; c: number; end: number; inv: number }[] = [];
    for (let a = A; a < R; a++) {
      let cy = 0;
      for (let m = 0; m < 12; m++) {
        bal = (bal + contrib) * (1 + i);
        cy += contrib;
      }
      invested += cy;
      rows.push({ age: a + 1, c: cy, end: bal, inv: invested });
      contrib *= 1 + g;
    }
    const ap = Math.min(100, Math.max(0, parseNum(annPct) || 0)) / 100;
    const annuity = bal * ap;
    const lump = bal - annuity;
    const pension = (annuity * (parseNum(annRate) || 0)) / 100 / 12;
    return { rows, corpus: bal, invested, gain: bal - invested, annuity, lump, pension, ap, R };
  }, [age, retire, monthly, step, have, ret, annPct, annRate]);

  const sym = currencySymbol(cur.code);

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Num label={t.age} value={age} onChange={setAge} />
        <Num label={t.retire} value={retire} onChange={setRetire} hint={t.retireHint} />
        <Num label={t.monthly} value={monthly} onChange={setMonthly} prefix={sym} hint={t.monthlyHint} />
        <Num label={t.step} value={step} onChange={setStep} suffix="%" hint={t.stepHint} />
        <Num label={t.have} value={have} onChange={setHave} prefix={sym} />
        <Num label={t.ret} value={ret} onChange={setRet} suffix="%" hint={t.retHint} />
        <Num label={t.annPct} value={annPct} onChange={setAnnPct} suffix="%" hint={t.annPctHint} />
        <Num label={t.annRate} value={annRate} onChange={setAnnRate} suffix="%" hint={t.annRateHint} />
        <div className="col-span-2 lg:col-span-4">
          <Chips label={t.quickRet} items={["8", "10", "12"].map((v) => ({ label: `${v}%`, value: v }))} onPick={setRet} />
        </div>
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
      </Controls>
      {r ? (
        <>
          <Headline label={fmt(t.corpus, { a: r.R })} value={cur.m(r.corpus)} sub={fmt(t.corpusSub, { i: cur.m(r.invested), g: cur.m(r.gain) })} copy={plain(r.corpus)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.pension} value={cur.m(r.pension)} hint={t.pensionHint} />
            <Stat label={t.lump} value={cur.m(r.lump)} hint={fmt(t.lumpHint, { p: Math.round((1 - r.ap) * 100) })} />
            <Stat label={t.annuity} value={cur.m(r.annuity)} hint={fmt(t.annuityHint, { p: Math.round(r.ap * 100) })} />
            <Stat label={t.invested} value={cur.m(r.invested)} />
          </Stats>
          {r.ap < 0.2 && <p className="text-sm text-semantic-warning">{t.minWarn}</p>}
          <StackedBars aLabel={t.invested} bLabel={t.growth} xLabel={t.ageCol} data={r.rows.map((x) => ({ x: String(x.age), a: x.inv, b: x.end - x.inv }))} />
          <DataTable
            c={c}
            title={t.table}
            head={[t.ageCol, t.contribCol, t.investedCol, t.balCol]}
            rows={r.rows.map((x) => [x.age, cur.m(x.c), cur.m(x.inv), cur.m(x.end)])}
            csv={toCsv([[t.ageCol, t.contribCol, t.investedCol, t.balCol], ...r.rows.map((x) => [x.age, x.c.toFixed(2), x.inv.toFixed(2), x.end.toFixed(2)])])}
            filename="nps-projection.csv"
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
