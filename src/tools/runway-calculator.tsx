"use client";
import { useEffect, useMemo, useState } from "react";
import { Controls, Stat, Stats, MoreOptions, fmt, type ToolProps } from "./kit";
import { CurrencySelect, currencySymbol, useCurrency } from "./_finance-2/money";
import { DataTable, Headline, LineChart, Note, Num, nf, parseNum, pctOf, plain, toCsv, useUrlFields } from "./_tk-finance/ui";

const MAX = 120;

export default function RunwayCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [cash, setCash] = useState("600000");
  const [rev, setRev] = useState("25000");
  const [exp, setExp] = useState("70000");
  const [revG, setRevG] = useState("6");
  const [expG, setExpG] = useState("1");
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  useUrlFields({ cash: [cash, setCash], rev: [rev, setRev], exp: [exp, setExp], rg: [revG, setRevG], eg: [expG, setExpG] });

  const r = useMemo(() => {
    const C = parseNum(cash),
      R = parseNum(rev) || 0,
      E = parseNum(exp),
      rg = pctOf(revG) || 0,
      eg = pctOf(expG) || 0;
    if (!(C >= 0 && E >= 0)) return null;
    const burn = E - R;
    // Flat runway: no growth.
    const flat = burn > 0 ? C / burn : Infinity;
    // With growth: month-by-month until cash runs out or 10 years.
    const rows: { m: number; rev: number; exp: number; net: number; cash: number }[] = [];
    let cashLeft = C,
      rr = R,
      ee = E,
      out = Infinity,
      profitAt = burn <= 0 ? 0 : Infinity;
    for (let m = 1; m <= MAX; m++) {
      const net = rr - ee;
      cashLeft += net;
      rows.push({ m, rev: rr, exp: ee, net, cash: cashLeft });
      if (net >= 0 && profitAt === Infinity) profitAt = m;
      if (cashLeft < 0 && out === Infinity) {
        out = m - 1 + (cashLeft - net) / -net;
        break;
      }
      rr *= 1 + rg;
      ee *= 1 + eg;
    }
    return { burn, flat, out, profitAt, rows, alive: out === Infinity };
  }, [cash, rev, exp, revG, expG]);

  const sym = currencySymbol(cur.code);
  const dateIn = (months: number) => {
    if (!now || !Number.isFinite(months)) return "";
    const d = new Date(now.getFullYear(), now.getMonth() + Math.floor(months), now.getDate());
    return d.toLocaleDateString(undefined, { year: "numeric", month: "long" });
  };

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        <Num label={t.cash} value={cash} onChange={setCash} prefix={sym} />
        <Num label={t.rev} value={rev} onChange={setRev} prefix={sym} hint={t.perMonth} />
        <Num label={t.exp} value={exp} onChange={setExp} prefix={sym} hint={t.perMonth} />
      </Controls>
      <MoreOptions c={c} defaultOpen>
        <div className="grid items-start gap-4 sm:grid-cols-3">
          <Num label={t.revG} value={revG} onChange={setRevG} suffix="%" hint={t.growthHint} />
          <Num label={t.expG} value={expG} onChange={setExpG} suffix="%" hint={t.growthHint} />
          <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        </div>
      </MoreOptions>
      {r ? (
        <>
          <Headline
            label={r.alive ? t.alive : t.runway}
            value={r.alive ? (r.profitAt === 0 ? t.profitable : Number.isFinite(r.profitAt) ? fmt(t.profitIn, { n: r.profitAt }) : t.tenYears) : fmt(t.monthsVal, { n: nf(r.out, 1) })}
            sub={r.alive ? t.aliveSub : fmt(t.outSub, { d: dateIn(r.out) })}
            copy={r.alive ? undefined : plain(r.out, 4)}
            c={c}
          />
          <Stats>
            <Stat label={t.burn} value={cur.m0(Math.max(0, r.burn))} hint={r.burn <= 0 ? t.noBurn : t.burnHint} />
            <Stat label={t.flat} value={Number.isFinite(r.flat) ? fmt(t.monthsVal, { n: nf(r.flat, 1) }) : t.forever} hint={t.flatHint} />
            {Number.isFinite(r.profitAt) && r.profitAt > 0 && <Stat label={t.breakeven} value={dateIn(r.profitAt)} hint={fmt(t.monthN, { n: r.profitAt })} />}
          </Stats>
          <LineChart ariaLabel={t.chart} xLabels={r.rows.map((x) => String(x.m))} series={[{ label: t.cashCol, values: r.rows.map((x) => x.cash) }, { label: t.netCol, values: r.rows.map((x) => x.net), dashed: true }]} />
          <DataTable
            c={c}
            title={t.table}
            head={[t.monthCol, t.revCol, t.expCol, t.netCol, t.cashCol]}
            rows={r.rows.map((x) => [x.m, cur.m0(x.rev), cur.m0(x.exp), cur.m0(x.net), cur.m0(x.cash)])}
            csv={toCsv([[t.monthCol, t.revCol, t.expCol, t.netCol, t.cashCol], ...r.rows.map((x) => [x.m, x.rev.toFixed(2), x.exp.toFixed(2), x.net.toFixed(2), x.cash.toFixed(2)])])}
            filename="runway.csv"
          />
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
      <Note>{t.note}</Note>
    </div>
  );
}
