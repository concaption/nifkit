"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Plus, Trash2 } from "@/components/icons";
import { Controls, Field, Panel, Segmented, Stat, Stats, MoreOptions, fmt, type ToolProps } from "./kit";
import { CurrencySelect, currencySymbol, useCurrency } from "./_finance-2/money";
import { DataTable, Headline, Note, Num, nf, parseNum, pctOf, plain, useUrlFields } from "./_tk-finance/ui";

type Model = "seat" | "tiered" | "usage";
type Tier = { id: number; upTo: string; price: string; flat: string };
let tid = 1;
const T = (upTo: string, price: string, flat = ""): Tier => ({ id: tid++, upTo, price, flat });

/** Tiered pricing. Graduated: each unit priced in the tier it falls in. Volume: all units at the tier the total lands in. */
function tiered(units: number, tiers: Tier[], graduated: boolean) {
  const ts = tiers.map((x) => ({ upTo: x.upTo.trim() === "" ? Infinity : parseNum(x.upTo), price: parseNum(x.price) || 0, flat: parseNum(x.flat) || 0 }));
  const parts: { from: number; to: number; units: number; price: number; flat: number; amount: number }[] = [];
  if (graduated) {
    let prev = 0;
    for (const x of ts) {
      if (units <= prev) break;
      const n = Math.min(units, x.upTo) - prev;
      parts.push({ from: prev + 1, to: Math.min(units, x.upTo), units: n, price: x.price, flat: x.flat, amount: n * x.price + x.flat });
      prev = x.upTo;
    }
  } else {
    const x = ts.find((y) => units <= y.upTo) ?? ts[ts.length - 1];
    if (x) parts.push({ from: 1, to: units, units, price: x.price, flat: x.flat, amount: units * x.price + x.flat });
  }
  return { parts, total: parts.reduce((a, p) => a + p.amount, 0) };
}

