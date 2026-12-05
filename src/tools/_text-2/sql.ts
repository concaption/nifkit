// Minimal CREATE TABLE / CREATE INDEX parser and schema differ for sql-schema-diff.
// Handles PostgreSQL, MySQL/MariaDB, SQLite and SQL Server style DDL well enough to compare columns.
import type { Change } from "./ui";

export type Column = { name: string; type: string; notNull: boolean; def?: string; pk: boolean; unique: boolean; auto: boolean; ref?: string; raw: string };
export type Table = { name: string; key: string; columns: Map<string, Column>; order: string[]; constraints: string[]; named: Map<string, string>; raw: string };
export type Index = { name: string; key: string; table: string; raw: string };
export type Schema = { tables: Map<string, Table>; indexes: Map<string, Index>; skipped: number };

export function unquote(s: string) {
  s = s.trim();
  return s.replace(/^[`"[]/, "").replace(/[`"\]]$/, "");
}
const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const keyOf = (s: string) => {
  // schema.table -> keep both parts, unquoted, lower-case
  return s.split(".").map(unquote).join(".").toLowerCase();
};

function stripComments(sql: string) {
  let out = "";
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" || ch === '"' || ch === "`") {
      const j = findClose(sql, i, ch);
      out += sql.slice(i, j + 1);
      i = j;
    } else if (ch === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
      out += "\n";
    } else if (ch === "#" && (i === 0 || /\s/.test(sql[i - 1]))) {
      while (i < sql.length && sql[i] !== "\n") i++;
      out += "\n";
    } else if (ch === "/" && sql[i + 1] === "*") {
      const j = sql.indexOf("*/", i + 2);
      i = j < 0 ? sql.length : j + 1;
      out += " ";
    } else out += ch;
  }
  return out;
}
function findClose(s: string, i: number, q: string) {
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === q) {
      if (s[j + 1] === q) j++;
      else return j;
    }
  }
  return s.length - 1;
}
/** Split on a character at depth 0 outside quotes. */
export function splitTop(s: string, sep: string) {
  const parts: string[] = [];
  let depth = 0,
    cur = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "'" || ch === '"' || ch === "`") {
      const j = findClose(s, i, ch);
      cur += s.slice(i, j + 1);
      i = j;
      continue;
    }
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === sep && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

const STOP = /^(NOT|NULL|DEFAULT|PRIMARY|UNIQUE|REFERENCES|CHECK|AUTO_INCREMENT|AUTOINCREMENT|GENERATED|COLLATE|CONSTRAINT|COMMENT|IDENTITY|ON|CHARACTER|CHARSET|AS)$/i;

function tokens(s: string) {
  return s.match(/'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\]|\([^()]*(?:\([^()]*\)[^()]*)*\)|[^\s(]+/g) ?? [];
}

function parseColumn(def: string): Column {
  const tk = tokens(def.trim());
  const name = unquote(tk[0] ?? "");
  let i = 1;
  const type: string[] = [];
  while (i < tk.length && !STOP.test(tk[i])) {
    // "double precision", "character varying(20)", "unsigned"
    type.push(tk[i]);
    i++;
  }
  // attributes are read from the original text (after the name) so spacing like now() survives
  const rest = def.trim().slice((tk[0] ?? "").length);
  const up = rest.replace(/'(?:[^']|'')*'/g, "''").toUpperCase();
  const defM = /\bDEFAULT\s+('(?:[^']|'')*'|\([^)]*\)|[^\s,]+(?:\s*\([^)]*\))?)/i.exec(rest);
  const refM = /\bREFERENCES\s+([^\s(]+)\s*(\([^)]*\))?/i.exec(rest);
  let t = type.join(" ").replace(/\s*\(\s*/g, "(").replace(/\s*,\s*/g, ",").replace(/\s*\)/g, ")");
  const serial = /^(small|big)?serial\b/i.test(t);
  return {
    name,
    type: t.toUpperCase(),
    notNull: /\bNOT\s+NULL\b/.test(up) || /\bPRIMARY\s+KEY\b/.test(up),
    def: defM ? defM[1] : undefined,
    pk: /\bPRIMARY\s+KEY\b/.test(up),
    unique: /\bUNIQUE\b/.test(up),
    auto: serial || /\bAUTO_?INCREMENT\b|\bIDENTITY\b|\bGENERATED\b.*\bAS\s+IDENTITY\b/.test(up),
    ref: refM ? `${unquote(refM[1])}${refM[2] ? norm(refM[2]) : ""}` : undefined,
    raw: norm(def),
  };
}

const CONSTRAINT = /^(CONSTRAINT|PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CHECK|KEY|INDEX|FULLTEXT|SPATIAL|EXCLUDE)\b/i;

