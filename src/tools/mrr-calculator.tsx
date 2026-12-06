"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Plus, Trash2 } from "@/components/icons";
import { Panel, Stat, Stats, MoreOptions, fmt, type ToolProps } from "./kit";
import { CurrencySelect, currencySymbol, useCurrency } from "./_finance-2/money";
import { DataTable, Headline, Note, Num, nf, parseNum, plain, toCsv } from "./_tk-finance/ui";

type Plan = { id: number; name: string; price: string; billing: "month" | "year"; customers: string };
let pid = 1;
const P = (name: string, price: string, billing: "month" | "year", customers: string): Plan => ({ id: pid++, name, price, billing, customers });

export default function MrrCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [plans, setPlans] = useState<Plan[]>(() => [P("Starter", "19", "month", "240"), P("Pro", "49", "month", "110"), P("Pro (annual)", "470", "year", "60"), P("Business", "1990", "year", "12")]);
  const [nw, setNw] = useState("");
  const [exp, setExp] = useState("");
  const [con, setCon] = useState("");
  const [churn, setChurn] = useState("");
  const up = (id: number, p: Partial<Plan>) => setPlans((x) => x.map((r) => (r.id === id ? { ...r, ...p } : r)));

  const r = useMemo(() => {
    const rows = plans.map((p) => {
      const price = parseNum(p.price) || 0,
        n = parseNum(p.customers) || 0;
      const mrr = (p.billing === "year" ? price / 12 : price) * n;
      return { p, mrr, n };
    });
    const mrr = rows.reduce((a, x) => a + x.mrr, 0);
    const customers = rows.reduce((a, x) => a + x.n, 0);
    const N = parseNum(nw) || 0,
      E = parseNum(exp) || 0,
      Cn = parseNum(con) || 0,
      Ch = parseNum(churn) || 0;
    const moves = N || E || Cn || Ch ? { net: N + E - Cn - Ch, start: mrr - (N + E - Cn - Ch) } : null;
    return { rows, mrr, arr: mrr * 12, customers, arpu: customers > 0 ? mrr / customers : NaN, moves };
  }, [plans, nw, exp, con, churn]);

  const sym = currencySymbol(cur.code);

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.plans}</h2>
        {plans.map((p, i) => (
          <div key={p.id} className="flex flex-wrap items-end gap-2 sm:flex-nowrap">
            <input className="field min-w-0 flex-[2_1_9rem]" dir="auto" aria-label={`${t.plan} ${i + 1}`} placeholder={t.plan} value={p.name} onChange={(e) => up(p.id, { name: e.target.value })} />
            <Num className="min-w-0 flex-1 basis-28" ariaLabel={`${t.price} ${i + 1}`} placeholder={t.price} prefix={sym} value={p.price} onChange={(v) => up(p.id, { price: v })} />
            <div className="min-w-0 basis-32">
              <Select
                aria-label={`${t.billing} ${i + 1}`}
                value={p.billing}
                onChange={(v) => up(p.id, { billing: v as Plan["billing"] })}
                options={[
                  { value: "month", label: t.monthly },
                  { value: "year", label: t.yearly },
                ]}
              />
            </div>
            <Num className="min-w-0 flex-1 basis-24" ariaLabel={`${t.customers} ${i + 1}`} placeholder={t.customers} value={p.customers} onChange={(v) => up(p.id, { customers: v })} />
            <IconButton label={fmt(t.remove, { n: i + 1 })} variant="danger" onClick={() => setPlans((x) => x.filter((y) => y.id !== p.id))}>
              <Trash2 size={16} aria-hidden="true" />
            </IconButton>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setPlans((x) => [...x, P("", "", "month", "")])}>
            <Plus size={15} aria-hidden="true" />
            {t.add}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPlans([P("", "", "month", "")])}>
            {c.clear}
          </Button>
        </div>
        <p className="text-xs text-text-tertiary">{t.plansHint}</p>
      </Panel>
      <MoreOptions c={c} more={t.movements}>
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
          <Num label={t.newMrr} value={nw} onChange={setNw} prefix={sym} />
          <Num label={t.expMrr} value={exp} onChange={setExp} prefix={sym} />
          <Num label={t.conMrr} value={con} onChange={setCon} prefix={sym} />
          <Num label={t.churnMrr} value={churn} onChange={setChurn} prefix={sym} />
        </div>
      </MoreOptions>
      {r.mrr > 0 ? (
        <>
          <Headline label="MRR" value={cur.m(r.mrr)} sub={fmt(t.mrrSub, { arr: cur.m0(r.arr) })} copy={plain(r.mrr)} c={c} />
          <Stats>
            <Stat label="ARR" value={cur.m0(r.arr)} hint={t.arrHint} />
            <Stat label="ARPU" value={cur.m(r.arpu)} hint={t.arpuHint} />
            <Stat label={t.customers} value={nf(r.customers, 0)} />
            {r.moves && <Stat label={t.netNew} value={cur.m(r.moves.net)} hint={fmt(t.growthHint, { p: r.moves.start > 0 ? nf((r.moves.net / r.moves.start) * 100, 2) : "-" })} />}
          </Stats>
          <DataTable
            c={c}
            title={t.byPlan}
            head={[t.plan, t.customers, "MRR", t.share]}
            rows={r.rows.filter((x) => x.mrr > 0).map((x) => [x.p.name || "-", nf(x.n, 0), cur.m(x.mrr), `${nf((x.mrr / r.mrr) * 100, 1)}%`])}
            csv={toCsv([[t.plan, t.price, t.billing, t.customers, "MRR"], ...r.rows.map((x) => [x.p.name, x.p.price, x.p.billing, x.n, x.mrr.toFixed(2)])])}
            filename="mrr-by-plan.csv"
          />
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
      <Note>{t.note}</Note>
    </div>
  );
}