export default function SaasPricingCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [model, setModel] = useState<Model>("seat");
  const [disc, setDisc] = useState("20");
  // Seat
  const [seatPrice, setSeatPrice] = useState("12");
  const [seats, setSeats] = useState("25");
  const [minSeats, setMinSeats] = useState("3");
  const [base, setBase] = useState("0");
  // Tiered
  const [units, setUnits] = useState("1800");
  const [grad, setGrad] = useState<"grad" | "vol">("grad");
  const [tiers, setTiers] = useState<Tier[]>(() => [T("500", "0.10"), T("2000", "0.08"), T("10000", "0.05"), T("", "0.03")]);
  // Usage
  const [ubase, setUbase] = useState("29");
  const [incl, setIncl] = useState("10000");
  const [unitPrice, setUnitPrice] = useState("2");
  const [per, setPer] = useState("1000");
  const [usage, setUsage] = useState("46000");
  useUrlFields({ model: [model, (v) => ["seat", "tiered", "usage"].includes(v) && setModel(v as Model)], d: [disc, setDisc], sp: [seatPrice, setSeatPrice], s: [seats, setSeats], u: [units, setUnits], ub: [ubase, setUbase], inc: [incl, setIncl], up: [unitPrice, setUnitPrice], use: [usage, setUsage] });

  const r = useMemo(() => {
    const D = pctOf(disc) || 0;
    let monthly = NaN,
      per1 = NaN,
      count = 0,
      breakdown: { label: string; amount: number }[] = [],
      tierParts: ReturnType<typeof tiered>["parts"] = [];
    if (model === "seat") {
      const n = Math.max(parseNum(seats) || 0, parseNum(minSeats) || 0);
      const P = parseNum(seatPrice),
        B = parseNum(base) || 0;
      if (!(P >= 0 && n > 0)) return null;
      monthly = B + P * n;
      count = n;
      per1 = monthly / n;
      breakdown = [{ label: fmt(t.seatLine, { n: nf(n, 0), p: cur.m(P) }), amount: P * n }, ...(B ? [{ label: t.base, amount: B }] : [])];
    } else if (model === "tiered") {
      const U = parseNum(units);
      if (!(U > 0) || !tiers.length) return null;
      const res = tiered(U, tiers, grad === "grad");
      monthly = res.total;
      count = U;
      per1 = monthly / U;
      tierParts = res.parts;
    } else {
      const B = parseNum(ubase) || 0,
        inc = parseNum(incl) || 0,
        P = parseNum(unitPrice) || 0,
        perN = parseNum(per) || 1,
        U = parseNum(usage);
      if (!(U >= 0)) return null;
      const over = Math.max(0, U - inc);
      const overCost = (over / perN) * P;
      monthly = B + overCost;
      count = U;
      per1 = U > 0 ? monthly / U : NaN;
      breakdown = [
        { label: fmt(t.baseIncl, { n: nf(inc, 0) }), amount: B },
        { label: fmt(t.overLine, { n: nf(over, 0), p: cur.m(P), per: nf(perN, 0) }), amount: overCost },
      ];
    }
    const list = monthly * 12;
    const annual = list * (1 - D);
    return { monthly, list, annual, save: list - annual, perMonthAnnual: annual / 12, per1, count, breakdown, tierParts, D };
  }, [model, disc, seatPrice, seats, minSeats, base, units, grad, tiers, ubase, incl, unitPrice, per, usage, cur, t]);

  const sym = currencySymbol(cur.code);
  const upT = (id: number, p: Partial<Tier>) => setTiers((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));

  return (
    <div className="space-y-4">
      <Field label={t.model}>
        <Segmented value={model} onChange={setModel} label={t.model} options={[{ value: "seat", label: t.mSeat }, { value: "tiered", label: t.mTiered }, { value: "usage", label: t.mUsage }]} />
      </Field>
      {model === "seat" && (
        <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Num label={t.seatPrice} value={seatPrice} onChange={setSeatPrice} prefix={sym} hint={t.perMonth} />
          <Num label={t.seats} value={seats} onChange={setSeats} />
          <Num label={t.minSeats} value={minSeats} onChange={setMinSeats} hint={t.minSeatsHint} />
          <Num label={t.base} value={base} onChange={setBase} prefix={sym} hint={t.baseHint} />
        </Controls>
      )}
      {model === "tiered" && (
        <Panel className="space-y-3">
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Num label={t.units} value={units} onChange={setUnits} hint={t.unitsHint} />
            <Field label={t.tierMode} hint={grad === "grad" ? t.gradHint : t.volHint}>
              <Segmented size="field" value={grad} onChange={setGrad} label={t.tierMode} options={[{ value: "grad", label: t.graduated }, { value: "vol", label: t.volume }]} />
            </Field>
          </div>
          {tiers.map((x, i) => (
            <div key={x.id} className="flex flex-wrap items-end gap-2 sm:flex-nowrap">
              <span className="w-14 shrink-0 pb-2.5 text-xs text-text-tertiary">{fmt(t.tierN, { n: i + 1 })}</span>
              <Num className="min-w-0 flex-1 basis-28" label={i === 0 ? t.upTo : undefined} ariaLabel={`${t.upTo} ${i + 1}`} placeholder={t.andAbove} value={x.upTo} onChange={(v) => upT(x.id, { upTo: v })} />
              <Num className="min-w-0 flex-1 basis-28" label={i === 0 ? t.unitPrice : undefined} ariaLabel={`${t.unitPrice} ${i + 1}`} prefix={sym} value={x.price} onChange={(v) => upT(x.id, { price: v })} />
              <Num className="min-w-0 flex-1 basis-28" label={i === 0 ? t.flatFee : undefined} ariaLabel={`${t.flatFee} ${i + 1}`} prefix={sym} value={x.flat} onChange={(v) => upT(x.id, { flat: v })} />
              <IconButton label={fmt(t.removeTier, { n: i + 1 })} variant="danger" onClick={() => setTiers((xs) => xs.filter((y) => y.id !== x.id))}>
                <Trash2 size={16} aria-hidden="true" />
              </IconButton>
            </div>
          ))}
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setTiers((xs) => [...xs, T("", "")])}>
            <Plus size={15} aria-hidden="true" />
            {t.addTier}
          </Button>
          <p className="text-xs text-text-tertiary">{t.tierHint}</p>
        </Panel>
      )}
      {model === "usage" && (
        <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Num label={t.ubase} value={ubase} onChange={setUbase} prefix={sym} hint={t.perMonth} />
          <Num label={t.incl} value={incl} onChange={setIncl} />
          <Num label={t.overPrice} value={unitPrice} onChange={setUnitPrice} prefix={sym} />
          <Num label={t.per} value={per} onChange={setPer} hint={t.perHint} />
          <Num label={t.usage} value={usage} onChange={setUsage} hint={t.usageHint} />
        </Controls>
      )}
      <MoreOptions c={c} defaultOpen>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Num label={t.disc} value={disc} onChange={setDisc} suffix="%" hint={t.discHint} />
          <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        </div>
      </MoreOptions>
      {r ? (
        <>
          <Headline label={t.monthly} value={cur.m(r.monthly)} sub={fmt(t.annualSub, { a: cur.m(r.annual), m: cur.m(r.perMonthAnnual), d: nf(r.D * 100, 1) })} copy={plain(r.monthly)} c={c} />
          <Stats>
            <Stat label={t.annualList} value={cur.m(r.list)} hint={t.annualListHint} />
            <Stat label={t.annualPrice} value={cur.m(r.annual)} hint={fmt(t.saves, { v: cur.m(r.save) })} />
            <Stat label={model === "seat" ? t.perSeat : t.perUnit} value={Number.isFinite(r.per1) ? (r.per1 < 0.1 ? `${sym}${nf(r.per1, 5)}` : cur.m(r.per1)) : "-"} hint={t.effectiveHint} />
            {r.D > 0 && <Stat label={t.monthsFree} value={nf(r.D * 12, 1)} hint={t.monthsFreeHint} />}
          </Stats>
          {model === "tiered" ? (
            <DataTable c={c} title={t.breakdown} head={[t.unitsCol, t.unitPrice, t.amount]} rows={r.tierParts.map((p) => [`${nf(p.from, 0)} - ${nf(p.to, 0)}`, cur.m(p.price) + (p.flat ? ` + ${cur.m(p.flat)}` : ""), cur.m(p.amount)])} />
          ) : (
            <DataTable c={c} title={t.breakdown} head={[t.item, t.amount]} rows={r.breakdown.map((b) => [b.label, cur.m(b.amount)])} />
          )}
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
