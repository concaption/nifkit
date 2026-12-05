"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, fmt, type ToolProps } from "./kit";
import { money, parseNum, toCsv } from "./_business/num";
import { DataTable, Headline, Num } from "./_business/ui";

const PERIODS = ["hour", "day", "week", "biweek", "semimonth", "month", "quarter", "year"] as const;
type Period = (typeof PERIODS)[number];

export default function SalaryCalculator({ t, c }: ToolProps) {
  const [amount, setAmount] = useState("25");
  const [period, setPeriod] = useState<Period>("hour");
  const [hours, setHours] = useState("8");
  const [days, setDays] = useState("5");
  const [unpaid, setUnpaid] = useState("0");
  const [tax, setTax] = useState("");

  const r = useMemo(() => {
    const A = parseNum(amount),
      H = parseNum(hours),
      D = parseNum(days),
      U = parseNum(unpaid) || 0;
    if (!Number.isFinite(A) || !(H > 0) || H > 24 || !(D > 0) || D > 7 || U < 0 || U >= 52) return null;
    const weeks = 52 - U;
    const perYear: Record<Period, number> = { hour: H * D * weeks, day: D * weeks, week: weeks, biweek: weeks / 2, semimonth: 24, month: 12, quarter: 4, year: 1 };
    const annual = A * perYear[period];
    const T = (parseNum(tax) || 0) / 100;
    return { annual, T, perYear, rows: PERIODS.map((p) => ({ p, gross: annual / perYear[p], net: (annual / perYear[p]) * (1 - T) })), workHours: H * D * weeks };
  }, [amount, period, hours, days, unpaid, tax]);

  const label = (p: Period) => t["p_" + p];
  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Num label={t.amount} value={amount} onChange={setAmount} />
        <Select label={t.per} value={period} onChange={(v) => setPeriod(v as Period)} options={PERIODS.map((p) => ({ value: p, label: label(p) }))} />
        <Num label={t.hours} value={hours} onChange={setHours} />
        <Num label={t.days} value={days} onChange={setDays} />
        <Num label={t.unpaid} value={unpaid} onChange={setUnpaid} hint={t.unpaidHint} />
        <Num label={t.tax} value={tax} onChange={setTax} suffix="%" hint={t.taxHint} />
      </Controls>
      {r ? (
        <>
          <Headline label={period === "year" ? t.hourly : t.annual} value={money(period === "year" ? r.annual / r.perYear.hour : r.annual)} sub={fmt(t.basis, { h: Math.round(r.workHours).toLocaleString() })} copy={(period === "year" ? r.annual / r.perYear.hour : r.annual).toFixed(2)} c={c} />
          <DataTable
            c={c}
            title={t.table}
            head={[t.period, t.gross, ...(r.T > 0 ? [t.net] : [])]}
            rows={r.rows.map((x) => [label(x.p), money(x.gross), ...(r.T > 0 ? [money(x.net)] : [])])}
            csv={toCsv([[t.period, t.gross, t.net], ...r.rows.map((x) => [label(x.p), x.gross.toFixed(2), x.net.toFixed(2)])])}
            filename="salary.csv"
          />
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
