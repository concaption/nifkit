"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, FileDrop, Output, PaneHeader, baseName, fmt, type ToolProps } from "./kit";
import { parseDelimited } from "./_database/delim";
import { GENERICS, identityColumn, inferColumns, literal, quoteIdent, snake, typeName, type ColumnInfo, type Dialect, type Generic } from "./_database/infer";

const SAMPLE = `id,email,full_name,signup_date,last_login,is_active,plan_price,country,referrer_id
1,ada@example.com,Ada Lovelace,2024-01-15,2024-06-01T09:30:00Z,true,19.99,GB,
2,alan@example.com,Alan Turing,2024-02-03,2024-05-28T17:05:10Z,true,49.00,GB,1
3,grace@example.com,Grace Hopper,2024-03-22,,false,0.00,US,1
4,linus@example.com,Linus Torvalds,2024-04-09,2024-06-02T08:00:00Z,true,9.5,FI,3`;

const DIALECTS: { value: Dialect; label: string }[] = [
  { value: "postgres", label: "PostgreSQL" },
  { value: "mysql", label: "MySQL / MariaDB" },
  { value: "sqlite", label: "SQLite" },
  { value: "sqlserver", label: "SQL Server" },
  { value: "oracle", label: "Oracle" },
];

function parseInput(text: string): { header: string[]; rows: unknown[][]; kind: "json" | "csv" } {
  const s = text.trim();
  if (s.startsWith("[") || s.startsWith("{")) {
    const j = JSON.parse(s);
    const arr: Record<string, unknown>[] = Array.isArray(j) ? j : [j];
    const keys: string[] = [];
    for (const o of arr) if (o && typeof o === "object") for (const k of Object.keys(o)) if (!keys.includes(k)) keys.push(k);
    return { header: keys, rows: arr.map((o) => keys.map((k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : null))), kind: "json" };
  }
  const { rows } = parseDelimited(s, "auto");
  return { header: rows[0] ?? [], rows: rows.slice(1), kind: "csv" };
}

