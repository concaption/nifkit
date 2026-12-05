"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Output, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DiffStats } from "./_text-2/DiffView";
import { TwoPanes } from "./_text-2/TwoPanes";
import { ChangeTable } from "./_text-2/ui";
import { diffSchemas, parseSchema, type Dialect } from "./_text-2/sql";

const A = `CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(120) NOT NULL UNIQUE,
  name VARCHAR(80),
  created_at TIMESTAMP DEFAULT now()
);

CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  total NUMERIC(10,2) NOT NULL,
  note TEXT
);

CREATE TABLE legacy_log (id INTEGER, line TEXT);
CREATE INDEX idx_orders_user ON orders (user_id);`;

const B = `CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  created_at TIMESTAMP DEFAULT now(),
  last_login TIMESTAMP
);

CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'new'
);

CREATE TABLE coupons (
  code VARCHAR(32) PRIMARY KEY,
  percent INTEGER NOT NULL CHECK (percent BETWEEN 1 AND 100)
);
CREATE INDEX idx_orders_user ON orders (user_id, status);`;

export default function SqlSchemaDiff({ t, c }: ToolProps) {
  const [a, setA] = useState(A);
  const [b, setB] = useState(B);
  const [dialect, setDialect] = useState<Dialect>("postgres");
  const da = useDeferredValue(a),
    db = useDeferredValue(b);
  const res = useMemo(() => {
    const sa = parseSchema(da),
      sb = parseSchema(db);
    const d = diffSchemas(sa, sb, dialect, t);
    return { sa, sb, ...d };
  }, [da, db, dialect, t]);
  const n = { add: 0, del: 0, chg: 0 };
  for (const x of res.changes) n[x.k]++;
  const skipped = res.sa.skipped + res.sb.skipped;
  return (
    <div className="space-y-4">
      <TwoPanes a={a} setA={setA} b={b} setB={setB} labelA={t.original} labelB={t.changed} c={c} openLabel={t.open} swapLabel={t.swap} accept=".sql,.ddl,text/*" idPrefix="sd" />
      <Controls>
        <Select
          label={t.dialect}
          value={dialect}
          onChange={(v) => setDialect(v as Dialect)}
          options={[
            { value: "postgres", label: "PostgreSQL" },
            { value: "mysql", label: "MySQL / MariaDB" },
            { value: "sqlite", label: "SQLite" },
          ]}
        />
      </Controls>
      <Stats>
        <Stat label={t.tablesA} value={res.sa.tables.size} />
        <Stat label={t.tablesB} value={res.sb.tables.size} />
        <Stat label={t.indexes} value={`${res.sa.indexes.size} / ${res.sb.indexes.size}`} />
        <Stat label={t.changes} value={res.changes.length} />
      </Stats>
      {skipped > 0 && <p className="text-xs text-text-tertiary">{fmt(t.skipped, { n: skipped })}</p>}
      <DiffStats t={t} add={n.add} del={n.del} chg={n.chg} />
      <ChangeTable changes={res.changes} t={t} c={c} pathLabel={t.object} />
      {res.sql && <Output value={res.sql} c={c} label={t.migration} filename="migration.sql" rows={Math.min(18, res.sql.split("\n").length + 1)} />}
      <p className="text-xs text-text-tertiary">{t.reviewNote}</p>
    </div>
  );
}
