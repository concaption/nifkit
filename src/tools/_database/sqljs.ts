// SQLite in the browser (sql.js). The JS comes from npm (own chunk, loaded on first use); the WASM
// binary (~650 KB) is fetched once from a pinned jsDelivr URL that matches the installed version.
import type { Database, SqlJsStatic, SqlValue } from "sql.js";

export const SQLJS_VERSION = "1.15.2";
const WASM_URL = `https://cdn.jsdelivr.net/npm/sql.js@${SQLJS_VERSION}/dist/sql-wasm.wasm`;

let loading: Promise<SqlJsStatic> | null = null;

export function loadSqlJs(): Promise<SqlJsStatic> {
  if (!loading) {
    loading = import("sql.js")
      .then((m) => {
        const init = (m as unknown as { default: (cfg: { locateFile: (f: string) => string }) => Promise<SqlJsStatic> }).default;
        return init({ locateFile: () => WASM_URL });
      })
      .catch((e) => {
        loading = null;
        throw e;
      });
  }
  return loading;
}

export type Grid = { columns: string[]; rows: unknown[][] };
export type StatementResult = Grid & { sql?: string };

/** Run one or more statements. Returns one grid per statement that produced rows. */
export function runSql(db: Database, sql: string): { results: StatementResult[]; changes: number } {
  const res = db.exec(sql);
  return { results: res.map((r) => ({ columns: r.columns, rows: r.values as unknown[][] })), changes: db.getRowsModified() };
}

export type TableInfo = { name: string; type: string; columns: { name: string; type: string; pk: boolean }[]; rows: number };

export function schemaOf(db: Database): TableInfo[] {
  const out: TableInfo[] = [];
  const list = db.exec("SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name");
  for (const [name, type] of (list[0]?.values ?? []) as [string, string][]) {
    const q = quoteIdent(name);
    const cols = db.exec(`PRAGMA table_info(${q})`)[0]?.values ?? [];
    let rows = 0;
    try {
      rows = Number(db.exec(`SELECT COUNT(*) FROM ${q}`)[0]?.values[0][0] ?? 0);
    } catch {
      rows = 0;
    }
    out.push({ name, type, rows, columns: cols.map((c) => ({ name: String(c[1]), type: String(c[2] || ""), pk: Number(c[5]) > 0 })) });
  }
  return out;
}

export function quoteIdent(s: string) {
  return `"${s.replace(/"/g, '""')}"`;
}

/** Make a safe, readable table name from a file name. */
export function tableNameFrom(file: string, taken: Set<string>) {
  let base = file
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!base) base = "t";
  if (/^\d/.test(base)) base = "t_" + base;
  let name = base;
  let i = 2;
  while (taken.has(name)) name = `${base}_${i++}`;
  taken.add(name);
  return name;
}

export type ColType = "INTEGER" | "REAL" | "TEXT";

/** Infer SQLite column types from string cells (empty cells are ignored). */
export function inferColumnTypes(rows: string[][], ncols: number): ColType[] {
  const types: ColType[] = [];
  for (let c = 0; c < ncols; c++) {
    let t: ColType = "INTEGER";
    let any = false;
    for (const r of rows) {
      const v = (r[c] ?? "").trim();
      if (!v) continue;
      any = true;
      if (t === "INTEGER" && !/^[-+]?\d{1,15}$/.test(v)) t = "REAL";
      if (t === "REAL" && !/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(v)) {
        t = "TEXT";
        break;
      }
    }
    types.push(any ? t : "TEXT");
  }
  return types;
}

/** Create a table from parsed CSV rows (header + data) and insert everything in one transaction. */
export function loadTable(db: Database, name: string, header: string[], data: string[][]) {
  const seen = new Set<string>();
  const cols = header.map((h, i) => {
    let n = (h || "").trim() || `column_${i + 1}`;
    const base = n;
    let k = 2;
    while (seen.has(n.toLowerCase())) n = `${base}_${k++}`;
    seen.add(n.toLowerCase());
    return n;
  });
  const types = inferColumnTypes(data, cols.length);
  db.run(`DROP TABLE IF EXISTS ${quoteIdent(name)}`);
  db.run(`CREATE TABLE ${quoteIdent(name)} (${cols.map((c, i) => `${quoteIdent(c)} ${types[i]}`).join(", ")})`);
  const stmt = db.prepare(`INSERT INTO ${quoteIdent(name)} VALUES (${cols.map(() => "?").join(",")})`);
  db.run("BEGIN");
  try {
    for (const r of data) {
      const vals: SqlValue[] = cols.map((_, i) => {
        const v = r[i];
        if (v === undefined || v.trim() === "") return null;
        if (types[i] === "INTEGER") return parseInt(v, 10);
        if (types[i] === "REAL") return parseFloat(v);
        return v;
      });
      stmt.run(vals);
    }
    db.run("COMMIT");
  } catch (e) {
    db.run("ROLLBACK");
    throw e;
  } finally {
    stmt.free();
  }
  return { columns: cols, types };
}
