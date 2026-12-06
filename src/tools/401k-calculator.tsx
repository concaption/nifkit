"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, Check, MoreOptions, fmt, type ToolProps } from "./kit";
import { moneyFormatter } from "./_finance-2/money";
import { project401k } from "./_tk-finance/calc";
import { PLAN_LIMITS, CHECKED, type LimitYear } from "./_tk-finance/limits";
import { DataTable, Headline, Note, LineChart, Num, SourceNote, nf, parseNum, pctOf, plain, toCsv, useUrlFields } from "./_tk-finance/ui";

const { m, m0 } = moneyFormatter("USD");

export default function K401Calculator({ t, c }: ToolProps) {
  const [age, setAge] = useState("30");
  const [retire, setRetire] = useState("65");
  const [salary, setSalary] = useState("85000");
  const [raise, setRaise] = useState("3");
  const [pct, setPct] = useState("8");
  const [bal, setBal] = useState("25000");
  const [ret, setRet] = useState("7");
  const [m1, setM1] = useState("100");
  const [u1, setU1] = useState("3");
  const [m2, setM2] = useState("50");
  const [u2, setU2] = useState("2");
  const [infl, setInfl] = useState("2.5");
  const [year, setYear] = useState<LimitYear>("2026");
  const [catchUp, setCatchUp] = useState(true);
  useUrlFields({ age: [age, setAge], ret_age: [retire, setRetire], salary: [salary, setSalary], raise: [raise, setRaise], pct: [pct, setPct], bal: [bal, setBal], r: [ret, setRet], m1: [m1, setM1], u1: [u1, setU1], m2: [m2, setM2], u2: [u2, setU2], inf: [infl, setInfl], y: [year, (v) => (v === "2026" || v === "2027") && setYear(v)] });

  const r = useMemo(() => {
    const A = parseNum(age),
      R = parseNum(retire),
      S = parseNum(salary);
    const nums = [pctOf(raise), pctOf(pct), parseNum(bal) || 0, pctOf(ret), pctOf(m1) || 0, pctOf(u1) || 0, pctOf(m2) || 0, pctOf(u2) || 0, pctOf(infl) || 0];
    if (!(A >= 14 && A < 100 && R > A && R <= 100 && S >= 0) || nums.some((x) => !Number.isFinite(x))) return null;
    return project401k({ age: A, retireAge: R, salary: S, raise: nums[0], pct: nums[1], balance: nums[2], ret: nums[3], match1: nums[4], upTo1: nums[5], match2: nums[6], upTo2: nums[7], inflation: nums[8], year, catchUp });
  }, [age, retire, salary, raise, pct, bal, ret, m1, u1, m2, u2, infl, year, catchUp]);

  const L = PLAN_LIMITS[year];

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Num label={t.age} value={age} onChange={setAge} />
        <Num label={t.retire} value={retire} onChange={setRetire} />
        <Num label={t.salary} value={salary} onChange={setSalary} prefix="$" />
        <Num label={t.pct} value={pct} onChange={setPct} suffix="%" hint={t.pctHint} />
        <Num label={t.bal} value={bal} onChange={setBal} prefix="$" />
        <Num label={t.ret} value={ret} onChange={setRet} suffix="%" hint={t.retHint} />
        <Num label={t.m1} value={m1} onChange={setM1} suffix="%" hint={fmt(t.matchHint, { a: m1 || "0", b: u1 || "0" })} />
        <Num label={t.u1} value={u1} onChange={setU1} suffix="%" />
      </Controls>
      <MoreOptions c={c}>
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Num label={t.m2} value={m2} onChange={setM2} suffix="%" hint={t.m2Hint} />
          <Num label={t.u2} value={u2} onChange={setU2} suffix="%" />
          <Num label={t.raise} value={raise} onChange={setRaise} suffix="%" />
          <Num label={t.infl} value={infl} onChange={setInfl} suffix="%" />
          <Field label={t.year}>
            <Segmented size="field" value={year} onChange={setYear} label={t.year} options={[{ value: "2026", label: "2026" }, { value: "2027", label: "2027" }]} />
          </Field>
          <div className="pt-6">
            <Check label={t.catchUp} v={catchUp} set={setCatchUp} />
          </div>
        </div>
      </MoreOptions>
      {r ? (
        <>
          <Headline label={fmt(t.atRetire, { age: retire })} value={m0(r.end)} sub={fmt(t.realSub, { v: m0(r.real) })} copy={plain(r.end)} c={c} />
          <Stats>
            <Stat label={t.yours} value={m0(r.totEmp)} />
            <Stat label={t.employer} value={m0(r.totEr)} />
            <Stat label={t.growth} value={m0(r.growth)} />
            <Stat label={t.firstYear} value={m0((r.rows[0]?.employee ?? 0) + (r.rows[0]?.employer ?? 0))} hint={t.firstYearHint} />
          </Stats>
          {r.missed > 0.5 && <p className="rounded-xl border border-semantic-warning/40 bg-semantic-warning/10 px-3.5 py-2.5 text-sm text-text-primary">{fmt(t.missed, { v: m(r.missed) })}</p>}
          {r.firstCap > 0 && <p className="text-sm text-text-secondary">{fmt(t.capped, { age: r.firstCap })}</p>}
          <LineChart
            ariaLabel={t.chart}
            xLabels={r.rows.map((x) => String(x.age))}
            series={[
              { label: t.balance, values: r.rows.map((x) => x.end) },
              { label: t.contributed, values: r.rows.reduce<number[]>((a, x) => [...a, (a[a.length - 1] ?? r.start) + x.employee + x.employer], []), dashed: true },
            ]}
          />
          <DataTable
            c={c}
            title={t.table}
            head={[t.ageCol, t.salaryCol, t.yours, t.employer, t.balance]}
            rows={r.rows.map((x) => [x.age, m0(x.salary), m0(x.employee) + (x.capped ? " *" : ""), m0(x.employer), m0(x.end)])}
            csv={toCsv([[t.ageCol, t.salaryCol, t.yours, t.employer, t.growth, t.balance], ...r.rows.map((x) => [x.age, x.salary.toFixed(2), x.employee.toFixed(2), x.employer.toFixed(2), x.growth.toFixed(2), x.end.toFixed(2)])])}
            filename="401k-projection.csv"
          />
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
      <SourceNote>{fmt(t.limits, { y: year, d: nf(L.deferral, 0), c: nf(L.catchUp, 0), c2: nf(L.catchUp6063, 0), tot: nf(L.total, 0), comp: nf(L.comp, 0), src: L.source, checked: CHECKED })}</SourceNote>
      <Note>{t.note}</Note>
    </div>
  );
}
