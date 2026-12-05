"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Stat, Stats, type ToolProps } from "./kit";
import { money, nf, parseNum, plain, toCsv } from "./_utilities/num";
import { DataTable, Headline, Num, StackedBars } from "./_utilities/ui";

const FREQ: Record<string, number> = { "1": 1, "2": 2, "4": 4, "12": 12, "52": 52, "365": 365, cont: Infinity };

export default function CompoundInterest({ t, c }: ToolProps) {
  const [p, setP] = useState("10000");
  const [rate, setRate] = useState("7");
  const [years, setYears] = useState("10");
  const [freq, setFreq] = useState("12");
  const [add, setAdd] = useState("200");
  const [addFreq, setAddFreq] = useState("12");
  const [timing, setTiming] = useState("end");

  const r = useMemo(() => {
    const P = parseNum(p),
      R = parseNum(rate) / 100,
      Y = parseNum(years),
      A = parseNum(add) || 0;
    if (!Number.isFinite(P) || !Number.isFinite(R) || !(Y > 0) || Y > 200) return null;
    const n = FREQ[freq];
    const ear = n === Infinity ? Math.exp(R) - 1 : Math.pow(1 + R / n, n) - 1;
    const k = +addFreq; // deposits per year
    // Step at the deposit frequency using the equivalent rate, so any mix of compounding and deposit frequency is exact.
    const rp = Math.pow(1 + ear, 1 / k) - 1;
    const steps = Math.round(Y * k);
    let bal = P,
      dep = P;
    const rows: { year: number; dep: number; interest: number; bal: number }[] = [];
    for (let i = 1; i <= steps; i++) {
      if (timing === "start") {
        bal += A;
        dep += A;
      }
      bal *= 1 + rp;
      if (timing === "end") {
        bal += A;
        dep += A;
      }
      if (i % k === 0 || i === steps) rows.push({ year: Math.ceil(i / k), dep, interest: bal - dep, bal });
    }
    return { bal, dep, interest: bal - dep, ear, rows };
  }, [p, rate, years, freq, add, addFreq, timing]);

  const freqOpts = [
    { value: "1", label: t.yearly },
    { value: "2", label: t.halfYearly },
    { value: "4", label: t.quarterly },
    { value: "12", label: t.monthly },
    { value: "52", label: t.weekly },
    { value: "365", label: t.daily },
  ];
  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Num label={t.principal} value={p} onChange={setP} />
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />
        <Num label={t.years} value={years} onChange={setYears} />
        <Select className="py-2.5 text-sm" label={t.compounding} value={freq} onChange={setFreq} options={[...freqOpts, { value: "cont", label: t.continuous }]} />
        <Num label={t.contribution} value={add} onChange={setAdd} />
        <Select className="py-2.5 text-sm" label={t.contributionFreq} value={addFreq} onChange={setAddFreq} options={freqOpts.filter((o) => o.value !== "365")} />
        <Select className="py-2.5 text-sm"
          label={t.timing}
          value={timing}
          onChange={setTiming}
          options={[
            { value: "end", label: t.endOfPeriod },
            { value: "start", label: t.startOfPeriod },
          ]}
        />
      </Controls>
      {r ? (
        <>
          <Headline label={t.futureValue} value={money(r.bal)} copy={plain(r.bal, 15)} c={c} />
          <Stats>
            <Stat label={t.totalDeposits} value={money(r.dep)} />
            <Stat label={t.totalInterest} value={money(r.interest)} />
            <Stat label={t.effectiveRate} value={`${nf(r.ear * 100, 4)}%`} />
            <Stat label={t.multiple} value={`${nf(r.dep > 0 ? r.bal / r.dep : NaN, 2)}x`} />
          </Stats>
          <StackedBars data={r.rows.map((x) => ({ x: String(x.year), a: x.dep, b: Math.max(0, x.interest) }))} aLabel={t.totalDeposits} bLabel={t.totalInterest} xLabel={t.year} />
          <DataTable
            c={c}
            title={t.byYear}
            head={[t.year, t.totalDeposits, t.totalInterest, t.balance]}
            rows={r.rows.map((x) => [x.year, money(x.dep), money(x.interest), money(x.bal)])}
            csv={toCsv([[t.year, t.totalDeposits, t.totalInterest, t.balance], ...r.rows.map((x) => [x.year, x.dep.toFixed(2), x.interest.toFixed(2), x.bal.toFixed(2)])])}
            filename="compound-interest.csv"
          />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
