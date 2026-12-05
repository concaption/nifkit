"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { toCsv } from "./csv";
import { Check, CopyButton, DownloadButton, MoreOptions, Panel, PaneHeader, baseName, fmt, type ToolProps } from "./kit";
import { CsvInput, colLabel, useCsv } from "./_data-4/csv-input";

const SAMPLE =
  "Region,Product,Quarter,Sales,Units\nNorth,Laptop,Q1,12500,10\nNorth,Phone,Q1,8400,21\nSouth,Laptop,Q1,9800,8\nSouth,Phone,Q2,11200,28\nNorth,Laptop,Q2,14100,11\nEast,Tablet,Q1,5600,14\nEast,Laptop,Q2,7300,6\nSouth,Tablet,Q2,4300,11\nNorth,Tablet,Q2,3900,10\nEast,Phone,Q1,6100,15";

type Agg = "sum" | "count" | "countDistinct" | "avg" | "min" | "max" | "median";
const NONE = "-1";

/** Parse numbers like "1,234.50", "$12", "45%", "(300)". Returns NaN when it is not a number. */
function num(s: string | undefined) {
  if (s === undefined) return NaN;
  let v = s.trim();
  if (!v) return NaN;
  const neg = /^\(.*\)$/.test(v);
  v = v.replace(/[()\s$€£¥%]/g, "").replace(/,(?=\d{3}(\D|$))/g, "");
  if (/^-?\d+,\d+$/.test(v)) v = v.replace(",", ".");
  const n = Number(v);
  return v === "" ? NaN : neg ? -n : n;
}

