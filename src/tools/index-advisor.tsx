"use client";
import { useMemo, useState } from "react";
import { CheckCircle, Lightbulb, TriangleAlert } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { CopyButton, PaneHeader, fmt, type ToolProps } from "./kit";
import { advise, type AdvDialect } from "./_database/advisor";
import { parseDDL } from "./_database/ddl";

const SAMPLE_QUERY = `SELECT o.id, o.total, o.placed_at
FROM orders o
JOIN customers c ON c.id = o.customer_id
WHERE o.status = 'paid'
  AND o.placed_at >= '2024-01-01'
  AND lower(c.email) = 'ada@example.com'
ORDER BY o.placed_at DESC
LIMIT 50;`;

const SAMPLE_SCHEMA = `CREATE TABLE customers (id SERIAL PRIMARY KEY, email TEXT NOT NULL, name TEXT);
CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  customer_id INT NOT NULL REFERENCES customers(id),
  status TEXT NOT NULL,
  total NUMERIC(10,2),
  placed_at TIMESTAMP NOT NULL
);
CREATE INDEX orders_status_idx ON orders (status);`;

export default function IndexAdvisor({ t, c }: ToolProps) {
  const [query, setQuery] = useState(SAMPLE_QUERY);
  const [schema, setSchema] = useState(SAMPLE_SCHEMA);
  const [dialect, setDialect] = useState<AdvDialect>("postgres");
  const advice = useMemo(() => {
    try {
      return advise(query, parseDDL(schema), dialect);
    } catch {
      return null;
    }
  }, [query, schema, dialect]);
  const fresh = advice?.suggestions.filter((s) => !s.coveredBy) ?? [];
  const all = fresh.map((s) => s.sql).join("\n");

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.query} htmlFor="ia-q">
            <Button size="sm" variant="ghost" onClick={() => (setQuery(SAMPLE_QUERY), setSchema(SAMPLE_SCHEMA))}>
              {t.sample}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setQuery("")} disabled={!query}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="ia-q" className="code-field" rows={11} value={query} onChange={(e) => setQuery(e.target.value)} spellCheck={false} dir="ltr" placeholder="SELECT ... FROM ... WHERE ..." />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.schema} htmlFor="ia-s">
            <Button size="sm" variant="ghost" onClick={() => setSchema("")} disabled={!schema}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="ia-s" className="code-field" rows={11} value={schema} onChange={(e) => setSchema(e.target.value)} spellCheck={false} dir="ltr" placeholder={t.schemaPlaceholder} />
        </div>
      </div>
      <div className="panel flex flex-wrap items-end gap-4">
        <Select
          label={t.dialect}
          size="sm"
          value={dialect}
          onChange={(v) => setDialect(v as AdvDialect)}
          options={[
            { value: "postgres", label: "PostgreSQL" },
            { value: "mysql", label: "MySQL / MariaDB" },
            { value: "sqlite", label: "SQLite" },
            { value: "sqlserver", label: "SQL Server" },
            { value: "oracle", label: "Oracle" },
          ]}
        />
        <p className="max-w-xl text-xs text-text-tertiary">{t.heuristic}</p>
        <div className="ms-auto">
          <CopyButton text={all} c={c} />
        </div>
      </div>

      {advice && advice.suggestions.length === 0 && <p className="panel text-sm text-text-secondary">{advice.tables.length ? t.nothing : t.noTables}</p>}

      {advice?.suggestions.map((s, i) => (
        <div key={i} className="panel space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {s.coveredBy ? <CheckCircle size={16} aria-hidden="true" className="text-semantic-success" /> : <Lightbulb size={16} aria-hidden="true" className="text-brand-primary" />}
            <span className="text-sm font-semibold text-text-primary">{s.coveredBy ? fmt(t.covered, { name: s.coveredBy }) : fmt(t.suggest, { table: s.table })}</span>
            <span className="ms-auto">
              <CopyButton text={s.sql} c={c} />
            </span>
          </div>
          <pre className={`overflow-x-auto rounded-lg bg-surface-section p-2.5 font-mono text-[13px] ${s.coveredBy ? "text-text-tertiary line-through" : "text-text-primary"}`} dir="ltr">
            {s.sql}
          </pre>
          <ul className="list-disc space-y-0.5 ps-5 text-sm text-text-secondary">
            {s.reasons.map((r, j) => (
              <li key={j}>{fmt(t[r.key], r.vars ?? {})}</li>
            ))}
          </ul>
        </div>
      ))}

      {advice && advice.warnings.length > 0 && (
        <div className="panel space-y-2">
          <p className="text-sm font-semibold text-text-primary">{t.warnings}</p>
          <ul className="space-y-1.5">
            {advice.warnings.map((w, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-text-secondary">
                <TriangleAlert size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-semantic-warning" />
                <span>{fmt(t[w.key], w.vars ?? {})}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
