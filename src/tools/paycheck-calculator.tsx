"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, MoreOptions, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, parseNum, pct } from "./_finance/num";
import { DataTable, Headline, Num, SplitBar, statFit } from "./_finance/ui";
import { STATES, paycheck, type Filing, type TaxYear } from "./_life-sc/paycheck";

const FREQ: { v: string; n: number }[] = [
  { v: "weekly", n: 52 },
  { v: "biweekly", n: 26 },
  { v: "semimonthly", n: 24 },
  { v: "monthly", n: 12 },
  { v: "yearly", n: 1 },
];

export default function PaycheckCalculator({ t, c }: ToolProps) {
  const [year, setYear] = useState<"2025" | "2026">("2026");
  const [filing, setFiling] = useState<Filing>("single");
  const [mode, setMode] = useState<"salary" | "hourly">("salary");
  const [salary, setSalary] = useState("75000");
  const [rate, setRate] = useState("30");
  const [hours, setHours] = useState("40");
  const [freq, setFreq] = useState("biweekly");
  const [state, setState] = useState("custom");
  const [stateRate, setStateRate] = useState("4");
  const [localRate, setLocalRate] = useState("");
  const [k401, setK401] = useState("5");
  const [health, setHealth] = useState("");
  const [post, setPost] = useState("");
  const [kids, setKids] = useState("");
  const [deps, setDeps] = useState("");
  const [extraW, setExtraW] = useState("");

  const periods = FREQ.find((f) => f.v === freq)!.n;
  const res = useMemo(() => {
    const gross = mode === "salary" ? parseNum(salary) : parseNum(rate) * parseNum(hours) * 52;
    if (!(gross > 0)) return null;
    const preset = STATES.find((s) => s.code === state);
    const sr = preset ? (preset.rate ?? 0) : parseNum(stateRate) || 0;
    return paycheck({
      year: Number(year) as TaxYear,
      filing,
      gross,
      periods,
      pretax401k: (gross * (parseNum(k401) || 0)) / 100,
      pretaxHealth: (parseNum(health) || 0) * periods,
      posttax: (parseNum(post) || 0) * periods,
      children: Math.round(parseNum(kids) || 0),
      otherDependents: Math.round(parseNum(deps) || 0),
      stateRate: sr,
      localRate: parseNum(localRate) || 0,
      extraWithholding: parseNum(extraW) || 0,
    });
  }, [year, filing, mode, salary, rate, hours, periods, state, stateRate, localRate, k401, health, post, kids, deps, extraW]);

  const per = (x: number) => money(x / periods);
  const lines = res
    ? ([
        [t.gross, res.gross],
        [t.federal, -res.federal],
        [t.ss, -res.ss],
        [t.medicare, -res.medicare],
        [t.stateTax, -res.state],
        [t.localTax, -res.local],
        [t.pretax, -res.pretax],
        [t.posttax, -res.posttax],
        [t.extraW, -res.extra],
        [t.net, res.net],
      ] as [string, number][]).filter(([, v], i) => i === 0 || i === 9 || Math.abs(v) > 0.004)
    : [];

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.mode}>
          <Segmented value={mode} onChange={setMode} label={t.mode} options={[{ value: "salary", label: t.salary }, { value: "hourly", label: t.hourly }]} />
        </Field>
        {mode === "salary" ? (
          <Num label={t.annual} value={salary} onChange={setSalary} prefix="$" className="w-full sm:w-48" />
        ) : (
          <>
            <Num label={t.rate} value={rate} onChange={setRate} prefix="$" className="w-full sm:w-36" />
            <Num label={t.hours} value={hours} onChange={setHours} className="w-full sm:w-32" />
          </>
        )}
        <Select label={t.freq} value={freq} onChange={setFreq} containerClassName="w-full sm:w-44" options={FREQ.map((f) => ({ value: f.v, label: t[f.v] }))} />
        <Select label={t.filing} value={filing} onChange={(v) => setFiling(v as Filing)} containerClassName="w-full sm:w-56" options={[{ value: "single", label: t.single }, { value: "mfj", label: t.mfj }, { value: "hoh", label: t.hoh }]} />
        <Field label={t.year}>
          <Segmented value={year} onChange={setYear} label={t.year} options={[{ value: "2025", label: "2025" }, { value: "2026", label: "2026" }]} />
        </Field>
        <Select
          label={t.state}
          value={state}
          onChange={setState}
          containerClassName="w-full sm:w-64"
          options={[{ value: "custom", label: t.otherState }, ...STATES.map((s) => ({ value: s.code, label: `${s.code} - ${s.rate ? `${s.rate}%` : t.noTax}` }))]}
        />
        {state === "custom" && <Num label={t.stateRate} value={stateRate} onChange={setStateRate} suffix="%" hint={t.stateRateHint} className="w-full sm:w-48" />}
        <MoreOptions c={c} className="basis-full">
          <Num label={t.k401} value={k401} onChange={setK401} suffix="%" hint={t.k401Hint} className="w-full sm:w-44" />
          <Num label={t.health} value={health} onChange={setHealth} prefix="$" hint={t.perPeriod} className="w-full sm:w-44" />
          <Num label={t.post} value={post} onChange={setPost} prefix="$" hint={t.perPeriod} className="w-full sm:w-44" />
          <Num label={t.kids} value={kids} onChange={setKids} className="w-full sm:w-36" />
          <Num label={t.deps} value={deps} onChange={setDeps} className="w-full sm:w-36" />
          <Num label={t.localRate} value={localRate} onChange={setLocalRate} suffix="%" className="w-full sm:w-36" />
          <Num label={t.extraW} value={extraW} onChange={setExtraW} prefix="$" hint={t.perPeriod} className="w-full sm:w-44" />
        </MoreOptions>
      </Controls>
      {!res ? (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      ) : (
        <>
          <Headline label={fmt(t.takeHome, { f: t[freq] })} value={`$${per(res.net)}`} sub={fmt(t.takeHomeSub, { y: money(res.net), m: money(res.net / 12) })} copy={(res.net / periods).toFixed(2)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.grossPer} value={`$${per(res.gross)}`} />
            <Stat label={t.taxesPer} value={`$${per(res.federal + res.ss + res.medicare + res.state + res.local)}`} />
            <Stat label={t.effective} value={pct(res.effective * 100, 1)} hint={t.effectiveHint} />
            <Stat label={t.marginal} value={pct(res.marginal * 100, 0)} hint={t.marginalHint} />
          </Stats>
          <SplitBar a={Math.max(0, res.net)} b={res.gross - Math.max(0, res.net)} aLabel={t.net} bLabel={t.deducted} />
          <DataTable
            c={c}
            title={t.breakdown}
            head={["", fmt(t.perCol, { f: t[freq] }), t.perYear]}
            rows={lines.map(([k, v]) => [k, per(v), money(v)])}
          />
          <p className="text-sm text-text-tertiary">{fmt(t.note, { y: year })}</p>
        </>
      )}
    </div>
  );
}
