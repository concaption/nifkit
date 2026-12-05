// Column type inference from sample values, and per-dialect type names / quoting for generated DDL.
export type Dialect = "postgres" | "mysql" | "sqlite" | "sqlserver" | "oracle";
export type Generic = "boolean" | "smallint" | "integer" | "bigint" | "decimal" | "double" | "date" | "timestamp" | "timestamptz" | "time" | "uuid" | "json" | "varchar" | "text";
export const GENERICS: Generic[] = ["boolean", "smallint", "integer", "bigint", "decimal", "double", "date", "timestamp", "timestamptz", "time", "uuid", "json", "varchar", "text"];

export type ColumnInfo = { source: string; name: string; type: Generic; nullable: boolean; maxLen: number; precision: number; scale: number; sample: string; distinct: number; total: number };

const RE = {
  bool: /^(true|false|yes|no|t|f)$/i,
  int: /^[-+]?(0|[1-9]\d*)$/,
  dec: /^[-+]?(0|[1-9]\d*)?\.\d+$|^[-+]?(0|[1-9]\d*)\.\d*$/,
  sci: /^[-+]?\d+(\.\d+)?[eE][-+]?\d+$/,
  date: /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,
  ts: /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?$/,
  tstz: /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?\s*(Z|[+-]\d{2}(:?\d{2})?)$/i,
  time: /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?$/,
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
};

const ORDER: Generic[] = ["boolean", "smallint", "integer", "bigint", "decimal", "double", "date", "timestamp", "timestamptz", "time", "uuid", "json", "varchar", "text"];

