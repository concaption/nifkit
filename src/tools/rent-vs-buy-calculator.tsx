"use client";
import { useMemo, useState } from "react";
import { Controls, MoreOptions, Stat, Stats, fmt, type ToolProps } from "./kit";
import { parseNum, toCsv } from "./_finance/num";
import { DataTable, Headline, LineChart, Num, statFit } from "./_finance/ui";
import { balanceAfter, pmt } from "./_finance-2/calc";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

type Y = { year: number; buyCost: number; rentCost: number; equity: number; buyWorth: number; rentWorth: number; value: number };

export default function RentVsBuyCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [price, setPrice] = useState("400000");
  const [downPct, setDown] = useState("20");
  const [rate, setRate] = useState("6.5");
  const [term, setTerm] = useState("30");
  const [taxPct, setTax] = useState("1.1");
  const [maintPct, setMaint] = useState("1");
  const [ins, setIns] = useState("1500");
  const [hoa, setHoa] = useState("0");
  const [buyClose, setBuyClose] = useState("3");
  const [sellCost, setSellCost] = useState("6");
  const [appr, setAppr] = useState("3");
  const [rent, setRent] = useState("2000");
  const [rentUp, setRentUp] = useState("3");
  const [rentIns, setRentIns] = useState("180");
  const [invest, setInvest] = useState("5");
  const [costUp, setCostUp] = useState("2.5");
  const [years, setYears] = useState("10");

  const r = useMemo(() => {
    const P = parseNum(price),
      R0 = parseNum(rent),
      H = Math.round(parseNum(years));
    if (!(P > 0 && R0 > 0 && H >= 1 && H <= 50)) return null;
    const v = (s: string) => (parseNum(s) || 0) / 100;
    const down = P * v(downPct);
    const loan = P - down;
    const n = (parseNum(term) || 30) * 12;
    const i = v(rate) / 12;
    const pay = loan > 0 ? pmt(loan, i, n) : 0;
    const inv = Math.pow(1 + v(invest), 1 / 12) - 1;
    const closeBuy = P * v(buyClose);
    // Each side starts with the same cash: the buyer spends it on down payment + closing, the renter invests it.
    let rentPort = down + closeBuy,
      buyPort = 0,
      value = P,
      rentM = R0,
      fixedUp = 1,
      buyCum = down + closeBuy,
      rentCum = 0,
      breakEven: number | null = null;
    const rows: Y[] = [];
    for (let y = 1; y <= H; y++) {
      for (let m = 1; m <= 12; m++) {
        const k = (y - 1) * 12 + m;
        const mortgage = k <= n ? pay : 0;
        const own = mortgage + (value * v(taxPct)) / 12 + (value * v(maintPct)) / 12 + ((parseNum(ins) || 0) * fixedUp) / 12 + (parseNum(hoa) || 0) * fixedUp;
        const rnt = rentM + ((parseNum(rentIns) || 0) * fixedUp) / 12;
        buyCum += own;
        rentCum += rnt;
        // Whoever pays less that month invests the difference.
        rentPort = rentPort * (1 + inv) + Math.max(0, own - rnt);
        buyPort = buyPort * (1 + inv) + Math.max(0, rnt - own);
        value *= Math.pow(1 + v(appr), 1 / 12);
      }
      rentM *= 1 + v(rentUp);
      fixedUp *= 1 + v(costUp);
      const bal = balanceAfter(loan, i, pay, Math.min(y * 12, n));
      const equity = value * (1 - v(sellCost)) - bal;
      const buyWorth = equity + buyPort;
      if (breakEven === null && buyWorth >= rentPort) breakEven = y;
      rows.push({ year: y, buyCost: buyCum, rentCost: rentCum, equity, buyWorth, rentWorth: rentPort, value });
    }
    const last = rows[rows.length - 1];
    return { rows, last, breakEven, pay, H };
  }, [price, downPct, rate, term, taxPct, maintPct, ins, hoa, buyClose, sellCost, appr, rent, rentUp, rentIns, invest, costUp, years]);

  const sym = currencySymbol(cur.code);
  const diff = r ? r.last.buyWorth - r.last.rentWorth : 0;

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        <Num label={t.years} value={years} onChange={setYears} suffix={t.yr} hint={t.yearsHint} />
        <Num label={t.price} value={price} onChange={setPrice} prefix={sym} />
        <Num label={t.rent} value={rent} onChange={setRent} prefix={sym} hint={t.perMonth} />
        <Num label={t.down} value={downPct} onChange={setDown} suffix="%" />
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />
        <Num label={t.appr} value={appr} onChange={setAppr} suffix="%" hint={t.perYear} />
        <Num label={t.rentUp} value={rentUp} onChange={setRentUp} suffix="%" hint={t.perYear} />
      </Controls>
      <MoreOptions c={c}>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Num label={t.term} value={term} onChange={setTerm} suffix={t.yr} />
          <Num label={t.tax} value={taxPct} onChange={setTax} suffix="%" hint={t.ofValue} />
          <Num label={t.maint} value={maintPct} onChange={setMaint} suffix="%" hint={t.ofValue} />
          <Num label={t.ins} value={ins} onChange={setIns} prefix={sym} hint={t.perYear} />
          <Num label={t.hoa} value={hoa} onChange={setHoa} prefix={sym} hint={t.perMonth} />
          <Num label={t.buyClose} value={buyClose} onChange={setBuyClose} suffix="%" />
          <Num label={t.sellCost} value={sellCost} onChange={setSellCost} suffix="%" />
          <Num label={t.rentIns} value={rentIns} onChange={setRentIns} prefix={sym} hint={t.perYear} />
          <Num label={t.invest} value={invest} onChange={setInvest} suffix="%" hint={t.investHint} />
          <Num label={t.costUp} value={costUp} onChange={setCostUp} suffix="%" hint={t.costUpHint} />
        </div>
      </MoreOptions>
      {r ? (
        <>
          <Headline
            label={fmt(diff >= 0 ? t.buyAhead : t.rentAhead, { y: r.H })}
            value={cur.m(Math.abs(diff))}
            sub={r.breakEven ? fmt(t.breakEven, { y: r.breakEven }) : t.noBreakEven}
          />
          <Stats className={statFit}>
            <Stat label={t.buyWorth} value={cur.m(r.last.buyWorth)} hint={t.buyWorthHint} />
            <Stat label={t.rentWorth} value={cur.m(r.last.rentWorth)} hint={t.rentWorthHint} />
            <Stat label={t.mortgagePay} value={cur.m(r.pay)} hint={t.perMonth} />
            <Stat label={t.homeValue} value={cur.m(r.last.value)} hint={fmt(t.afterYears, { y: r.H })} />
          </Stats>
          <LineChart
            ariaLabel={t.chart}
            xLabels={r.rows.map((x) => String(x.year))}
            series={[
              { label: t.buyWorth, values: r.rows.map((x) => x.buyWorth) },
              { label: t.rentWorth, values: r.rows.map((x) => x.rentWorth) },
            ]}
            marker={r.breakEven ? { x: r.breakEven - 1, label: t.breakEvenShort } : undefined}
          />
          <DataTable
            c={c}
            title={t.table}
            head={[t.yearCol, t.buyPaid, t.rentPaid, t.equity, t.buyWorth, t.rentWorth]}
            rows={r.rows.map((x) => [x.year, cur.m(x.buyCost), cur.m(x.rentCost), cur.m(x.equity), cur.m(x.buyWorth), cur.m(x.rentWorth)])}
            csv={toCsv([[t.yearCol, t.buyPaid, t.rentPaid, t.equity, t.buyWorth, t.rentWorth], ...r.rows.map((x) => [x.year, x.buyCost.toFixed(2), x.rentCost.toFixed(2), x.equity.toFixed(2), x.buyWorth.toFixed(2), x.rentWorth.toFixed(2)])])}
            filename="rent-vs-buy.csv"
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
