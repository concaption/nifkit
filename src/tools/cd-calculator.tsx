"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Segmented, Stat, Stats, MoreOptions, fmt, usePresets, Presets, type ToolProps } from "./kit";
import { CurrencySelect, currencySymbol, useCurrency } from "./_finance-2/money";
import { aprFromApy, apyFromApr } from "./_tk-finance/calc";
import { DataTable, Headline, Note, Num, SplitBar, nf, parseNum, pctOf, plain, toCsv, useUrlFields } from "./_tk-finance/ui";

type Unit = "months" | "years" | "days";

export default function CdCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [dep, setDep] = useState("10000");
  const [rate, setRate] = useState("4.25");
  const [kind, setKind] = useState<"apy" | "apr">("apy");
  const [comp, setComp] = useState("365");
  const [term, setTerm] = useState("12");
  const [unit, setUnit] = useState<Unit>("months");
  const [tax, setTax] = useState("0");
  const [penMonths, setPenMonths] = useState("3");
  const [outAt, setOutAt] = useState("");
  useUrlFields({ d: [dep, setDep], r: [rate, setRate], k: [kind, (v) => (v === "apy" || v === "apr") && setKind(v)], m: [comp, setComp], term: [term, setTerm], u: [unit, (v) => ["months", "years", "days"].includes(v) && setUnit(v as Unit)] });
  const presets = usePresets(
    [
      { id: "6-month", label: t.p6, values: { term: "6", unit: "months" as Unit } },
      { id: "1-year", label: t.p12, values: { term: "12", unit: "months" as Unit } },
      { id: "18-month", label: t.p18, values: { term: "18", unit: "months" as Unit } },
      { id: "5-year", label: t.p60, values: { term: "5", unit: "years" as Unit } },
    ],
    { term: [term, setTerm], unit: [unit, setUnit] },
  );

  const r = useMemo(() => {
    const P = parseNum(dep),
      x = pctOf(rate),
      m = Number(comp),
      n = parseNum(term);
    if (!(P > 0 && Number.isFinite(x) && x > -1 && n > 0)) return null;
    const years = unit === "years" ? n : unit === "months" ? n / 12 : n / 365;
    if (years > 50) return null;
    const apy = kind === "apy" ? x : apyFromApr(x, m);
    const apr = kind === "apr" ? x : aprFromApy(x, m);
    const at = (yy: number) => P * Math.pow(1 + apy, yy);
    const end = at(years);
    const interest = end - P;
    const T = pctOf(tax) || 0;
    const months = Math.max(1, Math.round(years * 12));
    const rows = Array.from({ length: Math.min(months, 600) }, (_, i) => {
      const yy = Math.min((i + 1) / 12, years);
      return { mo: i + 1, bal: at(yy) };
    });
    // Early withdrawal: interest earned so far minus N months of interest at the CD rate (simple estimate).
    const out = parseNum(outAt);
    let early: { got: number; pen: number } | null = null;
    if (out > 0 && out < years * 12) {
      const earned = at(out / 12) - P;
      const pen = P * (Math.pow(1 + apy, (parseNum(penMonths) || 0) / 12) - 1);
      early = { got: P + earned - pen, pen };
    }
    return { P, end, interest, apy, apr, afterTax: P + interest * (1 - T), taxAmt: interest * T, rows, early, years };
  }, [dep, rate, kind, comp, term, unit, tax, penMonths, outAt]);

  const sym = currencySymbol(cur.code);
  const compOpts = [
    { value: "365", label: t.daily },
    { value: "12", label: t.monthly },
    { value: "4", label: t.quarterly },
    { value: "2", label: t.semi },
    { value: "1", label: t.annually },
  ];

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} label={t.terms} />
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Num label={t.deposit} value={dep} onChange={setDep} prefix={sym} />
        <Num label={kind === "apy" ? "APY" : "APR"} value={rate} onChange={setRate} suffix="%" hint={kind === "apy" ? t.apyHint : t.aprHint} />
        <Num label={t.term} value={term} onChange={setTerm} />
        <Select label={t.unit} value={unit} onChange={(v) => setUnit(v as Unit)} options={[{ value: "months", label: t.months }, { value: "years", label: t.years }, { value: "days", label: t.days }]} />
        <Field label={t.rateIs}>
          <Segmented size="field" value={kind} onChange={setKind} label={t.rateIs} options={[{ value: "apy", label: "APY" }, { value: "apr", label: "APR" }]} />
        </Field>
        <Select label={t.comp} value={comp} onChange={setComp} options={compOpts} />
      </Controls>
      <MoreOptions c={c}>
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
          <Num label={t.tax} value={tax} onChange={setTax} suffix="%" hint={t.taxHint} />
          <Num label={t.outAt} value={outAt} onChange={setOutAt} hint={t.outAtHint} />
          <Num label={t.penalty} value={penMonths} onChange={setPenMonths} hint={t.penaltyHint} />
        </div>
      </MoreOptions>
      {r ? (
        <>
          <Headline label={t.maturity} value={cur.m(r.end)} sub={fmt(t.maturitySub, { i: cur.m(r.interest) })} copy={plain(r.end)} c={c} />
          <Stats>
            <Stat label={t.interest} value={cur.m(r.interest)} />
            <Stat label="APY" value={`${nf(r.apy * 100, 3)}%`} hint={t.apyStat} />
            <Stat label="APR" value={`${nf(r.apr * 100, 3)}%`} hint={fmt(t.aprStat, { m: compOpts.find((o) => o.value === comp)?.label ?? "" })} />
            {r.taxAmt > 0 && <Stat label={t.afterTax} value={cur.m(r.afterTax)} hint={fmt(t.taxPaid, { v: cur.m(r.taxAmt) })} />}
          </Stats>
          {r.early && (
            <p className="rounded-xl border border-semantic-warning/40 bg-semantic-warning/10 px-3.5 py-2.5 text-sm text-text-primary" aria-live="polite">
              {fmt(t.early, { v: cur.m(r.early.got), p: cur.m(r.early.pen), mo: outAt })}
            </p>
          )}
          <SplitBar a={r.P} b={r.interest} aLabel={t.deposit} bLabel={t.interest} />
          <DataTable
            c={c}
            title={t.table}
            head={[t.monthCol, t.balance]}
            rows={r.rows.map((x) => [x.mo, cur.m(x.bal)])}
            csv={toCsv([[t.monthCol, t.balance], ...r.rows.map((x) => [x.mo, x.bal.toFixed(2)])])}
            filename="cd-balance.csv"
          />
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
      <Note>{t.note}</Note>
    </div>
  );
}
