"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Plus, Trash2 } from "@/components/icons";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, Num, statFit } from "./_finance/ui";
import { sharesForTarget } from "./_finance-2/calc";
import { CurrencySelect, Note, currencySymbol, useCurrency } from "./_finance-2/money";

type Buy = { id: number; shares: string; price: string; fee: string };
let nextId = 1;
const buy = (shares = "", price = "", fee = ""): Buy => ({ id: nextId++, shares, price, fee });

export default function StockAverageCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [buys, setBuys] = useState<Buy[]>(() => [buy("50", "120", "1"), buy("30", "95", "1"), buy("20", "80", "1")]);
  const [now, setNow] = useState("90");
  const [target, setTarget] = useState("95");
  const [newPrice, setNewPrice] = useState("80");
  const upd = (id: number, p: Partial<Buy>) => setBuys(buys.map((b) => (b.id === id ? { ...b, ...p } : b)));

  const r = useMemo(() => {
    const valid = buys.map((b) => ({ s: parseNum(b.shares), p: parseNum(b.price), f: parseNum(b.fee) || 0 })).filter((b) => b.s > 0 && b.p >= 0);
    const shares = valid.reduce((a, b) => a + b.s, 0);
    if (!(shares > 0)) return null;
    const cost = valid.reduce((a, b) => a + b.s * b.p + b.f, 0);
    const avg = cost / shares;
    const P = parseNum(now);
    const value = P > 0 ? P * shares : NaN;
    const T = parseNum(target),
      NP = parseNum(newPrice);
    const need = T > 0 && NP > 0 ? sharesForTarget(shares, avg, NP, T) : NaN;
    return { valid, shares, cost, avg, P, value, pl: value - cost, plPct: (value / cost - 1) * 100, need, T, NP };
  }, [buys, now, target, newPrice]);

  const sym = currencySymbol(cur.code);

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        <Num label={t.now} value={now} onChange={setNow} prefix={sym} hint={t.nowHint} />
      </Controls>
      <div className="panel space-y-3">
        <div className="text-sm font-medium text-text-primary">{t.buys}</div>
        {buys.map((b, i) => (
          <div key={b.id} className="flex flex-wrap items-end gap-2 sm:flex-nowrap">
            <span className="w-6 shrink-0 pb-2.5 text-sm text-text-tertiary tabular-nums">{i + 1}</span>
            <Num className="min-w-0 flex-1 basis-24" label={i === 0 ? t.shares : undefined} ariaLabel={`${t.shares} ${i + 1}`} value={b.shares} onChange={(v) => upd(b.id, { shares: v })} />
            <Num className="min-w-0 flex-1 basis-24" label={i === 0 ? t.price : undefined} ariaLabel={`${t.price} ${i + 1}`} prefix={sym} value={b.price} onChange={(v) => upd(b.id, { price: v })} />
            <Num className="min-w-0 flex-1 basis-20" label={i === 0 ? t.fee : undefined} ariaLabel={`${t.fee} ${i + 1}`} prefix={sym} value={b.fee} onChange={(v) => upd(b.id, { fee: v })} />
            <IconButton label={`${c.remove} ${i + 1}`} variant="danger" onClick={() => setBuys(buys.filter((x) => x.id !== b.id))}>
              <Trash2 size={16} aria-hidden="true" />
            </IconButton>
          </div>
        ))}
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setBuys([...buys, buy()])}>
          <Plus size={15} aria-hidden="true" />
          {t.addBuy}
        </Button>
      </div>
      {r ? (
        <>
          <Headline label={t.avg} value={cur.m(r.avg)} sub={fmt(t.avgSub, { s: nf(r.shares, 6), v: cur.m(r.cost) })} copy={plain(r.avg)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.shares} value={nf(r.shares, 6)} />
            <Stat label={t.invested} value={cur.m(r.cost)} hint={t.investedHint} />
            <Stat label={t.value} value={cur.m(r.value)} />
            <Stat label={t.pl} value={Number.isFinite(r.pl) ? `${r.pl >= 0 ? "+" : ""}${cur.m(r.pl)}` : "-"} hint={Number.isFinite(r.plPct) ? `${r.plPct >= 0 ? "+" : ""}${nf(r.plPct, 2)}%` : undefined} />
          </Stats>
          <div className="panel space-y-4">
            <div className="text-sm font-medium text-text-primary">{t.targetTitle}</div>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Num label={t.target} value={target} onChange={setTarget} prefix={sym} />
              <Num label={t.newPrice} value={newPrice} onChange={setNewPrice} prefix={sym} />
            </div>
            <p className="text-sm text-text-primary" aria-live="polite">
              {Number.isFinite(r.need)
                ? fmt(t.needOut, { n: nf(Math.ceil(r.need * 1000) / 1000, 3), p: cur.m(r.NP), c: cur.m(r.need * r.NP), t: cur.m(r.T) })
                : t.needImpossible}
            </p>
          </div>
          <DataTable
            c={c}
            title={t.table}
            head={[t.buyCol, t.shares, t.price, t.fee, t.costCol, t.runAvg]}
            rows={(() => {
              let s = 0,
                k = 0;
              return r.valid.map((b, i) => {
                s += b.s;
                k += b.s * b.p + b.f;
                return [i + 1, nf(b.s, 6), cur.m(b.p), cur.m(b.f), cur.m(b.s * b.p + b.f), cur.m(k / s)];
              });
            })()}
            csv={toCsv([[t.buyCol, t.shares, t.price, t.fee], ...r.valid.map((b, i) => [i + 1, b.s, b.p, b.f])])}
            filename="stock-average.csv"
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
    </div>
  );
}
