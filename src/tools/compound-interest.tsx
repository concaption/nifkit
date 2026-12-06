"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, PresetCards, Presets, Stat, Stats, fmt, usePresets, useUrlState, type ToolProps } from "./kit";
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
  const [infl, setInfl] = useState("");
  const [step, setStep] = useState("");
  // Every input in the URL (defaults left out), so a scenario can be bookmarked or shared.
  const numParam = (v: string) => (Number.isFinite(parseNum(v)) ? v.slice(0, 20) : null);
  useUrlState({
    p: { value: p.trim(), set: setP, default: "10000", parse: numParam },
    rate: { value: rate.trim(), set: setRate, default: "7", parse: numParam },
    years: { value: years.trim(), set: setYears, default: "10", parse: numParam },
    freq: { value: freq, set: setFreq, default: "12", parse: (v) => (v in FREQ ? v : null) },
    add: { value: add.trim(), set: setAdd, default: "200", parse: numParam },
    af: { value: addFreq, set: setAddFreq, default: "12", parse: (v) => (["1", "2", "4", "12", "52"].includes(v) ? v : null) },
    at: { value: timing, set: setTiming, default: "end", parse: (v) => (v === "start" || v === "end" ? v : null) },
    infl: { value: infl.trim(), set: setInfl, default: "", parse: numParam },
    step: { value: step.trim(), set: setStep, default: "", parse: numParam },
  });

  // Typical scenarios; the rates are rough long-run assumptions, edit them to match your account.
  const presets = usePresets(
    [
      { id: "savings", label: t.pSavings, hint: t.pSavingsHint, values: { rate: "4.5", freq: "365", years: "5", add: "200", addFreq: "12", step: "", infl: "" } },
      { id: "cd", label: t.pCd, hint: t.pCdHint, values: { rate: "4", freq: "12", years: "1", add: "0", step: "", infl: "" } },
      { id: "index-fund", label: t.pIndex, hint: t.pIndexHint, values: { rate: "7", freq: "1", years: "20", add: "500", addFreq: "12", step: "", infl: "" } },
      { id: "retirement", label: t.pRetire, hint: t.pRetireHint, values: { rate: "7", freq: "1", years: "30", add: "500", addFreq: "12", step: "3", infl: "2.5" } },
    ],
    { rate: [rate, setRate], freq: [freq, setFreq], years: [years, setYears], add: [add, setAdd], addFreq: [addFreq, setAddFreq], step: [step, setStep], infl: [infl, setInfl] },
  );

  const r = useMemo(() => {
    const P = parseNum(p),
      R = parseNum(rate) / 100,
      Y = parseNum(years),
      A = parseNum(add) || 0,
      I = (parseNum(infl) || 0) / 100,
      G = (parseNum(step) || 0) / 100;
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
      // The deposit grows by G once a year (a yearly raise in what you put in).
      const a = A * Math.pow(1 + G, Math.floor((i - 1) / k));
      if (timing === "start") {
        bal += a;
        dep += a;
      }
      bal *= 1 + rp;
      if (timing === "end") {
        bal += a;
        dep += a;
      }
      if (i % k === 0 || i === steps) rows.push({ year: Math.ceil(i / k), dep, interest: bal - dep, bal });
    }
    const real = I > -1 ? bal / Math.pow(1 + I, Y) : NaN;
    const double = ear > 0 ? Math.log(2) / Math.log(1 + ear) : NaN;
    return { bal, dep, interest: bal - dep, ear, rows, real, hasInfl: I !== 0, double };
  }, [p, rate, years, freq, add, addFreq, timing, infl, step]);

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
      <Presets ctl={presets} c={c} />
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Num label={t.principal} value={p} onChange={setP} />
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />
        <Num label={t.years} value={years} onChange={setYears} />
        <Num label={t.contribution} value={add} onChange={setAdd} />
      </Controls>
      {r && <Headline label={t.futureValue} value={money(r.bal)} sub={r.hasInfl && Number.isFinite(r.real) ? fmt(t.realLine, { v: money(r.real) }) : undefined} copy={plain(r.bal, 15)} c={c} />}
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select className="py-2.5 text-sm" label={t.compounding} value={freq} onChange={setFreq} options={[...freqOpts, { value: "cont", label: t.continuous }]} />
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
        <Num label={t.stepUp} value={step} onChange={setStep} suffix="%" placeholder="0" hint={t.stepUpHint} />
        <Num label={t.inflation} value={infl} onChange={setInfl} suffix="%" placeholder="0" hint={t.inflationHint} />
      </Controls>
      {r ? (
        <>
          <Stats className="lg:grid-cols-5">
            <Stat label={t.totalDeposits} value={money(r.dep)} />
            <Stat label={t.totalInterest} value={money(r.interest)} />
            <Stat label={t.effectiveRate} value={`${nf(r.ear * 100, 4)}%`} />
            <Stat label={t.multiple} value={`${nf(r.dep > 0 ? r.bal / r.dep : NaN, 2)}x`} />
            <Stat label={t.doubling} value={Number.isFinite(r.double) ? fmt(t.yearsN, { n: nf(r.double, 1) }) : "-"} hint={t.doublingHint} />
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
      <PresetCards ctl={presets} c={c} className="pt-4" />
    </div>
  );
}