export function parseSchema(sql: string): Schema {
  const tables = new Map<string, Table>();
  const indexes = new Map<string, Index>();
  let skipped = 0;
  for (const stmtRaw of splitTop(stripComments(sql), ";")) {
    const stmt = stmtRaw.trim();
    if (!stmt) continue;
    const ct = /^CREATE\s+(?:OR\s+REPLACE\s+)?(?:(?:GLOBAL\s+|LOCAL\s+)?(?:TEMP|TEMPORARY)\s+|UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?((?:[`"[]?[^\s(`"\]]+[`"\]]?\.)?[`"[]?[^\s(`"\]]+[`"\]]?)\s*\(/i.exec(stmt);
    if (ct) {
      const open = ct[0].length - 1;
      let depth = 0,
        close = -1;
      for (let i = open; i < stmt.length; i++) {
        const ch = stmt[i];
        if (ch === "'") {
          i = findClose(stmt, i, "'");
          continue;
        }
        if (ch === "(") depth++;
        else if (ch === ")" && --depth === 0) {
          close = i;
          break;
        }
      }
      const body = stmt.slice(open + 1, close < 0 ? undefined : close);
      const name = ct[1].split(".").map(unquote).join(".");
      const t: Table = { name, key: keyOf(ct[1]), columns: new Map(), order: [], constraints: [], named: new Map(), raw: stmt + ";" };
      for (const partRaw of splitTop(body, ",")) {
        const part = partRaw.trim();
        if (!part) continue;
        if (CONSTRAINT.test(part)) {
          const n = norm(part);
          const cm = /^CONSTRAINT\s+(\S+)/i.exec(n);
          t.constraints.push(n);
          if (cm) t.named.set(n, unquote(cm[1]));
          const pk = /PRIMARY\s+KEY\s*\(([^)]*)\)/i.exec(n);
          if (pk)
            for (const c of pk[1].split(",")) {
              const col = t.columns.get(unquote(c).toLowerCase());
              if (col) {
                col.pk = true;
                col.notNull = true;
              }
            }
          continue;
        }
        const col = parseColumn(part);
        if (!col.name) continue;
        t.columns.set(col.name.toLowerCase(), col);
        t.order.push(col.name.toLowerCase());
      }
      // table-level PK that appeared before the columns
      for (const n of t.constraints) {
        const pk = /PRIMARY\s+KEY\s*\(([^)]*)\)/i.exec(n);
        if (pk) for (const c of pk[1].split(",")) {
          const col = t.columns.get(unquote(c).toLowerCase());
          if (col) {
            col.pk = true;
            col.notNull = true;
          }
        }
      }
      tables.set(t.key, t);
      continue;
    }
    const ci = /^CREATE\s+(?:UNIQUE\s+)?(?:CLUSTERED\s+|NONCLUSTERED\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(\S+)\s+ON\s+(?:ONLY\s+)?([^\s(]+)/i.exec(stmt);
    if (ci) {
      indexes.set(keyOf(ci[1]), { name: unquote(ci[1]), key: keyOf(ci[1]), table: ci[2].split(".").map(unquote).join("."), raw: norm(stmt) + ";" });
      continue;
    }
    skipped++;
  }
  return { tables, indexes, skipped };
}

export type Dialect = "postgres" | "mysql" | "sqlite";

function q(name: string, d: Dialect) {
  if (/^[a-z_][a-z0-9_]*$/i.test(name)) return name;
  return name
    .split(".")
    .map((p) => (d === "mysql" ? "`" + p + "`" : `"${p}"`))
    .join(".");
}

