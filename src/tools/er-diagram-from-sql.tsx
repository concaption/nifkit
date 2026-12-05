"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ErrorText, FileDrop, Output, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { parseDDL, relationsOf, type Table } from "./_database/ddl";
import { DiagramView, type DEdge, type DEntity } from "./_database/diagram";

const SAMPLE = `CREATE TABLE customers (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT now()
);

CREATE TABLE addresses (
  customer_id INTEGER PRIMARY KEY REFERENCES customers(id),
  line1 TEXT NOT NULL,
  city TEXT NOT NULL,
  country CHAR(2) NOT NULL
);

CREATE TABLE products (
  id SERIAL PRIMARY KEY,
  sku VARCHAR(32) NOT NULL UNIQUE,
  title TEXT NOT NULL,
  price NUMERIC(10,2) NOT NULL
);

CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  status VARCHAR(20) NOT NULL DEFAULT 'new',
  placed_at TIMESTAMP NOT NULL
);

CREATE TABLE order_items (
  order_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  PRIMARY KEY (order_id, product_id),
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (product_id) REFERENCES products(id)
);`;

function mermaidType(t: string) {
  return (t.split(/[\s(]/)[0] || "text").replace(/[^A-Za-z0-9_]/g, "") || "text";
}

function toMermaid(tables: Table[]) {
  const rels = relationsOf(tables);
  const lines = ["erDiagram"];
  for (const r of rels) {
    lines.push(`  ${r.to} ${r.optional ? "|o" : "||"}--${r.oneToOne ? "o|" : "o{"} ${r.from} : "${r.fromCols.join(", ")}"`);
  }
  for (const t of tables) {
    lines.push(`  ${t.name} {`);
    for (const c of t.columns) {
      const keys = [c.pk && "PK", t.foreignKeys.some((f) => f.columns.includes(c.name)) && "FK", c.unique && !c.pk && "UK"].filter(Boolean).join(", ");
      lines.push(`    ${mermaidType(c.type)} ${c.name.replace(/[^A-Za-z0-9_]/g, "_")}${keys ? " " + keys : ""}`);
    }
    lines.push("  }");
  }
  return lines.join("\n");
}

export default function ErDiagramFromSql({ t, c }: ToolProps) {
  const [sql, setSql] = useState(SAMPLE);
  const tables = useMemo(() => {
    try {
      return parseDDL(sql);
    } catch {
      return [];
    }
  }, [sql]);
  const { entities, edges } = useMemo(() => {
    const rels = relationsOf(tables);
    const entities: DEntity[] = tables.map((tb) => ({
      id: tb.name,
      title: tb.schema ? `${tb.schema}.${tb.name}` : tb.name,
      fields: tb.columns.map((col) => ({
        name: col.name,
        type: col.type.toLowerCase(),
        pk: col.pk,
        fk: tb.foreignKeys.some((f) => f.columns.includes(col.name)),
        unique: col.unique,
        nullable: col.nullable,
      })),
    }));
    const edges: DEdge[] = rels.map((r) => ({ from: r.from, fromField: r.fromCols[0], to: r.to, toField: r.toCols[0], oneToOne: r.oneToOne, optional: r.optional }));
    return { entities, edges };
  }, [tables]);
  const cols = tables.reduce((n, tb) => n + tb.columns.length, 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          <PaneHeader label={t.input} htmlFor="erd-sql">
            <Button size="sm" variant="ghost" onClick={() => setSql(SAMPLE)}>
              {t.sample}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSql("")} disabled={!sql}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="erd-sql" className="code-field" rows={12} value={sql} onChange={(e) => setSql(e.target.value)} spellCheck={false} dir="ltr" placeholder="CREATE TABLE users (id INT PRIMARY KEY, ...);" />
        </div>
        <div className="space-y-3">
          <FileDrop compact accept=".sql,.ddl,.txt" onFiles={async (f) => f[0] && setSql(await f[0].text())} c={c} hint={t.dropHint} />
          <Stats className="grid-cols-3 sm:grid-cols-3 lg:grid-cols-3">
            <Stat label={t.tables} value={tables.length} />
            <Stat label={t.columns} value={cols} />
            <Stat label={t.relations} value={edges.length} />
          </Stats>
        </div>
      </div>
      {sql.trim() && !tables.length && <ErrorText msg={t.noTables} />}
      {tables.length > 0 && <DiagramView entities={entities} edges={edges} t={t} c={c} filename="er-diagram" />}
      {tables.length > 0 && <Output value={toMermaid(tables)} c={c} label={t.mermaid} filename="er-diagram.mmd" rows={8} />}
      {tables.some((tb) => tb.foreignKeys.some((f) => !tables.some((x) => x.name.toLowerCase() === f.table.toLowerCase()))) && (
        <p className="text-xs text-text-tertiary">{fmt(t.missingRefs, { names: [...new Set(tables.flatMap((tb) => tb.foreignKeys.map((f) => f.table)).filter((n) => !tables.some((x) => x.name.toLowerCase() === n.toLowerCase())))].join(", ") })}</p>
      )}
    </div>
  );
}
