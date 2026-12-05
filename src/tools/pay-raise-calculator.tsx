"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain } from "./_finance/num";
import { DataTable, Headline, Num, statFit } from "./_finance/ui";
import { Select } from "@/components/ui/Select";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

type Period = "hour" | "week" | "biweek" | "semimonth" | "month" | "year";

export default function PayRaiseCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [pay, setPay] = useState("60000");
  const [period, setPeriod] = useState<Period>("year");
  const [hours, setHours] = useState("40");
  const [weeks, setWeeks] = useState("52");
  const [mode, setMode] = useState<"pct" | "amt" | "new">("pct");
  const [pctIn, setPct] = useState("5");
  const [amtIn, setAmt] = useState("3000");
  const [newIn, setNew] = useState("64000");
  const [infl, setInfl] = useState("3");

  const perYear = useMemo(() => {
    const h = parseNum(hours) || 40,
      w = parseNum(weeks) || 52;
    return { hour: h * w, week: w, biweek: w / 2, semimonth: 24, month: 12, year: 1 } as Record<Period, number>;
  }, [hours, weeks]);

  const r = useMemo(() => {
    const old = parseNum(pay);
    if (!(old > 0)) return null;
    const oldY = old * perYear[period];
    let newY: number;
    if (mode === "pct") newY = oldY * (1 + (parseNum(pctIn) || 0) / 100);
    else if (mode === "amt") newY = oldY + (parseNum(amtIn) || 0) * perYear[period];
    else {
      const n = parseNum(newIn);
      if (!(n > 0)) return null;
      newY = n * perYear[period];
    }
    const raise = newY / oldY - 1;
    const i = (parseNum(infl) || 0) / 100;
    const real = (1 + raise) / (1 + i) - 1;
    return { oldY, newY, raise, real, i, keepUp: oldY * (1 + i) };
  }, [pay, period, mode, pctIn, amtIn, newIn, infl, perYear]);

  const sym = currencySymbol(cur.code);
  const periods: { value: Period; label: string }[] = [
    { value: "hour", label: t.hour },
    { value: "week", label: t.week },
    { value: "biweek", label: t.biweek },
    { value: "semimonth", label: t.semimonth },
    { value: "month", label: t.month },
    { value: "year", label: t.year },
  ];

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        <Num label={t.current} value={pay} onChange={setPay} prefix={sym} />
        <Select label={t.per} options={periods} value={period} onChange={(v) => setPeriod(v as Period)} />
        <Num label={t.infl} value={infl} onChange={setInfl} suffix="%" hint={t.inflHint} />
        <Num label={t.hours} value={hours} onChange={setHours} hint={t.hoursHint} />
        <Num label={t.weeks} value={weeks} onChange={setWeeks} hint={t.weeksHint} />
        <Field label={t.raiseAs} className="col-span-2">
          <Segmented value={mode} onChange={setMode} label={t.raiseAs} options={[{ value: "pct", label: t.byPct }, { value: "amt", label: t.byAmt }, { value: "new", label: t.byNew }]} />
        </Field>
        {mode === "pct" && <Num label={t.raisePct} value={pctIn} onChange={setPct} suffix="%" />}
        {mode === "amt" && <Num label={t.raiseAmt} value={amtIn} onChange={setAmt} prefix={sym} hint={fmt(t.samePeriod, { p: periods.find((p) => p.value === period)!.label })} />}
        {mode === "new" && <Num label={t.newPay} value={newIn} onChange={setNew} prefix={sym} hint={fmt(t.samePeriod, { p: periods.find((p) => p.value === period)!.label })} />}
      </Controls>
      {r ? (
        <>
          <Headline label={t.newAnnual} value={cur.m(r.newY)} sub={fmt(t.raiseSub, { p: nf(r.raise * 100, 2), v: cur.m(r.newY - r.oldY) })} copy={plain(r.newY)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.raisePctOut} value={`${nf(r.raise * 100, 2)}%`} />
            <Stat label={t.realRaise} value={`${nf(r.real * 100, 2)}%`} hint={r.real < 0 ? t.realNeg : t.realPos} />
            <Stat label={t.keepUp} value={cur.m(r.keepUp)} hint={fmt(t.keepUpHint, { i: nf(r.i * 100, 2) })} />
            <Stat label={t.monthlyMore} value={cur.m((r.newY - r.oldY) / 12)} hint={t.beforeTax} />
          </Stats>
          <DataTable
            c={c}
            title={t.table}
            head={[t.periodCol, t.before, t.after, t.change]}
            rows={periods.map((p) => [p.label, cur.m(r.oldY / perYear[p.value]), cur.m(r.newY / perYear[p.value]), cur.m((r.newY - r.oldY) / perYear[p.value])])}
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
