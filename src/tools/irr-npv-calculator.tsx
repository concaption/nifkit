"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, LineChart, Num, statFit } from "./_finance/ui";
import { irr, mirr, npv, payback, signChanges } from "./_finance-2/calc";
import { CurrencySelect, Note, useCurrency } from "./_finance-2/money";

const PER_YEAR: Record<string, number> = { year: 1, half: 2, quarter: 4, month: 12 };

export default function IrrNpvCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [text, setText] = useState("-50000\n12000\n15000\n18000\n16000\n14000");
  const [rate, setRate] = useState("10");
  const [period, setPeriod] = useState("year");
  const [fin, setFin] = useState("8");
  const [re, setRe] = useState("8");

  const parsed = useMemo(() => {
    // One value per line, or separated by spaces, tabs, semicolons or commas ("1,234,567" stays one number).
    const parts = text
      .split(/[\s;]+/)
      .flatMap((s) => (s.includes(",") && !/^[-+(]?\d{1,3}(,\d{3})+(\.\d+)?\)?$/.test(s) ? s.split(",") : [s]))
      .map((s) => s.trim())
      .filter(Boolean);
    const vals = parts.map((s) => parseNum(s.replace(/^\((.*)\)$/, "-$1")));
    const bad = parts.filter((_, i) => !Number.isFinite(vals[i]));
    return { flows: vals.filter(Number.isFinite), bad };
  }, [text]);

  const r = useMemo(() => {
    const f = parsed.flows;
    if (f.length < 2) return null;
    const ppy = PER_YEAR[period];
    // The discount rates are yearly; convert to the period length.
    const per = (s: string) => Math.pow(1 + (parseNum(s) || 0) / 100, 1 / ppy) - 1;
    const d = per(rate);
    const v = npv(d, f);
    const ir = irr(f);
    const mi = mirr(f, per(fin), per(re));
    const pvIn = f.slice(1).reduce((s, cf, k) => s + (cf > 0 ? cf / Math.pow(1 + d, k + 1) : 0), 0);
    const pvOut = -f.reduce((s, cf, k) => s + (cf < 0 ? cf / Math.pow(1 + d, k) : 0), 0);
    let cum = 0,
      dcum = 0;
    const rows = f.map((cf, k) => {
      cum += cf;
      const pv = cf / Math.pow(1 + d, k);
      dcum += pv;
      return { k, cf, pv, cum, dcum };
    });
    return { f, v, ir, irAnnual: Math.pow(1 + ir, ppy) - 1, mi: Math.pow(1 + mi, ppy) - 1, pb: payback(f), dpb: payback(f, d), pi: pvOut > 0 ? pvIn / pvOut : NaN, rows, multi: signChanges(f) > 1, ppy };
  }, [parsed, rate, period, fin, re]);

  const periods = [
    { value: "year", label: t.year },
    { value: "half", label: t.half },
    { value: "quarter", label: t.quarter },
    { value: "month", label: t.month },
  ];
  const pl = periods.find((p) => p.value === period)!.label;
  const pbText = (x: number) => (Number.isFinite(x) ? fmt(t.periodsVal, { n: nf(x, 2), p: pl }) : t.never);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <Field label={t.flows} htmlFor="irr-flows" hint={t.flowsHint}>
          <textarea id="irr-flows" className="code-field h-56 w-full" dir="ltr" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <Controls className="grid h-fit grid-cols-2 gap-4">
          <Num label={t.rate} value={rate} onChange={setRate} suffix="%" hint={t.rateHint} />
          <Select label={t.period} options={periods} value={period} onChange={setPeriod} />
          <Num label={t.fin} value={fin} onChange={setFin} suffix="%" hint={t.finHint} />
          <Num label={t.re} value={re} onChange={setRe} suffix="%" hint={t.reHint} />
          <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        </Controls>
      </div>
      {parsed.bad.length > 0 && <p className="text-sm text-semantic-warning">{fmt(t.badValues, { v: parsed.bad.slice(0, 5).join(", ") })}</p>}
      {r ? (
        <>
          <Headline label={fmt(t.npvHead, { r: nf(parseNum(rate) || 0, 2) })} value={cur.m(r.v)} sub={r.v >= 0 ? t.npvPos : t.npvNeg} copy={plain(r.v)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.irr} value={Number.isFinite(r.ir) ? `${nf(r.ir * 100, 3)}%` : t.noIrr} hint={Number.isFinite(r.ir) && r.ppy > 1 ? fmt(t.perPeriod, { v: nf(r.irAnnual * 100, 3) }) : undefined} />
            <Stat label={t.mirr} value={Number.isFinite(r.mi) ? `${nf(r.mi * 100, 3)}%` : "-"} hint={t.mirrHint} />
            <Stat label={t.pb} value={pbText(r.pb)} />
            <Stat label={t.dpb} value={pbText(r.dpb)} />
            <Stat label={t.pi} value={Number.isFinite(r.pi) ? nf(r.pi, 3) : "-"} hint={t.piHint} />
          </Stats>
          {r.multi && <p className="text-sm text-semantic-warning">{t.multi}</p>}
          <LineChart
            ariaLabel={t.chart}
            xLabels={r.rows.map((x) => String(x.k))}
            series={[
              { label: t.cum, values: r.rows.map((x) => x.cum) },
              { label: t.dcum, values: r.rows.map((x) => x.dcum), dashed: true },
            ]}
          />
          <DataTable
            c={c}
            title={t.table}
            head={[t.periodCol, t.cfCol, t.pvCol, t.cum, t.dcum]}
            rows={r.rows.map((x) => [x.k, cur.m(x.cf), cur.m(x.pv), cur.m(x.cum), cur.m(x.dcum)])}
            csv={toCsv([[t.periodCol, t.cfCol, t.pvCol, t.cum, t.dcum], ...r.rows.map((x) => [x.k, x.cf, x.pv.toFixed(4), x.cum.toFixed(2), x.dcum.toFixed(4)])])}
            filename="irr-npv.csv"
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
