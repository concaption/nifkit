"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, Num, statFit } from "./_finance/ui";
import { bondPrice, bondRisk, bondYtm } from "./_finance-2/calc";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

export default function BondCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [mode, setMode] = useState<"price" | "ytm">("price");
  const [face, setFace] = useState("1000");
  const [coupon, setCoupon] = useState("5");
  const [years, setYears] = useState("10");
  const [freq, setFreq] = useState("2");
  const [ytmIn, setYtm] = useState("6");
  const [priceIn, setPrice] = useState("925.61");

  const r = useMemo(() => {
    const F = parseNum(face),
      cp = (parseNum(coupon) || 0) / 100,
      Y = parseNum(years),
      f = Number(freq);
    if (!(F > 0 && Y > 0 && cp >= 0)) return null;
    let y: number, P: number;
    if (mode === "price") {
      y = (parseNum(ytmIn) || 0) / 100;
      P = bondPrice(F, cp, y, f, Y);
    } else {
      P = parseNum(priceIn);
      if (!(P > 0)) return null;
      y = bondYtm(F, cp, P, f, Y);
      if (!Number.isFinite(y)) return null;
    }
    const risk = bondRisk(F, cp, y, f, Y);
    const n = Math.round(Y * f);
    const cpn = (F * cp) / f;
    const flows = Array.from({ length: n }, (_, k) => {
      const cf = cpn + (k === n - 1 ? F : 0);
      return { k: k + 1, cf, pv: cf / Math.pow(1 + y / f, k + 1) };
    });
    // Price change for a 1 percentage point rise in yield: duration + convexity estimate and exact.
    const up = bondPrice(F, cp, y + 0.01, f, Y);
    return { F, cp, y, P, risk, flows, cy: (F * cp) / P, n, up, est: P * (-risk.modified * 0.01 + 0.5 * risk.convexity * 0.0001), totalIncome: cpn * n + F - P };
  }, [mode, face, coupon, years, freq, ytmIn, priceIn]);

  const sym = currencySymbol(cur.code);
  const tag = r ? (Math.abs(r.P - r.F) < 1e-6 ? t.par : r.P > r.F ? t.premium : t.discount) : "";

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Field label={t.solve} className="col-span-2">
          <Segmented value={mode} onChange={setMode} label={t.solve} options={[{ value: "price", label: t.solvePrice }, { value: "ytm", label: t.solveYtm }]} />
        </Field>
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        <Num label={t.face} value={face} onChange={setFace} prefix={sym} />
        <Num label={t.coupon} value={coupon} onChange={setCoupon} suffix="%" hint={t.couponHint} />
        <Num label={t.years} value={years} onChange={setYears} />
        <Select label={t.freq} options={[{ value: "1", label: t.annual }, { value: "2", label: t.semi }, { value: "4", label: t.quarterly }, { value: "12", label: t.monthly }]} value={freq} onChange={setFreq} />
        {mode === "price" ? <Num label={t.ytm} value={ytmIn} onChange={setYtm} suffix="%" hint={t.ytmHint} /> : <Num label={t.price} value={priceIn} onChange={setPrice} prefix={sym} hint={t.priceHint} />}
      </Controls>
      {r ? (
        <>
          {mode === "price" ? (
            <Headline label={t.priceOut} value={cur.m(r.P)} sub={fmt(t.priceSub, { p: nf((r.P / r.F) * 100, 3), s: tag })} copy={plain(r.P)} c={c} />
          ) : (
            <Headline label={t.ytmOut} value={`${nf(r.y * 100, 4)}%`} sub={fmt(t.ytmSub, { s: tag })} copy={plain(r.y * 100, 8)} c={c} />
          )}
          <Stats className={statFit}>
            {mode === "ytm" ? <Stat label={t.priceOut} value={cur.m(r.P)} /> : <Stat label={t.ytmOut} value={`${nf(r.y * 100, 4)}%`} />}
            <Stat label={t.cy} value={`${nf(r.cy * 100, 3)}%`} hint={t.cyHint} />
            <Stat label={t.mac} value={fmt(t.yearsVal, { n: nf(r.risk.macaulay, 3) })} />
            <Stat label={t.mod} value={nf(r.risk.modified, 3)} hint={t.modHint} />
            <Stat label={t.convexity} value={nf(r.risk.convexity, 2)} />
            <Stat label={t.shock} value={cur.m(r.up - r.P)} hint={fmt(t.shockHint, { e: cur.m(r.est) })} />
          </Stats>
          <DataTable
            c={c}
            title={t.table}
            head={[t.periodCol, t.cfCol, t.pvCol]}
            rows={r.flows.map((x) => [x.k, cur.m(x.cf), cur.m(x.pv)])}
            csv={toCsv([[t.periodCol, t.cfCol, t.pvCol], ...r.flows.map((x) => [x.k, x.cf.toFixed(2), x.pv.toFixed(4)])])}
            filename="bond-cash-flows.csv"
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
