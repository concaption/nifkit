"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, MoreOptions, fmt, type ToolProps } from "./kit";
import { CurrencySelect, currencySymbol, useCurrency } from "./_finance-2/money";
import { investFv, investPmt, investRate, investRows, investYears } from "./_tk-finance/calc";
import { DataTable, Headline, Note, Num, StackedBars, nf, parseNum, pctOf, plain, toCsv, useUrlFields } from "./_tk-finance/ui";

type Solve = "end" | "pmt" | "rate" | "years";

export default function InvestmentCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [solve, setSolve] = useState<Solve>("end");
  const [start, setStart] = useState("10000");
  const [pmt, setPmt] = useState("500");
  const [freq, setFreq] = useState<"12" | "1">("12");
  const [rate, setRate] = useState("7");
  const [years, setYears] = useState("20");
  const [target, setTarget] = useState("500000");
  const [due, setDue] = useState<"end" | "start">("end");
  useUrlFields({ solve: [solve, (v) => ["end", "pmt", "rate", "years"].includes(v) && setSolve(v as Solve)], p0: [start, setStart], c: [pmt, setPmt], f: [freq, (v) => (v === "12" || v === "1") && setFreq(v)], r: [rate, setRate], n: [years, setYears], goal: [target, setTarget] });

  const r = useMemo(() => {
    const base = { start: parseNum(start) || 0, perYear: Number(freq), due: due === "start" };
    let P = parseNum(pmt) || 0,
      R = pctOf(rate),
      Y = parseNum(years);
    const T = parseNum(target);
    if (solve === "pmt") {
      if (!(Y > 0 && Number.isFinite(R) && T > 0)) return null;
      P = investPmt(T, { ...base, rate: R, years: Y });
    } else if (solve === "rate") {
      if (!(Y > 0 && T > 0)) return null;
      R = investRate(T, { ...base, pmt: P, years: Y });
    } else if (solve === "years") {
      if (!(Number.isFinite(R) && T > 0)) return null;
      Y = investYears(T, { ...base, pmt: P, rate: R });
    } else if (!(Y > 0 && Y <= 200 && Number.isFinite(R))) return null;
    if (![P, R, Y].every(Number.isFinite) || Y > 200) return { err: true as const };
    const inp = { ...base, pmt: P, rate: R, years: Y };
    const end = investFv(inp);
    const contributed = base.start + P * Y * base.perYear;
    return { err: false as const, P, R, Y, end, contributed, growth: end - contributed, rows: investRows(inp) };
  }, [solve, start, pmt, freq, rate, years, target, due]);

  const sym = currencySymbol(cur.code);
  const per = freq === "12" ? t.perMonth : t.perYear;
  const head =
    !r || r.err
      ? null
      : solve === "end"
        ? { label: t.endValue, value: cur.m0(r.end), copy: plain(r.end) }
        : solve === "pmt"
          ? { label: fmt(t.needPmt, { per }), value: cur.m(r.P), copy: plain(r.P) }
          : solve === "rate"
            ? { label: t.needRate, value: `${nf(r.R * 100, 2)}%`, copy: plain(r.R * 100, 6) }
            : { label: t.needYears, value: fmt(t.yearsVal, { n: nf(r.Y, 1) }), copy: plain(r.Y, 6) };

  return (
    <div className="space-y-4">
      <Field label={t.solve}>
        <Segmented
          value={solve}
          onChange={setSolve}
          label={t.solve}
          options={[
            { value: "end", label: t.sEnd },
            { value: "pmt", label: t.sPmt },
            { value: "rate", label: t.sRate },
            { value: "years", label: t.sYears },
          ]}
        />
      </Field>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {solve !== "end" && <Num label={t.target} value={target} onChange={setTarget} prefix={sym} />}
        <Num label={t.start} value={start} onChange={setStart} prefix={sym} />
        {solve !== "pmt" && <Num label={fmt(t.pmt, { per })} value={pmt} onChange={setPmt} prefix={sym} />}
        {solve !== "rate" && <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />}
        {solve !== "years" && <Num label={t.years} value={years} onChange={setYears} />}
        <Field label={t.freq}>
          <Segmented size="field" value={freq} onChange={setFreq} label={t.freq} options={[{ value: "12", label: t.monthly }, { value: "1", label: t.yearly }]} />
        </Field>
      </Controls>
      <MoreOptions c={c}>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
          <Field label={t.timing}>
            <Segmented size="field" value={due} onChange={setDue} label={t.timing} options={[{ value: "end", label: t.atEnd }, { value: "start", label: t.atStart }]} />
          </Field>
        </div>
      </MoreOptions>
      {r && !r.err && head ? (
        <>
          <Headline label={head.label} value={head.value} sub={solve === "end" ? fmt(t.endSub, { c: cur.m0(r.contributed), g: cur.m0(r.growth) }) : fmt(t.reachSub, { v: cur.m0(r.end) })} copy={head.copy} c={c} />
          <Stats>
            <Stat label={t.contributed} value={cur.m0(r.contributed)} />
            <Stat label={t.growth} value={cur.m0(r.growth)} />
            {solve !== "end" && <Stat label={t.endValue} value={cur.m0(r.end)} />}
            <Stat label={t.multiple} value={r.contributed > 0 ? `${nf(r.end / r.contributed, 2)}x` : "-"} />
          </Stats>
          <StackedBars data={r.rows.map((x) => ({ x: nf(x.y, 1), a: x.contributed, b: Math.max(0, x.value - x.contributed) }))} aLabel={t.contributed} bLabel={t.growth} xLabel={t.yearCol} />
          <DataTable
            c={c}
            title={t.table}
            head={[t.yearCol, t.contributed, t.growth, t.endValue]}
            rows={r.rows.map((x) => [nf(x.y, 2), cur.m0(x.contributed), cur.m0(x.value - x.contributed), cur.m0(x.value)])}
            csv={toCsv([[t.yearCol, t.contributed, t.growth, t.endValue], ...r.rows.map((x) => [x.y, x.contributed.toFixed(2), (x.value - x.contributed).toFixed(2), x.value.toFixed(2)])])}
            filename="investment-growth.csv"
          />
        </>
      ) : r?.err ? (
        <p className="text-sm text-semantic-error">{t.noSolution}</p>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
      <Note>{t.note}</Note>
    </div>
  );
}
