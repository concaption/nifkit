// One tolerant CREATE TABLE parser for the pack (PostgreSQL, MySQL/MariaDB, SQLite, SQL Server, Oracle).
// Understands columns, types, NOT NULL, DEFAULT, PRIMARY KEY, UNIQUE, inline and table-level foreign keys,
// MySQL KEY/INDEX lines, CREATE INDEX and ALTER TABLE ... ADD FOREIGN KEY / PRIMARY KEY.

export type Column = {
  name: string;
  type: string;
  nullable: boolean;
  pk: boolean;
  unique: boolean;
  autoIncrement: boolean;
  default?: string;
  references?: { table: string; columns: string[] };
};
export type ForeignKey = { columns: string[]; table: string; refColumns: string[]; name?: string };
export type Index = { name?: string; columns: string[]; unique: boolean };
export type Table = { name: string; schema?: string; columns: Column[]; primaryKey: string[]; foreignKeys: ForeignKey[]; indexes: Index[] };

type Tok = { v: string; k: "id" | "qid" | "str" | "num" | "p" };

export function tokenize(sql: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const ch = sql[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "-" && sql[i + 1] === "-") {
      while (i < n && sql[i] !== "\n") i++;
      continue;
    }
    if (ch === "#" ) {
      while (i < n && sql[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && sql[i + 1] === "*") {
      const e = sql.indexOf("*/", i + 2);
      i = e < 0 ? n : e + 2;
      continue;
    }
    if (ch === "'" ) {
      let j = i + 1;
      let s = "";
      while (j < n) {
        if (sql[j] === "\\" && sql[j + 1]) {
          s += sql[j] + sql[j + 1];
          j += 2;
          continue;
        }
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") {
            s += "''";
            j += 2;
            continue;
          }
          break;
        }
        s += sql[j++];
      }
      out.push({ v: `'${s}'`, k: "str" });
      i = j + 1;
      continue;
    }
    if (ch === '"' || ch === "`" || ch === "[") {
      const close = ch === "[" ? "]" : ch;
      let j = i + 1;
      let s = "";
      while (j < n && sql[j] !== close) s += sql[j++];
      out.push({ v: s, k: "qid" });
      i = j + 1;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i;
      while (j < n && /[0-9.eE]/.test(sql[j])) j++;
      out.push({ v: sql.slice(i, j), k: "num" });
      i = j;
      continue;
    }
    if (/[A-Za-z_$@\u0080-\uffff]/.test(ch)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_$#@\u0080-\uffff]/.test(sql[j])) j++;
      out.push({ v: sql.slice(i, j), k: "id" });
      i = j;
      continue;
    }
    if (ch === ":" && sql[i + 1] === ":") {
      out.push({ v: "::", k: "p" });
      i += 2;
      continue;
    }
    out.push({ v: ch, k: "p" });
    i++;
  }
  return out;
}

const up = (t?: Tok) => (t && t.k === "id" ? t.v.toUpperCase() : "");
const STOP = new Set(["NOT", "NULL", "PRIMARY", "REFERENCES", "DEFAULT", "UNIQUE", "CHECK", "CONSTRAINT", "AUTO_INCREMENT", "AUTOINCREMENT", "IDENTITY", "GENERATED", "COLLATE", "COMMENT", "ON", "CHARACTER", "CHARSET", "AS", "KEY", "ENCODE", "SPARSE", "ROWGUIDCOL", "VISIBLE", "INVISIBLE"]);

function text(toks: Tok[]) {
  let s = "";
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const v = t.k === "qid" ? `"${t.v}"` : t.v;
    const prev = toks[i - 1];
    const glue = !prev || v === "," || v === ")" || v === "." || v === "[" || v === "]" || prev.v === "(" || prev.v === "." || (v === "(" && prev.k !== "p") || prev.v === "::" || v === "::";
    s += (glue ? "" : " ") + v;
  }
  return s;
}

/** Split a token list on top-level commas. */
function splitTop(toks: Tok[]): Tok[][] {
  const parts: Tok[][] = [];
  let cur: Tok[] = [];
  let depth = 0;
  for (const t of toks) {
    if (t.v === "(") depth++;
    if (t.v === ")") depth--;
    if (t.v === "," && depth === 0) {
      parts.push(cur);
      cur = [];
    } else cur.push(t);
  }
  if (cur.length) parts.push(cur);
  return parts;
}

/** Read a possibly-qualified name starting at i. Returns [name, schema, next index]. */
function readName(toks: Tok[], i: number): [string, string | undefined, number] {
  const parts: string[] = [];
  while (i < toks.length && (toks[i].k === "id" || toks[i].k === "qid")) {
    parts.push(toks[i].v);
    i++;
    if (toks[i]?.v === ".") i++;
    else break;
  }
  const name = parts.pop() ?? "";
  return [name, parts.length ? parts.join(".") : undefined, i];
}

