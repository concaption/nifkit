"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, Num, SplitBar, StackedBars, statFit } from "./_finance/ui";
import { monthlyScheme, yearlyScheme } from "./_finance-2/calc";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

/** SSY rate for Oct-Dec 2026 (Ministry of Finance notification, 30 Sep 2026), checked 2026-12-05. */
const SSY_RATE = "8.2";
const DEPOSIT_YEARS = 15,
  TERM = 21;

export default function SsyCalculator({ t, c }: ToolProps) {
  const cur = useCurrency("INR");
  const [deposit, setDeposit] = useState("100000");
  const [rate, setRate] = useState(SSY_RATE);
  const [age, setAge] = useState("2");
  const [startYear, setStartYear] = useState(String(new Date().getFullYear()));
  const [timing, setTiming] = useState<"yearly" | "monthly">("yearly");

  const r = useMemo(() => {
    const D = parseNum(deposit),
      i = (parseNum(rate) || 0) / 100;
    if (!(D > 0)) return null;
    const rows = (timing === "yearly" ? yearlyScheme : monthlyScheme)((y) => (y <= DEPOSIT_YEARS ? D : 0), i, TERM);
    const end = rows[TERM - 1].end;
    const invested = D * DEPOSIT_YEARS;
    return { rows, end, invested, interest: end - invested, D, at18: rows[Math.min(TERM, Math.max(1, 18 - (Math.round(parseNum(age)) || 0))) - 1]?.end };
  }, [deposit, rate, timing, age]);

  const A = Math.round(parseNum(age));
  const sy = Math.round(parseNum(startYear)) || new Date().getFullYear();
  const ageBad = !(A >= 0 && A <= 10);

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Num label={t.deposit} value={deposit} onChange={setDeposit} prefix={currencySymbol(cur.code)} hint={t.depositHint} />
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" hint={t.rateHint} />
        <Num label={t.age} value={age} onChange={setAge} hint={t.ageHint} />
        <Num label={t.startYear} value={startYear} onChange={setStartYear} />
        <Field label={t.timing} className="col-span-2">
          <Segmented value={timing} onChange={setTiming} label={t.timing} options={[{ value: "yearly", label: t.yearly }, { value: "monthly", label: t.monthly }]} />
        </Field>
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
      </Controls>
      {ageBad && <p className="text-sm text-semantic-warning">{t.ageWarn}</p>}
      {r ? (
        <>
          {(r.D > 150000 || r.D < 250) && <p className="text-sm text-semantic-warning">{t.limitWarn}</p>}
          <Headline label={t.maturity} value={cur.m(r.end)} sub={fmt(t.maturitySub, { y: sy + TERM, a: Number.isFinite(A) ? A + TERM : "-" })} copy={plain(r.end)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.invested} value={cur.m(r.invested)} hint={fmt(t.investedHint, { n: DEPOSIT_YEARS })} />
            <Stat label={t.interest} value={cur.m(r.interest)} hint={t.taxFree} />
            <Stat label={t.lastDeposit} value={String(sy + DEPOSIT_YEARS - 1)} hint={t.lastDepositHint} />
            {r.at18 !== undefined && !ageBad && <Stat label={t.at18} value={cur.m(r.at18 * 0.5)} hint={t.at18Hint} />}
          </Stats>
          <SplitBar a={r.invested} b={r.interest} aLabel={t.invested} bLabel={t.interest} />
          <StackedBars
            aLabel={t.invested}
            bLabel={t.interest}
            xLabel={t.year}
            data={(() => {
              let inv = 0;
              return r.rows.map((x) => {
                inv += x.deposit;
                return { x: String(x.year), a: inv, b: x.end - inv };
              });
            })()}
          />
          <DataTable
            c={c}
            title={t.table}
            head={[t.year, t.ageCol, t.depCol, t.intCol, t.balCol]}
            rows={r.rows.map((x) => [x.year, Number.isFinite(A) ? A + x.year : "-", cur.m(x.deposit), cur.m(x.interest), cur.m(x.end)])}
            csv={toCsv([[t.year, t.ageCol, t.depCol, t.intCol, t.balCol], ...r.rows.map((x) => [x.year, Number.isFinite(A) ? A + x.year : "", x.deposit.toFixed(2), x.interest.toFixed(2), x.end.toFixed(2)])])}
            filename="ssy-schedule.csv"
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
