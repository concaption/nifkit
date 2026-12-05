// CREATE TABLE parser shared by the sql-to-* tools. Reads MySQL, PostgreSQL, SQLite and SQL Server
// dialects well enough for code generation: columns with types, sizes, NULL / NOT NULL, defaults,
// identity / auto increment, primary keys (inline or table level, composite), unique constraints,
// foreign keys (inline REFERENCES, table level, or ALTER TABLE ... ADD FOREIGN KEY), enums, comments.

export type SqlBase =
  | "smallint"
  | "int"
  | "bigint"
  | "decimal"
  | "float"
  | "double"
  | "bool"
  | "char"
  | "string"
  | "text"
  | "uuid"
  | "date"
  | "time"
  | "datetime"
  | "timestamptz"
  | "json"
  | "binary"
  | "enum"
  | "interval";

export type Column = {
  name: string;
  rawType: string;
  base: SqlBase;
  length?: number;
  precision?: number;
  scale?: number;
  nullable: boolean;
  pk: boolean;
  autoInc: boolean;
  unique: boolean;
  defaultValue?: string;
  comment?: string;
  enumValues?: string[];
  isArray: boolean;
  unsigned: boolean;
};

export type ForeignKey = { columns: string[]; refTable: string; refColumns: string[]; onDelete?: string; onUpdate?: string };
export type Table = { name: string; schema?: string; columns: Column[]; primaryKey: string[]; foreignKeys: ForeignKey[]; uniques: string[][]; comment?: string };

const unquote = (s: string) => s.trim().replace(/^[`"[]|[`"\]]$/g, "");

/** Split on a separator at depth 0, outside quotes. */
function splitTop(s: string, sep = ","): string[] {
  const out: string[] = [];
  let depth = 0;
  let q = "";
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      cur += ch;
      if (ch === q) {
        if (s[i + 1] === q) cur += s[++i];
        else q = "";
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") q = ch;
    else if (ch === "[" && !/\w$/.test(cur.trimEnd())) q = "]";
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (ch === sep && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

function stripComments(sql: string) {
  let out = "";
  let q = "";
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (q) {
      out += ch;
      if (ch === q) q = "";
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      q = ch;
      out += ch;
    } else if (ch === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
      out += "\n";
    } else if (ch === "#" && (i === 0 || sql[i - 1] === "\n")) {
      while (i < sql.length && sql[i] !== "\n") i++;
      out += "\n";
    } else if (ch === "/" && sql[i + 1] === "*") {
      const e = sql.indexOf("*/", i + 2);
      i = e < 0 ? sql.length : e + 1;
      out += " ";
    } else out += ch;
  }
  return out;
}

/** Index of the ")" matching the "(" at `open`. */
function matchParen(s: string, open: number) {
  let depth = 0;
  let q = "";
  for (let i = open; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === q) q = "";
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") q = ch;
    else if (ch === "(") depth++;
    else if (ch === ")" && --depth === 0) return i;
  }
  return -1;
}

const nameList = (s: string) => splitTop(s).map((x) => unquote(x.replace(/\s+(ASC|DESC)\b.*$/i, "").replace(/\(\d+\)$/, "")));
const IDENT = String.raw`(?:\`[^\`]+\`|"[^"]+"|\[[^\]]+\]|[\w$]+)`;
const QNAME = String.raw`${IDENT}(?:\s*\.\s*${IDENT})*`;

function splitName(q: string): { name: string; schema?: string } {
  const parts = (q.match(new RegExp(IDENT, "g")) ?? [q]).map(unquote);
  return parts.length > 1 ? { name: parts[parts.length - 1], schema: parts[parts.length - 2] } : { name: parts[0] };
}

function baseOf(type: string, args: number[], rawArgs: string): { base: SqlBase; autoInc?: boolean } {
  const t = type.toLowerCase().replace(/\s+/g, " ");
  if (/^(small|big)?serial$|^serial[248]$/.test(t)) return { base: t.startsWith("big") || t === "serial8" ? "bigint" : t.startsWith("small") || t === "serial2" ? "smallint" : "int", autoInc: true };
  if (t === "tinyint" && args[0] === 1) return { base: "bool" };
  if (t === "bit" && (args[0] ?? 1) === 1) return { base: "bool" };
  if (/^(bool|boolean)$/.test(t)) return { base: "bool" };
  if (/^(tinyint|smallint|int2|year)$/.test(t)) return { base: "smallint" };
  if (/^(int|integer|mediumint|int4)$/.test(t)) return { base: "int" };
  if (/^(bigint|int8)$/.test(t)) return { base: "bigint" };
  if (/^(decimal|numeric|money|smallmoney|dec|number|fixed)$/.test(t)) return { base: "decimal" };
  if (/^(float4|real|float)$/.test(t)) return { base: t === "float" && (args[0] ?? 0) > 24 ? "double" : "float" };
  if (/^(double|double precision|float8)$/.test(t)) return { base: "double" };
  if (/^(char|nchar|character|bpchar)$/.test(t)) return { base: "char" };
  if (/^(varchar|nvarchar|character varying|varchar2|nvarchar2|citext|string|varying)$/.test(t)) return { base: "string" };
  if (/(text|clob|ntext)$/.test(t) || t === "xml") return { base: "text" };
  if (/^(uuid|uniqueidentifier)$/.test(t)) return { base: "uuid" };
  if (t === "date") return { base: "date" };
  if (/^time( without time zone)?$|^timetz$|^time with time zone$/.test(t)) return { base: "time" };
  if (/^(timestamptz|timestamp with time zone|datetimeoffset)$/.test(t)) return { base: "timestamptz" };
  if (/^(timestamp|datetime|datetime2|smalldatetime|timestamp without time zone)$/.test(t)) return { base: "datetime" };
  if (/^(json|jsonb)$/.test(t)) return { base: "json" };
  if (/(blob|binary|bytea|varbinary|image|raw)$/.test(t) || t === "bit varying" || t === "varbit") return { base: "binary" };
  if (t === "enum" || t === "set") return { base: "enum" };
  if (t === "interval") return { base: "interval" };
  void rawArgs;
  return { base: "string" };
}

export function parseSql(sql: string): Table[] {
  const src = stripComments(sql);
  const tables: Table[] = [];
  const createRe = new RegExp(String.raw`create\s+(?:or\s+replace\s+)?(?:(?:global\s+|local\s+)?(?:temp|temporary|unlogged|virtual)\s+)?table\s+(?:if\s+not\s+exists\s+)?(${QNAME})\s*\(`, "gi");
  let m: RegExpExecArray | null;
  while ((m = createRe.exec(src))) {
    const open = m.index + m[0].length - 1;
    const close = matchParen(src, open);
    if (close < 0) throw new Error(`Missing ")" for table ${unquote(m[1])}`);
    const body = src.slice(open + 1, close);
    const after = /^[^;]*/.exec(src.slice(close + 1))?.[0] ?? "";
    const { name, schema } = splitName(m[1]);
    const table: Table = { name, schema, columns: [], primaryKey: [], foreignKeys: [], uniques: [] };
    const tc = /\bcomment\s*=?\s*'((?:[^']|'')*)'/i.exec(after);
    if (tc) table.comment = tc[1].replace(/''/g, "'");
    for (const item of splitTop(body)) parseItem(item, table);
    for (const c of table.columns) if (c.pk && !table.primaryKey.includes(c.name)) table.primaryKey.push(c.name);
    for (const c of table.columns) if (table.primaryKey.includes(c.name)) (c.pk = true), (c.nullable = false);
    tables.push(table);
    createRe.lastIndex = close;
  }
  // ALTER TABLE x ADD [CONSTRAINT n] FOREIGN KEY (...) REFERENCES y (...) / PRIMARY KEY / UNIQUE
  const alterRe = new RegExp(String.raw`alter\s+table\s+(?:only\s+)?(?:if\s+exists\s+)?(${QNAME})\s+([^;]+)`, "gi");
  while ((m = alterRe.exec(src))) {
    const t = tables.find((x) => x.name === splitName(m![1]).name);
    if (!t) continue;
    for (const part of splitTop(m[2])) {
      const add = /^add\s+(?:constraint\s+\S+\s+)?(.*)$/is.exec(part.trim());
      if (add) parseItem(add[1], t, true);
    }
  }
  return tables;
}

