// Storage estimates per engine. These follow each engine's documented on-disk row and
// page layout, simplified: alignment is approximated, TOAST / overflow pages and
// compression are ignored, and page fill is a user-tunable average.

export type Engine = "postgres" | "mysql" | "sqlite" | "sqlserver";
export type SType = "boolean" | "smallint" | "integer" | "bigint" | "real" | "double" | "decimal" | "date" | "timestamp" | "uuid" | "char" | "varchar" | "text" | "json" | "blob";

export const STYPES: SType[] = ["boolean", "smallint", "integer", "bigint", "real", "double", "decimal", "date", "timestamp", "uuid", "char", "varchar", "text", "json", "blob"];
/** Types whose size depends on the data; the user gives an average length in bytes. */
export const VARIABLE: SType[] = ["decimal", "char", "varchar", "text", "json", "blob"];

export type SCol = { name: string; type: SType; avg: number; nullPct: number; pk: boolean };
export type SIndex = { columns: string[] };

export const ENGINE_INFO: Record<Engine, { page: number; usable: number; tableFill: number; indexFill: number }> = {
  postgres: { page: 8192, usable: 8192 - 24, tableFill: 100, indexFill: 90 },
  mysql: { page: 16384, usable: 16384 - 128, tableFill: 94, indexFill: 70 },
  sqlite: { page: 4096, usable: 4096 - 12, tableFill: 100, indexFill: 90 },
  sqlserver: { page: 8192, usable: 8060, tableFill: 100, indexFill: 100 },
};

function fixedSize(t: SType, e: Engine): number | null {
  switch (t) {
    case "boolean":
      return 1;
    case "smallint":
      return 2;
    case "integer":
      return 4;
    case "bigint":
      return 8;
    case "real":
      return 4;
    case "double":
      return 8;
    case "date":
      return e === "mysql" || e === "sqlserver" ? 3 : e === "sqlite" ? 10 : 4;
    case "timestamp":
      return e === "mysql" ? 5 : e === "sqlite" ? 19 : 8;
    case "uuid":
      return e === "sqlite" ? 36 : 16;
    default:
      return null;
  }
}

/** Bytes the value takes in the row, ignoring NULLs. */
export function valueBytes(c: SCol, e: Engine): number {
  const f = fixedSize(c.type, e);
  if (f !== null) {
    if (e === "sqlite" && (c.type === "smallint" || c.type === "integer" || c.type === "bigint" || c.type === "boolean")) return c.type === "boolean" ? 0 : c.type === "smallint" ? 2 : c.type === "integer" ? 3 : 6; // SQLite stores integers in 0-8 bytes by magnitude
    return f;
  }
  const len = Math.max(0, c.avg);
  if (c.type === "char") return len;
  switch (e) {
    case "postgres":
      return len + (len < 127 ? 1 : 4);
    case "mysql":
      return len + (len < 256 ? 1 : 2);
    case "sqlserver":
      return len + 2;
    case "sqlite":
      return len + (len < 60 ? 0 : 1);
  }
}

const align = (n: number, a: number) => Math.ceil(n / a) * a;

export type Estimate = {
  rowBytes: number;
  rowsPerPage: number;
  tableBytes: (rows: number) => number;
  indexes: { label: string; entryBytes: number; bytes: (rows: number) => number; clustered?: boolean }[];
  totalBytes: (rows: number) => number;
  pkClustered: boolean;
  pkIsRowid: boolean;
};

