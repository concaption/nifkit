"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Plus, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, nf, parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, Num, statFit } from "./_finance/ui";

type Buy = { id: number; price: string; qty: string };
const SCEN = [-75, -50, -25, -10, 0, 10, 25, 50, 100, 200, 500, 1000];

export default function CryptoProfitCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"qty" | "invest">("invest");
  const [buys, setBuys] = useState<Buy[]>([{ id: 1, price: "60000", qty: "1000" }]);
  const [sell, setSell] = useState("75000");
  const [feeType, setFeeType] = useState<"pct" | "flat">("pct");
  const [buyFee, setBuyFee] = useState("0.1");
  const [sellFee, setSellFee] = useState("0.1");
  const [tax, setTax] = useState("");
  const [symbol, setSymbol] = useState("BTC");

  const sym = symbol.trim().toUpperCase().slice(0, 10) || t.coins;
  const r = useMemo(() => {
    let coins = 0,
      spent = 0,
      fees = 0;
    const flat = feeType === "flat";
    const bf = parseNum(buyFee) || 0,
      sf = parseNum(sellFee) || 0;
    for (const b of buys) {
      const p = parseNum(b.price),
        q = parseNum(b.qty);
      if (!(p > 0) || !(q > 0)) continue;
      // "invest" = money put in (fee taken from it); "qty" = coins bought (fee paid on top).
      if (mode === "invest") {
        const fee = flat ? bf : (q * bf) / 100;
        coins += Math.max(0, q - fee) / p;
        spent += q;
        fees += fee;
      } else {
        const cost = q * p;
        const fee = flat ? bf : (cost * bf) / 100;
        coins += q;
        spent += cost + fee;
        fees += fee;
      }
    }
    const S = parseNum(sell);
    if (!(coins > 0) || !(S >= 0)) return null;
    const gross = coins * S;
    const sFee = flat ? Math.min(sf, gross) : (gross * sf) / 100;
    const proceeds = gross - sFee;
    const profit = proceeds - spent;
    const taxRate = (parseNum(tax) || 0) / 100;
    const taxDue = profit > 0 ? profit * taxRate : 0;
    const avg = (spent - fees) / coins;
    // Break-even sell price: proceeds after the sell fee equal the total spent.
    const breakEven = flat ? (spent + sf) / coins : spent / (coins * (1 - sf / 100));
    return { coins, spent, fees: fees + sFee, gross, proceeds, profit, roi: (profit / spent) * 100, taxDue, after: profit - taxDue, avg, breakEven, multiple: S / avg, S, flat, sf, taxRate };
  }, [buys, sell, feeType, buyFee, sellFee, tax, mode]);

  const setBuy = (id: number, k: "price" | "qty", v: string) => setBuys((bs) => bs.map((b) => (b.id === id ? { ...b, [k]: v } : b)));
  const pnl = (v: number) => (v >= 0 ? "text-semantic-success" : "text-semantic-error");
  const scen = r
    ? SCEN.map((p) => {
        const S = r.S * (1 + p / 100);
        const g = r.coins * S;
        const net = g - (r.flat ? Math.min(r.sf, g) : (g * r.sf) / 100);
        const pr = net - r.spent;
        return { p, S, pr, roi: (pr / r.spent) * 100 };
      })
    : [];

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.coin} className="w-[calc(50%-0.5rem)] sm:w-32">
          <input className="field" value={symbol} onChange={(e) => setSymbol(e.target.value)} dir="ltr" aria-label={t.coin} />
        </Field>
        <Field label={t.enterBy} className="w-full sm:w-auto">
          <Segmented value={mode} onChange={setMode} label={t.enterBy} options={[{ value: "invest", label: t.byInvest }, { value: "qty", label: t.byQty }]} />
        </Field>
        <Field label={t.feeType} className="w-full sm:w-auto">
          <Segmented value={feeType} onChange={setFeeType} label={t.feeType} options={[{ value: "pct", label: "%" }, { value: "flat", label: t.flat }]} />
        </Field>
      </Controls>
      <Panel className="space-y-3">
        <p className="text-sm font-medium text-text-primary">{buys.length > 1 ? t.buysTitle : t.buyTitle}</p>
        {buys.map((b, i) => (
          <div key={b.id} className="flex items-end gap-2">
            <Num label={i === 0 ? fmt(t.buyPrice, { s: sym }) : undefined} ariaLabel={fmt(t.buyPrice, { s: sym })} value={b.price} onChange={(v) => setBuy(b.id, "price", v)} className="flex-1" />
            <Num label={i === 0 ? (mode === "invest" ? t.invested : fmt(t.qty, { s: sym })) : undefined} ariaLabel={mode === "invest" ? t.invested : fmt(t.qty, { s: sym })} value={b.qty} onChange={(v) => setBuy(b.id, "qty", v)} className="flex-1" />
            <IconButton label={c.remove} variant="ghost" disabled={buys.length === 1} onClick={() => setBuys((bs) => bs.filter((x) => x.id !== b.id))}>
              <Trash2 size={16} />
            </IconButton>
          </div>
        ))}
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setBuys((bs) => [...bs, { id: Date.now(), price: "", qty: "" }])}>
          <Plus size={15} aria-hidden="true" />
          {t.addBuy}
        </Button>
      </Panel>
      <Controls className="grid grid-cols-2 items-start gap-4 lg:grid-cols-4">
        <Num label={fmt(t.sellPrice, { s: sym })} value={sell} onChange={setSell} className="col-span-2 sm:col-span-1" />
        <Num label={t.buyFee} value={buyFee} onChange={setBuyFee} suffix={feeType === "pct" ? "%" : undefined} />
        <Num label={t.sellFee} value={sellFee} onChange={setSellFee} suffix={feeType === "pct" ? "%" : undefined} />
        <Num label={t.tax} value={tax} onChange={setTax} suffix="%" hint={t.taxHint} />
      </Controls>
      {r ? (
        <>
          <Headline
            label={r.profit >= 0 ? t.profit : t.loss}
            value={<span className={pnl(r.profit)}>{`${r.profit >= 0 ? "+" : "−"}${money(Math.abs(r.profit))}`}</span>}
            sub={fmt(t.roiSub, { r: `${r.roi >= 0 ? "+" : ""}${nf(r.roi, 2)}`, m: nf(r.multiple, 2) })}
            copy={plain(r.profit)}
            c={c}
          />
          <Stats className={statFit}>
            <Stat label={t.totalSpent} value={money(r.spent)} hint={t.inclFees} />
            <Stat label={t.proceeds} value={money(r.proceeds)} hint={t.afterFee} />
            <Stat label={fmt(t.holding, { s: sym })} value={nf(r.coins, 8)} />
            <Stat label={t.avgPrice} value={money(r.avg)} hint={t.avgHint} />
            <Stat label={t.breakEven} value={money(r.breakEven)} hint={t.breakEvenHint} />
            <Stat label={t.fees} value={money(r.fees)} />
            {r.taxRate > 0 && <Stat label={t.afterTax} value={money(r.after)} hint={fmt(t.taxDue, { v: money(r.taxDue) })} />}
          </Stats>
          <DataTable
            c={c}
            title={t.scenarios}
            head={[t.change, fmt(t.sellPrice, { s: sym }), t.profitCol, "ROI"]}
            rows={scen.map((s) => [
              <span key="p" dir="ltr" className={cn(s.p === 0 && "font-medium")}>{`${s.p > 0 ? "+" : ""}${s.p}%`}</span>,
              money(s.S),
              <span key="pr" className={pnl(s.pr)}>{`${s.pr >= 0 ? "+" : "−"}${money(Math.abs(s.pr))}`}</span>,
              <span key="r" className={pnl(s.roi)}>{`${nf(s.roi, 1)}%`}</span>,
            ])}
            csv={toCsv([[t.change, t.sellPrice.replace("{s}", sym), t.profitCol, "ROI %"], ...scen.map((s) => [s.p, s.S.toFixed(2), s.pr.toFixed(2), s.roi.toFixed(2)])])}
            filename="crypto-scenarios.csv"
          />
          <p className="text-sm text-text-tertiary">{t.note}</p>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