function parseRef(s: string): { refTable: string; refColumns: string[]; onDelete?: string; onUpdate?: string } | null {
  const r = new RegExp(String.raw`references\s+(${QNAME})\s*(?:\(([^)]*)\))?(.*)$`, "is").exec(s);
  if (!r) return null;
  const od = /on\s+delete\s+(cascade|restrict|set\s+null|set\s+default|no\s+action)/i.exec(r[3]);
  const ou = /on\s+update\s+(cascade|restrict|set\s+null|set\s+default|no\s+action)/i.exec(r[3]);
  return { refTable: splitName(r[1]).name, refColumns: r[2] ? nameList(r[2]) : [], onDelete: od?.[1].toUpperCase().replace(/\s+/g, " "), onUpdate: ou?.[1].toUpperCase().replace(/\s+/g, " ") };
}

function parseItem(raw: string, t: Table, alter = false) {
  let item = raw.trim().replace(/^constraint\s+\S+\s+/i, "");
  let mm: RegExpExecArray | null;
  if ((mm = /^primary\s+key\s*(?:clustered|nonclustered)?\s*\(([^)]*)\)/i.exec(item))) {
    t.primaryKey = nameList(mm[1]);
    return;
  }
  if ((mm = /^foreign\s+key\s*(?:\S+\s*)?\(([^)]*)\)\s*(references.*)$/is.exec(item))) {
    const ref = parseRef(mm[2]);
    if (ref) t.foreignKeys.push({ columns: nameList(mm[1]), ...ref });
    return;
  }
  if ((mm = /^unique\s*(?:key|index)?\s*(?:[^(\s]+\s*)?\(([^)]*)\)/i.exec(item))) {
    const cols = nameList(mm[1]);
    if (cols.length === 1) {
      const c = t.columns.find((x) => x.name === cols[0]);
      if (c) c.unique = true;
    } else t.uniques.push(cols);
    return;
  }
  if (/^(key|index|fulltext|spatial|check|exclude|period)\b/i.test(item) || alter) return;
  // Column definition.
  const nm = new RegExp(String.raw`^(${IDENT})\s*`).exec(item);
  if (!nm) return;
  const name = unquote(nm[1]);
  item = item.slice(nm[0].length);
  const tm = /^([a-z_][\w]*(?:\s+(?:varying|precision|without\s+time\s+zone|with\s+time\s+zone))?)(\s*\(([^)]*)\))?(\s*\[\s*\d*\s*\])*/i.exec(item);
  if (!tm) return;
  let typeName = tm[1];
  let rest = item.slice(tm[0].length);
  // "timestamp(3) with time zone": suffix after the size.
  const tz = /^\s*(with|without)\s+time\s+zone/i.exec(rest);
  if (tz) {
    typeName += " " + tz[0].trim();
    rest = rest.slice(tz[0].length);
  }
  const rawArgs = tm[3] ?? "";
  const nums = rawArgs.split(",").map((x) => parseInt(x, 10)).filter((n) => !Number.isNaN(n));
  const isArray = !!tm[4] || /^\s*array\b/i.test(rest);
  const b = baseOf(typeName, nums, rawArgs);
  const col: Column = {
    name,
    rawType: (typeName + (tm[2] ?? "")).trim() + (isArray ? "[]" : ""),
    base: b.base,
    nullable: true,
    pk: false,
    autoInc: !!b.autoInc,
    unique: false,
    isArray,
    unsigned: /\bunsigned\b/i.test(rest),
  };
  if (b.base === "enum") col.enumValues = splitTop(rawArgs).map((v) => v.replace(/^'|'$/g, "").replace(/''/g, "'"));
  else if (b.base === "decimal" || b.base === "double" || b.base === "float") {
    if (nums[0] !== undefined) col.precision = nums[0];
    if (nums[1] !== undefined) col.scale = nums[1];
  } else if (nums[0] !== undefined) col.length = nums[0];
  if (/\bnot\s+null\b/i.test(rest)) col.nullable = false;
  if (/\bprimary\s+key\b/i.test(rest)) (col.pk = true), (col.nullable = false);
  if (/\b(auto_increment|autoincrement|identity|generated\s+(always|by\s+default)\s+as\s+identity)\b/i.test(rest)) col.autoInc = true;
  if (/\bunique\b/i.test(rest)) col.unique = true;
  const def = /\bdefault\s+('(?:[^']|'')*'(?:::[\w ]+)?|\([^)]*(?:\([^)]*\)[^)]*)*\)|[^\s,]+(?:\s*\([^)]*\))?)/i.exec(rest);
  if (def) col.defaultValue = def[1];
  const cm = /\bcomment\s+'((?:[^']|'')*)'/i.exec(rest);
  if (cm) col.comment = cm[1].replace(/''/g, "'");
  const ref = parseRef(rest);
  if (ref) t.foreignKeys.push({ columns: [name], ...ref, refColumns: ref.refColumns.length ? ref.refColumns : ["id"] });
  t.columns.push(col);
}

