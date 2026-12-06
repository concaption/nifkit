"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Segmented, Stat, Stats, Check, MoreOptions, fmt, type ToolProps } from "./kit";
import { moneyFormatter } from "./_finance-2/money";
import { US_TAX } from "./_finance-2/calc";
import { indiaCapGains, usCapGains, type IndiaAsset } from "./_tk-finance/calc";
import { CHECKED, INDIA_CG, LTCG_TOPS, NIIT, type CgFiling, type LimitYear } from "./_tk-finance/limits";
import { Headline, Note, Num, SourceNote, nf, parseNum, pctOf, plain, useUrlFields } from "./_tk-finance/ui";

const usd = moneyFormatter("USD");
const inr = moneyFormatter("INR");

export default function CapitalGainsTaxCalculator({ t, c }: ToolProps) {
  const [country, setCountry] = useState<"us" | "in">("us");
  useUrlFields({ c: [country, (v) => (v === "us" || v === "in") && setCountry(v)] });
  return (
    <div className="space-y-4">
      <Field label={t.country}>
        <Segmented value={country} onChange={setCountry} label={t.country} options={[{ value: "us", label: t.us }, { value: "in", label: t.india }]} />
      </Field>
      {country === "us" ? <Us t={t} c={c} /> : <India t={t} c={c} />}
      <Note>{t.estimate}</Note>
    </div>
  );
}

function Us({ t, c }: ToolProps) {
  const [year, setYear] = useState<LimitYear>("2026");
  const [filing, setFiling] = useState<CgFiling>("single");
  const [income, setIncome] = useState("70000");
  const [st, setSt] = useState("4000");
  const [lt, setLt] = useState("25000");
  const [niit, setNiit] = useState(true);
  const [state, setState] = useState("0");
  useUrlFields({ y: [year, (v) => (v === "2026" || v === "2027") && setYear(v)], f: [filing, (v) => ["single", "mfj", "mfs", "hoh"].includes(v) && setFiling(v as CgFiling)], inc: [income, setIncome], st: [st, setSt], lt: [lt, setLt], sr: [state, setState] });

  const r = useMemo(() => {
    const I = parseNum(income),
      S = parseNum(st) || 0,
      L = parseNum(lt) || 0,
      sr = pctOf(state) || 0;
    if (!(I >= 0)) return null;
    const data = US_TAX[year];
    return usCapGains({ year, filing, ordinary: I, st: S, lt: L, magiExtra: data.std[filing], niit, state: sr, tops: data.brackets[filing] });
  }, [year, filing, income, st, lt, niit, state]);

  const [z, f] = LTCG_TOPS[year][filing];
  const m = usd.m0;
  return (
    <>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Num label={t.income} value={income} onChange={setIncome} prefix="$" hint={t.incomeHint} />
        <Num label={t.st} value={st} onChange={setSt} prefix="$" hint={t.stHint} />
        <Num label={t.lt} value={lt} onChange={setLt} prefix="$" hint={t.ltHint} />
        <Select label={t.filing} value={filing} onChange={(v) => setFiling(v as CgFiling)} options={[{ value: "single", label: t.single }, { value: "mfj", label: t.mfj }, { value: "mfs", label: t.mfs }, { value: "hoh", label: t.hoh }]} />
        <Field label={t.year}>
          <Segmented size="field" value={year} onChange={setYear} label={t.year} options={[{ value: "2026", label: "2026" }, { value: "2027", label: "2027" }]} />
        </Field>
      </Controls>
      <MoreOptions c={c}>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Num label={t.state} value={state} onChange={setState} suffix="%" hint={t.stateHint} />
          <div className="pt-6">
            <Check label={fmt(t.niit, { v: m(NIIT[filing]) })} v={niit} set={setNiit} />
          </div>
        </div>
      </MoreOptions>
      {r && (
        <>
          <Headline label={t.totalTax} value={m(r.total)} sub={r.gains > 0 ? fmt(t.effective, { p: nf((r.total / r.gains) * 100, 2), g: m(r.gains) }) : r.lossUsed > 0 ? fmt(t.lossSub, { v: m(r.lossUsed), s: m(r.lossSaving), cf: m(r.carry) }) : t.noGain} copy={plain(Math.round(r.total))} c={c} />
          <Stats>
            <Stat label={t.stTax} value={m(r.stTax)} hint={t.stTaxHint} />
            <Stat label={t.ltTax} value={m(r.ltTax)} hint={fmt(t.ltSplit, { a: m(r.in0), b: m(r.in15), c: m(r.in20) })} />
            {niit && <Stat label="NIIT" value={m(r.niitTax)} hint={t.niitHint} />}
            {r.stateTax > 0 && <Stat label={t.stateTax} value={m(r.stateTax)} />}
          </Stats>
          {r.carry > 0 && r.gains > 0 && <Note>{fmt(t.carry, { v: m(r.carry) })}</Note>}
        </>
      )}
      <SourceNote>{fmt(t.usSource, { y: year, z: m(z), f: m(f), checked: CHECKED, rp: year === "2026" ? "Rev. Proc. 2025-32" : "Rev. Proc. 2026-35" })}</SourceNote>
    </>
  );
}

