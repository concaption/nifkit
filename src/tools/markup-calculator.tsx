"use client";
import { useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { money, nf, parseNum, plain, toCsv } from "./_business/num";
import { Chips, DataTable, Headline, Num, statFit } from "./_business/ui";

type Mode = "price" | "markup" | "cost";

export default function MarkupCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("price");
  const [cost, setCost] = useState("25");
  const [markup, setMarkup] = useState("60");
  const [price, setPrice] = useState("40");
  const [tax, setTax] = useState("");

  let C = parseNum(cost),
    M = parseNum(markup) / 100,
    P = parseNum(price);
  if (mode === "price") P = C * (1 + M);
  if (mode === "markup") M = C !== 0 ? (P - C) / C : NaN;
  if (mode === "cost") C = M > -1 ? P / (1 + M) : NaN;
  const T = parseNum(tax) / 100;
  const ok = [C, M, P].every(Number.isFinite);
  const profit = P - C;
  const margin = P !== 0 ? (profit / P) * 100 : NaN;
  const main = mode === "price" ? money(P) : mode === "markup" ? `${nf(M * 100, 2)}%` : money(C);
  const mainRaw = mode === "price" ? P : mode === "markup" ? M * 100 : C;
  const rows = Number.isFinite(C) && C > 0 ? [10, 20, 25, 30, 40, 50, 75, 100, 150, 200].map((m) => [m, C * (1 + m / 100)]) : [];

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t.solveFor} className="col-span-full">
          <Segmented
            value={mode}
            onChange={setMode}
            label={t.solveFor}
            options={[
              { value: "price", label: t.price },
              { value: "markup", label: t.markup },
              { value: "cost", label: t.cost },
            ]}
          />
        </Field>
        {mode !== "cost" && <Num label={t.cost} value={cost} onChange={setCost} />}
        {mode !== "markup" && (
          <div className="space-y-2">
            <Num label={t.markup} value={markup} onChange={setMarkup} suffix="%" />
            <Chips items={[25, 50, 100].map((x) => ({ label: `${x}%`, value: String(x) }))} onPick={setMarkup} />
          </div>
        )}
        {mode !== "price" && <Num label={t.price} value={price} onChange={setPrice} />}
        <Num label={t.salesTax} value={tax} onChange={setTax} suffix="%" hint={t.salesTaxHint} />
      </Controls>
      {ok ? (
        <>
          <Headline label={mode === "price" ? t.price : mode === "markup" ? t.markup : t.cost} value={main} copy={plain(mainRaw)} c={c} />
          <Stats className={statFit}>
            {mode !== "cost" && <Stat label={t.cost} value={money(C)} />}
            {mode !== "price" && <Stat label={t.price} value={money(P)} />}
            <Stat label={t.profit} value={money(profit)} />
            {mode !== "markup" && <Stat label={t.markup} value={`${nf(M * 100, 2)}%`} />}
            <Stat label={t.margin} value={Number.isFinite(margin) ? `${nf(margin, 2)}%` : "-"} />
            {T > 0 && <Stat label={t.priceWithTax} value={money(P * (1 + T))} />}
          </Stats>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
      {rows.length > 0 && (
        <DataTable
          c={c}
          title={t.table}
          head={[t.markup, t.price, t.profit, t.margin]}
          rows={rows.map(([m, p]) => [`${m}%`, money(p), money(p - C), `${nf(((p - C) / p) * 100, 1)}%`])}
          csv={toCsv([[t.markup, t.price, t.profit, t.margin], ...rows.map(([m, p]) => [m, p.toFixed(2), (p - C).toFixed(2), (((p - C) / p) * 100).toFixed(2)])])}
          filename="markup-prices.csv"
        />
      )}
    </div>
  );
}