/** Default literal without quotes/casts, when it is a plain constant. */
export function plainDefault(c: Column): string | null {
  const d = c.defaultValue;
  if (!d) return null;
  const s = /^'((?:[^']|'')*)'(::.*)?$/.exec(d);
  const v = s ? s[1].replace(/''/g, "'") : d;
  if (c.base === "bool" && /^(0|1|b'[01]'|true|false|t|f)$/i.test(v)) return /^(1|true|t|b'1')$/i.test(v) ? "true" : "false";
  if (s) return v;
  if (/^-?\d+(\.\d+)?$/.test(d)) return d;
  if (/^(true|false)$/i.test(d)) return d.toLowerCase();
  return null;
}

export const isNowDefault = (c: Column) => !!c.defaultValue && /^(current_timestamp|now|getdate|sysdate|localtimestamp|getutcdate|sysutcdatetime)\b/i.test(c.defaultValue.replace(/^\(+/, ""));
export const isUuidDefault = (c: Column) => !!c.defaultValue && /(gen_random_uuid|uuid_generate_v4|newid|uuid)\s*\(/i.test(c.defaultValue);

export const SQL_SAMPLE = `CREATE TABLE users (
  id BIGSERIAL PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(120),
  role VARCHAR(20) NOT NULL DEFAULT 'member',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  settings JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMP
);

CREATE TABLE posts (
  id BIGSERIAL PRIMARY KEY,
  author_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  body TEXT,
  tags TEXT[],
  published_on DATE,
  view_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE post_likes (
  post_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  liked_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (post_id, user_id),
  FOREIGN KEY (post_id) REFERENCES posts (id),
  FOREIGN KEY (user_id) REFERENCES users (id)
);
`;
