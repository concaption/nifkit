"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { parseNum, plain } from "./_finance/num";
import { DataTable, Headline, Num, statFit } from "./_finance/ui";
import { hraExemption } from "./_finance-2/calc";
import { Note, moneyFormatter } from "./_finance-2/money";

export default function HraCalculator({ t, c }: ToolProps) {
  const [period, setPeriod] = useState<"month" | "year">("month");
  const [basic, setBasic] = useState("50000");
  const [da, setDa] = useState("0");
  const [hra, setHra] = useState("20000");
  const [rent, setRent] = useState("18000");
  const [city, setCity] = useState<"metro" | "other">("metro");
  const { m } = useMemo(() => moneyFormatter("INR"), []);

  const r = useMemo(() => {
    const k = period === "month" ? 12 : 1;
    const B = parseNum(basic),
      H = parseNum(hra);
    if (!(B > 0 && H >= 0)) return null;
    const sal = (B + (parseNum(da) || 0)) * k;
    const res = hraExemption(sal, H * k, (parseNum(rent) || 0) * k, city === "metro");
    const which = res.exempt === res.a ? "a" : res.exempt === res.b ? "b" : "c";
    return { ...res, sal, which, k };
  }, [period, basic, da, hra, rent, city]);

  const per = period === "month" ? t.perMonth : t.perYear;

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Field label={t.enterAs}>
          <Segmented value={period} onChange={setPeriod} label={t.enterAs} options={[{ value: "month", label: t.monthly }, { value: "year", label: t.yearly }]} />
        </Field>
        <Field label={t.city}>
          <Segmented value={city} onChange={setCity} label={t.city} options={[{ value: "metro", label: t.metro }, { value: "other", label: t.other }]} />
        </Field>
        <Num label={t.basic} value={basic} onChange={setBasic} prefix="₹" hint={per} />
        <Num label={t.da} value={da} onChange={setDa} prefix="₹" hint={t.daHint} />
        <Num label={t.hra} value={hra} onChange={setHra} prefix="₹" hint={per} />
        <Num label={t.rent} value={rent} onChange={setRent} prefix="₹" hint={per} />
      </Controls>
      {r ? (
        <>
          <Headline label={t.exempt} value={m(r.exempt)} sub={fmt(t.exemptSub, { v: m(r.exempt / 12) })} copy={plain(r.exempt)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.taxable} value={m(r.taxable)} hint={t.taxableHint} />
            <Stat label={t.received} value={m(r.a)} hint={t.perYear} />
            <Stat label={t.salary} value={m(r.sal)} hint={t.salaryHint} />
          </Stats>
          <DataTable
            c={c}
            title={t.rules}
            head={[t.ruleCol, t.amountCol]}
            rows={[
              [`${r.which === "a" ? "> " : ""}${t.ruleA}`, m(r.a)],
              [`${r.which === "b" ? "> " : ""}${t.ruleB}`, m(r.b)],
              [`${r.which === "c" ? "> " : ""}${fmt(t.ruleC, { p: city === "metro" ? 50 : 40 })}`, m(r.c)],
            ]}
          />
          <p className="text-sm text-text-secondary">{t.leastNote}</p>
          {r.b === 0 && <p className="text-sm text-semantic-warning">{t.rentLow}</p>}
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