function India({ t, c }: ToolProps) {
  const [asset, setAsset] = useState<IndiaAsset>("equity");
  const [buy, setBuy] = useState("500000");
  const [sell, setSell] = useState("800000");
  const [costs, setCosts] = useState("0");
  const [months, setMonths] = useState("18");
  const [slab, setSlab] = useState("30");
  const [used, setUsed] = useState("0");
  useUrlFields({ a: [asset, (v) => ["equity", "debtNew", "other"].includes(v) && setAsset(v as IndiaAsset)], buy: [buy, setBuy], sell: [sell, setSell], hm: [months, setMonths], slab: [slab, setSlab] });

  const r = useMemo(() => {
    const B = parseNum(buy),
      S = parseNum(sell),
      M = parseNum(months);
    if (!(B >= 0 && S >= 0 && M >= 0)) return null;
    const gain = S - B - (parseNum(costs) || 0);
    return { gain, ...indiaCapGains(asset, M, gain, pctOf(slab) || 0, parseNum(used) || 0) };
  }, [asset, buy, sell, costs, months, slab, used]);
  const m = inr.m0;

  return (
    <>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Select
          label={t.asset}
          value={asset}
          onChange={(v) => setAsset(v as IndiaAsset)}
          options={[
            { value: "equity", label: t.aEquity },
            { value: "debtNew", label: t.aDebt },
            { value: "other", label: t.aOther },
          ]}
          containerClassName="sm:col-span-2 lg:col-span-1"
        />
        <Num label={t.buy} value={buy} onChange={setBuy} prefix="₹" />
        <Num label={t.sell} value={sell} onChange={setSell} prefix="₹" />
        <Num label={t.held} value={months} onChange={setMonths} hint={asset === "equity" ? t.heldEquity : asset === "other" ? t.heldOther : t.heldDebt} />
        <Num label={t.slab} value={slab} onChange={setSlab} suffix="%" hint={t.slabHint} />
      </Controls>
      <MoreOptions c={c}>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Num label={t.costs} value={costs} onChange={setCosts} prefix="₹" hint={t.costsHint} />
          {asset === "equity" && <Num label={t.used} value={used} onChange={setUsed} prefix="₹" hint={t.usedHint} />}
        </div>
      </MoreOptions>
      {r && (
        <>
          <Headline
            label={t.totalTax}
            value={m(r.total)}
            sub={r.gain <= 0 ? t.noGainIn : fmt(t.inSub, { term: r.term === "long" ? t.long : t.short, rate: nf(r.rate * 100, 2), g: m(r.gain) })}
            copy={plain(Math.round(r.total))}
            c={c}
          />
          <Stats>
            <Stat label={t.gain} value={m(r.gain)} />
            {r.exempt > 0 && <Stat label={t.exempt} value={m(r.exempt)} hint={t.exemptHint} />}
            <Stat label={t.taxable} value={m(r.taxable)} />
            <Stat label={t.cess} value={m(r.cess)} hint={t.cessHint} />
          </Stats>
        </>
      )}
      <SourceNote>{fmt(t.inSource, { st: nf(INDIA_CG.stcgEquity * 100, 1), lt: nf(INDIA_CG.ltcg * 100, 1), ex: m(INDIA_CG.exemption), checked: CHECKED })}</SourceNote>
    </>
  );
}
