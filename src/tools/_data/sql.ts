// SQL generation shared by csv-to-sql and json-to-sql: identifier quoting, literals,
// column type inference and batched INSERT statements for four dialects.
import { inferType, toNumber } from "./csv";

export type Dialect = "mysql" | "postgres" | "sqlite" | "sqlserver";
export const DIALECTS: { value: Dialect; label: string }[] = [
  { value: "mysql", label: "MySQL / MariaDB" },
  { value: "postgres", label: "PostgreSQL" },
  { value: "sqlite", label: "SQLite" },
  { value: "sqlserver", label: "SQL Server" },
];

export type Kind = "integer" | "bigint" | "number" | "boolean" | "date" | "datetime" | "text" | "json" | "empty";
export type Column = { name: string; kind: Kind; maxLen: number };

const RESERVED = new Set("select from where table insert update delete into values order group by key index user name date time type status primary default check column create drop alter join limit offset and or not null is in as on".split(" "));

export function quoteIdent(name: string, d: Dialect, always: boolean) {
  const plain = /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !RESERVED.has(name.toLowerCase());
  if (!always && plain) return name;
  if (d === "mysql") return "`" + name.replace(/`/g, "``") + "`";
  if (d === "sqlserver") return "[" + name.replace(/]/g, "]]") + "]";
  return '"' + name.replace(/"/g, '""') + '"';
}

/** Turn any header into a safe snake_case column name. */
export function sqlName(s: string) {
  const n = s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
  return !n ? "col" : /^\d/.test(n) ? `c_${n}` : n;
}

export function stringLiteral(s: string, d: Dialect) {
  let v = s.replace(/'/g, "''");
  if (d === "mysql") v = v.replace(/\\/g, "\\\\");
  return (d === "sqlserver" && /[^\x00-\x7f]/.test(s) ? "N'" : "'") + v + "'";
}

export function literal(v: unknown, col: Column, d: Dialect, emptyNull: boolean): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "string" && v === "" && emptyNull) return "NULL";
  if (typeof v === "boolean") return d === "postgres" || d === "mysql" ? (v ? "TRUE" : "FALSE") : v ? "1" : "0";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  if (typeof v === "object") return stringLiteral(JSON.stringify(v), d);
  const s = String(v);
  if (col.kind === "integer" || col.kind === "bigint" || col.kind === "number") {
    const n = toNumber(s);
    if (n !== null) return String(n);
    if (s.trim() === "") return "NULL";
  }
  if (col.kind === "boolean") {
    const b = /^(true|yes|y|1)$/i.test(s.trim()) ? true : /^(false|no|n|0)$/i.test(s.trim()) ? false : null;
    if (b !== null) return literal(b, col, d, emptyNull);
    if (s.trim() === "") return "NULL";
  }
  if (col.kind === "datetime" && d !== "postgres") {
    const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.exec(s.trim());
    if (m) return stringLiteral(`${m[1]} ${m[2].length === 5 ? m[2] + ":00" : m[2]}`, d);
  }
  return stringLiteral(s, d);
}

export function sqlType(c: Column, d: Dialect): string {
  const len = Math.max(1, c.maxLen);
  const varchar = len > 255 ? (d === "sqlserver" ? "NVARCHAR(MAX)" : "TEXT") : d === "sqlserver" ? `NVARCHAR(${pow2(len)})` : d === "sqlite" ? "TEXT" : `VARCHAR(${pow2(len)})`;
  switch (c.kind) {
    case "integer":
      return d === "sqlite" ? "INTEGER" : "INT";
    case "bigint":
      return d === "sqlite" ? "INTEGER" : "BIGINT";
    case "number":
      return d === "postgres" ? "DOUBLE PRECISION" : d === "sqlite" ? "REAL" : d === "sqlserver" ? "FLOAT" : "DOUBLE";
    case "boolean":
      return d === "sqlserver" ? "BIT" : d === "sqlite" ? "INTEGER" : "BOOLEAN";
    case "date":
      return d === "sqlite" ? "TEXT" : "DATE";
    case "datetime":
      return d === "sqlite" ? "TEXT" : d === "sqlserver" ? "DATETIME2" : d === "postgres" ? "TIMESTAMP" : "DATETIME";
    case "json":
      return d === "postgres" ? "JSONB" : d === "mysql" ? "JSON" : d === "sqlserver" ? "NVARCHAR(MAX)" : "TEXT";
    default:
      return varchar;
  }
}

