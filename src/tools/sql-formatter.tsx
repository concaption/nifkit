"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, PaneHeader, FileDrop, type ToolProps } from "./kit";
import { SqlHighlight } from "./_developer/SqlHighlight";
import { useDeferredText } from "./_developer/ui";

const DIALECTS: [string, string][] = [
  ["sql", "Standard SQL"],
  ["postgresql", "PostgreSQL"],
  ["mysql", "MySQL"],
  ["mariadb", "MariaDB"],
  ["sqlite", "SQLite"],
  ["transactsql", "SQL Server (T-SQL)"],
  ["plsql", "Oracle PL/SQL"],
  ["bigquery", "BigQuery"],
  ["snowflake", "Snowflake"],
  ["redshift", "Amazon Redshift"],
  ["duckdb", "DuckDB"],
  ["clickhouse", "ClickHouse"],
  ["trino", "Trino / Presto"],
  ["spark", "Spark SQL"],
  ["hive", "Hive"],
  ["db2", "IBM Db2"],
  ["db2i", "IBM Db2 for i"],
  ["singlestoredb", "SingleStore"],
  ["tidb", "TiDB"],
  ["n1ql", "Couchbase N1QL"],
];

const SAMPLE = `select u.id, u.name, count(o.id) as orders, sum(o.total) as revenue from users u left join orders o on o.user_id = u.id and o.status in ('paid','shipped') where u.created_at >= '2026-01-01' group by u.id, u.name having count(o.id) > 2 order by revenue desc limit 20;`;

type FormatFn = (q: string, o: Record<string, unknown>) => string;

export default function SqlFormatter({ t, c }: ToolProps) {
  const [input, setInput] = useState(SAMPLE);
  const [dialect, setDialect] = useState("sql");
  const [indent, setIndent] = useState<number | null>(2);
  const [tabs, setTabs] = useState(false);
  const [kwCase, setKwCase] = useState("upper");
  const [style, setStyle] = useState("standard");
  const [logical, setLogical] = useState("before");
  const [dense, setDense] = useState(false);
  const [semiNl, setSemiNl] = useState(false);
  const [format, setFormat] = useState<FormatFn | null>(null);
  const [out, setOut] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const d = useDeferredText(input, 50_000);

  useEffect(() => {
    import("sql-formatter").then((m) => setFormat(() => m.format as unknown as FormatFn));
  }, []);

  useEffect(() => {
    if (!format) return;
    if (!d.trim()) return setOut(""), setErr(null);
    try {
      setOut(
        format(d, {
          language: dialect,
          tabWidth: Math.max(1, Math.min(8, indent || 2)),
          useTabs: tabs,
          keywordCase: kwCase,
          dataTypeCase: kwCase,
          functionCase: kwCase,
          indentStyle: style,
          logicalOperatorNewline: logical,
          denseOperators: dense,
          newlineBeforeSemicolon: semiNl,
          linesBetweenQueries: 1,
        }),
      );
      setErr(null);
    } catch (e) {
      setErr((e instanceof Error ? e.message : String(e)).split("\n").slice(0, 3).join(" "));
    }
  }, [format, d, dialect, indent, tabs, kwCase, style, logical, dense, semiNl]);

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.dialect} containerClassName="w-56" value={dialect} onChange={setDialect} searchable options={DIALECTS.map(([v, l]) => ({ value: v, label: l }))} />
        <Select
          label={t.keywords}
          containerClassName="w-48"
          value={kwCase}
          onChange={setKwCase}
          options={[
            { value: "upper", label: t.upper },
            { value: "lower", label: t.lower },
            { value: "preserve", label: t.preserve },
          ]}
        />
        <Select
          label={t.style}
          containerClassName="w-44"
          value={style}
          onChange={setStyle}
          options={[
            { value: "standard", label: t.styleStandard },
            { value: "tabularLeft", label: t.styleTabLeft },
            { value: "tabularRight", label: t.styleTabRight },
          ]}
        />
        <Select
          label={t.andOr}
          containerClassName="w-56"
          value={logical}
          onChange={setLogical}
          options={[
            { value: "before", label: t.before },
            { value: "after", label: t.after },
          ]}
        />
        <NumberField className="w-28" label={t.indent} value={indent} onChange={setIndent} min={1} max={8} allowEmpty disabled={tabs} />
        <Check label={t.tabs} v={tabs} set={setTabs} />
        <Check label={t.dense} v={dense} set={setDense} />
        <Check label={t.semicolon} v={semiNl} set={setSemiNl} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <PaneHeader label={t.inputLabel} htmlFor="sql-in">
            <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="sql-in" className="code-field min-h-80" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} dir="ltr" placeholder="SELECT ..." />
          <FileDrop c={c} compact accept=".sql,.txt,text/plain" onFiles={async (f) => setInput(await f[0].text())} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={c.output}>
            <DownloadButton data={out} filename="formatted.sql" c={c} type="application/sql" />
            <CopyButton text={out} c={c} variant="primary" />
          </PaneHeader>
          <pre className="code-field min-h-80 overflow-auto whitespace-pre bg-surface-section" dir="ltr" aria-label={c.output} tabIndex={0}>
            {out ? <SqlHighlight sql={out} /> : <span className="text-text-muted">{format ? "" : c.processing}</span>}
          </pre>
          <ErrorText msg={err ? `${t.parseError} ${err}` : null} />
        </div>
      </div>
    </div>
  );
}
