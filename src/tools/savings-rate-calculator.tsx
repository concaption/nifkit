"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain } from "./_finance/num";
import { DataTable, Headline, LineChart, Num, statFit } from "./_finance/ui";
import { yearsToFi } from "./_finance-2/calc";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

export default function SavingsRateCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [income, setIncome] = useState("5000");
  const [mode, setMode] = useState<"save" | "spend">("save");
  const [save, setSave] = useState("1250");
  const [spend, setSpend] = useState("3750");
  const [have, setHave] = useState("20000");
  const [ret, setRet] = useState("5");
  const [wr, setWr] = useState("4");

  const r = useMemo(() => {
    const I = parseNum(income);
    if (!(I > 0)) return null;
    const S = mode === "save" ? parseNum(save) || 0 : I - (parseNum(spend) || 0);
    const rate = S / I;
    const g = (parseNum(ret) || 0) / 100,
      w = (parseNum(wr) || 4) / 100;
    const startMult = (parseNum(have) || 0) / (I * 12);
    const yrs = yearsToFi(rate, g, w, startMult);
    const spendY = (I - S) * 12;
    const target = spendY / w;
    const table = [5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80].map((p) => ({ p, y: yearsToFi(p / 100, g, w, startMult) }));
    const path: number[] = [];
    let b = parseNum(have) || 0;
    const H = Number.isFinite(yrs) ? Math.min(60, Math.ceil(yrs)) : 40;
    for (let y = 0; y <= H; y++) {
      path.push(b);
      b = b * (1 + g) + Math.max(0, S) * 12;
    }
    return { I, S, rate, yrs, spendY, target, table, path };
  }, [income, mode, save, spend, have, ret, wr]);

  const sym = currencySymbol(cur.code);

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        <Num label={t.income} value={income} onChange={setIncome} prefix={sym} hint={t.incomeHint} />
        <Field label={t.enter}>
          <Segmented value={mode} onChange={setMode} label={t.enter} options={[{ value: "save", label: t.savings }, { value: "spend", label: t.spending }]} />
        </Field>
        {mode === "save" ? <Num label={t.save} value={save} onChange={setSave} prefix={sym} hint={t.perMonth} /> : <Num label={t.spend} value={spend} onChange={setSpend} prefix={sym} hint={t.perMonth} />}
        <Num label={t.have} value={have} onChange={setHave} prefix={sym} />
        <Num label={t.ret} value={ret} onChange={setRet} suffix="%" hint={t.retHint} />
        <Num label={t.wr} value={wr} onChange={setWr} suffix="%" hint={t.wrHint} />
      </Controls>
      {r ? (
        <>
          <Headline label={t.rate} value={`${nf(r.rate * 100, 1)}%`} sub={fmt(t.rateSub, { s: cur.m(r.S), i: cur.m(r.I) })} copy={plain(r.rate * 100, 6)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.fiYears} value={Number.isFinite(r.yrs) ? fmt(t.yearsVal, { n: nf(r.yrs, 1) }) : t.never} hint={t.fiHint} />
            <Stat label={t.target} value={cur.m(r.target)} hint={fmt(t.targetHint, { e: cur.m(r.spendY) })} />
            <Stat label={t.yearly} value={cur.m(r.S * 12)} />
            <Stat label={t.spendYear} value={cur.m(r.spendY)} />
          </Stats>
          {r.rate < 0 && <p className="text-sm text-semantic-warning">{t.negative}</p>}
          {r.path.length > 2 && (
            <LineChart
              ariaLabel={t.chart}
              xLabels={r.path.map((_, i) => String(i))}
              series={[
                { label: t.portfolio, values: r.path },
                { label: t.target, values: r.path.map(() => r.target), dashed: true },
              ]}
            />
          )}
          <DataTable c={c} title={t.table} head={[t.rateCol, t.yearsCol]} rows={r.table.map((x) => [`${x.p}%`, Number.isFinite(x.y) ? nf(x.y, 1) : "-"])} />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