function pow2(n: number) {
  for (const s of [16, 32, 64, 128, 255]) if (n <= s) return s;
  return 255;
}

/** Infer a column from CSV strings. */
export function columnFromStrings(name: string, values: string[]): Column {
  const t = inferType(values);
  const maxLen = values.reduce((m, v) => Math.max(m, v.length), 0);
  let kind: Kind = t === "text" || t === "empty" ? "text" : t === "date" ? "date" : t;
  if (kind === "date" && values.some((v) => /\d{2}:\d{2}/.test(v))) kind = "datetime";
  if (kind === "date" && values.some((v) => v.trim() && !/^\d{4}-\d{2}-\d{2}/.test(v.trim()))) kind = "text";
  if (kind === "integer" && values.some((v) => v.trim() && Math.abs(Number(v)) > 2147483647)) kind = "bigint";
  return { name, kind, maxLen };
}

/** Infer a column from JSON values. */
export function columnFromValues(name: string, values: unknown[]): Column {
  const vals = values.filter((v) => v !== null && v !== undefined);
  let maxLen = 0;
  for (const v of vals) maxLen = Math.max(maxLen, typeof v === "object" ? JSON.stringify(v).length : String(v).length);
  let kind: Kind = "text";
  if (!vals.length) kind = "text";
  else if (vals.every((v) => typeof v === "object")) kind = "json";
  else if (vals.every((v) => typeof v === "boolean")) kind = "boolean";
  else if (vals.every((v) => typeof v === "number")) kind = vals.every((v) => Number.isInteger(v)) ? (vals.some((v) => Math.abs(v as number) > 2147483647) ? "bigint" : "integer") : "number";
  else if (vals.every((v) => typeof v === "string")) {
    const s = vals as string[];
    if (s.every((x) => /^\d{4}-\d{2}-\d{2}$/.test(x))) kind = "date";
    else if (s.every((x) => /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(x) && !Number.isNaN(Date.parse(x)))) kind = "datetime";
  }
  return { name, kind, maxLen };
}

export type SqlOpts = {
  table: string;
  dialect: Dialect;
  create: boolean;
  drop: boolean;
  batch: number;
  quoteAlways: boolean;
  emptyNull: boolean;
  transaction: boolean;
};

export function buildSql(columns: Column[], rows: unknown[][], o: SqlOpts): string {
  const q = (n: string) => quoteIdent(n, o.dialect, o.quoteAlways);
  const table = o.table
    .split(".")
    .map((p) => q(p.trim() || "data"))
    .join(".");
  const out: string[] = [];
  if (o.drop) out.push(`DROP TABLE IF EXISTS ${table};`);
  if (o.create) {
    const defs = columns.map((c) => `  ${q(c.name)} ${sqlType(c, o.dialect)}`);
    out.push(`CREATE TABLE ${o.drop || o.dialect === "sqlserver" ? "" : "IF NOT EXISTS "}${table} (\n${defs.join(",\n")}\n);`);
  }
  if (o.transaction && rows.length) out.push({ sqlserver: "BEGIN TRANSACTION;", postgres: "BEGIN;", sqlite: "BEGIN TRANSACTION;", mysql: "START TRANSACTION;" }[o.dialect]);
  const cols = columns.map((c) => q(c.name)).join(", ");
  const batch = Math.max(1, Math.min(o.dialect === "sqlserver" ? 1000 : 100000, o.batch));
  for (let i = 0; i < rows.length; i += batch) {
    const chunk = rows.slice(i, i + batch).map((r) => `(${columns.map((c, ci) => literal(r[ci], c, o.dialect, o.emptyNull)).join(", ")})`);
    out.push(`INSERT INTO ${table} (${cols}) VALUES\n${chunk.join(",\n")};`);
  }
  if (o.transaction && rows.length) out.push("COMMIT;");
  return out.join("\n\n") + (out.length ? "\n" : "");
}
