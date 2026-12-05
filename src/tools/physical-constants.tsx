"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { type ToolProps } from "./kit";
import { CONSTANTS, plain, pretty, relUnc, type ConstCat } from "./_eng-reference/constants";
import { CopyIcon, DataTable, tableStrings, type Col, type Row } from "./_eng-reference/DataTable";

const CATS: ConstCat[] = ["universal", "em", "atomic", "chem", "adopted"];

export default function PhysicalConstants({ t, c }: ToolProps) {
  const [cat, setCat] = useState("all");

  const rows: Row[] = useMemo(
    () =>
      CONSTANTS.filter((k) => cat === "all" || k.cat === cat).map((k) => {
        const r = relUnc(k);
        return {
          id: k.id,
          name: t[`k_${k.id}`],
          sym: k.sym,
          value: plain(k),
          pretty: pretty(k),
          unit: k.unit,
          rel: r,
          status: r ? r.toExponential(1) : k.truncated ? t.exactTruncated : t.exact,
          cat: t[`cat_${k.cat}`],
        };
      }),
    [cat, t],
  );

  const cols: Col[] = [
    { key: "name", label: t.quantity, className: "whitespace-normal min-w-48" },
    { key: "sym", label: t.symbol, ltr: true, className: "font-serif italic" },
    {
      key: "value",
      label: t.value,
      ltr: true,
      text: (r) => String(r.value),
      render: (r) => (
        <span className="inline-flex items-center gap-1">
          <span className="font-mono text-text-primary">{r.pretty}</span>
          <CopyIcon text={String(r.value)} label={t.copyValue} />
        </span>
      ),
    },
    { key: "unit", label: t.unit, ltr: true },
    { key: "rel", label: t.relUnc, num: true, text: (r) => String(r.status), render: (r) => (r.rel ? String(r.status) : <span className="text-semantic-success">{r.status}</span>) },
    { key: "cat", label: t.category },
  ];

  return (
    <div className="space-y-4">
      <DataTable
        cols={cols}
        rows={rows}
        c={c}
        s={tableStrings(t)}
        filename="codata-2018-constants"
        caption={t.caption}
        toolbar={
          <Select
            size="sm"
            aria-label={t.category}
            value={cat}
            onChange={setCat}
            options={[{ value: "all", label: t.allCategories }, ...CATS.map((k) => ({ value: k, label: t[`cat_${k}`] }))]}
            containerClassName="w-full sm:w-56"
          />
        }
      />
      <p className="text-xs text-text-tertiary">{t.sources}</p>
    </div>
  );
}
