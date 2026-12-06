"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, Check, MoreOptions, fmt, type ToolProps } from "./kit";
import { Select } from "@/components/ui/Select";
import { moneyFormatter } from "./_finance-2/money";
import { rothAllowed, rothVsTaxable } from "./_tk-finance/calc";
import { CHECKED, PLAN_LIMITS, ROTH_PHASEOUT, type LimitYear, type RothFiling } from "./_tk-finance/limits";
import { DataTable, Headline, LineChart, Note, Num, SourceNote, nf, parseNum, pctOf, plain, toCsv, useUrlFields } from "./_tk-finance/ui";

const { m0 } = moneyFormatter("USD");

export default function RothIraCalculator({ t, c }: ToolProps) {
  const [year, setYear] = useState<LimitYear>("2026");
  const [filing, setFiling] = useState<RothFiling>("single");
  const [magi, setMagi] = useState("95000");
  const [over50, setOver50] = useState(false);
  const [yearly, setYearly] = useState("7500");
  const [years, setYears] = useState("30");
  const [ret, setRet] = useState("7");
  const [div, setDiv] = useState("1.5");
  const [divTax, setDivTax] = useState("15");
  const [gainTax, setGainTax] = useState("15");
  const [start, setStart] = useState("0");
  useUrlFields({ y: [year, (v) => (v === "2026" || v === "2027") && setYear(v)], f: [filing, (v) => ["single", "mfj", "mfs"].includes(v) && setFiling(v as RothFiling)], magi: [magi, setMagi], c: [yearly, setYearly], n: [years, setYears], r: [ret, setRet], dy: [div, setDiv], dt: [divTax, setDivTax], gt: [gainTax, setGainTax], s: [start, setStart] });

  const L = PLAN_LIMITS[year];
  const limit = L.ira + (over50 ? L.iraCatchUp : 0);
  const M = parseNum(magi);
  const allowed = Number.isFinite(M) ? rothAllowed(limit, M, filing, year) : limit;
  const [lo, hi] = ROTH_PHASEOUT[year][filing];

  const r = useMemo(() => {
    const Y = parseNum(yearly),
      N = Math.round(parseNum(years));
    const v = [pctOf(ret), pctOf(div) || 0, pctOf(divTax) || 0, pctOf(gainTax) || 0, parseNum(start) || 0];
    if (!(Y >= 0 && N >= 1 && N <= 80) || v.some((x) => !Number.isFinite(x))) return null;
    return rothVsTaxable({ yearly: Y, years: N, ret: v[0], divYield: Math.min(v[1], v[0]), divTax: v[2], gainTax: v[3], start: v[4] });
  }, [yearly, years, ret, div, divTax, gainTax, start]);

  const over = parseNum(yearly) > allowed;

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Num label={t.yearly} value={yearly} onChange={setYearly} prefix="$" hint={fmt(t.yearlyHint, { v: m0(limit) })} />
        <Num label={t.years} value={years} onChange={setYears} />
        <Num label={t.ret} value={ret} onChange={setRet} suffix="%" />
        <Num label={t.magi} value={magi} onChange={setMagi} prefix="$" hint={t.magiHint} />
        <Select label={t.filing} value={filing} onChange={(v) => setFiling(v as RothFiling)} options={[{ value: "single", label: t.single }, { value: "mfj", label: t.mfj }, { value: "mfs", label: t.mfs }]} />
        <Field label={t.year}>
          <Segmented size="field" value={year} onChange={setYear} label={t.year} options={[{ value: "2026", label: "2026" }, { value: "2027", label: "2027" }]} />
        </Field>
        <div className="pt-6 lg:col-span-2">
          <Check label={fmt(t.over50, { v: m0(L.iraCatchUp) })} v={over50} set={setOver50} />
        </div>
      </Controls>
      <MoreOptions c={c}>
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Num label={t.div} value={div} onChange={setDiv} suffix="%" hint={t.divHint} />
          <Num label={t.divTax} value={divTax} onChange={setDivTax} suffix="%" hint={t.divTaxHint} />
          <Num label={t.gainTax} value={gainTax} onChange={setGainTax} suffix="%" hint={t.gainTaxHint} />
          <Num label={t.start} value={start} onChange={setStart} prefix="$" />
        </div>
      </MoreOptions>
      <div className={"rounded-xl border px-3.5 py-2.5 text-sm " + (allowed === 0 ? "border-semantic-error/40 bg-semantic-error/10" : allowed < limit ? "border-semantic-warning/40 bg-semantic-warning/10" : "border-border bg-surface-section")} aria-live="polite">
        {allowed === 0 ? fmt(t.none, { hi: m0(hi) }) : allowed < limit ? fmt(t.partial, { v: m0(allowed), lo: m0(lo), hi: m0(hi) }) : fmt(t.full, { v: m0(limit), lo: m0(lo) })}
        {over && allowed > 0 && <span className="block pt-1 text-text-secondary">{fmt(t.overLimit, { v: m0(allowed) })}</span>}
      </div>
      {r ? (
        <>
          <Headline label={t.edge} value={m0(r.edge)} sub={fmt(t.edgeSub, { n: years, p: nf(r.taxableAfter > 0 ? (r.edge / r.taxableAfter) * 100 : 0, 1) })} copy={plain(r.edge)} c={c} />
          <Stats>
            <Stat label={t.roth} value={m0(r.roth)} hint={t.rothHint} />
            <Stat label={t.taxable} value={m0(r.taxableAfter)} hint={fmt(t.taxableHint, { v: m0(r.taxable) })} />
            <Stat label={t.contributed} value={m0(r.contributed)} />
          </Stats>
          <LineChart
            ariaLabel={t.chart}
            xLabels={r.rows.map((x) => String(x.y))}
            series={[
              { label: t.roth, values: r.rows.map((x) => x.roth) },
              { label: t.taxable, values: r.rows.map((x) => x.taxableAfter), dashed: true },
            ]}
          />
          <DataTable
            c={c}
            title={t.table}
            head={[t.yearCol, t.roth, t.taxable]}
            rows={r.rows.map((x) => [x.y, m0(x.roth), m0(x.taxableAfter)])}
            csv={toCsv([[t.yearCol, t.roth, t.taxableBefore, t.taxable], ...r.rows.map((x) => [x.y, x.roth.toFixed(2), x.taxable.toFixed(2), x.taxableAfter.toFixed(2)])])}
            filename="roth-vs-taxable.csv"
          />
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
      <SourceNote>{fmt(t.limits, { y: year, ira: m0(L.ira), cu: m0(L.iraCatchUp), s1: m0(ROTH_PHASEOUT[year].single[0]), s2: m0(ROTH_PHASEOUT[year].single[1]), j1: m0(ROTH_PHASEOUT[year].mfj[0]), j2: m0(ROTH_PHASEOUT[year].mfj[1]), src: L.source, checked: CHECKED })}</SourceNote>
      <Note>{t.note}</Note>
    </div>
  );
}
