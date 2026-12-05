"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Plus, Trash2 } from "@/components/icons";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, parseNum, toCsv } from "./_finance/num";
import { DataTable, Headline, LineChart, Num, statFit } from "./_finance/ui";
import { simulatePayoff, type Debt, type Strategy } from "./_life-sc/debt";
import { monthLabel, newId, useSaved } from "./_life-sc/store";

type Row = { id: string; name: string; balance: string; apr: string; min: string };
const START: Row[] = [
  { id: "a", name: "", balance: "4200", apr: "24.9", min: "120" },
  { id: "b", name: "", balance: "9500", apr: "6.5", min: "210" },
  { id: "c", name: "", balance: "1800", apr: "18", min: "55" },
];

export default function DebtPayoffCalculator({ t, c }: ToolProps) {
  const [rows, setRows] = useSaved<Row[]>("debts", START);
  const [extra, setExtra] = useSaved("debts-extra", "200");
  const [strategy, setStrategy] = useState<Strategy>("avalanche");
  const [view, setView] = useState<"month" | "year">("month");

  const update = (id: string, k: keyof Row, v: string) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
  const names = rows.map((r, i) => r.name.trim() || fmt(t.debtN, { n: i + 1 }));

  const res = useMemo(() => {
    const debts: Debt[] = rows.map((r, i) => ({ name: names[i], balance: parseNum(r.balance), apr: parseNum(r.apr), min: parseNum(r.min) || 0 }));
    const valid = debts.filter((d) => d.balance > 0 && Number.isFinite(d.apr) && d.apr >= 0);
    if (!valid.length || valid.length !== debts.filter((d) => Number.isFinite(d.balance) && d.balance > 0).length) return null;
    const used = debts.map((d) => (d.balance > 0 ? d : { ...d, balance: 0 }));
    const ex = parseNum(extra) || 0;
    return { debts: used, plan: simulatePayoff(used, ex, strategy), other: simulatePayoff(used, ex, strategy === "avalanche" ? "snowball" : "avalanche"), minOnly: simulatePayoff(used, 0, strategy) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, extra, strategy]);

  const dur = (n: number) => (n >= 12 ? fmt(t.ym, { y: Math.floor(n / 12), m: n % 12 }) : fmt(t.mOnly, { m: n }));
  const total = res ? res.debts.reduce((a, d) => a + d.balance, 0) : 0;
  const p = res?.plan;
  const yearly =
    p && !p.never
      ? Array.from({ length: Math.ceil(p.months.length / 12) }, (_, y) => {
          const m = p.months.slice(y * 12, y * 12 + 12);
          return [String(y + 1), money(m.reduce((a, x) => a + x.paid, 0)), money(m.reduce((a, x) => a + x.interest, 0)), money(m[m.length - 1].balance)];
        })
      : [];

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="text-sm font-medium text-text-primary">{t.debts}</div>
        {rows.map((r, i) => (
          <div key={r.id} className="grid grid-cols-2 items-end gap-3 border-b border-border pb-3 last:border-0 last:pb-0 sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))_auto]">
            <Field label={t.name} htmlFor={`dn-${r.id}`} className="col-span-2 sm:col-span-1">
              <input id={`dn-${r.id}`} className="field" value={r.name} placeholder={fmt(t.debtN, { n: i + 1 })} onChange={(e) => update(r.id, "name", e.target.value)} dir="auto" />
            </Field>
            <Num label={t.balance} value={r.balance} onChange={(v) => update(r.id, "balance", v)} />
            <Num label={t.apr} value={r.apr} onChange={(v) => update(r.id, "apr", v)} suffix="%" />
            <Num label={t.min} value={r.min} onChange={(v) => update(r.id, "min", v)} />
            <div className="flex justify-end">
              <IconButton label={c.remove} variant="danger" disabled={rows.length < 2} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
                <Trash2 size={16} aria-hidden="true" />
              </IconButton>
            </div>
          </div>
        ))}
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setRows((rs) => [...rs, { id: newId(), name: "", balance: "", apr: "", min: "" }])} disabled={rows.length >= 20}>
          <Plus size={15} aria-hidden="true" />
          {t.add}
        </Button>
      </div>
      <Controls>
        <Num label={t.extra} value={extra} onChange={setExtra} hint={t.extraHint} className="w-full sm:w-56" />
        <Field label={t.strategy}>
          <Segmented value={strategy} onChange={setStrategy} label={t.strategy} options={[{ value: "avalanche", label: t.avalanche }, { value: "snowball", label: t.snowball }]} />
        </Field>
        <p className="basis-full text-xs text-text-tertiary">{strategy === "avalanche" ? t.avalancheHint : t.snowballHint}</p>
      </Controls>

      {!res ? (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      ) : p!.never ? (
        <p role="alert" className="text-sm text-semantic-error">
          {t.never}
        </p>
      ) : (
        <>
          <Headline label={t.debtFree} value={monthLabel(p!.months.length)} sub={fmt(t.debtFreeSub, { d: dur(p!.months.length), p: money(total) })} c={c} />
          <Stats className={statFit}>
            <Stat label={t.totalInterest} value={money(p!.totalInterest)} />
            <Stat label={t.totalPaid} value={money(p!.totalPaid)} />
            <Stat label={t.monthly} value={money(res.debts.reduce((a, d) => a + d.min, 0) + (parseNum(extra) || 0))} hint={t.monthlyHint} />
            {!res.other.never && (
              <Stat
                label={strategy === "avalanche" ? t.vsSnowball : t.vsAvalanche}
                value={money(strategy === "avalanche" ? res.other.totalInterest - p!.totalInterest : p!.totalInterest - res.other.totalInterest)}
                hint={fmt(t.vsHint, { d: dur(res.other.months.length) })}
              />
            )}
            {!res.minOnly.never && (parseNum(extra) || 0) > 0 && <Stat label={t.extraSaves} value={money(res.minOnly.totalInterest - p!.totalInterest)} hint={fmt(t.extraSavesHint, { d: dur(res.minOnly.months.length - p!.months.length) })} />}
          </Stats>
          <div className="panel">
            <div className="mb-2 text-sm font-medium text-text-primary">{t.order}</div>
            <ol className="space-y-1.5 text-sm">
              {p!.order.map((i, k) => (
                <li key={i} className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-text-primary" dir="auto">
                    {k + 1}. {names[i]}
                  </span>
                  <span className="text-text-secondary tabular-nums">{fmt(t.paidOffIn, { d: monthLabel(p!.clearedAt[i]), n: p!.clearedAt[i] })}</span>
                </li>
              ))}
            </ol>
          </div>
          <LineChart
            ariaLabel={t.chart}
            xLabels={Array.from({ length: Math.max(p!.months.length, res.other.months.length) + 1 }, (_, i) => String(i))}
            series={[
              { label: strategy === "avalanche" ? t.avalanche : t.snowball, values: [total, ...p!.months.map((m) => m.balance)] },
              { label: strategy === "avalanche" ? t.snowball : t.avalanche, values: [total, ...res.other.months.map((m) => m.balance)], dashed: true },
            ].map((s, _, all) => {
              const n = Math.max(...all.map((x) => x.values.length));
              return { ...s, values: [...s.values, ...Array(n - s.values.length).fill(0)] };
            })}
          />
          <DataTable
            c={c}
            title={
              <div className="flex flex-wrap items-center gap-3">
                <span>{t.schedule}</span>
                <Segmented value={view} onChange={setView} label={t.schedule} options={[{ value: "month", label: t.monthlyView }, { value: "year", label: t.yearly }]} />
              </div>
            }
            head={view === "month" ? [t.month, t.payment, t.interest, ...names, t.remaining] : [t.year, t.payment, t.interest, t.remaining]}
            rows={view === "month" ? p!.months.map((m) => [monthLabel(m.n), money(m.paid), money(m.interest), ...m.balances.map(money), money(m.balance)]) : yearly}
            csv={toCsv([[t.month, t.payment, t.interest, ...names, t.remaining], ...p!.months.map((m) => [monthLabel(m.n), m.paid.toFixed(2), m.interest.toFixed(2), ...m.balances.map((b) => b.toFixed(2)), m.balance.toFixed(2)])])}
            filename="debt-payoff-plan.csv"
          />
          <p className="text-sm text-text-tertiary">{t.note}</p>
        </>
      )}
    </div>
  );
}