function kindOf(v: unknown): { k: Generic; p?: number; s?: number } {
  if (typeof v === "boolean") return { k: "boolean" };
  if (typeof v === "number") {
    if (Number.isInteger(v)) return { k: Math.abs(v) < 32768 ? "smallint" : Math.abs(v) < 2147483648 ? "integer" : "bigint" };
    const [a, b = ""] = String(v).split(".");
    return { k: /e/i.test(String(v)) ? "double" : "decimal", p: a.replace("-", "").length + b.length, s: b.length };
  }
  if (typeof v === "object") return { k: "json" };
  const s = String(v).trim();
  if (RE.bool.test(s)) return { k: "boolean" };
  if (RE.int.test(s)) {
    const n = Number(s);
    if (!Number.isSafeInteger(n) && s.replace(/^[-+]/, "").length > 18) return { k: "decimal", p: s.length, s: 0 };
    return { k: Math.abs(n) < 32768 ? "smallint" : Math.abs(n) < 2147483648 ? "integer" : "bigint" };
  }
  if (RE.dec.test(s)) {
    const [a, b = ""] = s.replace(/^[-+]/, "").split(".");
    return { k: "decimal", p: Math.max(1, a.length) + b.length, s: b.length };
  }
  if (RE.sci.test(s)) return { k: "double" };
  if (RE.date.test(s)) return { k: "date" };
  if (RE.ts.test(s)) return { k: "timestamp" };
  if (RE.tstz.test(s)) return { k: "timestamptz" };
  if (RE.time.test(s)) return { k: "time" };
  if (RE.uuid.test(s)) return { k: "uuid" };
  if (/^[[{]/.test(s)) {
    try {
      JSON.parse(s);
      return { k: "json" };
    } catch {
      /* text */
    }
  }
  return { k: "varchar" };
}

/** Merge two observed kinds into the narrowest type that holds both. */
function merge(a: Generic, b: Generic): Generic {
  if (a === b) return a;
  const ints: Generic[] = ["smallint", "integer", "bigint"];
  if (ints.includes(a) && ints.includes(b)) return ints[Math.max(ints.indexOf(a), ints.indexOf(b))];
  const nums: Generic[] = [...ints, "decimal"];
  if (nums.includes(a) && nums.includes(b)) return "decimal";
  if ((nums.includes(a) || a === "double") && (nums.includes(b) || b === "double")) return "double";
  const times: Generic[] = ["date", "timestamp"];
  if (times.includes(a) && times.includes(b)) return "timestamp";
  if ((a === "timestamptz" && times.includes(b)) || (b === "timestamptz" && times.includes(a))) return "timestamptz";
  return ORDER.indexOf(a) > ORDER.indexOf(b) && (a === "text" || a === "varchar") ? a : "varchar";
}

export function snake(s: string) {
  const out = s
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
  return /^\d/.test(out) ? "c_" + out : out || "column";
}

export function inferColumns(header: string[], rows: unknown[][], toSnake: boolean): ColumnInfo[] {
  const used = new Set<string>();
  return header.map((h, i) => {
    let type: Generic | null = null;
    let nullable = false;
    let maxLen = 0;
    let precision = 0;
    let scale = 0;
    let sample = "";
    const seen = new Set<string>();
    for (const r of rows) {
      const v = r[i];
      if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) {
        nullable = true;
        continue;
      }
      const str = typeof v === "object" ? JSON.stringify(v) : String(v);
      if (!sample) sample = str;
      if (seen.size < 10000) seen.add(str);
      maxLen = Math.max(maxLen, [...str].length);
      const k = kindOf(v);
      if (k.k === "decimal") {
        scale = Math.max(scale, k.s ?? 0);
        precision = Math.max(precision, (k.p ?? 0) - (k.s ?? 0));
      } else if (k.k === "smallint" || k.k === "integer" || k.k === "bigint") precision = Math.max(precision, str.replace(/^[-+]/, "").length);
      type = type ? merge(type, k.k) : k.k;
    }
    let name = toSnake ? snake(h) : h.trim() || `column_${i + 1}`;
    const base = name;
    let n = 2;
    while (used.has(name.toLowerCase())) name = `${base}_${n++}`;
    used.add(name.toLowerCase());
    const t: Generic = type ?? "varchar";
    return { source: h, name, type: t === "varchar" && maxLen > 1000 ? "text" : t, nullable: nullable || !type, maxLen, precision: precision + scale, scale, sample, distinct: seen.size, total: rows.length };
  });
}

function niceLen(n: number) {
  for (const x of [10, 20, 50, 100, 255, 500, 1000]) if (n <= x) return x;
  return n;
}

export function typeName(c: ColumnInfo, d: Dialect, exactLen = false): string {
  const len = Math.max(1, exactLen ? c.maxLen : niceLen(c.maxLen));
  const p = Math.min(38, Math.max(c.precision, c.scale + 1, 1));
  const s = c.scale;
  const m: Record<Generic, Record<Dialect, string>> = {
    boolean: { postgres: "BOOLEAN", mysql: "BOOLEAN", sqlite: "INTEGER", sqlserver: "BIT", oracle: "NUMBER(1)" },
    smallint: { postgres: "SMALLINT", mysql: "SMALLINT", sqlite: "INTEGER", sqlserver: "SMALLINT", oracle: "NUMBER(5)" },
    integer: { postgres: "INTEGER", mysql: "INT", sqlite: "INTEGER", sqlserver: "INT", oracle: "NUMBER(10)" },
    bigint: { postgres: "BIGINT", mysql: "BIGINT", sqlite: "INTEGER", sqlserver: "BIGINT", oracle: "NUMBER(19)" },
    decimal: { postgres: `NUMERIC(${p},${s})`, mysql: `DECIMAL(${p},${s})`, sqlite: "NUMERIC", sqlserver: `DECIMAL(${p},${s})`, oracle: `NUMBER(${p},${s})` },
    double: { postgres: "DOUBLE PRECISION", mysql: "DOUBLE", sqlite: "REAL", sqlserver: "FLOAT", oracle: "BINARY_DOUBLE" },
    date: { postgres: "DATE", mysql: "DATE", sqlite: "TEXT", sqlserver: "DATE", oracle: "DATE" },
    timestamp: { postgres: "TIMESTAMP", mysql: "DATETIME", sqlite: "TEXT", sqlserver: "DATETIME2", oracle: "TIMESTAMP" },
    timestamptz: { postgres: "TIMESTAMPTZ", mysql: "DATETIME", sqlite: "TEXT", sqlserver: "DATETIMEOFFSET", oracle: "TIMESTAMP WITH TIME ZONE" },
    time: { postgres: "TIME", mysql: "TIME", sqlite: "TEXT", sqlserver: "TIME", oracle: "VARCHAR2(16)" },
    uuid: { postgres: "UUID", mysql: "CHAR(36)", sqlite: "TEXT", sqlserver: "UNIQUEIDENTIFIER", oracle: "CHAR(36)" },
    json: { postgres: "JSONB", mysql: "JSON", sqlite: "TEXT", sqlserver: "NVARCHAR(MAX)", oracle: "CLOB" },
    varchar: { postgres: `VARCHAR(${len})`, mysql: `VARCHAR(${len})`, sqlite: "TEXT", sqlserver: `NVARCHAR(${len > 4000 ? "MAX" : len})`, oracle: len > 4000 ? "CLOB" : `VARCHAR2(${len} CHAR)` },
    text: { postgres: "TEXT", mysql: "TEXT", sqlite: "TEXT", sqlserver: "NVARCHAR(MAX)", oracle: "CLOB" },
  };
  return m[c.type][d];
}

const RESERVED = new Set(
  "add all alter and any as asc between by case check column constraint create cross current_date current_time current_timestamp database default delete desc distinct drop else end exists foreign from full grant group having in index inner insert intersect into is join key left like limit not null number offset on or order outer primary references right row rows select session set size table then to top union unique update user using values view when where with comment date level mode uid file order range type value key".split(" "),
);

export function quoteIdent(name: string, d: Dialect, force = false) {
  const simple = /^[a-z_][a-z0-9_]*$/.test(name) && !RESERVED.has(name);
  if (simple && !force) return name;
  if (d === "mysql") return "`" + name.replace(/`/g, "``") + "`";
  if (d === "sqlserver") return "[" + name.replace(/]/g, "]]") + "]";
  return `"${name.replace(/"/g, '""')}"`;
}

export function identityColumn(d: Dialect, name: string) {
  return {
    postgres: `${name} BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY`,
    mysql: `${name} BIGINT AUTO_INCREMENT PRIMARY KEY`,
    sqlite: `${name} INTEGER PRIMARY KEY AUTOINCREMENT`,
    sqlserver: `${name} BIGINT IDENTITY(1,1) PRIMARY KEY`,
    oracle: `${name} NUMBER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY`,
  }[d];
}

export function literal(v: unknown, c: ColumnInfo, d: Dialect): string {
  if (v === null || v === undefined || (typeof v === "string" && v.trim() === "" && c.type !== "varchar" && c.type !== "text")) return "NULL";
  if (typeof v === "string" && v === "" ) return "''";
  if (c.type === "boolean") {
    const t = typeof v === "boolean" ? v : /^(true|yes|t|1)$/i.test(String(v).trim());
    return d === "postgres" || d === "mysql" ? (t ? "TRUE" : "FALSE") : t ? "1" : "0";
  }
  if (["smallint", "integer", "bigint", "decimal", "double"].includes(c.type)) return String(v).trim();
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  const q = `'${s.replace(/'/g, "''")}'`;
  if (d === "oracle" && c.type === "date") return `DATE ${q}`;
  if (d === "oracle" && (c.type === "timestamp" || c.type === "timestamptz")) return `TIMESTAMP '${s.replace("T", " ").replace(/Z$/i, "")}'`;
  if (d === "sqlserver" && (c.type === "varchar" || c.type === "text" || c.type === "json")) return "N" + q;
  if (d === "mysql") return q.replace(/\\/g, "\\\\");
  return q;
}