function aggregate(vals: string[], agg: Agg) {
  if (agg === "count") return vals.length;
  if (agg === "countDistinct") return new Set(vals.map((v) => v.trim())).size;
  const ns = vals.map(num).filter((n) => !Number.isNaN(n));
  if (!ns.length) return null;
  if (agg === "sum") return ns.reduce((a, b) => a + b, 0);
  if (agg === "avg") return ns.reduce((a, b) => a + b, 0) / ns.length;
  if (agg === "min") return Math.min(...ns);
  if (agg === "max") return Math.max(...ns);
  const s = [...ns].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export default function CsvPivot({ t, c }: ToolProps) {
  const csv = useCsv(SAMPLE);
  const { state } = csv;
  const [rowF, setRowF] = useState("0");
  const [colF, setColF] = useState("2");
  const [valF, setValF] = useState("3");
  const [agg, setAgg] = useState<Agg>("sum");
  const [totals, setTotals] = useState(true);
  const [sort, setSort] = useState<"label" | "totalDesc" | "totalAsc">("label");
  const [decimals, setDecimals] = useState("2");
  const [blankZero, setBlankZero] = useState(false);
  const [thousands, setThousands] = useState(true);

  const width = state.cols.length;
  const fieldOpts = state.cols.map((h, i) => ({ value: String(i), label: colLabel(h, t) }));
  const valid = (f: string) => +f >= 0 && +f < width;

  const pivot = useMemo(() => {
    if (!state.body.length || !valid(rowF)) return null;
    const ri = +rowF;
    const ci = colF !== NONE && valid(colF) ? +colF : -1;
    const vi = valid(valF) ? +valF : ri;
    const cells = new Map<string, string[]>();
    const rowVals = new Map<string, string[]>();
    const colVals = new Map<string, string[]>();
    const all: string[] = [];
    const rowKeys = new Set<string>();
    const colKeys = new Set<string>();
    for (const r of state.body) {
      const rk = (r[ri] ?? "").trim();
      const ck = ci >= 0 ? (r[ci] ?? "").trim() : "";
      const v = r[vi] ?? "";
      rowKeys.add(rk);
      colKeys.add(ck);
      const key = rk + "\u0000" + ck;
      (cells.get(key) ?? cells.set(key, []).get(key)!).push(v);
      (rowVals.get(rk) ?? rowVals.set(rk, []).get(rk)!).push(v);
      (colVals.get(ck) ?? colVals.set(ck, []).get(ck)!).push(v);
      all.push(v);
    }
    const coll = new Intl.Collator(undefined, { numeric: true });
    const cols = [...colKeys].sort(coll.compare);
    const rowTotal = new Map([...rowVals].map(([k, v]) => [k, aggregate(v, agg)]));
    const rows = [...rowKeys];
    if (sort === "label") rows.sort(coll.compare);
    else rows.sort((a, b) => ((rowTotal.get(a) ?? -Infinity) - (rowTotal.get(b) ?? -Infinity)) * (sort === "totalDesc" ? -1 : 1));
    return {
      rows,
      cols,
      cell: (r: string, col: string) => {
        const v = cells.get(r + "\u0000" + col);
        return v ? aggregate(v, agg) : null;
      },
      rowTotal: (r: string) => rowTotal.get(r) ?? null,
      colTotal: (col: string) => aggregate(colVals.get(col) ?? [], agg),
      grand: aggregate(all, agg),
      hasCols: ci >= 0,
    };
  }, [state, rowF, colF, valF, agg, sort]); // eslint-disable-line react-hooks/exhaustive-deps

  const nf = useMemo(() => new Intl.NumberFormat(undefined, { maximumFractionDigits: +decimals, minimumFractionDigits: 0, useGrouping: thousands }), [decimals, thousands]);
  const show = (v: number | null) => (v === null ? (blankZero ? "" : "0") : agg === "count" || agg === "countDistinct" ? nf.format(v) : nf.format(v));
  const raw = (v: number | null) => (v === null ? (blankZero ? "" : "0") : String(+v.toFixed(+decimals)));

  const blank = t.blank;
  const label = (k: string) => (k === "" ? blank : k);
  const table = useMemo(() => {
    if (!pivot) return [] as string[][];
    const rf = colLabel(state.cols[+rowF] ?? "", t);
    const head = [rf, ...(pivot.hasCols ? pivot.cols.map(label) : [t[agg]]), ...(totals && pivot.hasCols ? [t.total] : [])];
    const body = pivot.rows.map((r) => [label(r), ...(pivot.hasCols ? pivot.cols.map((col) => raw(pivot.cell(r, col))) : [raw(pivot.rowTotal(r))]), ...(totals && pivot.hasCols ? [raw(pivot.rowTotal(r))] : [])]);
    const foot = totals ? [[t.total, ...(pivot.hasCols ? pivot.cols.map((col) => raw(pivot.colTotal(col))) : [raw(pivot.grand)]), ...(pivot.hasCols ? [raw(pivot.grand)] : [])]] : [];
    return [head, ...body, ...foot];
  }, [pivot, totals, decimals, blankZero, t, agg, rowF, state.cols]); // eslint-disable-line react-hooks/exhaustive-deps

  const csvOut = toCsv(table);
  const tsv = table.map((r) => r.join("\t")).join("\n");
  const name = `${state.fileName ? baseName(state.fileName) : "data"}-pivot.csv`;
  const aggs: Agg[] = ["sum", "count", "countDistinct", "avg", "min", "max", "median"];

  return (
    <div className="space-y-4">
      <CsvInput csv={csv} t={t} c={c} sample={SAMPLE} />
      <Panel className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Select label={t.rowsField} value={rowF} onChange={setRowF} options={fieldOpts} />
          <Select label={t.colsField} value={colF} onChange={setColF} options={[{ value: NONE, label: t.none }, ...fieldOpts]} />
          <Select label={t.valuesField} value={valF} onChange={setValF} options={fieldOpts} />
          <Select label={t.aggregate} value={agg} onChange={(v) => setAgg(v as Agg)} options={aggs.map((a) => ({ value: a, label: t[a] }))} />
        </div>
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <Check label={t.totals} v={totals} set={setTotals} />
          <div className="w-full sm:w-52">
            <Select
              label={t.sortRows}
              size="sm"
              value={sort}
              onChange={(v) => setSort(v as typeof sort)}
              options={[
                { value: "label", label: t.sortLabel },
                { value: "totalDesc", label: t.sortDesc },
                { value: "totalAsc", label: t.sortAsc },
              ]}
            />
          </div>
        </div>
        <MoreOptions c={c}>
          <div className="w-full sm:w-36">
            <Select label={t.decimals} size="sm" value={decimals} onChange={setDecimals} options={["0", "1", "2", "3", "4"].map((d) => ({ value: d, label: d }))} />
          </div>
          <Check label={t.thousands} v={thousands} set={setThousands} />
          <Check label={t.blankEmpty} v={blankZero} set={setBlankZero} />
        </MoreOptions>
        {(agg === "sum" || agg === "avg" || agg === "min" || agg === "max" || agg === "median") && <p className="text-xs text-text-tertiary">{t.numHint}</p>}
      </Panel>
      {pivot && table.length > 0 && (
        <div className="min-w-0">
          <PaneHeader label={fmt(t.result, { rows: pivot.rows.length, cols: pivot.hasCols ? pivot.cols.length : 1 })}>
            <CopyButton text={tsv} c={c} />
            <DownloadButton data={csvOut} filename={name} c={c} type="text/csv;charset=utf-8" />
          </PaneHeader>
          <div className="max-h-[560px] overflow-auto rounded-xl border border-border bg-surface-card">
            <table className="w-full border-collapse text-[13px]">
              <thead className="sticky top-0 z-10 bg-surface-section">
                <tr>
                  {table[0].map((h, i) => (
                    <th key={i} className={`whitespace-nowrap border-b border-border px-3 py-2 font-semibold text-text-primary ${i === 0 ? "text-start" : "text-end"}`} dir="auto">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.slice(1).map((r, i) => {
                  const isTotal = totals && i === table.length - 2;
                  return (
                    <tr key={i} className={isTotal ? "border-t-2 border-border bg-surface-section font-semibold" : "border-b border-border last:border-0"}>
                      {r.map((v, j) => (
                        <td key={j} className={`whitespace-nowrap px-3 py-1.5 ${j === 0 ? "text-start text-text-primary" : "text-end tabular-nums text-text-secondary"} ${totals && pivot.hasCols && j === r.length - 1 ? "font-semibold" : ""}`} dir={j === 0 ? "auto" : "ltr"}>
                          {j === 0 || v === "" ? v : show(+v)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-1 text-xs text-text-tertiary">{t.copyHint}</p>
        </div>
      )}
    </div>
  );
}
