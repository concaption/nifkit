"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Field, Stat, Stats, fmt, type ToolProps } from "./kit";
import { TwoPane } from "./_developer-2/ui";
import { guessDelim, parseCsv } from "./csv";

type Dialect = "postgres" | "mysql" | "sqlite" | "mssql" | "oracle";
type Cell = string | number | boolean | null;

const SAMPLE = `id,name,email,active,signup_date,score
1,Ada Lovelace,ada@example.com,true,2026-01-15,98.5
2,"O'Neil, Kate",kate@example.com,false,2026-02-03,
3,Grace Hopper,grace@example.com,true,2026-03-21,87`;

function readTable(text: string, header: boolean): { cols: string[]; rows: Cell[][] } {
  const s = text.trim();
  if (!s) return { cols: [], rows: [] };
  if (s[0] === "[" || s[0] === "{") {
    const j = JSON.parse(s);
    const arr: unknown[] = Array.isArray(j) ? j : [j];
    if (arr.every((x) => Array.isArray(x))) {
      const a = arr as unknown[][];
      const cols = header ? a[0].map(String) : a[0].map((_, i) => `col${i + 1}`);
      return { cols, rows: (header ? a.slice(1) : a).map((r) => r.map(toCell)) };
    }
    const cols: string[] = [];
    for (const o of arr) if (o && typeof o === "object") for (const k of Object.keys(o)) if (!cols.includes(k)) cols.push(k);
    return { cols, rows: arr.map((o) => cols.map((k) => toCell((o as Record<string, unknown>)?.[k]))) };
  }
  const rows = parseCsv(s, guessDelim(s));
  const width = Math.max(...rows.map((r) => r.length));
  const cols = header ? rows[0].map((h, i) => h.trim() || `col${i + 1}`) : Array.from({ length: width }, (_, i) => `col${i + 1}`);
  while (cols.length < width) cols.push(`col${cols.length + 1}`);
  return { cols, rows: (header ? rows.slice(1) : rows).map((r) => cols.map((_, i) => r[i] ?? "")) };
}

function toCell(v: unknown): Cell {
  if (v === undefined || v === null) return null;
  if (typeof v === "number" || typeof v === "boolean" || typeof v === "string") return v;
  return JSON.stringify(v);
}

const isInt = (s: string) => /^-?(0|[1-9]\d{0,17})$/.test(s);
const isNum = (s: string) => /^-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?$/.test(s);
const isBool = (s: string) => /^(true|false)$/i.test(s);
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const isTs = (s: string) => /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(s);

function colType(vals: Cell[], d: Dialect) {
  const s = vals.filter((v) => v !== null && v !== "").map(String);
  const max = Math.max(1, ...s.map((x) => x.length));
  const T: Record<string, Record<Dialect, string>> = {
    int: { postgres: "BIGINT", mysql: "BIGINT", sqlite: "INTEGER", mssql: "BIGINT", oracle: "NUMBER(19)" },
    num: { postgres: "NUMERIC", mysql: "DECIMAL(20,6)", sqlite: "REAL", mssql: "DECIMAL(20,6)", oracle: "NUMBER" },
    bool: { postgres: "BOOLEAN", mysql: "BOOLEAN", sqlite: "INTEGER", mssql: "BIT", oracle: "NUMBER(1)" },
    date: { postgres: "DATE", mysql: "DATE", sqlite: "TEXT", mssql: "DATE", oracle: "DATE" },
    ts: { postgres: "TIMESTAMP", mysql: "DATETIME", sqlite: "TEXT", mssql: "DATETIME2", oracle: "TIMESTAMP" },
  };
  if (!s.length) return d === "sqlite" ? "TEXT" : d === "oracle" ? "VARCHAR2(255)" : d === "mssql" ? "NVARCHAR(255)" : "VARCHAR(255)";
  if (s.every(isBool)) return T.bool[d];
  if (s.every(isInt)) return T.int[d];
  if (s.every(isNum)) return T.num[d];
  if (s.every(isDate)) return T.date[d];
  if (s.every(isTs)) return T.ts[d];
  const n = max <= 255 ? 255 : max <= 4000 ? 4000 : 0;
  if (d === "postgres" || d === "sqlite") return "TEXT";
  if (d === "mysql") return n ? `VARCHAR(${n})` : "TEXT";
  if (d === "mssql") return n ? `NVARCHAR(${n})` : "NVARCHAR(MAX)";
  return n ? `VARCHAR2(${n})` : "CLOB";
}

