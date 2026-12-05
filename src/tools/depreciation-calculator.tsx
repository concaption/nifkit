"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, LineChart, Num, statFit } from "./_finance/ui";
import { depDeclining, depStraight, depSyd, type DepRow } from "./_finance-2/calc";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

type Method = "sl" | "ddb" | "db150" | "syd";

export default function DepreciationCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [cost, setCost] = useState("50000");
  const [salvage, setSalvage] = useState("5000");
  const [life, setLife] = useState("5");
  const [method, setMethod] = useState<Method>("ddb");
  const [sw, setSw] = useState(true);
  const [startYear, setStartYear] = useState(String(new Date().getFullYear()));

  const r = useMemo(() => {
    const C = parseNum(cost),
      S = parseNum(salvage) || 0,
      L = Math.round(parseNum(life));
    if (!(C > 0 && S >= 0 && S < C && L >= 1 && L <= 100)) return null;
    const all: Record<Method, DepRow[]> = {
      sl: depStraight(C, S, L),
      ddb: depDeclining(C, S, L, 2, sw),
      db150: depDeclining(C, S, L, 1.5, sw),
      syd: depSyd(C, S, L),
    };
    return { C, S, L, all, rows: all[method] };
  }, [cost, salvage, life, method, sw]);

  const sym = currencySymbol(cur.code);
  const names: Record<Method, string> = { sl: t.sl, ddb: t.ddb, db150: t.db150, syd: t.syd };
  const sy = Math.round(parseNum(startYear)) || new Date().getFullYear();

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        <Num label={t.cost} value={cost} onChange={setCost} prefix={sym} />
        <Num label={t.salvage} value={salvage} onChange={setSalvage} prefix={sym} hint={t.salvageHint} />
        <Num label={t.life} value={life} onChange={setLife} hint={t.lifeHint} />
        <Select label={t.method} options={(Object.keys(names) as Method[]).map((k) => ({ value: k, label: names[k] }))} value={method} onChange={(v) => setMethod(v as Method)} containerClassName="col-span-2" />
        <Num label={t.startYear} value={startYear} onChange={setStartYear} />
        {(method === "ddb" || method === "db150") && <Check label={t.switch} v={sw} set={setSw} />}
      </Controls>
      {r ? (
        <>
          <Headline label={fmt(t.firstYear, { m: names[method] })} value={cur.m(r.rows[0].dep)} sub={fmt(t.firstSub, { p: nf((r.rows[0].dep / r.C) * 100, 2) })} copy={plain(r.rows[0].dep)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.depreciable} value={cur.m(r.C - r.S)} hint={t.depreciableHint} />
            <Stat label={t.finalBook} value={cur.m(r.rows[r.rows.length - 1].end)} />
            {method === "sl" && <Stat label={t.rate} value={`${nf(100 / r.L, 2)}%`} hint={t.slRate} />}
            {(method === "ddb" || method === "db150") && <Stat label={t.rate} value={`${nf(((method === "ddb" ? 2 : 1.5) / r.L) * 100, 2)}%`} hint={t.dbRate} />}
          </Stats>
          <LineChart
            ariaLabel={t.chart}
            xLabels={[String(sy - 1), ...r.rows.map((x) => String(sy + x.year - 1))]}
            series={(Object.keys(names) as Method[]).map((k) => ({ label: names[k], values: [r.C, ...r.all[k].map((x) => x.end)], dashed: k !== method }))}
          />
          <DataTable
            c={c}
            title={fmt(t.table, { m: names[method] })}
            head={[t.yearCol, t.startCol, t.depCol, t.accCol, t.endCol]}
            rows={r.rows.map((x) => [sy + x.year - 1, cur.m(x.start), cur.m(x.dep), cur.m(x.acc), cur.m(x.end)])}
            csv={toCsv([[t.yearCol, t.startCol, t.depCol, t.accCol, t.endCol], ...r.rows.map((x) => [sy + x.year - 1, x.start.toFixed(2), x.dep.toFixed(2), x.acc.toFixed(2), x.end.toFixed(2)])])}
            filename={`depreciation-${method}.csv`}
          />
          <DataTable
            c={c}
            title={t.compare}
            head={[t.yearCol, ...(Object.keys(names) as Method[]).map((k) => names[k])]}
            rows={r.rows.map((_, i) => [sy + i, ...(Object.keys(names) as Method[]).map((k) => cur.m(r.all[k][i].dep))])}
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
