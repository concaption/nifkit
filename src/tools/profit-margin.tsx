"use client";
import { useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { money, nf, parseNum, plain, toCsv } from "./_business/num";
import { DataTable, Headline, Num, statFit } from "./_business/ui";

type Mode = "both" | "price" | "cost";

export default function ProfitMargin({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("both");
  const [cost, setCost] = useState("40");
  const [price, setPrice] = useState("100");
  const [margin, setMargin] = useState("35");
  const [qty, setQty] = useState("1");

  let C = parseNum(cost),
    P = parseNum(price);
  const Mg = parseNum(margin) / 100;
  if (mode === "price") P = Mg < 1 ? C / (1 - Mg) : NaN;
  if (mode === "cost") C = P * (1 - Mg);
  const Q = parseNum(qty) || 1;
  const valid = Number.isFinite(C) && Number.isFinite(P) && P !== 0;
  const profit = P - C;
  const mPct = (profit / P) * 100;
  const mkPct = C !== 0 ? (profit / C) * 100 : NaN;

  const head = mode === "price" ? [t.sellingPrice, P] : mode === "cost" ? [t.maxCost, C] : [t.grossMargin, mPct];
  const table = Number.isFinite(C) && C > 0 ? [10, 20, 25, 30, 40, 50, 60, 70, 80].map((m) => [m, C / (1 - m / 100)]) : [];

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t.solveFor} className="col-span-full">
          <Segmented
            value={mode}
            onChange={setMode}
            label={t.solveFor}
            options={[
              { value: "both", label: t.modeMargin },
              { value: "price", label: t.modePrice },
              { value: "cost", label: t.modeCost },
            ]}
          />
        </Field>
        {mode !== "cost" && <Num label={t.cost} value={cost} onChange={setCost} />}
        {mode !== "price" && <Num label={t.price} value={price} onChange={setPrice} />}
        {mode !== "both" && <Num label={t.targetMargin} value={margin} onChange={setMargin} suffix="%" />}
        <Num label={t.quantity} value={qty} onChange={setQty} hint={t.quantityHint} />
      </Controls>
      {valid ? (
        <>
          <Headline label={head[0] as string} value={mode === "both" ? `${nf(head[1] as number, 2)}%` : money(head[1] as number)} copy={plain(head[1] as number)} c={c} />
          <Stats className={statFit}>
            {mode !== "cost" && <Stat label={t.cost} value={money(C)} />}
            {mode !== "price" && <Stat label={t.price} value={money(P)} />}
            <Stat label={t.profit} value={money(profit)} />
            {mode !== "both" && <Stat label={t.grossMargin} value={`${nf(mPct, 2)}%`} />}
            <Stat label={t.markup} value={Number.isFinite(mkPct) ? `${nf(mkPct, 2)}%` : "-"} />
            {Q !== 1 && <Stat label={t.totalRevenue} value={money(P * Q)} />}
            {Q !== 1 && <Stat label={t.totalProfit} value={money(profit * Q)} />}
          </Stats>
          {profit < 0 && <p className="text-sm text-semantic-error">{t.loss}</p>}
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
      {table.length > 0 && (
        <DataTable
          c={c}
          title={t.priceTable}
          head={[t.grossMargin, t.sellingPrice, t.profit, t.markup]}
          rows={table.map(([m, p]) => [`${m}%`, money(p), money(p - C), `${nf(((p - C) / C) * 100, 1)}%`])}
          csv={toCsv([[t.grossMargin, t.sellingPrice, t.profit, t.markup], ...table.map(([m, p]) => [m, p.toFixed(2), (p - C).toFixed(2), (((p - C) / C) * 100).toFixed(2)])])}
          filename="margin-prices.csv"
        />
      )}
    </div>
  );
}
