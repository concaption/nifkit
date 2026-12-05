"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, DownloadButton, Stat, Stats, type ToolProps } from "./kit";
import { nf, parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, SplitBar, statFit } from "./_finance/ui";
import { CurrencySelect, Note, RowsEditor, currencySymbol, newRow, useCurrency, type Row } from "./_finance-2/money";

const ASSET = ["cash", "invest", "retire", "property", "vehicle", "otherA"] as const;
const DEBT = ["mortgage", "car", "student", "card", "personal", "otherL"] as const;
const LIQUID = new Set(["cash", "invest"]);

export default function NetWorthCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [assets, setAssets] = useState<Row[]>(() => [
    newRow(t.exChecking, "6000", "cash"),
    newRow(t.exBrokerage, "25000", "invest"),
    newRow(t.ex401k, "60000", "retire"),
    newRow(t.exHome, "350000", "property"),
    newRow(t.exCar, "15000", "vehicle"),
  ]);
  const [debts, setDebts] = useState<Row[]>(() => [newRow(t.exMortgage, "260000", "mortgage"), newRow(t.exCarLoan, "9000", "car"), newRow(t.exCard, "2500", "card")]);

  const r = useMemo(() => {
    const sum = (rs: Row[]) => rs.reduce((s, x) => s + (parseNum(x.amount) || 0), 0);
    const A = sum(assets),
      L = sum(debts);
    const by = (rs: Row[], keys: readonly string[]) => keys.map((k) => ({ k, v: sum(rs.filter((x) => x.group === k)) })).filter((x) => x.v !== 0);
    const liquid = sum(assets.filter((x) => LIQUID.has(x.group ?? ""))) - sum(debts.filter((x) => x.group === "card" || x.group === "personal"));
    return { A, L, net: A - L, ratio: A > 0 ? L / A : NaN, aBy: by(assets, ASSET), lBy: by(debts, DEBT), liquid };
  }, [assets, debts]);

  const sym = currencySymbol(cur.code);
  const typeSelect = (keys: readonly string[]) => (row: Row, update: (p: Partial<Row>) => void) => (
    <Select size="sm" aria-label={t.type} options={keys.map((k) => ({ value: k, label: t[k] }))} value={row.group ?? keys[0]} onChange={(v) => update({ group: v })} />
  );
  const csv = toCsv([
    [t.kind, t.type, t.item, t.amount],
    ...assets.map((x) => [t.assets, t[x.group ?? "otherA"], x.name, parseNum(x.amount) || 0]),
    ...debts.map((x) => [t.liabilities, t[x.group ?? "otherL"], x.name, parseNum(x.amount) || 0]),
    [t.net, "", "", r.net.toFixed(2)],
  ]);

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full max-w-xs">
          <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        </div>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <RowsEditor title={t.assets} rows={assets} setRows={setAssets} nameLabel={t.item} amountLabel={t.amount} addLabel={t.addAsset} removeLabel={c.remove} prefix={sym} extra={typeSelect(ASSET)} />
        <RowsEditor title={t.liabilities} rows={debts} setRows={setDebts} nameLabel={t.item} amountLabel={t.amount} addLabel={t.addDebt} removeLabel={c.remove} prefix={sym} extra={typeSelect(DEBT)} />
      </div>
      <Headline label={t.net} value={cur.m(r.net)} sub={r.net < 0 ? t.negative : undefined} copy={plain(r.net)} c={c} />
      <Stats className={statFit}>
        <Stat label={t.totalAssets} value={cur.m(r.A)} />
        <Stat label={t.totalDebts} value={cur.m(r.L)} />
        <Stat label={t.ratio} value={Number.isFinite(r.ratio) ? `${nf(r.ratio * 100, 1)}%` : "-"} hint={t.ratioHint} />
        <Stat label={t.liquid} value={cur.m(r.liquid)} hint={t.liquidHint} />
      </Stats>
      {r.A > 0 && r.L > 0 && <SplitBar a={Math.max(0, r.net)} b={r.L} aLabel={t.equityShare} bLabel={t.debtShare} />}
      <div className="grid gap-4 lg:grid-cols-2">
        <DataTable c={c} title={t.assetsBy} head={[t.type, t.amount, "%"]} rows={r.aBy.map((x) => [t[x.k], cur.m(x.v), `${nf((x.v / r.A) * 100, 1)}%`])} />
        <DataTable c={c} title={t.debtsBy} head={[t.type, t.amount, "%"]} rows={r.lBy.map((x) => [t[x.k], cur.m(x.v), `${nf((x.v / r.L) * 100, 1)}%`])} />
      </div>
      <div className="flex justify-end">
        <DownloadButton data={csv} filename="net-worth.csv" type="text/csv;charset=utf-8" c={c} label="CSV" />
      </div>
      <Note>{t.note}</Note>
    </div>
  );
}
