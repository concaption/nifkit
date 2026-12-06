"use client";
import { useEffect, useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, Check, MoreOptions, ChipGroup, fmt, type ToolProps } from "./kit";
import { moneyFormatter } from "./_finance-2/money";
import { FEES_CHECKED, METHODS, feeOn, grossFor } from "./_tk-saas/fees";
import { DataTable, Headline, Note, Num, SourceNote, nf, parseNum, plain, toCsv, useUrlFields } from "./_tk-finance/ui";

export default function PaymentFeeCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"charge" | "receive">("charge");
  const [amount, setAmount] = useState("100");
  const [id, setId] = useState("stripe-card");
  const [intl, setIntl] = useState(false);
  const [fx, setFx] = useState(false);
  const [pct, setPct] = useState("2.9");
  const [fixed, setFixed] = useState("0.30");
  const [tax, setTax] = useState("0");
  useUrlFields({ mode: [mode, (v) => (v === "charge" || v === "receive") && setMode(v)], amt: [amount, setAmount], p: [id, (v) => METHODS.some((x) => x.id === v) && setId(v)] });

  const method = METHODS.find((x) => x.id === id) ?? METHODS[0];
  // Picking a provider loads its published rates into the editable fields.
  useEffect(() => {
    const extra = (intl ? (method.intl ?? 0) : 0) + (fx ? (method.fx ?? 0) : 0);
    setPct(String(Number((method.pct + extra).toFixed(3))));
    setFixed(method.fixed.toFixed(2));
    setTax(String(method.feeTax ?? 0));
  }, [method, intl, fx]);

  const fm = useMemo(() => moneyFormatter(method.currency), [method.currency]);
  const r = useMemo(() => {
    const A = parseNum(amount),
      p = { pct: parseNum(pct), fixed: parseNum(fixed) || 0, feeTax: parseNum(tax) || 0 };
    if (!(A > 0) || !Number.isFinite(p.pct)) return null;
    const charge = mode === "charge" ? A : grossFor(A, p);
    if (!Number.isFinite(charge)) return null;
    const fee = feeOn(charge, p);
    return { charge, fee, net: charge - fee, eff: (fee / charge) * 100, p };
  }, [amount, pct, fixed, tax, mode]);

  const compare = useMemo(() => {
    const A = parseNum(amount);
    if (!(A > 0)) return [];
    return METHODS.filter((x) => x.currency === method.currency).map((x) => {
      const p = { pct: x.pct, fixed: x.fixed, feeTax: x.feeTax ?? 0 };
      const charge = mode === "charge" ? A : grossFor(A, p);
      const fee = feeOn(charge, p);
      return { x, charge, fee, net: charge - fee };
    });
  }, [amount, mode, method.currency]);

  const sym = method.currency === "INR" ? "₹" : "$";

  return (
    <div className="space-y-4">
      <Field label={t.mode}>
        <Segmented value={mode} onChange={setMode} label={t.mode} options={[{ value: "charge", label: t.modeCharge }, { value: "receive", label: t.modeReceive }]} />
      </Field>
      <ChipGroup label={t.provider} showLabel value={id} onChange={setId} options={METHODS.map((x) => ({ value: x.id, label: t[x.key] ?? x.provider }))} />
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Num label={mode === "charge" ? t.amountCharge : t.amountReceive} value={amount} onChange={setAmount} prefix={sym} />
        <Num label={t.pct} value={pct} onChange={setPct} suffix="%" />
        <Num label={t.fixed} value={fixed} onChange={setFixed} prefix={sym} />
        {(method.intl != null || method.fx != null) && (
          <div className="space-y-2 pt-6">
            {method.intl != null && <Check label={fmt(t.intl, { v: nf(method.intl, 2) })} v={intl} set={setIntl} />}
            {method.fx != null && <Check label={fmt(t.fx, { v: nf(method.fx, 2) })} v={fx} set={setFx} />}
          </div>
        )}
      </Controls>
      <MoreOptions c={c}>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Num label={t.feeTax} value={tax} onChange={setTax} suffix="%" hint={t.feeTaxHint} />
        </div>
      </MoreOptions>
      {r ? (
        <>
          <Headline
            label={mode === "charge" ? t.youReceive : t.youCharge}
            value={fm.m(mode === "charge" ? r.net : r.charge)}
            sub={fmt(t.feeSub, { f: fm.m(r.fee), p: nf(r.eff, 2) })}
            copy={plain(Math.round((mode === "charge" ? r.net : r.charge) * 100) / 100)}
            c={c}
          />
          <Stats>
            <Stat label={t.charged} value={fm.m(r.charge)} />
            <Stat label={t.fee} value={fm.m(r.fee)} hint={r.p.feeTax > 0 ? fmt(t.inclTax, { v: nf(r.p.feeTax, 2) }) : undefined} />
            <Stat label={t.net} value={fm.m(r.net)} />
            <Stat label={t.effective} value={`${nf(r.eff, 2)}%`} />
          </Stats>
          {method.mor && <Note>{t.morNote}</Note>}
          {method.id === "lemon-squeezy" && <p className="text-sm text-semantic-warning">{t.lemonNote}</p>}
          {compare.length > 1 && (
            <DataTable
              c={c}
              title={fmt(t.compare, { cur: method.currency })}
              head={[t.method, t.rateCol, t.charged, t.fee, t.net]}
              rows={compare.map((x) => [t[x.x.key] ?? x.x.provider, `${nf(x.x.pct, 2)}% + ${fm.m(x.x.fixed)}${x.x.feeTax ? ` + ${x.x.feeTax}% tax` : ""}`, fm.m(x.charge), fm.m(x.fee), fm.m(x.net)])}
              csv={toCsv([[t.method, "pct", "fixed", t.charged, t.fee, t.net], ...compare.map((x) => [x.x.provider + " " + (t[x.x.key] ?? ""), x.x.pct, x.x.fixed, x.charge.toFixed(2), x.fee.toFixed(2), x.net.toFixed(2)])])}
              filename="payment-fees.csv"
            />
          )}
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
      <SourceNote>{fmt(t.source, { d: FEES_CHECKED, src: method.source })}</SourceNote>
    </div>
  );
}
