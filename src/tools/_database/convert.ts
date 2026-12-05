// MySQL <-> PostgreSQL and Oracle -> PostgreSQL converters. Rule based: they handle DDL, common functions
// and syntax, and report what still needs a human (notes are translation keys with counts).
import { ID, QID, STR, createTableParts, identName, isStrTok, protect, restore, rewriteCall, splitColumn, splitTopLevel, statements, type Protected } from "./dialect";

export type Notes = Map<string, number>;
export type Result = { sql: string; notes: [string, number][] };
const note = (n: Notes, k: string) => n.set(k, (n.get(k) ?? 0) + 1);

const pgIdent = (name: string, lower: boolean) => {
  if (lower && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !PG_RESERVED.has(name.toLowerCase())) return name.toLowerCase();
  return `"${name.replace(/"/g, '""')}"`;
};
const PG_RESERVED = new Set("all analyse analyze and any array as asc asymmetric both case cast check collate column constraint create current_catalog current_date current_role current_time current_timestamp current_user default deferrable desc distinct do else end except false fetch for foreign from grant group having in initially intersect into lateral leading limit localtime localtimestamp not null offset on only or order placing primary references returning select session_user some symmetric table then to trailing true union unique user using variadic when where window with authorization binary collation concurrently cross freeze full ilike inner is isnull join left like natural notnull outer overlaps right similar tablesample verbose".split(" "));

// ---------------------------------------------------------------- MySQL -> PostgreSQL

export type MyPgOpts = { identity: "identity" | "serial"; tinyintBool: boolean; jsonb: boolean; lowerIdents: boolean; enumCheck: boolean };

function myTypeToPg(type: string, unsigned: boolean, o: MyPgOpts, notes: Notes): string {
  const t = type.trim();
  const m = /^(\w+)\s*(\(([^)]*)\))?\s*(.*)$/i.exec(t);
  if (!m) return t;
  const base = m[1].toLowerCase();
  const args = m[3];
  const rest = m[4] ? " " + m[4] : "";
  switch (base) {
    case "tinyint":
      if (args === "1" && o.tinyintBool) return "BOOLEAN";
      return "SMALLINT";
    case "smallint":
      return unsigned ? "INTEGER" : "SMALLINT";
    case "mediumint":
      return "INTEGER";
    case "int":
    case "integer":
      return unsigned ? "BIGINT" : "INTEGER";
    case "bigint":
      if (unsigned) note(notes, "nBigUnsigned");
      return unsigned ? "NUMERIC(20)" : "BIGINT";
    case "double":
      return "DOUBLE PRECISION";
    case "float":
      return args && Number(args.split(",")[0]) > 24 ? "DOUBLE PRECISION" : "REAL";
    case "decimal":
    case "numeric":
    case "dec":
    case "fixed":
      return `NUMERIC${args ? `(${args})` : ""}`;
    case "datetime":
      return `TIMESTAMP${args ? `(${args})` : ""}`;
    case "timestamp":
      return `TIMESTAMP${args ? `(${args})` : ""}`;
    case "year":
      return "SMALLINT";
    case "tinytext":
    case "mediumtext":
    case "longtext":
    case "text":
      return "TEXT";
    case "tinyblob":
    case "blob":
    case "mediumblob":
    case "longblob":
    case "binary":
    case "varbinary":
      return "BYTEA";
    case "json":
      return o.jsonb ? "JSONB" : "JSON";
    case "bit":
      return !args || args === "1" ? "BOOLEAN" : `BIT(${args})`;
    case "set":
      note(notes, "nSet");
      return "TEXT";
    case "geometry":
    case "point":
    case "polygon":
    case "linestring":
      note(notes, "nSpatial");
      return base.toUpperCase();
    case "char":
    case "varchar":
      return `${base.toUpperCase()}${args ? `(${args})` : ""}`;
    default:
      return base.toUpperCase() + (args !== undefined ? `(${args})` : "") + rest;
  }
}

const MY_STOP = /^(NOT\b|NULL\b|DEFAULT\b|AUTO_INCREMENT\b|PRIMARY\b|UNIQUE\b|KEY\b|COMMENT\b|REFERENCES\b|CHECK\b|CONSTRAINT\b|COLLATE\b|CHARACTER\b|CHARSET\b|ON\s+UPDATE\b|GENERATED\b|AS\b|UNSIGNED\b|SIGNED\b|ZEROFILL\b|INVISIBLE\b|VISIBLE\b|STORED\b|VIRTUAL\b|SRID\b)/i;

