"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { parseNum, toCsv } from "./_finance/num";
import { DataTable, Headline, LineChart, Num, statFit } from "./_finance/ui";
import { pmt } from "./_finance-2/calc";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

export default function RefinanceCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [bal, setBal] = useState("280000");
  const [curRate, setCurRate] = useState("7.25");
  const [left, setLeft] = useState("26");
  const [newRate, setNewRate] = useState("6");
  const [newTerm, setNewTerm] = useState("30");
  const [costs, setCosts] = useState("5000");
  const [points, setPoints] = useState("0");
  const [cashOut, setCashOut] = useState("0");
  const [how, setHow] = useState<"cash" | "roll">("cash");

  const r = useMemo(() => {
    const B = parseNum(bal),
      n1 = Math.round((parseNum(left) || 0) * 12),
      n2 = Math.round((parseNum(newTerm) || 0) * 12);
    if (!(B > 0 && n1 > 0 && n2 > 0)) return null;
    const i1 = (parseNum(curRate) || 0) / 100 / 12,
      i2 = (parseNum(newRate) || 0) / 100 / 12;
    const out = parseNum(cashOut) || 0;
    const fees = (parseNum(costs) || 0) + ((B + out) * (parseNum(points) || 0)) / 100;
    const newBal = B + out + (how === "roll" ? fees : 0);
    const p1 = pmt(B, i1, n1),
      p2 = pmt(newBal, i2, n2);
    const save = p1 - p2;
    const int1 = p1 * n1 - B,
      int2 = p2 * n2 - newBal;
    const upfront = how === "cash" ? fees : 0;
    // Break-even: months until cumulative payment savings cover the cash paid up front (or, when costs are rolled in,
    // until the lower payment and extra balance net out against staying put). Track both loans month by month.
    let b1 = B,
      b2 = newBal,
      breakEven: number | null = null;
    const pts: { m: number; net: number }[] = [];
    const H = Math.max(n1, n2);
    let cumSave = -upfront;
    for (let m = 1; m <= H; m++) {
      const pay1 = m <= n1 ? Math.min(p1, b1 * (1 + i1)) : 0;
      const pay2 = m <= n2 ? Math.min(p2, b2 * (1 + i2)) : 0;
      b1 = Math.max(0, b1 * (1 + i1) - pay1);
      b2 = Math.max(0, b2 * (1 + i2) - pay2);
      cumSave += pay1 - pay2;
      // Net position: payments saved so far minus cash paid, plus difference in what is still owed (minus cash-out taken).
      const net = cumSave + (b1 - b2) + out;
      if (breakEven === null && net >= 0 && m > 0) breakEven = m;
      if (m % 12 === 0 || m === H) pts.push({ m, net });
    }
    return { B, p1, p2, save, int1, int2, fees, newBal, breakEven, pts, total1: p1 * n1, total2: p2 * n2 + upfront, simpleBe: save > 0 && fees > 0 ? fees / save : NaN, n1, n2 };
  }, [bal, curRate, left, newRate, newTerm, costs, points, cashOut, how]);

  const sym = currencySymbol(cur.code);
  const ym = (m: number) => fmt(t.ymVal, { y: Math.floor(m / 12), m: m % 12 });

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        <Num label={t.bal} value={bal} onChange={setBal} prefix={sym} />
        <Num label={t.curRate} value={curRate} onChange={setCurRate} suffix="%" />
        <Num label={t.left} value={left} onChange={setLeft} suffix={t.yr} />
        <Num label={t.newRate} value={newRate} onChange={setNewRate} suffix="%" />
        <Num label={t.newTerm} value={newTerm} onChange={setNewTerm} suffix={t.yr} />
        <Num label={t.costs} value={costs} onChange={setCosts} prefix={sym} hint={t.costsHint} />
        <Num label={t.points} value={points} onChange={setPoints} suffix="%" hint={t.pointsHint} />
        <Num label={t.cashOut} value={cashOut} onChange={setCashOut} prefix={sym} hint={t.cashOutHint} />
        <Field label={t.how} className="col-span-2">
          <Segmented value={how} onChange={setHow} label={t.how} options={[{ value: "cash", label: t.payCash }, { value: "roll", label: t.roll }]} />
        </Field>
      </Controls>
      {r ? (
        <>
          <Headline
            label={r.save >= 0 ? t.saves : t.costsMore}
            value={cur.m(Math.abs(r.save))}
            sub={r.breakEven ? fmt(t.beSub, { t: ym(r.breakEven) }) : t.noBe}
          />
          <Stats className={statFit}>
            <Stat label={t.oldPay} value={cur.m(r.p1)} hint={t.piOnly} />
            <Stat label={t.newPay} value={cur.m(r.p2)} hint={fmt(t.newBalHint, { v: cur.m(r.newBal) })} />
            <Stat label={t.intOld} value={cur.m(r.int1)} hint={fmt(t.overLeft, { n: r.n1 })} />
            <Stat label={t.intNew} value={cur.m(r.int2)} hint={fmt(t.overLeft, { n: r.n2 })} />
            <Stat label={t.simpleBe} value={Number.isFinite(r.simpleBe) ? ym(Math.ceil(r.simpleBe)) : "-"} hint={t.simpleBeHint} />
            <Stat label={t.lifetime} value={cur.m(r.total1 - r.total2)} hint={t.lifetimeHint} />
          </Stats>
          {r.n2 > r.n1 && <p className="text-sm text-text-secondary">{t.longer}</p>}
          <LineChart ariaLabel={t.chart} xLabels={["0", ...r.pts.map((x) => String(Math.round(x.m / 12)))]} series={[{ label: t.netGain, values: [-r.fees, ...r.pts.map((x) => x.net)] }]} />
          <DataTable
            c={c}
            title={t.table}
            head={[t.yearCol, t.netGain]}
            rows={r.pts.map((x) => [Math.ceil(x.m / 12), cur.m(x.net)])}
            csv={toCsv([[t.yearCol, t.netGain], ...r.pts.map((x) => [Math.ceil(x.m / 12), x.net.toFixed(2)])])}
            filename="refinance-break-even.csv"
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