/** Parenthesised identifier list at i -> [names, next index]. */
function readList(toks: Tok[], i: number): [string[], number] {
  if (toks[i]?.v !== "(") return [[], i];
  const out: string[] = [];
  let depth = 0;
  i++;
  for (; i < toks.length; i++) {
    const t = toks[i];
    if (t.v === "(") depth++;
    else if (t.v === ")") {
      if (depth === 0) return [out, i + 1];
      depth--;
    } else if (depth === 0 && (t.k === "id" || t.k === "qid") && (toks[i - 1].v === "(" || toks[i - 1].v === ",")) out.push(t.v);
  }
  return [out, i];
}

function matchParen(toks: Tok[], i: number) {
  let depth = 0;
  for (let j = i; j < toks.length; j++) {
    if (toks[j].v === "(") depth++;
    else if (toks[j].v === ")" && --depth === 0) return j;
  }
  return toks.length - 1;
}

function parseColumn(item: Tok[], table: Table) {
  const [name, , start] = readName(item, 0);
  let i = start;
  const typeToks: Tok[] = [];
  while (i < item.length) {
    const t = item[i];
    if (t.k === "id" && STOP.has(t.v.toUpperCase())) break;
    if (t.v === "(") {
      const e = matchParen(item, i);
      typeToks.push(...item.slice(i, e + 1));
      i = e + 1;
      continue;
    }
    typeToks.push(t);
    i++;
  }
  const col: Column = { name, type: text(typeToks), nullable: true, pk: false, unique: false, autoIncrement: false };
  while (i < item.length) {
    const u = up(item[i]);
    if (u === "NOT" && up(item[i + 1]) === "NULL") {
      col.nullable = false;
      i += 2;
    } else if (u === "PRIMARY" && up(item[i + 1]) === "KEY") {
      col.pk = true;
      col.nullable = false;
      i += 2;
    } else if (u === "UNIQUE") {
      col.unique = true;
      i++;
    } else if (u === "AUTO_INCREMENT" || u === "AUTOINCREMENT" || u === "IDENTITY") {
      col.autoIncrement = true;
      i++;
      if (item[i]?.v === "(") i = matchParen(item, i) + 1;
    } else if (u === "GENERATED") {
      if (item.slice(i, i + 6).some((x) => up(x) === "IDENTITY")) col.autoIncrement = true;
      i++;
    } else if (u === "DEFAULT") {
      i++;
      const d: Tok[] = [];
      if (item[i]?.v === "(") {
        const e = matchParen(item, i);
        d.push(...item.slice(i, e + 1));
        i = e + 1;
      } else if (item[i]) {
        d.push(item[i++]);
        while (item[i] && (item[i].v === "(" || item[i].v === "::" || item[i - 1]?.v === "::")) {
          if (item[i].v === "(") {
            const e = matchParen(item, i);
            d.push(...item.slice(i, e + 1));
            i = e + 1;
          } else d.push(item[i++]);
        }
      }
      col.default = text(d);
    } else if (u === "REFERENCES") {
      const [rt, , j] = readName(item, i + 1);
      const [rc, k] = readList(item, j);
      col.references = { table: rt, columns: rc };
      i = k;
    } else if (u === "CHECK" || (item[i]?.v === "(")) {
      i++;
      if (item[i]?.v === "(") i = matchParen(item, i) + 1;
    } else i++;
  }
  if (/\bserial\b|\bbigserial\b|\bsmallserial\b/i.test(col.type)) col.autoIncrement = true;
  if (col.pk && !table.primaryKey.includes(name)) table.primaryKey.push(name);
  if (col.references) table.foreignKeys.push({ columns: [name], table: col.references.table, refColumns: col.references.columns });
  table.columns.push(col);
}

function parseConstraint(item: Tok[], table: Table): boolean {
  let i = 0;
  let cname: string | undefined;
  if (up(item[0]) === "CONSTRAINT") {
    cname = item[1]?.v;
    i = 2;
  }
  const u = up(item[i]);
  if (u === "PRIMARY" && up(item[i + 1]) === "KEY") {
    let j = i + 2;
    while (item[j] && item[j].v !== "(") j++;
    const [cols] = readList(item, j);
    table.primaryKey = cols;
    return true;
  }
  if (u === "FOREIGN" && up(item[i + 1]) === "KEY") {
    let j = i + 2;
    while (item[j] && item[j].v !== "(") j++;
    const [cols, k] = readList(item, j);
    let r = k;
    while (item[r] && up(item[r]) !== "REFERENCES") r++;
    const [rt, , m] = readName(item, r + 1);
    const [rc] = readList(item, m);
    table.foreignKeys.push({ columns: cols, table: rt, refColumns: rc, name: cname });
    return true;
  }
  if (u === "UNIQUE" || ((u === "KEY" || u === "INDEX" || u === "FULLTEXT" || u === "SPATIAL") && !cname)) {
    let j = i + 1;
    let iname = cname;
    while (item[j] && item[j].v !== "(") {
      if (item[j].k === "id" || item[j].k === "qid") if (!["KEY", "INDEX"].includes(up(item[j]))) iname = item[j].v;
      j++;
    }
    const [cols] = readList(item, j);
    table.indexes.push({ name: iname, columns: cols, unique: u === "UNIQUE" });
    if (u === "UNIQUE" && cols.length === 1) {
      const c = table.columns.find((x) => x.name === cols[0]);
      if (c) c.unique = true;
    }
    return true;
  }
  if (u === "CHECK" || u === "EXCLUDE" || u === "PERIOD") return true;
  if (cname) return true;
  return false;
}