function mysqlCreateTable(p: Protected, stmt: string, o: MyPgOpts, notes: Notes, after: string[]): string {
  const parts = createTableParts(stmt);
  if (!parts) return stmt;
  const tname = parts.name;
  const items = splitTopLevel(parts.body);
  const out: string[] = [];
  const tableNameOut = (x: string) => x;
  for (const raw of items) {
    const item = raw.trim();
    if (!item) continue;
    const head = item.split(/\s+/)[0].toUpperCase();
    let m: RegExpExecArray | null;
    if ((m = new RegExp(`^(?:FULLTEXT|SPATIAL)\\s+(?:KEY|INDEX)\\s*(${ID})?\\s*\\((.*)\\)`, "is").exec(item))) {
      note(notes, "nFulltext");
      const cols = splitTopLevel(m[2]).map((c) => c.trim().replace(/\(\d+\)/, ""));
      after.push(`CREATE INDEX ${m[1] ?? "idx_fts"} ON ${tableNameOut(tname)} USING gin (to_tsvector('simple', ${cols.join(" || ' ' || ")}));`);
      continue;
    }
    if ((m = new RegExp(`^(?:KEY|INDEX)\\s*(${ID})?\\s*(?:USING\\s+\\w+\\s*)?\\((.*)\\)`, "is").exec(item))) {
      const cols = splitTopLevel(m[2]).map((c) => c.trim().replace(/\(\d+\)/, ""));
      after.push(`CREATE INDEX ${m[1] ?? ""}${m[1] ? " " : ""}ON ${tname} (${cols.join(", ")});`);
      continue;
    }
    if ((m = new RegExp(`^(?:CONSTRAINT\\s+(${ID})\\s+)?UNIQUE\\s+(?:KEY|INDEX)?\\s*(${ID})?\\s*(?:USING\\s+\\w+\\s*)?\\((.*)\\)`, "is").exec(item))) {
      const cols = splitTopLevel(m[3]).map((c) => c.trim().replace(/\(\d+\)/, ""));
      const cname = m[1] ?? m[2];
      out.push(`${cname ? `CONSTRAINT ${cname} ` : ""}UNIQUE (${cols.join(", ")})`);
      continue;
    }
    if (head === "PRIMARY" || head === "CONSTRAINT" || head === "FOREIGN" || head === "CHECK") {
      out.push(item.replace(/\s+USING\s+BTREE/gi, "").replace(/\(\s*(\S+?)\s*\(\d+\)\s*\)/g, "($1)"));
      continue;
    }
    // Column definition
    const col = splitColumn(item, MY_STOP);
    if (!col) {
      out.push(item);
      continue;
    }
    const [name] = col;
    let [, type, rest] = col;
    const unsigned = /\bUNSIGNED\b/i.test(rest);
    if (unsigned) note(notes, "nUnsigned");
    rest = rest.replace(/\s*\bUNSIGNED\b|\s*\bSIGNED\b|\s*\bZEROFILL\b/gi, "");
    rest = rest.replace(/\s*\bCHARACTER\s+SET\s+\w+|\s*\bCHARSET\s+\w+|\s*\bCOLLATE\s+\w+/gi, "");
    let checkEnum = "";
    if (/^enum\s*\(/i.test(type)) {
      const vals = splitTopLevel(type.slice(type.indexOf("(") + 1, type.lastIndexOf(")"))).map((v) => v.trim());
      const maxLen = Math.max(1, ...vals.map((v) => (isStrTok(v) ? p.strings[Number(v.trim().slice(1, -1))].length : 10)));
      type = `VARCHAR(${maxLen})`;
      if (o.enumCheck) checkEnum = ` CHECK (${name} IN (${vals.join(", ")}))`;
      note(notes, "nEnum");
    } else type = myTypeToPg(type, unsigned, o, notes);
    if (/\bON\s+UPDATE\s+CURRENT_TIMESTAMP(\(\d*\))?/i.test(rest)) {
      rest = rest.replace(/\s*\bON\s+UPDATE\s+CURRENT_TIMESTAMP(\(\d*\))?/gi, "");
      note(notes, "nOnUpdate");
    }
    const cm = new RegExp(`\\s*\\bCOMMENT\\s+(${STR})`, "i").exec(rest);
    if (cm) {
      after.push(`COMMENT ON COLUMN ${tname}.${name} IS ${cm[1]};`);
      rest = rest.replace(cm[0], "");
    }
    if (/\bAUTO_INCREMENT\b/i.test(rest)) {
      rest = rest.replace(/\s*\bAUTO_INCREMENT\b/gi, "");
      if (o.identity === "serial") type = /BIGINT|NUMERIC/.test(type) ? "BIGSERIAL" : /SMALLINT/.test(type) ? "SMALLSERIAL" : "SERIAL";
      else rest = " GENERATED BY DEFAULT AS IDENTITY" + rest;
    }
    if (type === "BOOLEAN") {
      rest = rest.replace(new RegExp(`(DEFAULT\\s+)(?:(${STR})|b?'?([01])'?)`, "i"), (mm, d, s, n) => {
        const v = s ? p.strings[Number(s.slice(1, -1))] : n;
        return v === "1" ? d + "TRUE" : v === "0" ? d + "FALSE" : mm;
      });
    }
    // Zero dates are not valid in PostgreSQL.
    rest = rest.replace(new RegExp(`DEFAULT\\s+(${STR})`, "i"), (mm, s) => {
      if (/^0000-00-00/.test(p.strings[Number(s.slice(1, -1))])) {
        note(notes, "nZeroDate");
        return "DEFAULT NULL";
      }
      return mm;
    });
    rest = rest.replace(/\bCURRENT_TIMESTAMP\(\)/gi, "CURRENT_TIMESTAMP");
    out.push(`${name} ${type}${rest.replace(/\s+$/, "")}${checkEnum}`);
  }
  // Table options
  let tail = parts.tail;
  const tc = new RegExp(`\\bCOMMENT\\s*=?\\s*(${STR})`, "i").exec(tail);
  if (tc) after.unshift(`COMMENT ON TABLE ${tname} IS ${tc[1]};`);
  if (/\bPARTITION\s+BY\b/i.test(tail)) note(notes, "nPartition");
  tail = tail.replace(/\)?\s*[^;]*/, (opts) => (/(ENGINE|CHARSET|COLLATE|AUTO_INCREMENT|ROW_FORMAT|COMMENT|PARTITION)/i.test(opts) ? "" : opts));
  return `${parts.head}${parts.name} (\n  ${out.join(",\n  ")}\n)${tail.trim() === ";" || !tail.trim() ? ";" : tail}`;
}

