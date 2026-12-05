"use client";
// Controls and column editor shared by csv-to-sql and json-to-sql.
// Reads t keys: tableName, dialect, batch, createTable, dropTable, quoteIdents, emptyNull,
// transaction, columns, colName, colType, cleanNames, ty_<kind>.
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check } from "../kit";
import { DIALECTS, sqlName, type Column, type Dialect, type Kind, type SqlOpts } from "./sql";

type T = Record<string, string>;
const KINDS: Kind[] = ["text", "integer", "bigint", "number", "boolean", "date", "datetime", "json"];

export function useSqlOpts(table = "my_table") {
  const [o, setO] = useState<SqlOpts>({ table, dialect: "postgres", create: true, drop: false, batch: 100, quoteAlways: false, emptyNull: true, transaction: false });
  const [clean, setClean] = useState(true);
  const [over, setOver] = useState<Record<number, { name?: string; kind?: Kind }>>({});
  const set = (p: Partial<SqlOpts>) => setO((x) => ({ ...x, ...p }));
  /** Apply clean-name option and user overrides to inferred columns. */
  const apply = (cols: Column[]): Column[] => {
    const seen = new Map<string, number>();
    return cols.map((c, i) => {
      let name = over[i]?.name ?? (clean ? sqlName(c.name) : c.name);
      const k = seen.get(name) ?? 0;
      seen.set(name, k + 1);
      if (k) name = `${name}_${k + 1}`;
      return { ...c, name, kind: over[i]?.kind ?? c.kind };
    });
  };
  return { o, set, clean, setClean, over, setOver, apply };
}

export type SqlState = ReturnType<typeof useSqlOpts>;

export function SqlControls({ s, t }: { s: SqlState; t: T }) {
  const { o, set } = s;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-48">
          <Input label={t.tableName} value={o.table} onChange={(e) => set({ table: e.target.value })} dir="ltr" spellCheck={false} />
        </div>
        <Select label={t.dialect} size="sm" containerClassName="w-48" value={o.dialect} onChange={(v) => set({ dialect: v as Dialect })} options={DIALECTS} />
        <div className="w-40">
          <NumberField label={t.batch} value={o.batch} onChange={(v) => set({ batch: v ?? 1 })} min={1} max={10000} step={1} />
        </div>
      </div>
      <div className="flex flex-wrap gap-x-5">
        <Check label={t.createTable} v={o.create} set={(v) => set({ create: v })} />
        <Check label={t.dropTable} v={o.drop} set={(v) => set({ drop: v })} />
        <Check label={t.transaction} v={o.transaction} set={(v) => set({ transaction: v })} />
        <Check label={t.emptyNull} v={o.emptyNull} set={(v) => set({ emptyNull: v })} />
        <Check label={t.quoteIdents} v={o.quoteAlways} set={(v) => set({ quoteAlways: v })} />
        <Check label={t.cleanNames} v={s.clean} set={s.setClean} />
      </div>
    </div>
  );
}

/** Editable list of columns: name and SQL type per column. */
export function ColumnEditor({ s, cols, t }: { s: SqlState; cols: Column[]; t: T }) {
  if (!cols.length) return null;
  return (
    <div className="space-y-2">
      <h2 className="text-sm font-medium text-text-primary">{t.columns}</h2>
      <div className="max-h-[26rem] space-y-2 overflow-auto pe-1">
        {cols.map((c, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <input
              className="field font-mono text-sm"
              dir="ltr"
              aria-label={`${t.colName} ${i + 1}`}
              value={c.name}
              onChange={(e) => s.setOver((x) => ({ ...x, [i]: { ...x[i], name: e.target.value } }))}
            />
            <Select
              size="sm"
              value={c.kind}
              onChange={(v) => s.setOver((x) => ({ ...x, [i]: { ...x[i], kind: v as Kind } }))}
              options={KINDS.map((k) => ({ value: k, label: t[`ty_${k}`] }))}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