export function diffSchemas(A: Schema, B: Schema, d: Dialect, L: Record<string, string>) {
  const changes: Change[] = [];
  const sql: string[] = [];
  const desc = (c: Column) => [c.type, c.notNull ? "NOT NULL" : "NULL", c.def !== undefined ? `DEFAULT ${c.def}` : "", c.pk ? "PK" : "", c.unique ? "UNIQUE" : "", c.auto ? "AUTO" : "", c.ref ? `-> ${c.ref}` : ""].filter(Boolean).join(" ");
  for (const [k, t] of A.tables) {
    if (!B.tables.has(k)) {
      changes.push({ k: "del", path: t.name, a: `${t.order.length} ${L.columns}`, note: L.table });
      sql.push(`DROP TABLE ${q(t.name, d)};`);
    }
  }
  for (const [k, t] of B.tables) {
    if (!A.tables.has(k)) {
      changes.push({ k: "add", path: t.name, b: `${t.order.length} ${L.columns}`, note: L.table });
      sql.push(t.raw.replace(/\s*;?\s*$/, ";"));
    }
  }
  for (const [k, ta] of A.tables) {
    const tb = B.tables.get(k);
    if (!tb) continue;
    const T = q(tb.name, d);
    for (const ck of ta.order) {
      if (tb.columns.has(ck)) continue;
      const c = ta.columns.get(ck)!;
      changes.push({ k: "del", path: `${tb.name}.${c.name}`, a: desc(c) });
      sql.push(`ALTER TABLE ${T} DROP COLUMN ${q(c.name, d)};${d === "sqlite" ? " -- " + L.sqliteDrop : ""}`);
    }
    for (const ck of tb.order) {
      if (ta.columns.has(ck)) continue;
      const c = tb.columns.get(ck)!;
      changes.push({ k: "add", path: `${tb.name}.${c.name}`, b: desc(c) });
      sql.push(`ALTER TABLE ${T} ADD COLUMN ${c.raw};`);
    }
    for (const ck of tb.order) {
      const ca = ta.columns.get(ck),
        cb = tb.columns.get(ck)!;
      if (!ca) continue;
      const diffs: string[] = [];
      if (ca.type !== cb.type) diffs.push("type");
      if (ca.notNull !== cb.notNull) diffs.push("null");
      if ((ca.def ?? "") !== (cb.def ?? "")) diffs.push("default");
      if (ca.pk !== cb.pk) diffs.push("pk");
      if (ca.unique !== cb.unique) diffs.push("unique");
      if (ca.auto !== cb.auto) diffs.push("auto");
      if ((ca.ref ?? "") !== (cb.ref ?? "")) diffs.push("ref");
      if (!diffs.length) continue;
      changes.push({ k: "chg", path: `${tb.name}.${cb.name}`, a: desc(ca), b: desc(cb), note: diffs.map((x) => L["f_" + x]).join(", ") });
      const C = q(cb.name, d);
      if (d === "mysql") sql.push(`ALTER TABLE ${T} MODIFY COLUMN ${cb.raw};`);
      else if (d === "sqlite") sql.push(`-- ${L.sqliteAlter.replace("{col}", `${tb.name}.${cb.name}`)}`);
      else {
        if (diffs.includes("type")) sql.push(`ALTER TABLE ${T} ALTER COLUMN ${C} TYPE ${cb.type};`);
        if (diffs.includes("null")) sql.push(`ALTER TABLE ${T} ALTER COLUMN ${C} ${cb.notNull ? "SET" : "DROP"} NOT NULL;`);
        if (diffs.includes("default")) sql.push(cb.def !== undefined ? `ALTER TABLE ${T} ALTER COLUMN ${C} SET DEFAULT ${cb.def};` : `ALTER TABLE ${T} ALTER COLUMN ${C} DROP DEFAULT;`);
        for (const x of diffs.filter((x) => x === "pk" || x === "unique" || x === "auto" || x === "ref")) sql.push(`-- ${L.reviewCol.replace("{col}", `${tb.name}.${cb.name}`).replace("{what}", L["f_" + x])}`);
      }
    }
    // table-level constraints
    const sa = new Set(ta.constraints.map((x) => x.toLowerCase()));
    const sb = new Set(tb.constraints.map((x) => x.toLowerCase()));
    for (const c of ta.constraints)
      if (!sb.has(c.toLowerCase())) {
        changes.push({ k: "del", path: `${tb.name} (${L.constraint})`, a: c });
        const n = ta.named.get(c);
        sql.push(n && d !== "sqlite" ? `ALTER TABLE ${T} DROP CONSTRAINT ${q(n, d)};` : `-- ${L.dropConstraint}: ${c}`);
      }
    for (const c of tb.constraints)
      if (!sa.has(c.toLowerCase())) {
        changes.push({ k: "add", path: `${tb.name} (${L.constraint})`, b: c });
        sql.push(d === "sqlite" ? `-- ${L.addConstraintSqlite}: ${c}` : `ALTER TABLE ${T} ADD ${c};`);
      }
  }
  for (const [k, ix] of A.indexes)
    if (!B.indexes.has(k)) {
      changes.push({ k: "del", path: `${ix.table} (${L.index} ${ix.name})`, a: ix.raw });
      sql.push(d === "mysql" ? `DROP INDEX ${q(ix.name, d)} ON ${q(ix.table, d)};` : `DROP INDEX ${q(ix.name, d)};`);
    }
  for (const [k, ix] of B.indexes) {
    const old = A.indexes.get(k);
    if (!old) {
      changes.push({ k: "add", path: `${ix.table} (${L.index} ${ix.name})`, b: ix.raw });
      sql.push(ix.raw);
    } else if (old.raw.toLowerCase() !== ix.raw.toLowerCase()) {
      changes.push({ k: "chg", path: `${ix.table} (${L.index} ${ix.name})`, a: old.raw, b: ix.raw });
      sql.push(d === "mysql" ? `DROP INDEX ${q(ix.name, d)} ON ${q(ix.table, d)};` : `DROP INDEX ${q(ix.name, d)};`, ix.raw);
    }
  }
  return { changes, sql: sql.join("\n") };
}
