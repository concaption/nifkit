"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, MoreOptions, fmt, type ToolProps } from "./kit";
import { CurrencySelect, currencySymbol, useCurrency } from "./_finance-2/money";
import { Headline, Note, Num, nf, parseNum, pctOf, plain, useUrlFields } from "./_tk-finance/ui";

export default function LtvCacCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [arpu, setArpu] = useState("60");
  const [gm, setGm] = useState("80");
  const [churn, setChurn] = useState("3");
  const [cacMode, setCacMode] = useState<"direct" | "spend">("direct");
  const [cac, setCac] = useState("450");
  const [spend, setSpend] = useState("27000");
  const [newC, setNewC] = useState("60");
  useUrlFields({ arpu: [arpu, setArpu], gm: [gm, setGm], ch: [churn, setChurn], cac: [cac, setCac], sp: [spend, setSpend], nc: [newC, setNewC], cm: [cacMode, (v) => (v === "direct" || v === "spend") && setCacMode(v)] });

  const r = useMemo(() => {
    const A = parseNum(arpu),
      G = pctOf(gm),
      Ch = pctOf(churn);
    const C = cacMode === "direct" ? parseNum(cac) : parseNum(spend) / parseNum(newC);
    if (!(A > 0 && G > 0 && G <= 1 && Ch > 0 && Ch <= 1 && C > 0 && Number.isFinite(C))) return null;
    const margin = A * G;
    const ltv = margin / Ch;
    return { ltv, cac: C, ratio: ltv / C, payback: C / margin, life: 1 / Ch, margin, annualChurn: 1 - Math.pow(1 - Ch, 12) };
  }, [arpu, gm, churn, cacMode, cac, spend, newC]);

  const sym = currencySymbol(cur.code);
  const tone = (ok: boolean, warn: boolean) => (ok ? "text-semantic-success" : warn ? "text-semantic-warning" : "text-semantic-error");

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        <Num label={t.arpu} value={arpu} onChange={setArpu} prefix={sym} hint={t.arpuHint} />
        <Num label={t.gm} value={gm} onChange={setGm} suffix="%" hint={t.gmHint} />
        <Num label={t.churn} value={churn} onChange={setChurn} suffix="%" hint={t.churnHint} />
        <Field label={t.cacBy} className="sm:col-span-3">
          <Segmented size="field" value={cacMode} onChange={setCacMode} label={t.cacBy} options={[{ value: "direct", label: t.cacDirect }, { value: "spend", label: t.cacSpend }]} />
        </Field>
        {cacMode === "direct" ? (
          <Num label="CAC" value={cac} onChange={setCac} prefix={sym} hint={t.cacHint} />
        ) : (
          <>
            <Num label={t.spend} value={spend} onChange={setSpend} prefix={sym} hint={t.spendHint} />
            <Num label={t.newC} value={newC} onChange={setNewC} />
          </>
        )}
      </Controls>
      <MoreOptions c={c}>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        </div>
      </MoreOptions>
      {r ? (
        <>
          <Headline label={t.ratio} value={<span className={tone(r.ratio >= 3, r.ratio >= 1)}>{`${nf(r.ratio, 2)} : 1`}</span>} sub={r.ratio >= 3 ? t.ratioGood : r.ratio >= 1 ? t.ratioOk : t.ratioBad} copy={plain(r.ratio, 4)} c={c} />
          <Stats>
            <Stat label="LTV" value={cur.m0(r.ltv)} hint={fmt(t.ltvHint, { m: cur.m(r.margin) })} />
            <Stat label="CAC" value={cur.m0(r.cac)} />
            <Stat label={t.payback} value={<span className={tone(r.payback <= 12, r.payback <= 24)}>{fmt(t.monthsVal, { n: nf(r.payback, 1) })}</span>} hint={t.paybackHint} />
            <Stat label={t.life} value={fmt(t.monthsVal, { n: nf(r.life, 1) })} hint={fmt(t.lifeHint, { p: nf(r.annualChurn * 100, 1) })} />
          </Stats>
          <Note>{t.benchmarks}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