export function estimate(cols: SCol[], idx: SIndex[], e: Engine, tableFillPct: number, indexFillPct: number): Estimate {
  const info = ENGINE_INFO[e];
  const live = (c: SCol) => 1 - Math.min(100, Math.max(0, c.nullPct)) / 100;
  const nullable = cols.filter((c) => c.nullPct > 0).length;
  const varCols = cols.filter((c) => VARIABLE.includes(c.type) && c.type !== "char").length;
  const pk = cols.filter((c) => c.pk);
  const pkBytes = pk.reduce((s, c) => s + valueBytes(c, e), 0);
  const pkIsRowid = e === "sqlite" && pk.length === 1 && ["integer", "bigint", "smallint"].includes(pk[0].type);

  let data = 0;
  for (const c of cols) {
    const fixedInSqlServer = e === "sqlserver" && fixedSize(c.type, e) !== null;
    data += fixedInSqlServer || c.type === "char" ? valueBytes(c, e) : valueBytes(c, e) * live(c);
  }

  let row: number;
  let perRowPageCost: number;
  switch (e) {
    case "postgres": {
      // 23-byte tuple header + null bitmap, padded to 8; data padded to 8; 4-byte line pointer.
      const header = align(23 + (nullable ? Math.ceil(cols.length / 8) : 0), 8);
      row = header + align(data, 8);
      perRowPageCost = row + 4;
      break;
    }
    case "mysql": {
      // COMPACT/DYNAMIC: 5-byte record header, 6-byte trx id, 7-byte roll pointer, 6-byte row id without a PK,
      // 1-2 bytes per variable column length, a null bitmap; page directory adds about 2 bytes per row.
      row = 5 + 13 + (pk.length ? 0 : 6) + varCols * 1.5 + Math.ceil(nullable / 8) + data;
      perRowPageCost = row + 2;
      break;
    }
    case "sqlite": {
      // Cell: payload-length varint, rowid varint, record header (1 byte + 1 per column), payload; 2-byte cell pointer.
      const payload = data - (pkIsRowid ? valueBytes(pk[0], e) : 0);
      row = 2 + 4 + 1 + cols.length + payload;
      perRowPageCost = row + 2;
      break;
    }
    case "sqlserver": {
      // 4-byte header, 2 + null bitmap, 2 + 2 per variable column; 2-byte slot.
      row = 4 + 2 + Math.ceil(cols.length / 8) + (varCols ? 2 + 2 * varCols : 0) + data;
      perRowPageCost = row + 2;
      break;
    }
  }
  const usable = info.usable * (Math.min(100, Math.max(10, tableFillPct)) / 100);
  const rowsPerPage = Math.max(1, Math.floor(usable / perRowPageCost));
  const tableBytes = (rows: number) => Math.ceil(rows / rowsPerPage) * info.page;

  const iFill = Math.min(100, Math.max(10, indexFillPct)) / 100;
  const byName = new Map(cols.map((c) => [c.name.toLowerCase(), c]));
  const keyBytes = (names: string[]) => names.reduce((s, n) => s + (byName.get(n.toLowerCase()) ? valueBytes(byName.get(n.toLowerCase())!, e) : 8), 0);
  const btree = (entry: number) => (rows: number) => {
    const perPage = Math.max(2, Math.floor((info.usable * iFill) / entry));
    const leaves = Math.ceil(rows / perPage);
    // Inner levels add roughly one page per perPage leaves.
    let inner = 0;
    let level = leaves;
    while (level > 1) {
      level = Math.ceil(level / perPage);
      inner += level;
    }
    return (leaves + inner) * info.page;
  };
  const entryFor = (key: number) => {
    switch (e) {
      case "postgres":
        return align(8 + key, 8) + 4; // IndexTuple header + key, padded; line pointer
      case "mysql":
        return 5 + 1 + key + (pk.length ? pkBytes : 6) + 2; // record header + key + PK (row locator) + directory
      case "sqlite":
        return 2 + 1 + 1 + key + 4 + 2; // cell + record header + key + rowid
      case "sqlserver":
        return 1 + 2 + key + (pk.length ? pkBytes : 8) + 2; // header + null bitmap + key + locator + slot
    }
  };

  const indexes: Estimate["indexes"] = [];
  const pkClustered = e === "mysql" || e === "sqlserver";
  if (pk.length && !pkClustered && !pkIsRowid) {
    const entry = entryFor(pkBytes);
    indexes.push({ label: `PRIMARY KEY (${pk.map((c) => c.name).join(", ")})`, entryBytes: entry, bytes: btree(entry) });
  }
  for (const ix of idx) {
    const names = ix.columns.filter(Boolean);
    if (!names.length) continue;
    const entry = entryFor(keyBytes(names));
    indexes.push({ label: `(${names.join(", ")})`, entryBytes: entry, bytes: btree(entry) });
  }
  return {
    rowBytes: Math.round(row),
    rowsPerPage,
    tableBytes,
    indexes,
    totalBytes: (rows) => tableBytes(rows) + indexes.reduce((s, i) => s + i.bytes(rows), 0),
    pkClustered,
    pkIsRowid,
  };
}

/** Maps a SQL type name from DDL to a sizing type and a default average length. */
export function fromSqlType(raw: string): { type: SType; avg: number } {
  const t = raw.toLowerCase();
  const n = Number(/\(\s*(\d+)/.exec(t)?.[1] ?? 0);
  if (/^(bool|boolean|bit\b|tinyint\(1\))/.test(t)) return { type: "boolean", avg: 0 };
  if (/^(tinyint|smallint|int2|smallserial)/.test(t)) return { type: "smallint", avg: 0 };
  if (/^(bigint|int8|bigserial)/.test(t)) return { type: "bigint", avg: 0 };
  if (/^(int|integer|int4|mediumint|serial)/.test(t)) return { type: "integer", avg: 0 };
  if (/^(real|float4|float\b)/.test(t)) return { type: "real", avg: 0 };
  if (/^(double|float8|binary_double)/.test(t)) return { type: "double", avg: 0 };
  if (/^(numeric|decimal|number|money)/.test(t)) return { type: "decimal", avg: 8 };
  if (/^date$/.test(t)) return { type: "date", avg: 0 };
  if (/^(timestamp|datetime|smalldatetime|timestamptz)/.test(t)) return { type: "timestamp", avg: 0 };
  if (/^(uuid|uniqueidentifier)/.test(t)) return { type: "uuid", avg: 0 };
  if (/^(char|nchar|character\b)(?!\s*varying)/.test(t)) return { type: "char", avg: n || 1 };
  if (/^(varchar|nvarchar|character varying|varchar2|nvarchar2|string)/.test(t)) return { type: "varchar", avg: n ? Math.max(1, Math.round(n / 2)) : 32 };
  if (/^(json|jsonb)/.test(t)) return { type: "json", avg: 200 };
  if (/^(bytea|blob|binary|varbinary|longblob|mediumblob|image|raw)/.test(t)) return { type: "blob", avg: 256 };
  if (/^(text|clob|longtext|mediumtext|ntext|tinytext)/.test(t)) return { type: "text", avg: 120 };
  return { type: "varchar", avg: 32 };
}
