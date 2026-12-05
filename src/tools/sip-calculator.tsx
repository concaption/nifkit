"use client";
import { useMemo, useState } from "react";
import { Controls, Stat, Stats, type ToolProps } from "./kit";
import { money, nf, parseNum, plain, toCsv } from "./_utilities/num";
import { DataTable, Headline, Num, StackedBars } from "./_utilities/ui";

export default function SipCalculator({ t, c }: ToolProps) {
  const [monthly, setMonthly] = useState("5000");
  const [rate, setRate] = useState("12");
  const [years, setYears] = useState("10");
  const [stepUp, setStepUp] = useState("0");
  const [lump, setLump] = useState("0");

  const r = useMemo(() => {
    const M = parseNum(monthly),
      R = parseNum(rate) / 100,
      Y = parseNum(years),
      S = (parseNum(stepUp) || 0) / 100,
      L = parseNum(lump) || 0;
    if (!(M >= 0) || !Number.isFinite(R) || !(Y > 0) || Y > 100 || (M === 0 && L === 0)) return null;
    // Common SIP convention: monthly rate = annual / 12, instalment at the start of each month.
    const i = R / 12;
    const months = Math.round(Y * 12);
    let bal = L,
      inv = L,
      sip = M;
    const rows: { y: number; inv: number; bal: number }[] = [];
    for (let m = 1; m <= months; m++) {
      bal += sip;
      inv += sip;
      bal *= 1 + i;
      if (m % 12 === 0 || m === months) {
        rows.push({ y: Math.ceil(m / 12), inv, bal });
        sip *= 1 + S;
      }
    }
    // XIRR-free sanity number: absolute return.
    return { bal, inv, gain: bal - inv, rows, lastSip: sip / (1 + S) };
  }, [monthly, rate, years, stepUp, lump]);

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Num label={t.monthly} value={monthly} onChange={setMonthly} />
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />
        <Num label={t.years} value={years} onChange={setYears} />
        <Num label={t.stepUp} value={stepUp} onChange={setStepUp} suffix="%" hint={t.stepUpHint} />
        <Num label={t.lumpsum} value={lump} onChange={setLump} hint={t.lumpsumHint} />
      </Controls>
      {r ? (
        <>
          <Headline label={t.futureValue} value={money(r.bal)} copy={plain(r.bal, 15)} c={c} />
          <Stats>
            <Stat label={t.invested} value={money(r.inv)} />
            <Stat label={t.gains} value={money(r.gain)} />
            <Stat label={t.absoluteReturn} value={`${nf(r.inv > 0 ? (r.gain / r.inv) * 100 : NaN, 2)}%`} />
            {parseNum(stepUp) > 0 && <Stat label={t.lastInstalment} value={money(r.lastSip)} />}
          </Stats>
          <StackedBars data={r.rows.map((x) => ({ x: String(x.y), a: x.inv, b: Math.max(0, x.bal - x.inv) }))} aLabel={t.invested} bLabel={t.gains} xLabel={t.year} />
          <DataTable
            c={c}
            title={t.byYear}
            head={[t.year, t.invested, t.gains, t.value]}
            rows={r.rows.map((x) => [x.y, money(x.inv), money(x.bal - x.inv), money(x.bal)])}
            csv={toCsv([[t.year, t.invested, t.gains, t.value], ...r.rows.map((x) => [x.y, x.inv.toFixed(2), (x.bal - x.inv).toFixed(2), x.bal.toFixed(2)])])}
            filename="sip-growth.csv"
          />
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