export function findTable(tables: Table[], name: string) {
  const k = name.toLowerCase();
  return tables.find((t) => t.name.toLowerCase() === k);
}

export function parseDDL(sql: string): Table[] {
  const toks = tokenize(sql);
  const tables: Table[] = [];
  for (let i = 0; i < toks.length; i++) {
    if (up(toks[i]) !== "CREATE") continue;
    let j = i + 1;
    const head: string[] = [];
    while (j < toks.length && toks[j].k === "id" && !["TABLE", "INDEX"].includes(up(toks[j])) && head.length < 6) head.push(up(toks[j++]));
    if (up(toks[j]) === "TABLE") {
      j++;
      if (up(toks[j]) === "IF") j += up(toks[j + 1]) === "NOT" ? 3 : 2;
      const [name, schema, k] = readName(toks, j);
      if (!name || toks[k]?.v !== "(") continue;
      const end = matchParen(toks, k);
      const table: Table = { name, schema, columns: [], primaryKey: [], foreignKeys: [], indexes: [] };
      for (const item of splitTop(toks.slice(k + 1, end))) {
        if (!item.length) continue;
        if (!parseConstraint(item, table)) parseColumn(item, table);
      }
      for (const c of table.columns) if (table.primaryKey.includes(c.name)) {
        c.pk = true;
        c.nullable = false;
      }
      const existing = findTable(tables, name);
      if (existing) tables.splice(tables.indexOf(existing), 1);
      tables.push(table);
      i = end;
    } else if (up(toks[j]) === "INDEX") {
      const unique = head.includes("UNIQUE");
      j++;
      if (up(toks[j]) === "CONCURRENTLY") j++;
      if (up(toks[j]) === "IF") j += 3;
      let iname: string | undefined;
      if (up(toks[j]) !== "ON") [iname, , j] = readName(toks, j);
      if (up(toks[j]) !== "ON") continue;
      j++;
      if (up(toks[j]) === "ONLY") j++;
      const [tname, , k] = readName(toks, j);
      let m = k;
      while (toks[m] && toks[m].v !== "(" && toks[m].v !== ";") m++;
      const [cols] = readList(toks, m);
      const t = findTable(tables, tname);
      if (t) t.indexes.push({ name: iname, columns: cols, unique });
    }
  }
  // ALTER TABLE x ADD [CONSTRAINT n] FOREIGN KEY / PRIMARY KEY / UNIQUE
  for (let i = 0; i < toks.length; i++) {
    if (up(toks[i]) !== "ALTER" || up(toks[i + 1]) !== "TABLE") continue;
    let j = i + 2;
    if (up(toks[j]) === "ONLY") j++;
    if (up(toks[j]) === "IF") j += 2;
    const [tname, , k] = readName(toks, j);
    const t = findTable(tables, tname);
    let end = k;
    while (end < toks.length && toks[end].v !== ";") end++;
    if (!t) continue;
    for (const part of splitTop(toks.slice(k, end))) {
      if (up(part[0]) !== "ADD") continue;
      const rest = part.slice(1);
      if (!parseConstraint(rest, t) && up(rest[0]) === "COLUMN") parseColumn(rest.slice(1), t);
    }
    for (const c of t.columns) if (t.primaryKey.includes(c.name)) c.pk = true;
    i = end;
  }
  return tables;
}

export type Relation = { from: string; fromCols: string[]; to: string; toCols: string[]; oneToOne: boolean; optional: boolean };

/** Foreign keys resolved to relations between parsed tables. */
export function relationsOf(tables: Table[]): Relation[] {
  const rels: Relation[] = [];
  for (const t of tables) {
    for (const fk of t.foreignKeys) {
      const target = findTable(tables, fk.table);
      if (!target) continue;
      const cols = fk.columns.map((c) => t.columns.find((x) => x.name === c));
      const unique =
        (fk.columns.length === t.primaryKey.length && fk.columns.every((c) => t.primaryKey.includes(c))) ||
        (fk.columns.length === 1 && !!cols[0]?.unique) ||
        t.indexes.some((ix) => ix.unique && ix.columns.length === fk.columns.length && ix.columns.every((c) => fk.columns.includes(c)));
      rels.push({
        from: t.name,
        fromCols: fk.columns,
        to: target.name,
        toCols: fk.refColumns.length ? fk.refColumns : target.primaryKey,
        oneToOne: unique,
        optional: cols.some((c) => c?.nullable),
      });
    }
  }
  return rels;
}