export function mysqlToPostgres(sql: string, o: MyPgOpts): Result {
  const notes: Notes = new Map();
  const p = protect(sql, { identQuotes: "`", stringQuotes: "'\"", backslash: true, hashComments: true });
  // MySQL executable comments (/*!40101 SET ... */) are dropped with their semicolon.
  p.comments.forEach((cm, i) => {
    if (/^\/\*!/.test(cm)) p.comments[i] = "";
  });
  const out: string[] = [];
  for (let stmt of statements(p.code)) {
    const after: string[] = [];
    const bare = stmt.replace(new RegExp(`${String.fromCharCode(0xe002)}\\d+${String.fromCharCode(0xe002)}`, "g"), "").trim();
    if (!bare || bare === ";") {
      out.push(stmt.replace(/;\s*$/, ""));
      continue;
    }
    if (/^(SET\s+(NAMES|FOREIGN_KEY_CHECKS|UNIQUE_CHECKS|SQL_MODE|TIME_ZONE|CHARACTER_SET|@|SESSION|GLOBAL|AUTOCOMMIT)|LOCK\s+TABLES|UNLOCK\s+TABLES|DELIMITER)/i.test(bare)) {
      note(notes, "nDroppedSession");
      continue;
    }
    if (/^USE\s+/i.test(bare)) {
      note(notes, "nUse");
      out.push(stmt.replace(/USE\s+(\S+?)\s*;/i, "-- USE $1; (connect to this database instead)"));
      continue;
    }
    if (/^CREATE\s+(TEMPORARY\s+)?TABLE/i.test(bare) && createTableParts(stmt)) stmt = mysqlCreateTable(p, stmt, o, notes, after);
    if (/^(CREATE\s+(DEFINER\s*=\s*\S+\s+)?(PROCEDURE|FUNCTION|TRIGGER|EVENT))/i.test(bare)) note(notes, "nRoutine");
    // ALTER TABLE ... MODIFY [COLUMN] col type
    stmt = stmt.replace(new RegExp(`\\bMODIFY\\s+(?:COLUMN\\s+)?(${ID})\\s+([\\w]+(?:\\s*\\([^)]*\\))?)`, "gi"), (_, c, t) => `ALTER COLUMN ${c} TYPE ${myTypeToPg(t, false, o, notes)}`);
    if (/\bCHANGE\s+(COLUMN\s+)?/i.test(stmt) && /^ALTER/i.test(bare)) note(notes, "nChange");
    stmt = stmt.replace(/\bENGINE\s*=\s*\w+/gi, "");
    // Functions and operators
    stmt = stmt.replace(/\bIFNULL\s*\(/gi, "COALESCE(");
    stmt = stmt.replace(/\b(CURDATE|CURRENT_DATE)\s*\(\s*\)/gi, "CURRENT_DATE").replace(/\b(CURTIME|CURRENT_TIME)\s*\(\s*\)/gi, "CURRENT_TIME");
    stmt = stmt.replace(/\bRAND\s*\(\s*\)/gi, "RANDOM()").replace(/\bLCASE\s*\(/gi, "LOWER(").replace(/\bUCASE\s*\(/gi, "UPPER(");
    stmt = stmt.replace(/\bDATABASE\s*\(\s*\)/gi, "CURRENT_DATABASE()").replace(/\bLAST_INSERT_ID\s*\(\s*\)/gi, "LASTVAL()");
    stmt = stmt.replace(/\bUTC_TIMESTAMP\s*\(\s*\)/gi, "(NOW() AT TIME ZONE 'UTC')");
    stmt = rewriteCall(stmt, "UNIX_TIMESTAMP", (a) => (a.length === 1 && a[0] ? `EXTRACT(EPOCH FROM ${a[0]})::BIGINT` : a.length === 1 ? "EXTRACT(EPOCH FROM NOW())::BIGINT" : null));
    stmt = rewriteCall(stmt, "FROM_UNIXTIME", (a) => (a.length === 1 ? `TO_TIMESTAMP(${a[0]})` : null));
    stmt = rewriteCall(stmt, "IF", (a) => (a.length === 3 ? `CASE WHEN ${a[0]} THEN ${a[1]} ELSE ${a[2]} END` : null));
    stmt = rewriteCall(stmt, "LOCATE", (a) => (a.length === 2 ? `POSITION(${a[0]} IN ${a[1]})` : null));
    stmt = rewriteCall(stmt, "GROUP_CONCAT", (a) => {
      let body = a.join(", ");
      let sep = "','";
      const sm = new RegExp(`\\s+SEPARATOR\\s+(${STR})\\s*$`, "i").exec(body);
      if (sm) {
        sep = sm[1];
        body = body.slice(0, sm.index);
      }
      let order = "";
      const om = /\s+ORDER\s+BY\s+([\s\S]+)$/i.exec(body);
      if (om) {
        order = ` ORDER BY ${om[1]}`;
        body = body.slice(0, om.index);
      }
      const distinct = /^DISTINCT\s+/i.test(body);
      body = body.replace(/^DISTINCT\s+/i, "");
      return `STRING_AGG(${distinct ? "DISTINCT " : ""}(${body})::TEXT, ${sep}${order})`;
    });
    for (const fn of ["DATE_ADD", "DATE_SUB", "ADDDATE", "SUBDATE"]) {
      stmt = rewriteCall(stmt, fn, (a) => {
        const im = /^INTERVAL\s+(.+?)\s+(MICROSECOND|SECOND|MINUTE|HOUR|DAY|WEEK|MONTH|QUARTER|YEAR)$/i.exec(a[1] ?? "");
        if (a.length !== 2 || !im) return null;
        const op = /SUB/i.test(fn) ? "-" : "+";
        const n = im[1].trim();
        const unit = im[2].toLowerCase();
        return /^-?\d+(\.\d+)?$/.test(n) ? `(${a[0]} ${op} INTERVAL '${n} ${unit}')` : `(${a[0]} ${op} (${n}) * INTERVAL '1 ${unit}')`;
      });
    }
    if (/\bDATE_FORMAT\s*\(|\bSTR_TO_DATE\s*\(/i.test(stmt)) note(notes, "nDateFormat");
    stmt = stmt.replace(/\bCAST\s*\(([^()]*?)\s+AS\s+(UNSIGNED|SIGNED)(\s+INTEGER)?\s*\)/gi, "CAST($1 AS BIGINT)");
    stmt = stmt.replace(/\bCAST\s*\(([^()]*?)\s+AS\s+CHAR(\s*\(\d+\))?\s*\)/gi, "CAST($1 AS TEXT)");
    stmt = stmt.replace(/\bCAST\s*\(([^()]*?)\s+AS\s+DATETIME\s*\)/gi, "CAST($1 AS TIMESTAMP)");
    stmt = stmt.replace(/<=>/g, "IS NOT DISTINCT FROM");
    stmt = stmt.replace(/\bNOT\s+(?:REGEXP|RLIKE)\b/gi, "!~*").replace(/\b(?:REGEXP|RLIKE)\b/gi, "~*");
    // LIMIT offset, count
    stmt = stmt.replace(/\bLIMIT\s+(\d+|\?)\s*,\s*(\d+|\?)/gi, "LIMIT $2 OFFSET $1");
    // INSERT IGNORE / ON DUPLICATE KEY UPDATE / REPLACE INTO
    if (/^INSERT\s+IGNORE\b/i.test(bare)) {
      stmt = stmt.replace(/\bINSERT\s+IGNORE\b/i, "INSERT").replace(/\s*;\s*$/, "\nON CONFLICT DO NOTHING;");
      if (!/;\s*$/.test(stmt)) stmt += "\nON CONFLICT DO NOTHING";
    }
    if (/\bON\s+DUPLICATE\s+KEY\s+UPDATE\b/i.test(stmt)) {
      note(notes, "nUpsert");
      stmt = stmt.replace(/\bON\s+DUPLICATE\s+KEY\s+UPDATE\b/i, "ON CONFLICT (/* key columns */) DO UPDATE SET");
      stmt = stmt.replace(new RegExp(`\\bVALUES\\s*\\(\\s*(${ID})\\s*\\)`, "gi"), "EXCLUDED.$1");
    }
    if (/^REPLACE\s+INTO\b/i.test(bare)) {
      note(notes, "nReplace");
      stmt = stmt.replace(/\bREPLACE\s+INTO\b/i, "INSERT INTO").replace(/\s*;\s*$/, "\nON CONFLICT (/* key columns */) DO UPDATE SET /* column = EXCLUDED.column */;");
    }
    if (/\b0x[0-9a-f]+\b/i.test(stmt)) note(notes, "nHex");
    if (/\bSHOW\s+(TABLES|COLUMNS|DATABASES|CREATE)\b/i.test(bare)) note(notes, "nShow");
    out.push(stmt + (after.length ? "\n" + after.join("\n") : ""));
  }
  const code = out.join("");
  const result = restore(p, code, {
    ident: (n) => pgIdent(n, o.lowerIdents),
    str: (s) => {
      // MySQL backslash escapes -> standard strings, or E'' when real escapes remain.
      const simple = s.replace(/\\'/g, "''").replace(/\\"/g, '"');
      if (/\\[^\\]/.test(simple.replace(/\\\\/g, ""))) return `E'${s.replace(/\\"/g, '"').replace(/(?<!\\)''/g, "\\'")}'`;
      return `'${simple.replace(/\\\\/g, "\\")}'`;
    },
  });
  return { sql: tidy(result), notes: [...notes] };
}

// ---------------------------------------------------------------- PostgreSQL -> MySQL

export type PgMyOpts = { stripSchema: boolean; boolAsTinyint: boolean };

function pgTypeToMy(type: string, enums: Map<string, string>, notes: Notes): { type: string; auto: boolean } {
  let t = type.trim();
  let auto = false;
  const arr = /\[\s*\]$/.test(t) || /\bARRAY\b/i.test(t);
  if (arr) {
    note(notes, "nArray");
    return { type: "JSON", auto };
  }
  const lower = t.toLowerCase().replace(/\s+/g, " ");
  const m = /^([a-z_][\w ]*?)\s*(\(([^)]*)\))?(\s+with(out)? time zone)?$/.exec(lower.replace(/^"?(?:pg_catalog|public)"?\./, ""));
  if (!m) return { type: t, auto };
  const base = m[1].trim();
  const args = m[3];
  const tz = m[4] && !m[5];
  const enumKey = base.replace(/"/g, "");
  if (enums.has(enumKey)) return { type: enums.get(enumKey)!, auto };
  switch (base) {
    case "serial":
    case "serial4":
      return { type: "INT", auto: true };
    case "bigserial":
    case "serial8":
      return { type: "BIGINT", auto: true };
    case "smallserial":
    case "serial2":
      return { type: "SMALLINT", auto: true };
    case "integer":
    case "int":
    case "int4":
      return { type: "INT", auto };
    case "int8":
      return { type: "BIGINT", auto };
    case "int2":
      return { type: "SMALLINT", auto };
    case "boolean":
    case "bool":
      return { type: "TINYINT(1)", auto };
    case "character varying":
    case "varchar":
      if (!args) note(notes, "nVarcharLen");
      return { type: `VARCHAR(${args ?? 255})`, auto };
    case "character":
    case "char":
    case "bpchar":
      return { type: `CHAR(${args ?? 1})`, auto };
    case "text":
    case "citext":
    case "name":
      return { type: base === "citext" ? "VARCHAR(255)" : "TEXT", auto };
    case "bytea":
      return { type: "LONGBLOB", auto };
    case "timestamp":
      if (tz) note(notes, "nTimestamptz");
      return { type: `DATETIME${args ? `(${args})` : ""}`, auto };
    case "timestamptz":
      note(notes, "nTimestamptz");
      return { type: `DATETIME${args ? `(${args})` : ""}`, auto };
    case "time":
    case "timetz":
      return { type: `TIME${args ? `(${args})` : ""}`, auto };
    case "double precision":
    case "float8":
      return { type: "DOUBLE", auto };
    case "real":
    case "float4":
      return { type: "FLOAT", auto };
    case "numeric":
    case "decimal":
      return { type: `DECIMAL${args ? `(${args})` : "(65,30)"}`, auto };
    case "money":
      return { type: "DECIMAL(19,4)", auto };
    case "uuid":
      return { type: "CHAR(36)", auto };
    case "json":
    case "jsonb":
      return { type: "JSON", auto };
    case "inet":
    case "cidr":
      return { type: "VARCHAR(43)", auto };
    case "macaddr":
      return { type: "VARCHAR(17)", auto };
    case "interval":
      note(notes, "nInterval");
      return { type: "VARCHAR(255)", auto };
    case "tsvector":
    case "xml":
      note(notes, "nPgOnlyType");
      return { type: "LONGTEXT", auto };
    case "date":
      return { type: "DATE", auto };
    case "smallint":
      return { type: "SMALLINT", auto };
    case "bigint":
      return { type: "BIGINT", auto };
    default:
      return { type: t, auto };
  }
}

const PG_STOP = /^(NOT\b|NULL\b|DEFAULT\b|PRIMARY\b|UNIQUE\b|REFERENCES\b|CHECK\b|CONSTRAINT\b|COLLATE\b|GENERATED\b)/i;

function pgDefault(def: string, notes: Notes): string {
  let d = def.replace(/::[\w ]+(\[\])?/g, "").trim();
  if (/^now\(\)$|^CURRENT_TIMESTAMP(\(\d*\))?$|^LOCALTIMESTAMP$|^transaction_timestamp\(\)$/i.test(d)) return "CURRENT_TIMESTAMP";
  if (/^gen_random_uuid\(\)$|^uuid_generate_v4\(\)$/i.test(d)) return "(UUID())";
  if (/^true$/i.test(d)) return "1";
  if (/^false$/i.test(d)) return "0";
  if (/^'\{\}'$|^'\[\]'$/.test(d)) note(notes, "nArray");
  if (/\(/.test(d) && !/^\(/.test(d)) d = `(${d})`;
  return d;
}

function pgCreateTable(p: Protected, stmt: string, enums: Map<string, string>, notes: Notes, o: PgMyOpts): string {
  const parts = createTableParts(stmt);
  if (!parts) return stmt;
  const out: string[] = [];
  for (const raw of splitTopLevel(parts.body)) {
    const item = raw.trim();
    if (!item) continue;
    const head = item.split(/\s+/)[0].toUpperCase();
    if (["PRIMARY", "CONSTRAINT", "FOREIGN", "UNIQUE", "CHECK", "EXCLUDE", "LIKE"].includes(head)) {
      if (head === "EXCLUDE") {
        note(notes, "nExclude");
        continue;
      }
      out.push(item.replace(/\bDEFERRABLE(\s+INITIALLY\s+(DEFERRED|IMMEDIATE))?/gi, "").replace(/\s+NOT\s+DEFERRABLE/gi, "").trim());
      continue;
    }
    const col = splitColumn(item, PG_STOP);
    if (!col) {
      out.push(item);
      continue;
    }
    const [name, type] = col;
    let rest = col[2];
    const conv = pgTypeToMy(type, enums, notes);
    let auto = conv.auto;
    if (/\bGENERATED\s+(ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY(\s*\([^)]*\))?/i.test(rest)) {
      rest = rest.replace(/\s*\bGENERATED\s+(ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY(\s*\([^)]*\))?/i, "");
      auto = true;
    }
    if (/\bGENERATED\s+ALWAYS\s+AS\s*\(/i.test(rest)) rest = rest.replace(/\bSTORED\b/i, "STORED");
    // DEFAULT expr (up to the next keyword)
    rest = rest.replace(/\bDEFAULT\s+((?:\([^)]*\)|nextval\([^)]*\)|[^\s,]+(?:\([^)]*\))?)(?:::[\w ]+?(?=\s|$|,))?)/i, (m, d) => {
      if (/^nextval/i.test(d)) {
        auto = true;
        return "";
      }
      return "DEFAULT " + pgDefault(m.slice(m.search(/\s/) + 1), notes);
    });
    if (auto && !/NOT\s+NULL/i.test(rest) && !/PRIMARY\s+KEY/i.test(rest)) rest = " NOT NULL" + rest;
    out.push(`${name} ${conv.type}${auto ? " AUTO_INCREMENT" : ""}${rest.replace(/\s+$/, "")}`);
  }
  let tail = parts.tail;
  if (/\bINHERITS\b|\bPARTITION\s+BY\b|\bWITH\s*\(/i.test(tail)) {
    note(notes, "nTableOptions");
    tail = tail.replace(/\b(INHERITS\s*\([^)]*\)|PARTITION\s+BY\s+\w+\s*\([^)]*\)|WITH\s*\([^)]*\)|TABLESPACE\s+\S+)/gi, "");
  }
  void p;
  void o;
  return `${parts.head}${parts.name} (\n  ${out.join(",\n  ")}\n)${tail.trim() === ";" || !tail.trim() ? ";" : tail}`;
}

function castType(t: string): string | null {
  const x = t.toLowerCase().trim();
  if (/^(int|integer|int4|int8|bigint|smallint|int2)$/.test(x)) return "SIGNED";
  if (/^(text|varchar|character varying|char|bpchar|name|citext)(\(\d+\))?$/.test(x)) return "CHAR";
  if (/^(numeric|decimal)(\([\d, ]+\))?$/.test(x)) return x.toUpperCase().replace("NUMERIC", "DECIMAL");
  if (/^(float8|double precision|float4|real)$/.test(x)) return "DOUBLE";
  if (x === "date") return "DATE";
  if (/^timestamp(tz)?$/.test(x)) return "DATETIME";
  if (x === "time") return "TIME";
  if (/^jsonb?$/.test(x)) return "JSON";
  if (/^(bool|boolean)$/.test(x)) return "UNSIGNED";
  return null;
}

export function postgresToMysql(sql: string, o: PgMyOpts): Result {
  const notes: Notes = new Map();
  const p = protect(sql, { identQuotes: '"', stringQuotes: "'", backslash: false, hashComments: false });
  const enums = new Map<string, string>();
  const out: string[] = [];
  const C = String.fromCharCode(0xe002);
  for (let stmt of statements(p.code)) {
    const bare = stmt.replace(new RegExp(`${C}\\d+${C}`, "g"), "").trim();
    if (!bare || bare === ";") {
      out.push(stmt);
      continue;
    }
    // psql meta-commands and pg_dump session noise
    if (/^\\/.test(bare)) {
      note(notes, "nDroppedSession");
      out.push(stmt.replace(/^(\s*)\\[^\n]*\n?/gm, "$1"));
      continue;
    }
    if (/^(SET\s+\w+|SELECT\s+pg_catalog\.set_config|CREATE\s+EXTENSION|COMMENT\s+ON\s+EXTENSION|ALTER\s+\w+(\s+\w+)?\s+.*\bOWNER\s+TO\b|ALTER\s+SEQUENCE|SELECT\s+pg_catalog\.setval|REVOKE|GRANT)/is.test(bare)) {
      note(notes, "nDroppedSession");
      continue;
    }
    const en = new RegExp(`^CREATE\\s+TYPE\\s+(${QID})\\s+AS\\s+ENUM\\s*\\(([^)]*)\\)`, "i").exec(bare);
    if (en) {
      const name = identName(p, en[1].split(".").pop()!).toLowerCase();
      enums.set(name, `ENUM(${splitTopLevel(en[2]).map((v) => v.trim()).join(", ")})`);
      note(notes, "nEnumType");
      continue;
    }
    if (/^CREATE\s+SEQUENCE/i.test(bare)) {
      note(notes, "nSequence");
      continue;
    }
    if (/^(CREATE\s+(OR\s+REPLACE\s+)?(FUNCTION|PROCEDURE|TRIGGER|RULE)|DO\s)/i.test(bare)) note(notes, "nRoutine");
    if (/^COPY\s+/i.test(bare)) note(notes, "nCopy");
    if (/^BEGIN\s*;?$/i.test(bare)) stmt = stmt.replace(/BEGIN/i, "START TRANSACTION");
    if (/^COMMENT\s+ON\s+TABLE/i.test(bare)) stmt = stmt.replace(new RegExp(`COMMENT\\s+ON\\s+TABLE\\s+(${QID})\\s+IS\\s+`, "i"), "ALTER TABLE $1 COMMENT = ");
    else if (/^COMMENT\s+ON\s+COLUMN/i.test(bare)) {
      note(notes, "nColumnComment");
      stmt = stmt.replace(/COMMENT\s+ON\s+COLUMN/i, "-- COMMENT ON COLUMN");
    }
    if (o.stripSchema) stmt = stmt.replace(new RegExp(`\\b(?:public|"?pg_catalog"?|${String.fromCharCode(0xe001)}\\d+${String.fromCharCode(0xe001)})\\s*\\.\\s*(?=${ID})`, "g"), (m) => (/public|pg_catalog/i.test(m) || /^public$/i.test(identName(p, m.replace(/\s*\.\s*$/, ""))) ? "" : m));
    if (/^CREATE\s+(UNLOGGED\s+)?TABLE/i.test(bare) && createTableParts(stmt)) stmt = pgCreateTable(p, stmt, enums, notes, o);
    const ix = /^CREATE\s+(UNIQUE\s+)?INDEX/i.test(bare);
    if (ix) {
      stmt = stmt.replace(/\bCONCURRENTLY\s+/i, "").replace(/INDEX\s+IF\s+NOT\s+EXISTS\s+/i, "INDEX ");
      const using = /\bUSING\s+(\w+)\s*/i.exec(stmt);
      if (using) {
        if (!/^btree$/i.test(using[1])) note(notes, "nIndexMethod");
        stmt = stmt.replace(using[0], "");
      }
      if (/\)\s*WHERE\b/i.test(stmt)) {
        note(notes, "nPartialIndex");
        stmt = stmt.replace(/\)\s*WHERE\b[\s\S]*?(;|$)/i, ")$1");
      }
      stmt = stmt.replace(/\bON\s+ONLY\b/i, "ON");
    }
    // Upserts
    if (/\bON\s+CONFLICT\b[^;]*\bDO\s+NOTHING/i.test(stmt)) {
      stmt = stmt.replace(/\bINSERT\s+INTO\b/i, "INSERT IGNORE INTO").replace(/\s*\bON\s+CONFLICT\b[^;]*?\bDO\s+NOTHING/i, "");
    }
    if (/\bON\s+CONFLICT\b[^;]*\bDO\s+UPDATE\s+SET\b/i.test(stmt)) {
      stmt = stmt.replace(/\bON\s+CONFLICT\b[^;]*?\bDO\s+UPDATE\s+SET\b/i, "ON DUPLICATE KEY UPDATE");
      stmt = stmt.replace(new RegExp(`\\bEXCLUDED\\s*\\.\\s*(${ID})`, "gi"), "VALUES($1)");
    }
    if (/\bRETURNING\b/i.test(stmt)) {
      note(notes, "nReturning");
      stmt = stmt.replace(/\s*\bRETURNING\b[^;]*/i, "");
    }
    // Functions
    stmt = stmt.replace(/\bILIKE\b/gi, () => (note(notes, "nIlike"), "LIKE"));
    stmt = stmt.replace(/\s!~\*\s/g, " NOT REGEXP ").replace(/\s~\*\s/g, " REGEXP ").replace(/\s!~\s/g, " NOT REGEXP BINARY ").replace(/\s~\s/g, " REGEXP BINARY ");
    stmt = stmt.replace(/\bRANDOM\s*\(\s*\)/gi, "RAND()").replace(/\bgen_random_uuid\s*\(\s*\)/gi, "UUID()").replace(/\buuid_generate_v4\s*\(\s*\)/gi, "UUID()");
    stmt = stmt.replace(/\bCURRENT_DATABASE\s*\(\s*\)/gi, "DATABASE()").replace(/\bLASTVAL\s*\(\s*\)/gi, "LAST_INSERT_ID()");
    stmt = rewriteCall(stmt, "STRING_AGG", (a) => {
      if (a.length !== 2) return null;
      const om = /^([\s\S]*?)\s+ORDER\s+BY\s+([\s\S]+)$/i.exec(a[1]);
      const sep = om ? om[1] : a[1];
      return `GROUP_CONCAT(${a[0].replace(/::\w+$/, "")}${om ? ` ORDER BY ${om[2]}` : ""} SEPARATOR ${sep})`;
    });
    stmt = rewriteCall(stmt, "TO_TIMESTAMP", (a) => (a.length === 1 ? `FROM_UNIXTIME(${a[0]})` : null));
    stmt = stmt.replace(/\bEXTRACT\s*\(\s*EPOCH\s+FROM\s+([^()]+?)\s*\)/gi, "UNIX_TIMESTAMP($1)");
    stmt = rewriteCall(stmt, "DATE_TRUNC", (a) => {
      if (a.length !== 2 || !isStrTok(a[0])) return null;
      const unit = p.strings[Number(a[0].trim().slice(1, -1))].toLowerCase();
      if (unit === "day") return `DATE(${a[1]})`;
      if (unit === "month") return `DATE_FORMAT(${a[1]}, '%Y-%m-01')`;
      if (unit === "year") return `DATE_FORMAT(${a[1]}, '%Y-01-01')`;
      if (unit === "hour") return `DATE_FORMAT(${a[1]}, '%Y-%m-%d %H:00:00')`;
      if (unit === "minute") return `DATE_FORMAT(${a[1]}, '%Y-%m-%d %H:%i:00')`;
      return null;
    });
    if (/\bDISTINCT\s+ON\b/i.test(stmt)) note(notes, "nDistinctOn");
    if (/\bgenerate_series\s*\(/i.test(stmt)) note(notes, "nGenerateSeries");
    if (/\bLATERAL\b/i.test(stmt)) note(notes, "nLateral");
    if (/\bOFFSET\b/i.test(stmt) && !/\bLIMIT\b/i.test(stmt)) {
      note(notes, "nOffset");
      stmt = stmt.replace(/\bOFFSET\b/i, "LIMIT 18446744073709551615 OFFSET");
    }
    // x::type casts on simple operands
    stmt = stmt.replace(new RegExp(`(${STR}|${QID}|\\d+(?:\\.\\d+)?|\\([^()]*\\))\\s*::\\s*([a-z_][\\w ]*?(?:\\(\\d+(?:,\\s*\\d+)?\\))?)(?=[\\s,;)]|$)`, "gi"), (m, expr, ty) => {
      const t = castType(ty);
      return t ? `CAST(${expr} AS ${t})` : (note(notes, "nCast"), m);
    });
    // String concatenation with || on simple operands
    const operand = `(?:\\w+\\([^()]*\\)|${STR}|${QID}|\\d+(?:\\.\\d+)?)`;
    stmt = stmt.replace(new RegExp(`${operand}(?:\\s*\\|\\|\\s*${operand})+`, "g"), (m) => `CONCAT(${m.split(/\s*\|\|\s*/).join(", ")})`);
    if (/\|\|/.test(stmt)) note(notes, "nConcat");
    out.push(stmt);
  }
  const result = restore(p, out.join(""), {
    ident: (n) => "`" + n.replace(/`/g, "``") + "`",
    str: (s) => `'${s.replace(/\\/g, "\\\\")}'`,
  });
  return { sql: tidy(result), notes: [...notes] };
}

// ---------------------------------------------------------------- Oracle -> PostgreSQL

export type OraPgOpts = { lowerIdents: boolean; sysdate: "localtimestamp" | "current_timestamp" };

function oraTypeToPg(type: string, notes: Notes): string {
  const t = type.trim().replace(/\s+/g, " ");
  const m = /^(\w+(?: \w+)?)\s*(?:\(([^)]*)\))?(.*)$/i.exec(t);
  if (!m) return t;
  const base = m[1].toUpperCase();
  const args = m[2]?.replace(/\s+(BYTE|CHAR)\s*$/i, "").trim();
  const rest = m[3] ?? "";
  switch (base) {
    case "VARCHAR2":
    case "NVARCHAR2":
    case "VARCHAR":
      return `VARCHAR${args ? `(${args})` : ""}`;
    case "CHAR":
    case "NCHAR":
      return `CHAR${args ? `(${args})` : ""}`;
    case "NUMBER":
    case "NUMERIC":
    case "DECIMAL": {
      if (!args) return "NUMERIC";
      const [p, s] = args.split(",").map((x) => x.trim());
      if (p === "*") return s && s !== "0" ? `NUMERIC(38,${s})` : s === "0" ? "NUMERIC(38)" : "NUMERIC";
      if (!s || s === "0") {
        const n = Number(p);
        if (n <= 4) return "SMALLINT";
        if (n <= 9) return "INTEGER";
        if (n <= 18) return "BIGINT";
        return `NUMERIC(${p})`;
      }
      return `NUMERIC(${p},${s})`;
    }
    case "INTEGER":
    case "INT":
    case "SMALLINT":
      return "NUMERIC(38)";
    case "FLOAT":
      return "DOUBLE PRECISION";
    case "BINARY_FLOAT":
      return "REAL";
    case "BINARY_DOUBLE":
      return "DOUBLE PRECISION";
    case "DATE":
      return "TIMESTAMP(0)";
    case "TIMESTAMP":
      if (/WITH LOCAL TIME ZONE|WITH TIME ZONE/i.test(rest)) return `TIMESTAMPTZ${args ? `(${args})` : ""}`;
      return `TIMESTAMP${args ? `(${args})` : ""}`;
    case "CLOB":
    case "NCLOB":
    case "LONG":
      return "TEXT";
    case "BLOB":
    case "RAW":
    case "LONG RAW":
    case "BFILE":
      if (base === "BFILE") note(notes, "nBfile");
      return "BYTEA";
    case "XMLTYPE":
      return "XML";
    case "ROWID":
    case "UROWID":
      return "TEXT";
    case "INTERVAL":
      return "INTERVAL";
    default:
      return t;
  }
}

const ORA_STOP = /^(NOT\b|NULL\b|DEFAULT\b|PRIMARY\b|UNIQUE\b|REFERENCES\b|CHECK\b|CONSTRAINT\b|GENERATED\b|ENABLE\b|DISABLE\b|VISIBLE\b|INVISIBLE\b|ENCRYPT\b)/i;

function oraCreateTable(stmt: string, notes: Notes): string {
  const parts = createTableParts(stmt);
  if (!parts) return stmt;
  const out: string[] = [];
  for (const raw of splitTopLevel(parts.body)) {
    const item = raw.trim();
    if (!item) continue;
    const head = item.split(/\s+/)[0].toUpperCase();
    const clean = (s: string) => s.replace(/\s+USING\s+INDEX\b(\s+\([^)]*\)|[^,]*?)(?=\s+(ENABLE|DISABLE)\b|$)/gi, "").replace(/\s+(ENABLE|DISABLE)(\s+(NO)?VALIDATE)?\b/gi, "").replace(/\s+(NO)?RELY\b/gi, "");
    if (["PRIMARY", "CONSTRAINT", "FOREIGN", "UNIQUE", "CHECK"].includes(head)) {
      out.push(clean(item));
      continue;
    }
    const col = splitColumn(item, ORA_STOP);
    if (!col) {
      out.push(item);
      continue;
    }
    const [name, type, rest] = col;
    out.push(`${name} ${oraTypeToPg(type, notes)}${clean(rest).replace(/\s+$/, "")}`);
  }
  // Storage clauses after the column list are Oracle-only.
  const tail = parts.tail.replace(/[^;]*/, (opts) => {
    if (/\b(TABLESPACE|PCTFREE|PCTUSED|INITRANS|MAXTRANS|STORAGE|LOGGING|NOLOGGING|COMPRESS|NOCOMPRESS|ORGANIZATION|SEGMENT|CACHE|NOCACHE|MONITORING|PARALLEL|NOPARALLEL|LOB)\b/i.test(opts)) {
      note(notes, "nStorage");
      if (/\bPARTITION\s+BY\b/i.test(opts)) note(notes, "nPartition");
      return "";
    }
    return opts;
  });
  return `${parts.head}${parts.name} (\n  ${out.join(",\n  ")}\n)${tail.trim() === ";" || !tail.trim() ? ";" : tail}`;
}

export function oracleToPostgres(sql: string, o: OraPgOpts): Result {
  const notes: Notes = new Map();
  // SQL*Plus lines: "/" terminators, SET/PROMPT/SPOOL commands.
  const pre = sql
    .split(/\r?\n/)
    .filter((l) => {
      if (/^\s*\/\s*$/.test(l) || /^\s*(SET\s+(DEFINE|ECHO|FEEDBACK|SERVEROUTPUT|TERMOUT|VERIFY|LINESIZE|PAGESIZE|HEADING|TIMING|SQLBLANKLINES)\b|PROMPT\b|SPOOL\b|WHENEVER\b|EXIT\b|REM\b|REMARK\b)/i.test(l)) {
        note(notes, "nSqlPlus");
        return false;
      }
      return true;
    })
    .join("\n");
  const p = protect(pre, { identQuotes: '"', stringQuotes: "'", backslash: false, hashComments: false });
  const C = String.fromCharCode(0xe002);
  const out: string[] = [];
  const sysdate = o.sysdate === "localtimestamp" ? "LOCALTIMESTAMP(0)" : "CURRENT_TIMESTAMP(0)";
  for (let stmt of statements(p.code)) {
    const bare = stmt.replace(new RegExp(`${C}\\d+${C}`, "g"), "").trim();
    if (!bare || bare === ";") {
      out.push(stmt);
      continue;
    }
    if (/^CREATE\s+(OR\s+REPLACE\s+)?(EDITIONABLE\s+|NONEDITIONABLE\s+)?(PROCEDURE|FUNCTION|PACKAGE|TRIGGER|TYPE)\b/i.test(bare)) note(notes, "nPlsql");
    if (/^CREATE\s+(GLOBAL\s+TEMPORARY\s+)?TABLE/i.test(bare) && createTableParts(stmt)) stmt = oraCreateTable(stmt, notes);
    if (/^CREATE\s+SEQUENCE/i.test(bare)) {
      stmt = stmt
        .replace(/\s*\bNOCACHE\b/gi, "")
        .replace(/\bNOCYCLE\b/gi, "NO CYCLE")
        .replace(/\bNOMAXVALUE\b/gi, "NO MAXVALUE")
        .replace(/\bNOMINVALUE\b/gi, "NO MINVALUE")
        .replace(/\s*\b(NO)?ORDER\b/gi, "")
        .replace(/\s*(\b(NO)?KEEP\b|\b(NO)?SCALE\b|\bGLOBAL\b|\bSESSION\b)/gi, "")
        .replace(/\bMAXVALUE\s+(\d{19,})/gi, (m, n) => (BigInt(n) > 9223372036854775807n ? "NO MAXVALUE" : m));
    }
    if (/^CREATE\s+(UNIQUE\s+|BITMAP\s+)?INDEX/i.test(bare)) {
      if (/^CREATE\s+BITMAP/i.test(bare)) {
        note(notes, "nBitmap");
        stmt = stmt.replace(/\bBITMAP\s+/i, "");
      }
      stmt = stmt.replace(/\)\s*(TABLESPACE|PCTFREE|INITRANS|STORAGE|LOGGING|NOLOGGING|COMPUTE|ONLINE|PARALLEL|NOPARALLEL|COMPRESS|LOCAL|REVERSE)\b[^;]*/i, ")");
    }
    // Types used outside CREATE TABLE (CAST, ALTER TABLE ... MODIFY)
    stmt = stmt.replace(/\bN?VARCHAR2\b/gi, "VARCHAR").replace(/\bN?CLOB\b/gi, "TEXT").replace(/\bBINARY_DOUBLE\b/gi, "DOUBLE PRECISION").replace(/\bBINARY_FLOAT\b/gi, "REAL");
    stmt = stmt.replace(/\bAS\s+NUMBER\b(\s*\([^)]*\))?/gi, (_, a) => `AS ${oraTypeToPg("NUMBER" + (a ?? ""), notes)}`);
    stmt = stmt.replace(/\b(VARCHAR|CHAR)\s*\(\s*(\d+)\s+(BYTE|CHAR)\s*\)/gi, "$1($2)");
    if (/^ALTER\s+TABLE/i.test(bare)) {
      stmt = stmt.replace(new RegExp(`\\bMODIFY\\s*\\(?\\s*(${ID})\\s+([A-Za-z_ ]+(?:\\([^)]*\\))?)\\s*\\)?`, "i"), (_, c, t) => `ALTER COLUMN ${c} TYPE ${oraTypeToPg(t, notes)}`);
    }
    // Sequences
    stmt = stmt.replace(new RegExp(`(${QID})\\s*\\.\\s*NEXTVAL\\b`, "gi"), (_, s) => `nextval('${identName(p, s).replace(/'/g, "''")}')`);
    stmt = stmt.replace(new RegExp(`(${QID})\\s*\\.\\s*CURRVAL\\b`, "gi"), (_, s) => `currval('${identName(p, s).replace(/'/g, "''")}')`);
    // Functions
    stmt = stmt.replace(/\bNVL\s*\(/gi, "COALESCE(");
    stmt = rewriteCall(stmt, "NVL2", (a) => (a.length === 3 ? `CASE WHEN ${a[0]} IS NOT NULL THEN ${a[1]} ELSE ${a[2]} END` : null));
    stmt = rewriteCall(stmt, "DECODE", (a) => {
      if (a.length < 3) return null;
      note(notes, "nDecode");
      const [x, ...pairs] = a;
      let s = "CASE";
      for (let i = 0; i + 1 < pairs.length; i += 2) s += /^NULL$/i.test(pairs[i]) ? ` WHEN ${x} IS NULL THEN ${pairs[i + 1]}` : ` WHEN ${x} = ${pairs[i]} THEN ${pairs[i + 1]}`;
      if (pairs.length % 2 === 1) s += ` ELSE ${pairs[pairs.length - 1]}`;
      return s + " END";
    });
    stmt = stmt.replace(/\bSYSDATE\b/gi, sysdate).replace(/\bSYSTIMESTAMP\b/gi, "CURRENT_TIMESTAMP");
    stmt = stmt.replace(/\bSYS_GUID\s*\(\s*\)/gi, "gen_random_uuid()");
    stmt = rewriteCall(stmt, "INSTR", (a) => (a.length === 2 ? `STRPOS(${a[0]}, ${a[1]})` : (note(notes, "nInstr"), null)));
    stmt = rewriteCall(stmt, "ADD_MONTHS", (a) => (a.length === 2 ? `(${a[0]} + (${a[1]}) * INTERVAL '1 month')` : null));
    stmt = rewriteCall(stmt, "LAST_DAY", (a) => (a.length === 1 ? `(DATE_TRUNC('month', ${a[0]}) + INTERVAL '1 month - 1 day')` : null));
    stmt = rewriteCall(stmt, "TO_NUMBER", (a) => (a.length === 1 ? `CAST(${a[0]} AS NUMERIC)` : null));
    stmt = rewriteCall(stmt, "MONTHS_BETWEEN", (a) =>
      a.length === 2 ? `(EXTRACT(YEAR FROM AGE(${a[0]}, ${a[1]})) * 12 + EXTRACT(MONTH FROM AGE(${a[0]}, ${a[1]})))` : null,
    );
    // LISTAGG(x, sep) WITHIN GROUP (ORDER BY y)
    stmt = stmt.replace(/\bLISTAGG\s*\(/gi, "LISTAGG(");
    {
      let i: number;
      while ((i = stmt.search(/\bLISTAGG\(/)) >= 0) {
        const open = i + "LISTAGG".length;
        let d = 0;
        let close = open;
        for (; close < stmt.length; close++) {
          if (stmt[close] === "(") d++;
          else if (stmt[close] === ")" && --d === 0) break;
        }
        const args = splitTopLevel(stmt.slice(open + 1, close)).map((x) => x.trim());
        const rest = stmt.slice(close + 1);
        const wg = /^\s*WITHIN\s+GROUP\s*\(\s*ORDER\s+BY\s+([^()]*(?:\([^()]*\)[^()]*)*)\)/i.exec(rest);
        const rep = `STRING_AGG(${args[0]}, ${args[1] ?? "''"}${wg ? ` ORDER BY ${wg[1].trim()}` : ""})`;
        stmt = stmt.slice(0, i) + rep + (wg ? rest.slice(wg[0].length) : rest);
      }
    }
    stmt = stmt.replace(/\bFROM\s+DUAL\b/gi, "");
    stmt = stmt.replace(/\bMINUS\b/gi, "EXCEPT");
    // ROWNUM limits
    const rn = /\bROWNUM\s*(<=|<)\s*(\d+)/i.exec(stmt);
    if (rn) {
      const n = rn[1] === "<" ? Number(rn[2]) - 1 : Number(rn[2]);
      stmt = stmt
        .replace(/\bWHERE\s+ROWNUM\s*(<=|<)\s*\d+\s+AND\s+/i, "WHERE ")
        .replace(/\s+AND\s+ROWNUM\s*(<=|<)\s*\d+/i, "")
        .replace(/\s*\bWHERE\s+ROWNUM\s*(<=|<)\s*\d+/i, "");
      stmt = /;\s*$/.test(stmt) ? stmt.replace(/\s*;\s*$/, `\nLIMIT ${n};`) : `${stmt}\nLIMIT ${n}`;
      note(notes, "nRownum");
    }
    if (/\bROWNUM\b/i.test(stmt)) {
      stmt = stmt.replace(/\bROWNUM\b/gi, "ROW_NUMBER() OVER ()");
      note(notes, "nRownumExpr");
    }
    if (/\(\+\)/.test(stmt)) note(notes, "nOuterJoin");
    if (/\bCONNECT\s+BY\b/i.test(stmt)) note(notes, "nConnectBy");
    if (/\bTRUNC\s*\(/i.test(stmt)) note(notes, "nTrunc");
    if (/\bMERGE\s+INTO\b/i.test(stmt)) note(notes, "nMerge");
    out.push(stmt);
  }
  if (p.strings.some((s) => s === "")) note(notes, "nEmptyString");
  const result = restore(p, out.join(""), {
    ident: (n) => (o.lowerIdents && /^[A-Z_][A-Z0-9_$#]*$/.test(n) ? pgIdent(n, true) : `"${n.replace(/"/g, '""')}"`),
    str: (s) => `'${s}'`,
  });
  return { sql: tidy(result), notes: [...notes] };
}

function tidy(s: string) {
  return s
    .replace(/^[ \t]*;[ \t]*$/gm, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}(?=;)/g, "")
    .replace(/ +;/g, ";")
    .trim() + "\n";
}
