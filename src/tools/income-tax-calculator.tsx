"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, Num, statFit } from "./_finance/ui";
import { US_TAX, bracketTax, fica, type Filing } from "./_finance-2/calc";
import { Note, moneyFormatter } from "./_finance-2/money";

const YEARS = Object.keys(US_TAX).sort().reverse();

export default function IncomeTaxCalculator({ t, c }: ToolProps) {
  const [year, setYear] = useState(YEARS.includes("2026") ? "2026" : YEARS[0]);
  const [filing, setFiling] = useState<Filing>("single");
  const [income, setIncome] = useState("85000");
  const [pretax, setPretax] = useState("6000");
  const [dedMode, setDedMode] = useState<"std" | "item">("std");
  const [itemized, setItemized] = useState("20000");
  const [otherDed, setOtherDed] = useState("0");
  const [credits, setCredits] = useState("0");
  const [withFica, setWithFica] = useState(true);
  const { m } = useMemo(() => moneyFormatter("USD"), []);

  const r = useMemo(() => {
    const G = parseNum(income);
    if (!(G >= 0)) return null;
    const y = US_TAX[year];
    const pre = Math.min(G, parseNum(pretax) || 0);
    const agi = G - pre - (parseNum(otherDed) || 0);
    const std = y.std[filing];
    const ded = dedMode === "std" ? std : parseNum(itemized) || 0;
    const taxable = Math.max(0, agi - ded);
    const b = bracketTax(taxable, y.brackets[filing]);
    const tax = Math.max(0, b.tax - (parseNum(credits) || 0));
    const f = withFica ? fica(G, y.ssBase, filing) : { ss: 0, med: 0, total: 0 };
    const net = G - tax - f.total - pre;
    return { G, agi, std, ded, taxable, b, tax, f, net, eff: G > 0 ? tax / G : 0, effTaxable: taxable > 0 ? tax / taxable : 0, all: G > 0 ? (tax + f.total) / G : 0, ssBase: y.ssBase };
  }, [year, filing, income, pretax, dedMode, itemized, otherDed, credits, withFica]);

  const filings: { value: Filing; label: string }[] = [
    { value: "single", label: t.single },
    { value: "mfj", label: t.mfj },
    { value: "mfs", label: t.mfs },
    { value: "hoh", label: t.hoh },
  ];

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Select label={t.year} options={YEARS.map((y) => ({ value: y, label: y }))} value={year} onChange={setYear} />
        <Select label={t.filing} options={filings} value={filing} onChange={(v) => setFiling(v as Filing)} />
        <Num label={t.income} value={income} onChange={setIncome} prefix="$" hint={t.incomeHint} />
        <Num label={t.pretax} value={pretax} onChange={setPretax} prefix="$" hint={t.pretaxHint} />
        <Field label={t.deduction}>
          <Segmented value={dedMode} onChange={setDedMode} label={t.deduction} options={[{ value: "std", label: t.std }, { value: "item", label: t.item }]} />
        </Field>
        {dedMode === "item" ? <Num label={t.itemized} value={itemized} onChange={setItemized} prefix="$" /> : (
          <Field label={t.stdAmount} hint={t.stdHint}>
            <div className="flex h-10 items-center rounded-xl border border-border bg-surface-section px-4 text-sm tabular-nums text-text-primary" dir="ltr" aria-live="polite">
              {r ? m(r.std) : "-"}
            </div>
          </Field>
        )}
        <Num label={t.otherDed} value={otherDed} onChange={setOtherDed} prefix="$" hint={t.otherDedHint} />
        <Num label={t.credits} value={credits} onChange={setCredits} prefix="$" hint={t.creditsHint} />
        <Check label={t.fica} v={withFica} set={setWithFica} />
      </Controls>
      {r && (
        <>
          <Headline label={fmt(t.taxHead, { y: year })} value={m(r.tax)} sub={fmt(t.taxSub, { e: nf(r.eff * 100, 2), m: nf(r.b.marginal * 100, 0) })} copy={plain(r.tax)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.taxable} value={m(r.taxable)} hint={fmt(t.taxableHint, { a: m(r.agi), d: m(r.ded) })} />
            <Stat label={t.marginal} value={`${nf(r.b.marginal * 100, 0)}%`} hint={t.marginalHint} />
            <Stat label={t.effective} value={`${nf(r.eff * 100, 2)}%`} hint={fmt(t.effectiveHint, { v: nf(r.effTaxable * 100, 2) })} />
            {withFica && <Stat label={t.ficaOut} value={m(r.f.total)} hint={fmt(t.ficaHint, { s: m(r.f.ss), md: m(r.f.med) })} />}
            <Stat label={t.net} value={m(r.net)} hint={fmt(t.netHint, { v: m(r.net / 12) })} />
            <Stat label={t.allIn} value={`${nf(r.all * 100, 2)}%`} hint={t.allInHint} />
          </Stats>
          <DataTable
            c={c}
            title={t.table}
            head={[t.rateCol, t.rangeCol, t.amtCol, t.taxCol]}
            rows={r.b.parts.map((p) => [`${nf(p.rate * 100, 0)}%`, Number.isFinite(p.to) ? `${m(p.from)} - ${m(p.to)}` : fmt(t.over, { v: m(p.from) }), m(p.amount), m(p.tax)])}
            csv={toCsv([[t.rateCol, "from", "to", t.amtCol, t.taxCol], ...r.b.parts.map((p) => [p.rate, p.from, Number.isFinite(p.to) ? p.to : "", p.amount.toFixed(2), p.tax.toFixed(2)])])}
            filename={`us-federal-tax-${year}.csv`}
          />
          <Note>{t.note}</Note>
        </>
      )}
    </div>
  );
}
