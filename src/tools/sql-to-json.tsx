"use client";
import { useCallback, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, Stat, Stats, fmt, type ToolProps } from "./kit";
import { indentOptions, jsonIndent } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";
import { parseInserts } from "./_data-3/sqlinsert";

const SAMPLE = `CREATE TABLE users (
  id INT PRIMARY KEY,
  name VARCHAR(100),
  email VARCHAR(255),
  active BOOLEAN
);

INSERT INTO users VALUES
  (1, 'Ada Lovelace', 'ada@example.com', TRUE),
  (2, 'Linus O''Neil', 'linus@example.com', FALSE),
  (3, 'Grace Hopper', NULL, TRUE);

INSERT INTO orders (id, user_id, total, created_at) VALUES
  (1001, 1, 36.50, '2026-11-02 10:15:00'),
  (1002, 3, 6.00, '2026-11-05 16:40:00');`;

export default function SqlToJson({ t, c }: ToolProps) {
  const [indent, setIndent] = useState("2");
  const [shape, setShape] = useState<"auto" | "grouped" | "arrays">("auto");
  const [backslash, setBackslash] = useState(true);
  const transform = useCallback(
    (s: string) => {
      const r = parseInserts(s, backslash);
      if (!r.tables.length) throw new Error(t.noInserts);
      const notes = r.warnings.map((w) => fmt(t.skippedStmt, { sql: w }));
      const conv = (tb: (typeof r.tables)[number]) => {
        if (shape === "arrays") return tb.columns ? [tb.columns, ...tb.rows] : tb.rows;
        return tb.rows.map((row) => {
          if (tb.columns && row.length !== tb.columns.length) notes.push(fmt(t.mismatch, { table: tb.name, got: row.length, want: tb.columns.length }));
          return Object.fromEntries(row.map((v, i) => [tb.columns?.[i] ?? `col${i + 1}`, v]));
        });
      };
      const single = r.tables.length === 1 && shape !== "grouped";
      const value = single ? conv(r.tables[0]) : Object.fromEntries(r.tables.map((tb) => [tb.name, conv(tb)]));
      return { text: JSON.stringify(value, null, jsonIndent(indent)), notes: [...new Set(notes)] };
    },
    [t, indent, shape, backslash],
  );
  return (
    <TextIO
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".sql,.txt,application/sql,text/plain"
      inputLabel="SQL"
      outputLabel="JSON"
      outName={(b) => `${b ?? "rows"}.json`}
      transform={transform}
      controls={
        <>
          <Select
            label={t.shape}
            size="sm"
            containerClassName="w-64"
            value={shape}
            onChange={(v) => setShape(v as typeof shape)}
            options={[
              { value: "auto", label: t.shapeAuto },
              { value: "grouped", label: t.shapeGrouped },
              { value: "arrays", label: t.shapeArrays },
            ]}
          />
          <Select label={t.indent} size="sm" containerClassName="w-36" value={indent} onChange={setIndent} options={indentOptions(t)} />
          <MoreOptions c={c} className="w-full">
            <Check label={t.backslash} v={backslash} set={setBackslash} />
          </MoreOptions>
        </>
      }
      footer={(input) => {
        const r = parseInserts(input, backslash);
        return (
          <Stats>
            <Stat label={t.tables} value={r.tables.length} />
            <Stat label={t.rows} value={r.tables.reduce((n, tb) => n + tb.rows.length, 0)} />
            <Stat label={t.skipped} value={r.skipped} />
          </Stats>
        );
      }}
    />
  );
}