export default function CreateTableGenerator({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [table, setTable] = useState("users");
  const [dialect, setDialect] = useState<Dialect>("postgres");
  const [pk, setPk] = useState("auto");
  const [toSnake, setToSnake] = useState(true);
  const [notNull, setNotNull] = useState(true);
  const [exactLen, setExactLen] = useState(false);
  const [inserts, setInserts] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, Generic>>({});

  const parsed = useMemo(() => {
    if (!text.trim()) return { data: null, error: null };
    try {
      return { data: parseInput(text), error: null };
    } catch (e) {
      return { data: null, error: fmt(t.parseError, { msg: e instanceof Error ? e.message : String(e) }) };
    }
  }, [text, t]);

  const cols: ColumnInfo[] = useMemo(() => {
    if (!parsed.data) return [];
    return inferColumns(parsed.data.header, parsed.data.rows, toSnake).map((col) => (overrides[col.source] ? { ...col, type: overrides[col.source] } : col));
  }, [parsed.data, toSnake, overrides]);

  const pkCol = pk === "auto" ? cols.find((x) => /^(id|.*_id)$/i.test(x.name) && x.distinct === x.total && !x.nullable && x.name.toLowerCase() === "id")?.name ?? "" : pk;

  const sql = useMemo(() => {
    if (!cols.length) return "";
    const d = dialect;
    const tn = quoteIdent(toSnake ? snake(table || "my_table") : table || "my_table", d);
    const lines: string[] = [];
    if (pk === "__new") lines.push(identityColumn(d, quoteIdent("id", d)));
    for (const col of cols) {
      let line = `${quoteIdent(col.name, d)} ${typeName(col, d, exactLen)}`;
      if (col.name === pkCol) line += " PRIMARY KEY";
      else if (notNull && !col.nullable) line += " NOT NULL";
      lines.push(line);
    }
    let out = `CREATE TABLE ${tn} (\n  ${lines.join(",\n  ")}\n);`;
    if (inserts && parsed.data) {
      const rows = parsed.data.rows.slice(0, 1000);
      const colList = cols.map((x) => quoteIdent(x.name, d)).join(", ");
      const vals = rows.map((r) => `(${cols.map((col, i) => literal(r[i], col, d)).join(", ")})`);
      if (d === "oracle") out += "\n\n" + vals.map((v) => `INSERT INTO ${tn} (${colList}) VALUES ${v};`).join("\n");
      else
        for (let i = 0; i < vals.length; i += 500) out += `\n\nINSERT INTO ${tn} (${colList}) VALUES\n  ${vals.slice(i, i + 500).join(",\n  ")};`;
    }
    return out + "\n";
  }, [cols, dialect, table, toSnake, pk, pkCol, notNull, exactLen, inserts, parsed.data]);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          <PaneHeader label={t.input} htmlFor="ctg-in">
            <Button size="sm" variant="ghost" onClick={() => setText(SAMPLE)}>
              {t.sample}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setText("")} disabled={!text}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="ctg-in" className="code-field" rows={9} value={text} onChange={(e) => (setText(e.target.value), setOverrides({}))} spellCheck={false} dir="ltr" placeholder={t.placeholder} />
          <ErrorText msg={parsed.error} />
        </div>
        <FileDrop
          accept=".csv,.tsv,.txt,.json"
          onFiles={async (f) => {
            if (!f[0]) return;
            setText(await f[0].text());
            setOverrides({});
            setTable(snake(baseName(f[0].name)));
          }}
          c={c}
          hint={t.dropHint}
        />
      </div>

      <Controls>
        <div className="w-44">
          <Input label={t.tableName} value={table} onChange={(e) => setTable(e.target.value)} dir="ltr" />
        </div>
        <Select label={t.dialect} size="sm" value={dialect} onChange={(v) => setDialect(v as Dialect)} options={DIALECTS} />
        <Select
          label={t.primaryKey}
          size="sm"
          value={pk}
          onChange={setPk}
          options={[{ value: "auto", label: t.pkAuto }, { value: "__new", label: t.pkNew }, { value: "", label: t.pkNone }, ...cols.map((x) => ({ value: x.name, label: x.name }))]}
        />
        <Check label={t.snake} v={toSnake} set={setToSnake} />
        <Check label={t.notNull} v={notNull} set={setNotNull} />
        <Check label={t.exactLen} v={exactLen} set={setExactLen} />
        <Check label={t.inserts} v={inserts} set={setInserts} />
      </Controls>

      {cols.length > 0 && (
        <div className="panel overflow-x-auto p-0">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-surface-section text-start text-xs text-text-secondary">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t.colColumn}</th>
                <th className="px-3 py-2 text-start font-medium">{t.colDetected}</th>
                <th className="px-3 py-2 text-start font-medium">{t.colSqlType}</th>
                <th className="px-3 py-2 text-start font-medium">{t.colNulls}</th>
                <th className="px-3 py-2 text-start font-medium">{t.colSample}</th>
              </tr>
            </thead>
            <tbody>
              {cols.map((col) => (
                <tr key={col.source} className="border-t border-border">
                  <td className="px-3 py-1.5 font-mono text-[13px] text-text-primary" dir="ltr">
                    {col.name}
                    {col.name === pkCol && <span className="ms-1.5 text-xs font-semibold text-semantic-warning">PK</span>}
                  </td>
                  <td className="px-3 py-1.5">
                    <Select
                      size="sm"
                      aria-label={fmt(t.typeFor, { name: col.name })}
                      value={col.type}
                      onChange={(v) => setOverrides((o) => ({ ...o, [col.source]: v as Generic }))}
                      options={GENERICS.map((g) => ({ value: g, label: t["g_" + g] ?? g }))}
                      containerClassName="min-w-[150px]"
                    />
                  </td>
                  <td className="px-3 py-1.5 font-mono text-[12px] text-text-secondary" dir="ltr">
                    {typeName(col, dialect, exactLen)}
                  </td>
                  <td className="px-3 py-1.5 text-xs text-text-secondary">{col.nullable ? t.yes : t.no}</td>
                  <td className="max-w-[220px] truncate px-3 py-1.5 font-mono text-[12px] text-text-tertiary" dir="ltr" title={col.sample}>
                    {col.sample}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-border px-3 py-2 text-xs text-text-tertiary">{fmt(t.inferredFrom, { n: parsed.data?.rows.length ?? 0 })}</p>
        </div>
      )}

      {sql && <Output value={sql} c={c} label={t.output} filename={`${snake(table || "table")}.sql`} rows={14} />}
    </div>
  );
}
