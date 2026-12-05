"use client";
import { useMemo, useState } from "react";
import { Check, Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, Num, SplitBar, StackedBars, statFit } from "./_finance/ui";
import { monthlyScheme, yearlyScheme } from "./_finance-2/calc";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

/** PPF rate for Oct-Dec 2026 (Ministry of Finance notification, 30 Sep 2026), checked 2026-12-05. */
const PPF_RATE = "7.1";

export default function PpfCalculator({ t, c }: ToolProps) {
  const cur = useCurrency("INR");
  const [deposit, setDeposit] = useState("150000");
  const [rate, setRate] = useState(PPF_RATE);
  const [ext, setExt] = useState("0");
  const [extContrib, setExtContrib] = useState(true);
  const [timing, setTiming] = useState<"yearly" | "monthly">("yearly");
  const [startYear, setStartYear] = useState(String(new Date().getFullYear()));

  const r = useMemo(() => {
    const D = parseNum(deposit),
      i = (parseNum(rate) || 0) / 100,
      E = Math.max(0, Math.round(parseNum(ext) || 0));
    if (!(D > 0) || !(i >= 0)) return null;
    const years = 15 + E;
    const dep = (y: number) => (y <= 15 || extContrib ? D : 0);
    const rows = (timing === "yearly" ? yearlyScheme : monthlyScheme)(dep, i, years);
    const end = rows[rows.length - 1].end;
    const invested = rows.reduce((s, x) => s + x.deposit, 0);
    return { rows, end, invested, interest: end - invested, years, D };
  }, [deposit, rate, ext, extContrib, timing]);

  const sy = Math.round(parseNum(startYear)) || new Date().getFullYear();
  const fy = (y: number) => `${sy + y - 1}-${String((sy + y) % 100).padStart(2, "0")}`;

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Num label={t.deposit} value={deposit} onChange={setDeposit} prefix={currencySymbol(cur.code)} hint={t.depositHint} />
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" hint={t.rateHint} />
        <Num label={t.startYear} value={startYear} onChange={setStartYear} hint={t.startYearHint} />
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        <Field label={t.timing} className="col-span-2">
          <Segmented value={timing} onChange={setTiming} label={t.timing} options={[{ value: "yearly", label: t.yearly }, { value: "monthly", label: t.monthly }]} />
        </Field>
        <Field label={t.ext}>
          <Segmented value={ext} onChange={setExt} label={t.ext} options={["0", "5", "10", "15"].map((v) => ({ value: v, label: v === "0" ? t.none : `+${v}` }))} />
        </Field>
        {ext !== "0" && <Check label={t.extContrib} v={extContrib} set={setExtContrib} />}
      </Controls>
      {r ? (
        <>
          {(r.D > 150000 || r.D < 500) && <p className="text-sm text-semantic-warning">{t.limitWarn}</p>}
          <Headline label={fmt(t.maturity, { y: r.years })} value={cur.m(r.end)} sub={fmt(t.maturitySub, { f: fy(r.years) })} copy={plain(r.end)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.invested} value={cur.m(r.invested)} />
            <Stat label={t.interest} value={cur.m(r.interest)} hint={t.taxFree} />
            <Stat label={t.multiple} value={`${(r.end / r.invested).toFixed(2)}x`} />
          </Stats>
          <SplitBar a={r.invested} b={r.interest} aLabel={t.invested} bLabel={t.interest} />
          <StackedBars aLabel={t.invested} bLabel={t.interest} xLabel={t.year} data={(() => {
            let inv = 0;
            return r.rows.map((x) => {
              inv += x.deposit;
              return { x: String(x.year), a: inv, b: x.end - inv };
            });
          })()} />
          <DataTable
            c={c}
            title={t.table}
            head={[t.year, t.fyCol, t.depCol, t.intCol, t.balCol]}
            rows={r.rows.map((x) => [x.year, fy(x.year), cur.m(x.deposit), cur.m(x.interest), cur.m(x.end)])}
            csv={toCsv([[t.year, t.fyCol, t.depCol, t.intCol, t.balCol], ...r.rows.map((x) => [x.year, fy(x.year), x.deposit.toFixed(2), x.interest.toFixed(2), x.end.toFixed(2)])])}
            filename="ppf-schedule.csv"
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
