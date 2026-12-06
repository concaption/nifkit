"use client";
import { useEffect, useMemo, useState } from "react";
import { DatePicker } from "@/components/ui/DatePicker";
import { Controls, Field, Segmented, Stat, Stats, Check, MoreOptions, Output, fmt, usePresets, Presets, type ToolProps } from "./kit";
import { CurrencySelect, currencySymbol, useCurrency } from "./_finance-2/money";
import { daysBetween, lateInterest, ukCompensation } from "./_tk-finance/calc";
import { Headline, Note, Num, nf, parseNum, pctOf, plain, useUrlFields } from "./_tk-finance/ui";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export default function LatePaymentCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [amount, setAmount] = useState("2500");
  const [due, setDue] = useState("");
  const [paid, setPaid] = useState("");
  const [rate, setRate] = useState("1.5");
  const [per, setPer] = useState<"month" | "year">("month");
  const [fee, setFee] = useState("0");
  const [grace, setGrace] = useState("0");
  const [basis, setBasis] = useState<"365" | "360">("365");
  const [compound, setCompound] = useState(false);
  const [uk, setUk] = useState(false);
  useUrlFields({ amt: [amount, setAmount], due: [due, setDue], paid: [paid, setPaid], r: [rate, setRate], per: [per, (v) => (v === "month" || v === "year") && setPer(v)], fee: [fee, setFee], g: [grace, setGrace] });

  // Dates depend on today, so fill them after mount (static pages are built ahead of time).
  useEffect(() => {
    const now = new Date();
    setPaid((p) => p || iso(now));
    setDue((d) => d || iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 45)));
  }, []);

  const presets = usePresets(
    [
      { id: "monthly-1-5", label: t.pMonthly, hint: t.pMonthlyHint, values: { rate: "1.5", per: "month" as const, uk: false } },
      { id: "yearly-10", label: t.pYearly, hint: t.pYearlyHint, values: { rate: "10", per: "year" as const, uk: false } },
      { id: "uk-statutory", label: t.pUk, hint: t.pUkHint, values: { rate: "8", per: "year" as const, uk: true } },
    ],
    { rate: [rate, setRate], per: [per, setPer], uk: [uk, setUk] },
  );

  const r = useMemo(() => {
    const A = parseNum(amount),
      R = pctOf(rate);
    if (!(A > 0 && Number.isFinite(R) && R >= 0) || !due || !paid) return null;
    const days = daysBetween(due, paid);
    if (!Number.isFinite(days)) return null;
    const G = Math.max(0, parseNum(grace) || 0);
    const charged = days > G ? days : 0; // a grace period delays the charge; interest then runs from the due date
    const annual = per === "month" ? R * 12 : R;
    const B = Number(basis);
    const interest = lateInterest(A, annual, charged, B, compound);
    const flat = charged > 0 ? parseNum(fee) || 0 : 0;
    const comp = uk && charged > 0 ? ukCompensation(A) : 0;
    return { A, days, charged, interest, flat, comp, total: A + interest + flat + comp, daily: (A * annual) / B, annual };
  }, [amount, due, paid, rate, per, fee, grace, basis, compound, uk]);

  const sym = currencySymbol(cur.code);
  const letter = r && r.charged > 0 ? fmt(t.letter, { a: cur.m(r.A), due, days: r.days, i: cur.m(r.interest), rate: nf(r.annual * 100, 2), f: cur.m(r.flat + r.comp), tot: cur.m(r.total) }) : "";

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Num label={t.amount} value={amount} onChange={setAmount} prefix={sym} />
        <DatePicker label={t.due} value={due} onChange={setDue} />
        <DatePicker label={t.paid} value={paid} onChange={setPaid} />
        <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />
        <Field label={t.per}>
          <Segmented size="field" value={per} onChange={setPer} label={t.per} options={[{ value: "month", label: t.perMonth }, { value: "year", label: t.perYear }]} />
        </Field>
        <Num label={t.fee} value={fee} onChange={setFee} prefix={sym} hint={t.feeHint} />
      </Controls>
      <MoreOptions c={c}>
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
          <Num label={t.grace} value={grace} onChange={setGrace} hint={t.graceHint} />
          <Field label={t.basis}>
            <Segmented size="field" value={basis} onChange={setBasis} label={t.basis} options={[{ value: "365", label: "365" }, { value: "360", label: "360" }]} />
          </Field>
          <div className="space-y-2 pt-6">
            <Check label={t.compound} v={compound} set={setCompound} />
            <Check label={t.uk} v={uk} set={setUk} />
          </div>
        </div>
      </MoreOptions>
      {r ? (
        r.days <= 0 ? (
          <Note>{t.notLate}</Note>
        ) : (
          <>
            <Headline label={t.totalDue} value={cur.m(r.total)} sub={r.charged ? fmt(t.totalSub, { d: r.days, x: cur.m(r.total - r.A) }) : fmt(t.inGrace, { d: r.days })} copy={plain(r.total)} c={c} />
            <Stats>
              <Stat label={t.interest} value={cur.m(r.interest)} hint={fmt(t.dailyHint, { v: cur.m(r.daily) })} />
              <Stat label={t.flatFee} value={cur.m(r.flat)} />
              {uk && <Stat label={t.compensation} value={cur.m(r.comp)} hint={t.compHint} />}
              <Stat label={t.yearly} value={`${nf(r.annual * 100, 2)}%`} hint={t.yearlyHint} />
            </Stats>
            {letter && <Output value={letter} c={c} label={t.letterLabel} rows={4} mono={false} />}
          </>
        )
      ) : (
        <Note>{t.enterValues}</Note>
      )}
      <Note>{t.note}</Note>
    </div>
  );
}
