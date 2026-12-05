"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain } from "./_finance/num";
import { DataTable, Headline, Num, statFit } from "./_finance/ui";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

export default function RentAffordabilityCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [income, setIncome] = useState("72000");
  const [period, setPeriod] = useState<"year" | "month">("year");
  const [net, setNet] = useState("4600");
  const [debts, setDebts] = useState("350");
  const [pct, setPct] = useState("30");
  const [dti, setDti] = useState("36");
  const [utilities, setUtilities] = useState("150");
  const [candidate, setCandidate] = useState("1800");

  const r = useMemo(() => {
    const G = parseNum(income);
    if (!(G > 0)) return null;
    const gm = period === "year" ? G / 12 : G;
    const D = parseNum(debts) || 0,
      U = parseNum(utilities) || 0,
      N = parseNum(net) || 0;
    const rules = [
      { k: "pct", label: fmt(t.rulePct, { p: nf(parseNum(pct) || 30, 1) }), v: (gm * (parseNum(pct) || 30)) / 100 },
      { k: "x40", label: t.rule40, v: (gm * 12) / 40 },
      { k: "dti", label: fmt(t.ruleDti, { p: nf(parseNum(dti) || 36, 1) }), v: Math.max(0, (gm * (parseNum(dti) || 36)) / 100 - D) },
      ...(N > 0 ? [{ k: "net", label: t.ruleNet, v: Math.max(0, N * 0.5 - U - D) }] : []),
    ];
    const rec = Math.min(...rules.map((x) => x.v));
    const C = parseNum(candidate);
    return { gm, rules, rec, max: Math.max(...rules.map((x) => x.v)), C, cPct: C > 0 ? (C / gm) * 100 : NaN, cIncome: C > 0 ? C * 40 : NaN };
  }, [income, period, net, debts, pct, dti, utilities, candidate, t]);

  const sym = currencySymbol(cur.code);

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        <Num label={t.income} value={income} onChange={setIncome} prefix={sym} hint={t.incomeHint} />
        <Field label={t.per}>
          <Segmented value={period} onChange={setPeriod} label={t.per} options={[{ value: "year", label: t.year }, { value: "month", label: t.month }]} />
        </Field>
        <Num label={t.net} value={net} onChange={setNet} prefix={sym} hint={t.netHint} />
        <Num label={t.debts} value={debts} onChange={setDebts} prefix={sym} hint={t.debtsHint} />
        <Num label={t.utilities} value={utilities} onChange={setUtilities} prefix={sym} hint={t.perMonth} />
        <Num label={t.pct} value={pct} onChange={setPct} suffix="%" hint={t.pctHint} />
        <Num label={t.dti} value={dti} onChange={setDti} suffix="%" hint={t.dtiHint} />
      </Controls>
      {r ? (
        <>
          <Headline label={t.rec} value={cur.m(r.rec)} sub={fmt(t.recSub, { v: cur.m(r.max) })} copy={plain(r.rec)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.grossMonth} value={cur.m(r.gm)} />
            <Stat label={t.yearRent} value={cur.m(r.rec * 12)} hint={t.yearRentHint} />
          </Stats>
          <DataTable c={c} title={t.rules} head={[t.ruleCol, t.maxCol]} rows={r.rules.map((x) => [x.label, cur.m(x.v)])} />
          <div className="panel space-y-3">
            <div className="text-sm font-medium text-text-primary">{t.check}</div>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Num label={t.candidate} value={candidate} onChange={setCandidate} prefix={sym} hint={t.perMonth} />
            </div>
            {r.C > 0 && (
              <p className="text-sm text-text-primary" aria-live="polite">
                {fmt(r.C <= r.rec ? t.checkOk : r.C <= r.max ? t.checkTight : t.checkHigh, { p: nf(r.cPct, 1), i: cur.m(r.cIncome) })}
              </p>
            )}
          </div>
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