export default function SqlInsertGenerator({ t, c }: ToolProps) {
  const [input, setInput] = useState(SAMPLE);
  const [table, setTable] = useState("users");
  const [dialect, setDialect] = useState<Dialect>("postgres");
  const [batch, setBatch] = useState<number | null>(100);
  const [header, setHeader] = useState(true);
  const [quoteIds, setQuoteIds] = useState(true);
  const [emptyNull, setEmptyNull] = useState(true);
  const [infer, setInfer] = useState(true);
  const [create, setCreate] = useState(false);
  const [tx, setTx] = useState(false);
  const [ignore, setIgnore] = useState(false);
  const [fileErr, setFileErr] = useState<string | null>(null);

  const res = useMemo(() => {
    try {
      return { data: readTable(input, header), err: null as string | null };
    } catch {
      return { data: { cols: [], rows: [] }, err: t.badJson };
    }
  }, [input, header, t.badJson]);

  const sql = useMemo(() => {
    const { cols, rows } = res.data;
    if (!cols.length || !rows.length) return "";
    const d = dialect;
    const id = (s: string) => {
      if (!quoteIds && /^[A-Za-z_][A-Za-z0-9_]*$/.test(s)) return s;
      if (d === "mysql") return "`" + s.replace(/`/g, "``") + "`";
      if (d === "mssql") return "[" + s.replace(/]/g, "]]") + "]";
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const tbl = table.trim().split(".").filter(Boolean).map(id).join(".") || id("my_table");
    const types = cols.map((_, i) => (infer ? colType(rows.map((r) => r[i]), d) : ""));
    const lit = (v: Cell, i: number) => {
      if (v === null || (v === "" && emptyNull)) return "NULL";
      if (typeof v === "number") return String(v);
      if (typeof v === "boolean") return d === "postgres" || d === "mysql" ? String(v).toUpperCase() : v ? "1" : "0";
      if (infer) {
        const ty = types[i];
        if (/INT|NUMERIC|DECIMAL|REAL|NUMBER\(19\)|^NUMBER$/.test(ty) && isNum(v)) return v;
        if (/BOOLEAN|BIT|NUMBER\(1\)|INTEGER/.test(ty) && isBool(v)) return d === "postgres" || d === "mysql" ? v.toUpperCase() : /true/i.test(v) ? "1" : "0";
        if (d === "oracle" && ty === "DATE" && isDate(v)) return `DATE '${v}'`;
      }
      let s = v.replace(/'/g, "''");
      if (d === "mysql") s = s.replace(/\\/g, "\\\\");
      return d === "mssql" && /[^\x00-\x7f]/.test(v) ? `N'${s}'` : `'${s}'`;
    };
    const colList = `(${cols.map(id).join(", ")})`;
    const out: string[] = [];
    if (create) out.push(`CREATE TABLE ${d === "oracle" || d === "mssql" ? "" : "IF NOT EXISTS "}${tbl} (\n${cols.map((col, i) => `  ${id(col)} ${types[i] || colType(rows.map((r) => r[i]), d)}`).join(",\n")}\n);`, "");
    if (tx) out.push(d === "mysql" ? "START TRANSACTION;" : d === "mssql" ? "BEGIN TRANSACTION;" : d === "oracle" ? "" : "BEGIN;");
    const limit = d === "mssql" ? 1000 : Infinity;
    const size = Math.min(batch && batch > 0 ? batch : rows.length, limit);
    const verb = ignore && d === "mysql" ? "INSERT IGNORE INTO" : ignore && d === "sqlite" ? "INSERT OR IGNORE INTO" : "INSERT INTO";
    for (let i = 0; i < rows.length; i += size) {
      const chunk = rows.slice(i, i + size).map((r) => `(${r.map(lit).join(", ")})`);
      if (d === "oracle") {
        out.push(chunk.length === 1 ? `INSERT INTO ${tbl} ${colList} VALUES ${chunk[0]};` : `INSERT ALL\n${chunk.map((v) => `  INTO ${tbl} ${colList} VALUES ${v}`).join("\n")}\nSELECT 1 FROM DUAL;`);
      } else {
        out.push(`${verb} ${tbl} ${colList} VALUES\n  ${chunk.join(",\n  ")}${ignore && d === "postgres" ? "\nON CONFLICT DO NOTHING" : ""};`);
      }
    }
    if (tx) out.push("COMMIT;");
    return out.filter((x, i) => x !== "" || i > 0).join("\n");
  }, [res.data, dialect, table, batch, quoteIds, emptyNull, infer, create, tx, ignore]);

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.table} className="w-44">
          <input className="field font-mono text-[13px]" dir="ltr" value={table} onChange={(e) => setTable(e.target.value)} placeholder="schema.table" />
        </Field>
        <div className="w-44">
          <Select
            label={t.dialect}
            value={dialect}
            onChange={(v) => setDialect(v as Dialect)}
            options={[
              { value: "postgres", label: "PostgreSQL" },
              { value: "mysql", label: "MySQL / MariaDB" },
              { value: "sqlite", label: "SQLite" },
              { value: "mssql", label: "SQL Server" },
              { value: "oracle", label: "Oracle" },
            ]}
          />
        </div>
        <div className="w-40">
          <NumberField label={t.batch} value={batch} onChange={setBatch} min={1} max={10000} />
        </div>
        <div className="flex basis-full flex-wrap gap-x-5">
          <Check label={t.header} v={header} set={setHeader} />
          <Check label={t.quoteIds} v={quoteIds} set={setQuoteIds} />
          <Check label={t.emptyNull} v={emptyNull} set={setEmptyNull} />
          <Check label={t.infer} v={infer} set={setInfer} />
          <Check label={t.create} v={create} set={setCreate} />
          <Check label={t.tx} v={tx} set={setTx} />
          <Check label={t.ignore} v={ignore} set={setIgnore} disabled={dialect === "mssql" || dialect === "oracle"} />
        </div>
      </Controls>
      <TwoPane
        example={{ label: t.example, value: SAMPLE }}
        file={{
          label: t.openFile,
          accept: ".csv,.tsv,.txt,.json,text/csv,application/json",
          onFile: async (f) => {
            setFileErr(null);
            if (f.size > 20 * 1024 * 1024) return setFileErr(t.tooBig);
            setInput(await f.text());
            const base = f.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_]+/g, "_").toLowerCase();
            if (base) setTable(base);
          },
        }}
        c={c}
        input={input}
        setInput={setInput}
        output={sql}
        inputLabel={t.data}
        outputLabel="SQL"
        outName={`${table.trim() || "insert"}.sql`}
        placeholder={t.placeholder}
        error={res.err}
        ltr="out"
        minH="min-h-80"
        below={
          <div className="space-y-2">
            <ErrorText msg={fileErr} />
            <Stats>
              <Stat label={t.rows} value={res.data.rows.length} />
              <Stat label={t.columns} value={res.data.cols.length} />
              <Stat label={t.statements} value={(sql.match(/^INSERT/gm) ?? []).length} />
            </Stats>
            {dialect === "mssql" && (batch ?? 0) > 1000 && <p className="text-xs text-text-tertiary">{fmt(t.mssqlNote, { n: 1000 })}</p>}
          </div>
        }
      />
    </div>
  );
}
