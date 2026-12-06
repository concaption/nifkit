"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { moneyFormatter } from "./_finance-2/money";
import { codeWages, gratuity } from "./_tk-finance/calc";
import { CHECKED, GRATUITY_CAP } from "./_tk-finance/limits";
import { Headline, Note, Num, SourceNote, nf, parseNum, plain, useUrlFields } from "./_tk-finance/ui";

const { m0 } = moneyFormatter("INR");

export default function GratuityCalculator({ t, c }: ToolProps) {
  const [basic, setBasic] = useState("45000");
  const [total, setTotal] = useState("100000");
  const [years, setYears] = useState("7");
  const [months, setMonths] = useState("8");
  const [rule, setRule] = useState<"code" | "act">("code");
  const [covered, setCovered] = useState<"yes" | "no">("yes");
  const [kind, setKind] = useState<"perm" | "fixed">("perm");
  useUrlFields({ b: [basic, setBasic], tot: [total, setTotal], y: [years, setYears], mo: [months, setMonths], rule: [rule, (v) => (v === "code" || v === "act") && setRule(v)], cov: [covered, (v) => (v === "yes" || v === "no") && setCovered(v)], k: [kind, (v) => (v === "perm" || v === "fixed") && setKind(v)] });

  const r = useMemo(() => {
    const B = parseNum(basic),
      Y = Math.floor(parseNum(years) || 0),
      M = Math.floor(parseNum(months) || 0);
    if (!(B > 0) || Y < 0 || M < 0 || M > 11 || Y > 60) return null;
    const w = rule === "code" ? codeWages(B, parseNum(total)) : { wage: B, added: 0 };
    const fixedTerm = rule === "code" && kind === "fixed";
    const g = gratuity({ wage: w.wage, years: Y, months: M, covered: covered === "yes", fixedTerm });
    const payable = Math.min(g.amount, GRATUITY_CAP);
    return { ...g, ...w, payable, capped: g.amount > GRATUITY_CAP, fixedTerm };
  }, [basic, total, years, months, rule, covered, kind]);

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t.rule} className="sm:col-span-2">
          <Segmented size="field" value={rule} onChange={setRule} label={t.rule} options={[{ value: "code", label: t.ruleCode }, { value: "act", label: t.ruleAct }]} />
        </Field>
        <Field label={t.covered}>
          <Segmented size="field" value={covered} onChange={setCovered} label={t.covered} options={[{ value: "yes", label: t.yes }, { value: "no", label: t.no }]} />
        </Field>
        {rule === "code" && (
          <Field label={t.kind}>
            <Segmented size="field" value={kind} onChange={setKind} label={t.kind} options={[{ value: "perm", label: t.perm }, { value: "fixed", label: t.fixed }]} />
          </Field>
        )}
        <Num label={t.basic} value={basic} onChange={setBasic} prefix="₹" hint={t.basicHint} />
        {rule === "code" && <Num label={t.total} value={total} onChange={setTotal} prefix="₹" hint={t.totalHint} />}
        <Num label={t.years} value={years} onChange={setYears} />
        <Num label={t.months} value={months} onChange={setMonths} hint={t.monthsHint} />
      </Controls>
      {r ? (
        <>
          <Headline
            label={r.eligible ? t.gratuity : t.notYet}
            value={m0(r.payable)}
            sub={r.eligible ? fmt(covered === "yes" ? t.formulaCovered : t.formulaNot, { w: m0(r.wage), n: nf(r.counted, 2) }) : fmt(t.notEligible, { n: r.minYears })}
            copy={plain(Math.round(r.payable))}
            c={c}
          />
          <Stats>
            <Stat label={t.wageUsed} value={m0(r.wage)} hint={r.added > 0 ? fmt(t.addedBack, { v: m0(r.added) }) : t.wageHint} />
            <Stat label={t.yearsCounted} value={nf(r.counted, 2)} hint={r.fixedTerm ? t.proRata : covered === "yes" ? t.roundUp : t.completed} />
            <Stat label={t.taxFree} value={m0(Math.min(r.payable, GRATUITY_CAP))} hint={t.taxFreeHint} />
          </Stats>
          {r.capped && <p className="text-sm text-text-secondary">{fmt(t.capped, { v: m0(r.amount), cap: m0(GRATUITY_CAP) })}</p>}
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
      <SourceNote>{fmt(t.source, { checked: CHECKED })}</SourceNote>
      <Note>{t.note}</Note>
    </div>
  );
}
