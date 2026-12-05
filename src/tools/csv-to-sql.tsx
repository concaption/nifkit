"use client";
import { useEffect, useMemo } from "react";
import { Output, Panel, fmt, type ToolProps } from "./kit";
import { buildSql, columnFromStrings, sqlName } from "./_data/sql";
import { ColumnEditor, SqlControls, useSqlOpts } from "./_data/sqlui";
import { CsvInput, useCsv } from "./_data/ui";

export default function CsvToSql({ t, c }: ToolProps) {
  const csv = useCsv("id,name,email,signup_date,active,score\n1,Ada Lovelace,ada@example.com,2024-03-01,true,91.5\n2,Linus O'Neil,linus@example.com,2024-04-12,false,78\n3,Grace Hopper,,2024-05-30,true,");
  const s = useSqlOpts("users");
  const { set } = s;
  useEffect(() => {
    if (csv.fileName) set({ table: sqlName(csv.fileName) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [csv.fileName]);
  const { table } = csv;
  const inferred = useMemo(() => table.headers.map((h, i) => columnFromStrings(h, table.rows.map((r) => r[i] ?? ""))), [table]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cols = useMemo(() => s.apply(inferred), [inferred, s.clean, s.over]);
  const sql = useMemo(() => (table.headers.length ? buildSql(cols, table.rows, s.o) : ""), [cols, table, s.o]);
  return (
    <div className="space-y-4">
      <Panel>
        <CsvInput csv={csv} t={t} c={c} compact />
      </Panel>
      <Panel>
        <SqlControls s={s} t={t} />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <Panel className="min-w-0">
          <ColumnEditor s={s} cols={cols} t={t} />
        </Panel>
        <Panel className="min-w-0 space-y-2">
          <Output c={c} label={t.sql} value={sql} rows={16} filename={`${s.o.table || "data"}.sql`} />
          {table.rows.length > 0 && <p className="text-xs text-text-tertiary">{fmt(t.summary, { rows: table.rows.length, n: Math.ceil(table.rows.length / Math.max(1, s.o.batch)) })}</p>}
        </Panel>
      </div>
    </div>
  );
}
