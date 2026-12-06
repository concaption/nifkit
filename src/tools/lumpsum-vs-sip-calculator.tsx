"use client";
import { useMemo, useState } from "react";
import { Controls, Stat, Stats, MoreOptions, fmt, type ToolProps } from "./kit";
import { CurrencySelect, currencySymbol, useCurrency } from "./_finance-2/money";
import { lumpFv, sipFv } from "./_tk-finance/calc";
import { DataTable, Headline, LineChart, Note, Num, nf, parseNum, pctOf, plain, toCsv, useUrlFields } from "./_tk-finance/ui";

export default function LumpsumVsSipCalculator({ t, c }: ToolProps) {
  const cur = useCurrency("INR");
  const [amount, setAmount] = useState("600000");
  const [years, setYears] = useState("10");
  const [rate, setRate] = useState("12");
  const [spread, setSpread] = useState("");
  useUrlFields({ amt: [amount, setAmount], n: [years, setYears], r: [rate, setRate], sm: [spread, setSpread] });

  const r = useMemo(() => {
    const A = parseNum(amount),
      Y = parseNum(years),
      R = pctOf(rate);
    if (!(A > 0 && Y > 0 && Y <= 60 && Number.isFinite(R))) return null;
    const total = Math.round(Y * 12);
    const sm = Math.min(total, Math.max(1, Math.round(parseNum(spread) || total)));
    const monthly = A / sm;
    // SIP months after the last instalment keep growing at the same monthly rate.
    const sipAt = (mo: number) => {
      const paid = Math.min(mo, sm);
      return sipFv(monthly, R, paid) * Math.pow(1 + R / 12, mo - paid);
    };
    const rows = Array.from({ length: Math.ceil(Y) }, (_, i) => {
      const yy = Math.min(i + 1, Y);
      return { y: yy, lump: lumpFv(A, R, yy), sip: sipAt(Math.round(yy * 12)), invested: Math.min(Math.round(yy * 12), sm) * monthly };
    });
    const lump = lumpFv(A, R, Y),
      sip = sipAt(total);
    return { A, monthly, sm, lump, sip, rows, diff: lump - sip };
  }, [amount, years, rate, spread]);

  const sym = currencySymbol(cur.code);

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        <Num label={t.amount} value={amount} onChange={setAmount} prefix={sym} hint={t.amountHint} />
        <Num label={t.years} value={years} onChange={setYears} />
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />
      </Controls>
      <MoreOptions c={c}>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Num label={t.spread} value={spread} onChange={setSpread} placeholder={years ? String(Math.round((parseNum(years) || 0) * 12)) : ""} hint={t.spreadHint} />
          <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        </div>
      </MoreOptions>
      {r ? (
        <>
          <Headline
            label={r.diff >= 0 ? t.lumpWins : t.sipWins}
            value={cur.m0(Math.abs(r.diff))}
            sub={fmt(t.winSub, { n: years, r: rate })}
            copy={plain(Math.abs(r.diff))}
            c={c}
          />
          <Stats>
            <Stat label={t.lump} value={cur.m0(r.lump)} hint={fmt(t.lumpHint, { v: cur.m0(r.A) })} />
            <Stat label={t.sip} value={cur.m0(r.sip)} hint={fmt(t.sipHint, { v: cur.m0(r.monthly), n: r.sm })} />
            <Stat label={t.lumpGain} value={cur.m0(r.lump - r.A)} />
            <Stat label={t.sipGain} value={cur.m0(r.sip - r.A)} />
          </Stats>
          <LineChart
            ariaLabel={t.chart}
            xLabels={r.rows.map((x) => nf(x.y, 1))}
            series={[
              { label: t.lump, values: r.rows.map((x) => x.lump) },
              { label: t.sip, values: r.rows.map((x) => x.sip), dashed: true },
            ]}
          />
          <DataTable
            c={c}
            title={t.table}
            head={[t.yearCol, t.sipInvested, t.lump, t.sip]}
            rows={r.rows.map((x) => [nf(x.y, 2), cur.m0(x.invested), cur.m0(x.lump), cur.m0(x.sip)])}
            csv={toCsv([[t.yearCol, t.sipInvested, t.lump, t.sip], ...r.rows.map((x) => [x.y, x.invested.toFixed(2), x.lump.toFixed(2), x.sip.toFixed(2)])])}
            filename="lumpsum-vs-sip.csv"
          />
          <Note>{t.why}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
      <Note>{t.note}</Note>
    </div>
  );
}
