"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, parseNum } from "./_finance/num";
import { DataTable, Headline, Num, statFit } from "./_finance/ui";

const n = (s: string) => Math.max(0, parseNum(s) || 0);

export default function InsuranceNeedsCalculator({ t, c }: ToolProps) {
  const [method, setMethod] = useState<"dime" | "multiple">("dime");
  const [income, setIncome] = useState("60000");
  const [years, setYears] = useState("10");
  const [replace, setReplace] = useState("100");
  const [debts, setDebts] = useState("15000");
  const [mortgage, setMortgage] = useState("220000");
  const [kids, setKids] = useState("2");
  const [eduEach, setEduEach] = useState("60000");
  const [final, setFinal] = useState("15000");
  const [multiple, setMultiple] = useState("10");
  const [existing, setExisting] = useState("50000");
  const [savings, setSavings] = useState("20000");

  const r = useMemo(() => {
    const inc = n(income) * (n(replace) / 100) * n(years);
    const edu = Math.round(n(kids)) * n(eduEach);
    const dime = n(debts) + n(final) + inc + n(mortgage) + edu;
    const mult = n(income) * n(multiple);
    const have = n(existing) + n(savings);
    const need = method === "dime" ? dime : mult;
    return { inc, edu, dime, mult, have, need, gap: Math.max(0, need - have) };
  }, [income, years, replace, debts, mortgage, kids, eduEach, final, multiple, existing, savings, method]);

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.method}>
          <Segmented value={method} onChange={setMethod} label={t.method} options={[{ value: "dime", label: t.dime }, { value: "multiple", label: t.multiple }]} />
        </Field>
        <p className="basis-full text-xs text-text-tertiary">{method === "dime" ? t.dimeHint : t.multipleHint}</p>
        <Num label={t.income} value={income} onChange={setIncome} className="w-full sm:w-44" />
        {method === "dime" ? (
          <>
            <Num label={t.years} value={years} onChange={setYears} hint={t.yearsHint} className="w-full sm:w-40" />
            <Num label={t.replace} value={replace} onChange={setReplace} suffix="%" hint={t.replaceHint} className="w-full sm:w-40" />
            <Num label={t.debts} value={debts} onChange={setDebts} hint={t.debtsHint} className="w-full sm:w-44" />
            <Num label={t.mortgage} value={mortgage} onChange={setMortgage} className="w-full sm:w-44" />
            <Num label={t.kids} value={kids} onChange={setKids} className="w-full sm:w-36" />
            <Num label={t.eduEach} value={eduEach} onChange={setEduEach} className="w-full sm:w-44" />
            <Num label={t.final} value={final} onChange={setFinal} hint={t.finalHint} className="w-full sm:w-44" />
          </>
        ) : (
          <Num label={t.multipleOf} value={multiple} onChange={setMultiple} suffix="x" hint={t.multipleOfHint} className="w-full sm:w-40" />
        )}
        <Num label={t.existing} value={existing} onChange={setExisting} hint={t.existingHint} className="w-full sm:w-44" />
        <Num label={t.savings} value={savings} onChange={setSavings} hint={t.savingsHint} className="w-full sm:w-44" />
      </Controls>
      <Headline label={t.recommended} value={money(r.gap)} sub={fmt(t.recommendedSub, { need: money(r.need), have: money(r.have) })} copy={r.gap.toFixed(0)} c={c} />
      <Stats className={statFit}>
        <Stat label={t.dime} value={money(r.dime)} hint={t.dimeTotal} />
        <Stat label={t.multiple} value={money(r.mult)} hint={fmt(t.multTotal, { x: n(multiple) })} />
        <Stat label={t.coverYears} value={n(income) > 0 ? (r.need / n(income)).toFixed(1) : "-"} hint={t.coverYearsHint} />
      </Stats>
      {method === "dime" && (
        <DataTable
          c={c}
          title={t.breakdown}
          head={["", t.amount]}
          rows={[
            [t.rowDebt, money(n(debts) + n(final))],
            [fmt(t.rowIncome, { y: n(years) }), money(r.inc)],
            [t.rowMortgage, money(n(mortgage))],
            [fmt(t.rowEdu, { k: Math.round(n(kids)) }), money(r.edu)],
            [t.rowNeed, money(r.dime)],
            [t.rowHave, `-${money(r.have)}`],
            [t.rowGap, money(Math.max(0, r.dime - r.have))],
          ]}
        />
      )}
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
