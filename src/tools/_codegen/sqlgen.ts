// Renderers for the sql-to-* tools. Input: tables from ./sql.ts.
import { camel, pascal, quote, safeIdent, singularPascal, snake } from "./naming";
import { isNowDefault, isUuidDefault, plainDefault, type Column, type ForeignKey, type Table } from "./sql";
import { goName } from "./langs/go";

const className = (t: Table, singular: boolean) => (singular ? singularPascal(t.name) : pascal(t.name)) || "Table";
const plural = (n: string) => (/s$/i.test(n) ? n : /[^aeiou]y$/i.test(n) ? n.slice(0, -1) + "ies" : n + "s");
const fkOf = (t: Table, col: string) => t.foreignKeys.find((f) => f.columns.length === 1 && f.columns[0] === col);
/** Relation field name from an FK column: author_id -> author, user -> user. */
const relName = (col: string, refTable: string) => {
  const base = col.replace(/_?(id|Id|ID|_fk|_key)$/, "");
  return camel(base && base !== col ? base : singularPascal(refTable));
};

// ---- TypeScript -----------------------------------------------------------------------------------
export type TsSqlOptions = {
  style: "interface" | "type";
  naming: "keep" | "camel";
  dates: "Date" | "string";
  bigint: "number" | "string" | "bigint";
  decimal: "number" | "string";
  insertTypes: boolean; // NewX type: defaults/identity/nullable optional
  singular: boolean;
  exported: boolean;
  nullStyle: "null" | "optional";
};

export function renderTsFromSql(tables: Table[], o: TsSqlOptions): string {
  const tsType = (c: Column): string => {
    let t: string;
    switch (c.base) {
      case "smallint":
      case "int":
      case "float":
      case "double":
        t = "number";
        break;
      case "bigint":
        t = o.bigint;
        break;
      case "decimal":
        t = o.decimal;
        break;
      case "bool":
        t = "boolean";
        break;
      case "date":
      case "datetime":
      case "timestamptz":
        t = o.dates;
        break;
      case "json":
        t = "unknown";
        break;
      case "binary":
        t = o.dates === "Date" ? "Uint8Array" : "string";
        break;
      case "enum":
        t = (c.enumValues ?? []).map((v) => quote(v)).join(" | ") || "string";
        break;
      default:
        t = "string";
    }
    return c.isArray ? (t.includes("|") ? `(${t})[]` : `${t}[]`) : t;
  };
  const key = (n: string) => {
    const k = o.naming === "camel" ? camel(n) : n;
    return /^[A-Za-z_$][\w$]*$/.test(k) ? k : quote(k);
  };
  const ex = o.exported ? "export " : "";
  const out: string[] = [];
  for (const t of tables) {
    const name = className(t, o.singular);
    const row = (c: Column, insert: boolean) => {
      const optional = insert && (c.nullable || c.autoInc || !!c.defaultValue);
      const nul = c.nullable ? (o.nullStyle === "null" ? " | null" : "") : "";
      const opt = optional || (c.nullable && o.nullStyle === "optional") ? "?" : "";
      return `  ${key(c.name)}${opt}: ${tsType(c)}${nul};`;
    };
    const doc = (c: Column) => (c.comment ? [`  /** ${c.comment.replace(/\*\//g, "* /")} */`] : []);
    const block = (n: string, insert: boolean) => {
      const lines = t.comment ? [`/** ${t.comment} */`] : [];
      lines.push(o.style === "interface" ? `${ex}interface ${n} {` : `${ex}type ${n} = {`);
      for (const c of t.columns) lines.push(...doc(c), row(c, insert));
      lines.push(o.style === "interface" ? "}" : "};");
      return lines.join("\n");
    };
    out.push(block(name, false));
    if (o.insertTypes) out.push(block("New" + name, true));
  }
  return out.join("\n\n") + "\n";
}

// ---- Go ------------------------------------------------------------------------------------------
export type GoSqlOptions = {
  pkg: string;
  json: boolean;
  jsonCase: "keep" | "camel";
  gorm: boolean;
  nulls: "pointer" | "sql";
  singular: boolean;
};

export function renderGoFromSql(tables: Table[], o: GoSqlOptions): string {
  const imports = new Set<string>();
  const goType = (c: Column): string => {
    let t: string;
    let nullT: string;
    switch (c.base) {
      case "smallint":
        [t, nullT] = ["int16", "sql.NullInt16"];
        break;
      case "int":
        [t, nullT] = [c.unsigned ? "uint32" : "int32", "sql.NullInt32"];
        break;
      case "bigint":
        [t, nullT] = [c.unsigned ? "uint64" : "int64", "sql.NullInt64"];
        break;
      case "float":
        [t, nullT] = ["float32", "sql.NullFloat64"];
        break;
      case "double":
        [t, nullT] = ["float64", "sql.NullFloat64"];
        break;
      case "decimal":
        [t, nullT] = ["string", "sql.NullString"];
        break;
      case "bool":
        [t, nullT] = ["bool", "sql.NullBool"];
        break;
      case "date":
      case "datetime":
      case "timestamptz":
        imports.add("time");
        [t, nullT] = ["time.Time", "sql.NullTime"];
        break;
      case "json":
        imports.add("encoding/json");
        return "json.RawMessage";
      case "binary":
        return "[]byte";
      default:
        [t, nullT] = ["string", "sql.NullString"];
    }
    if (c.isArray) return "[]" + t;
    if (!c.nullable) return t;
    if (o.nulls === "sql") {
      imports.add("database/sql");
      return nullT;
    }
    return "*" + t;
  };
  const blocks = tables.map((t) => {
    const rows = t.columns.map((c) => {
      const tags: string[] = [`db:"${c.name}"`];
      if (o.json) tags.push(`json:"${o.jsonCase === "camel" ? camel(c.name) : c.name}${c.nullable ? ",omitempty" : ""}"`);
      if (o.gorm) {
        const g = [`column:${c.name}`];
        if (c.pk) g.push("primaryKey");
        if (c.autoInc) g.push("autoIncrement");
        if (!c.nullable && !c.pk) g.push("not null");
        if (c.unique) g.push("unique");
        if (c.length && (c.base === "string" || c.base === "char")) g.push(`size:${c.length}`);
        const d = plainDefault(c);
        if (d !== null) g.push(`default:${d}`);
        tags.push(`gorm:"${g.join(";")}"`);
      }
      return { name: goName(c.name), t: goType(c), tag: "`" + tags.join(" ") + "`" };
    });
    const w1 = Math.max(...rows.map((r) => r.name.length), 0);
    const w2 = Math.max(...rows.map((r) => r.t.length), 0);
    const name = className(t, o.singular);
    const lines = [`// ${name} maps the ${t.name} table.`, `type ${name} struct {`];
    rows.forEach((r) => lines.push(`\t${r.name.padEnd(w1)} ${r.t.padEnd(w2)} ${r.tag}`));
    lines.push("}");
    if (o.gorm) lines.push("", `func (${name}) TableName() string { return ${quote(t.name)} }`);
    return lines.join("\n");
  });
  const head = [`package ${o.pkg.trim() || "models"}`, ""];
  if (imports.size) {
    const list = [...imports].sort();
    head.push(list.length === 1 ? `import "${list[0]}"` : `import (\n${list.map((i) => `\t"${i}"`).join("\n")}\n)`, "");
  }
  return head.join("\n") + "\n" + blocks.join("\n\n") + "\n";
}

// ---- Prisma --------------------------------------------------------------------------------------
export type PrismaOptions = {
  provider: "postgresql" | "mysql" | "sqlite" | "sqlserver";
  camelFields: boolean; // fieldName with @map("field_name")
  singular: boolean; // model User @@map("users")
  nativeTypes: boolean; // @db.VarChar(255)
  relations: boolean;
};

export function renderPrisma(tables: Table[], o: PrismaOptions): string {
  const models = new Map(tables.map((t) => [t.name, className(t, o.singular)]));
  const enums: string[] = [];
  type Row = { field: string; type: string; attrs: string };
  const back = new Map<string, Row[]>(); // table -> back-relation fields
  const blocks: { model: string; table: Table; lines: Row[] }[] = [];
  const enumIdent = (v: string) => v.replace(/[^A-Za-z0-9_]/g, "_").replace(/^(?=\d)/, "_") || "VALUE";
  const nameOf = (c: string) => (o.camelFields ? camel(c) || c : c);
  for (const t of tables) {
    const model = models.get(t.name)!;
    const lines: Row[] = [];
    const used = new Set<string>();
    for (const c of t.columns) {
      let pt: string;
      let native = "";
      switch (c.base) {
        case "smallint":
          pt = "Int";
          native = o.provider === "postgresql" ? "@db.SmallInt" : o.provider === "mysql" ? "@db.SmallInt" : "";
          break;
        case "int":
          pt = "Int";
          break;
        case "bigint":
          pt = "BigInt";
          break;
        case "decimal":
          pt = "Decimal";
          if (c.precision && o.provider !== "sqlite") native = `@db.Decimal(${c.precision}, ${c.scale ?? 0})`;
          break;
        case "float":
        case "double":
          pt = "Float";
          if (c.base === "float" && o.provider === "postgresql") native = "@db.Real";
          break;
        case "bool":
          pt = "Boolean";
          break;
        case "date":
          pt = "DateTime";
          if (o.provider !== "sqlite") native = "@db.Date";
          break;
        case "time":
          pt = o.provider === "sqlite" ? "String" : "DateTime";
          if (o.provider !== "sqlite") native = "@db.Time";
          break;
        case "datetime":
          pt = "DateTime";
          if (o.provider === "postgresql") native = "@db.Timestamp";
          break;
        case "timestamptz":
          pt = "DateTime";
          if (o.provider === "postgresql") native = "@db.Timestamptz";
          break;
        case "json":
          pt = o.provider === "sqlite" ? "String" : "Json";
          if (o.provider === "postgresql" && /jsonb/i.test(c.rawType)) native = "@db.JsonB";
          break;
        case "binary":
          pt = "Bytes";
          break;
        case "uuid":
          pt = "String";
          if (o.provider === "postgresql") native = "@db.Uuid";
          else if (o.provider === "sqlserver") native = "@db.UniqueIdentifier";
          break;
        case "enum": {
          const en = pascal(t.name) + pascal(c.name);
          enums.push(`enum ${en} {\n${(c.enumValues ?? []).map((v) => `  ${enumIdent(v)}${/^[A-Za-z_]\w*$/.test(v) ? "" : ` @map(${quote(v)})`}`).join("\n")}\n}`);
          pt = en;
          break;
        }
        case "char":
          pt = "String";
          if (c.length && o.provider !== "sqlite") native = `@db.Char(${c.length})`;
          break;
        case "string":
          pt = "String";
          if (c.length && o.provider !== "sqlite") native = o.provider === "sqlserver" ? `@db.NVarChar(${c.length})` : `@db.VarChar(${c.length})`;
          break;
        case "text":
          pt = "String";
          if (o.provider === "postgresql" || o.provider === "mysql") native = "@db.Text";
          break;
        default:
          pt = "String";
      }
      const attrs: string[] = [];
      if (c.pk && t.primaryKey.length === 1) attrs.push("@id");
      if (c.autoInc) attrs.push("@default(autoincrement())");
      else if (isUuidDefault(c)) attrs.push("@default(uuid())");
      else if (isNowDefault(c)) attrs.push("@default(now())");
      else {
        const d = plainDefault(c);
        if (d !== null) {
          const numeric = ["Int", "BigInt", "Float", "Decimal"].includes(pt);
          const v = c.base === "enum" ? enumIdent(d) : pt === "Boolean" ? d : numeric && /^-?\d/.test(d) ? d : quote(d);
          attrs.push(`@default(${v})`);
        }
        else if (c.defaultValue) attrs.push(`@default(dbgenerated(${quote(c.defaultValue)}))`);
      }
      if (/updated_?at/i.test(c.name) && pt === "DateTime" && !c.defaultValue) attrs.push("@updatedAt");
      if (c.unique && !c.pk) attrs.push("@unique");
      const field = nameOf(c.name);
      used.add(field);
      if (field !== c.name) attrs.push(`@map(${quote(c.name)})`);
      if (o.nativeTypes && native) attrs.push(native);
      const type = c.isArray ? `${pt}[]` : pt + (c.nullable && !c.pk ? "?" : "");
      lines.push({ field, type, attrs: attrs.join(" ") });
    }
    // Relation fields.
    if (o.relations) {
      for (const fk of t.foreignKeys) {
        const target = models.get(fk.refTable);
        if (!target) continue;
        let rel = relName(fk.columns[0], fk.refTable);
        if (used.has(rel)) rel += "Rel";
        used.add(rel);
        const nullable = fk.columns.some((col) => t.columns.find((c) => c.name === col)?.nullable);
        const relLabel = t.foreignKeys.filter((f) => f.refTable === fk.refTable).length > 1 ? `${quote(model + pascal(rel))}, ` : "";
        const del = fk.onDelete ? `, onDelete: ${pascal(fk.onDelete.toLowerCase())}` : "";
        lines.push({ field: rel, type: target + (nullable ? "?" : ""), attrs: `@relation(${relLabel}fields: [${fk.columns.map(nameOf).join(", ")}], references: [${(fk.refColumns.length ? fk.refColumns : ["id"]).map(nameOf).join(", ")}]${del})` });
        const list = back.get(fk.refTable) ?? [];
        const singleUnique = fk.columns.length === 1 && t.columns.find((c) => c.name === fk.columns[0])?.unique;
        let backName = camel(singleUnique ? model : plural(t.name)) || "items";
        if (relLabel) backName += pascal(rel);
        list.push({ field: backName, type: singleUnique ? model + "?" : model + "[]", attrs: relLabel ? `@relation(${relLabel.slice(0, -2)})` : "" });
        back.set(fk.refTable, list);
      }
    }
    blocks.push({ model, table: t, lines });
  }
  const out: string[] = [
    "generator client {",
    '  provider = "prisma-client-js"',
    "}",
    "",
    "datasource db {",
    `  provider = "${o.provider}"`,
    '  url      = env("DATABASE_URL")',
    "}",
  ];
  for (const { model, table, lines } of blocks) {
    const rows = [...lines, ...(back.get(table.name) ?? [])];
    const w1 = Math.max(...rows.map((r) => r.field.length));
    const w2 = Math.max(...rows.map((r) => r.type.length));
    const body = rows.map((r) => `  ${r.field.padEnd(w1)} ${r.attrs ? r.type.padEnd(w2) + " " + r.attrs : r.type}`.trimEnd());
    const extra: string[] = [];
    if (table.primaryKey.length > 1) extra.push(`  @@id([${table.primaryKey.map(nameOf).join(", ")}])`);
    for (const u of table.uniques) extra.push(`  @@unique([${u.map(nameOf).join(", ")}])`);
    if (model !== table.name) extra.push(`  @@map(${quote(table.name)})`);
    out.push("", `model ${model} {`, ...body, ...(extra.length ? ["", ...extra] : []), "}");
  }
  for (const e of enums) out.push("", e);
  return out.join("\n") + "\n";
}

// ---- SQLAlchemy ----------------------------------------------------------------------------------
export type SqlAlchemyOptions = {
  style: "2.0" | "1.4";
  relationships: boolean;
  singular: boolean;
};

export function renderSqlAlchemy(tables: Table[], o: SqlAlchemyOptions): string {
  const sa = new Set<string>();
  const orm = new Set<string>();
  const typing = new Set<string>();
  const std = new Map<string, Set<string>>();
  const imp = (m: string, n: string) => (std.has(m) ? std.get(m)!.add(n) : std.set(m, new Set([n])));
  const classes = new Map(tables.map((t) => [t.name, className(t, o.singular)]));
  const modern = o.style === "2.0";
  const saType = (c: Column): { sa: string; py: string } => {
    const s = (n: string, arg = "") => (sa.add(n), `${n}${arg}`);
    let r: { sa: string; py: string };
    switch (c.base) {
      case "smallint":
        r = { sa: s("SmallInteger"), py: "int" };
        break;
      case "int":
        r = { sa: s("Integer"), py: "int" };
        break;
      case "bigint":
        r = { sa: s("BigInteger"), py: "int" };
        break;
      case "decimal":
        imp("decimal", "Decimal");
        r = { sa: s("Numeric", c.precision ? `(${c.precision}, ${c.scale ?? 0})` : ""), py: "Decimal" };
        break;
      case "float":
      case "double":
        r = { sa: s("Float"), py: "float" };
        break;
      case "bool":
        r = { sa: s("Boolean"), py: "bool" };
        break;
      case "date":
        imp("datetime", "date");
        r = { sa: s("Date"), py: "date" };
        break;
      case "time":
        imp("datetime", "time");
        r = { sa: s("Time"), py: "time" };
        break;
      case "datetime":
        imp("datetime", "datetime");
        r = { sa: s("DateTime"), py: "datetime" };
        break;
      case "timestamptz":
        imp("datetime", "datetime");
        r = { sa: s("DateTime", "(timezone=True)"), py: "datetime" };
        break;
      case "json":
        typing.add("Any");
        r = { sa: s("JSON"), py: "dict[str, Any]" };
        break;
      case "binary":
        r = { sa: s("LargeBinary"), py: "bytes" };
        break;
      case "uuid":
        imp("uuid", "UUID");
        r = { sa: s("Uuid"), py: "UUID" };
        break;
      case "enum":
        r = { sa: s("Enum", `(${(c.enumValues ?? []).map((v) => quote(v)).join(", ")}, name=${quote(c.name)})`), py: "str" };
        break;
      case "text":
        r = { sa: s("Text"), py: "str" };
        break;
      case "char":
      case "string":
        r = { sa: s("String", c.length ? `(${c.length})` : ""), py: "str" };
        break;
      default:
        r = { sa: s("String"), py: "str" };
    }
    if (c.isArray) return { sa: (sa.add("ARRAY"), `ARRAY(${r.sa})`), py: `list[${r.py}]` };
    return r;
  };
  const blocks: { name: string; lines: string[] }[] = [];
  const backrefs = new Map<string, string[]>();
  for (const t of tables) {
    const cls = classes.get(t.name)!;
    const L = [`class ${cls}(Base):`, `    __tablename__ = ${quote(t.name)}`];
    const targs: string[] = [];
    if (t.uniques.length) {
      sa.add("UniqueConstraint");
      t.uniques.forEach((u) => targs.push(`UniqueConstraint(${u.map((x) => quote(x)).join(", ")})`));
    }
    if (t.schema) targs.push(`{"schema": ${quote(t.schema)}}`);
    if (targs.length) L.push(`    __table_args__ = (${targs.join(", ")}${targs.length === 1 ? "," : ""})`);
    L.push("");
    const used = new Set<string>();
    for (const c of t.columns) {
      const ty = saType(c);
      const args: string[] = [ty.sa];
      const fk = fkOf(t, c.name);
      if (fk) {
        sa.add("ForeignKey");
        args.push(`ForeignKey(${quote(`${fk.refTable}.${fk.refColumns[0] ?? "id"}`)}${fk.onDelete ? `, ondelete=${quote(fk.onDelete)}` : ""})`);
      }
      if (c.pk) args.push("primary_key=True");
      if (c.autoInc && !c.pk) args.push("autoincrement=True");
      if (c.unique && !c.pk) args.push("unique=True");
      if (!modern && !c.pk) args.push(`nullable=${c.nullable ? "True" : "False"}`);
      if (isNowDefault(c)) (sa.add("func"), args.push("server_default=func.now()"));
      else if (c.defaultValue && !c.autoInc) {
        const pd = plainDefault(c);
        const numeric = ["bool", "smallint", "int", "bigint", "decimal", "float", "double"].includes(c.base);
        const sd = pd === null ? c.defaultValue : numeric ? pd : `'${pd.replace(/'/g, "''")}'`;
        sa.add("text");
        args.push(`server_default=text(${quote(sd)})`);
      }
      if (c.comment) args.push(`comment=${quote(c.comment)}`);
      let attr = safeIdent(snake(c.name) || c.name, "python");
      const colArg = attr !== c.name ? `${quote(c.name)}, ` : "";
      used.add(attr);
      if (modern) {
        orm.add("Mapped").add("mapped_column");
        const py = c.nullable && !c.pk ? (typing.add("Optional"), `Optional[${ty.py}]`) : ty.py;
        L.push(`    ${attr}: Mapped[${py}] = mapped_column(${colArg}${args.join(", ")})`);
      } else {
        sa.add("Column");
        L.push(`    ${attr} = Column(${colArg}${args.join(", ")})`);
      }
      attr = "";
    }
    if (o.relationships) {
      for (const fk of t.foreignKeys) {
        const target = classes.get(fk.refTable);
        if (!target) continue;
        orm.add("relationship");
        let rel = snake(relName(fk.columns[0], fk.refTable));
        if (used.has(rel)) rel += "_rel";
        used.add(rel);
        const backName = snake(plural(t.name));
        const multi = t.foreignKeys.filter((f) => f.refTable === fk.refTable).length > 1;
        const fkArg = multi ? `, foreign_keys=[${fk.columns.map((x) => safeIdent(snake(x), "python")).join(", ")}]` : "";
        L.push(modern ? `    ${rel}: Mapped["${target}"] = relationship(back_populates=${quote(multi ? backName + "_" + rel : backName)}${fkArg})` : `    ${rel} = relationship(${quote(target)}, back_populates=${quote(multi ? backName + "_" + rel : backName)}${fkArg})`);
        const list = backrefs.get(fk.refTable) ?? [];
        list.push(modern ? `    ${multi ? backName + "_" + rel : backName}: Mapped[list["${cls}"]] = relationship(back_populates=${quote(rel)}${multi ? `, foreign_keys="${cls}.${fk.columns.map((x) => safeIdent(snake(x), "python")).join(", ")}"` : ""})` : `    ${multi ? backName + "_" + rel : backName} = relationship(${quote(cls)}, back_populates=${quote(rel)})`);
        backrefs.set(fk.refTable, list);
      }
    }
    blocks.push({ name: t.name, lines: L });
  }
  const body = blocks.map(({ name, lines }) => {
    const br = backrefs.get(name);
    return [...lines, ...(br?.length ? ["", ...br] : [])].join("\n");
  });
  const head: string[] = [];
  if (modern) head.push("from __future__ import annotations", "");
  for (const [m, n] of [...std.entries()].sort()) head.push(`from ${m} import ${[...n].sort().join(", ")}`);
  if (typing.size) head.push(`from typing import ${[...typing].sort().join(", ")}`);
  if (std.size || typing.size) head.push("");
  if (modern) orm.add("DeclarativeBase");
  else orm.add("declarative_base");
  if (sa.size) head.push(`from sqlalchemy import ${[...sa].sort().join(", ")}`);
  head.push(`from sqlalchemy.orm import ${[...orm].sort().join(", ")}`, "", "");
  if (modern) head.push("class Base(DeclarativeBase):", "    pass", "", "", "");
  else head.push("Base = declarative_base()", "", "", "");
  return head.join("\n") + body.join("\n\n\n") + "\n";
}

// ---- JPA -----------------------------------------------------------------------------------------
export type JpaOptions = {
  pkg: string;
  ns: "jakarta" | "javax";
  lombok: boolean;
  relations: boolean; // FK columns as @ManyToOne
  singular: boolean;
  dates: "java.time" | "legacy";
};

export function renderJpa(tables: Table[], o: JpaOptions): string {
  const classes = new Map(tables.map((t) => [t.name, className(t, o.singular)]));
  const files: string[] = [];
  for (const t of tables) {
    const imports = new Set<string>([`${o.ns}.persistence.Entity`, `${o.ns}.persistence.Table`, `${o.ns}.persistence.Column`]);
    const cls = classes.get(t.name)!;
    const composite = t.primaryKey.length > 1;
    const jType = (c: Column): string => {
      const add = (i: string, n: string) => (imports.add(i), n);
      if (c.isArray) return add("java.util.List", "List<String>");
      switch (c.base) {
        case "smallint":
          return "Short";
        case "int":
          return "Integer";
        case "bigint":
          return "Long";
        case "decimal":
          return add("java.math.BigDecimal", "BigDecimal");
        case "float":
          return "Float";
        case "double":
          return "Double";
        case "bool":
          return "Boolean";
        case "date":
          return o.dates === "java.time" ? add("java.time.LocalDate", "LocalDate") : add("java.util.Date", "Date");
        case "time":
          return o.dates === "java.time" ? add("java.time.LocalTime", "LocalTime") : add("java.util.Date", "Date");
        case "datetime":
          return o.dates === "java.time" ? add("java.time.LocalDateTime", "LocalDateTime") : add("java.util.Date", "Date");
        case "timestamptz":
          return o.dates === "java.time" ? add("java.time.OffsetDateTime", "OffsetDateTime") : add("java.util.Date", "Date");
        case "uuid":
          return add("java.util.UUID", "UUID");
        case "binary":
          return "byte[]";
        default:
          return "String";
      }
    };
    const L: string[] = [];
    if (o.lombok) {
      ["lombok.Getter", "lombok.Setter", "lombok.NoArgsConstructor"].forEach((i) => imports.add(i));
      L.push("@Getter", "@Setter", "@NoArgsConstructor");
    }
    L.push("@Entity");
    const tableArgs = [`name = ${quote(t.name)}`];
    if (t.schema) tableArgs.push(`schema = ${quote(t.schema)}`);
    if (t.uniques.length) {
      imports.add(`${o.ns}.persistence.UniqueConstraint`);
      tableArgs.push(`uniqueConstraints = {${t.uniques.map((u) => `@UniqueConstraint(columnNames = {${u.map((x) => quote(x)).join(", ")}})`).join(", ")}}`);
    }
    L.push(`@Table(${tableArgs.join(", ")})`);
    if (composite) {
      imports.add(`${o.ns}.persistence.IdClass`);
      L.push(`@IdClass(${cls}.${cls}Id.class)`);
    }
    L.push(`public class ${cls} {`);
    const fields: { type: string; name: string }[] = [];
    for (const c of t.columns) {
      const fk = o.relations ? fkOf(t, c.name) : undefined;
      const target = fk && classes.get(fk.refTable);
      const fname = safeIdent(camel(c.name) || "field", "java");
      L.push("");
      if (c.pk) {
        imports.add(`${o.ns}.persistence.Id`);
        L.push("    @Id");
        if (c.autoInc) {
          imports.add(`${o.ns}.persistence.GeneratedValue`).add(`${o.ns}.persistence.GenerationType`);
          L.push("    @GeneratedValue(strategy = GenerationType.IDENTITY)");
        } else if (isUuidDefault(c) && c.base === "uuid") {
          imports.add(`${o.ns}.persistence.GeneratedValue`).add(`${o.ns}.persistence.GenerationType`);
          L.push("    @GeneratedValue(strategy = GenerationType.UUID)");
        }
      }
      if (target && !c.pk) {
        imports.add(`${o.ns}.persistence.ManyToOne`).add(`${o.ns}.persistence.JoinColumn`).add(`${o.ns}.persistence.FetchType`);
        const rel = safeIdent(relName(c.name, fk!.refTable), "java");
        L.push(`    @ManyToOne(fetch = FetchType.LAZY${c.nullable ? "" : ", optional = false"})`);
        L.push(`    @JoinColumn(name = ${quote(c.name)}${c.nullable ? "" : ", nullable = false"})`);
        L.push(`    private ${target} ${rel};`);
        fields.push({ type: target, name: rel });
        continue;
      }
      if (c.base === "enum") {
        imports.add(`${o.ns}.persistence.Enumerated`).add(`${o.ns}.persistence.EnumType`);
        L.push("    @Enumerated(EnumType.STRING)");
      }
      if (c.base === "binary") {
        imports.add(`${o.ns}.persistence.Lob`);
        L.push("    @Lob");
      }
      const cargs = [`name = ${quote(c.name)}`];
      if (!c.nullable && !c.pk) cargs.push("nullable = false");
      if (c.unique && !c.pk) cargs.push("unique = true");
      if (c.length && (c.base === "string" || c.base === "char")) cargs.push(`length = ${c.length}`);
      if (c.base === "decimal" && c.precision) cargs.push(`precision = ${c.precision}`, `scale = ${c.scale ?? 0}`);
      if (c.isArray || c.base === "json") {
        imports.add("org.hibernate.annotations.JdbcTypeCode").add("org.hibernate.type.SqlTypes");
        L.push(`    @JdbcTypeCode(SqlTypes.${c.isArray ? "ARRAY" : "JSON"})`);
      } else if (c.base === "text") cargs.push('columnDefinition = "TEXT"');
      if (isNowDefault(c) || (c.autoInc && !c.pk)) cargs.push("insertable = false", "updatable = false");
      L.push(`    @Column(${cargs.join(", ")})`);
      const type = c.base === "enum" ? cls + pascal(c.name) : jType(c);
      L.push(`    private ${type} ${fname};`);
      fields.push({ type, name: fname });
    }
    // Enums used by enum columns.
    for (const c of t.columns.filter((x) => x.base === "enum")) {
      L.push("", `    public enum ${cls}${pascal(c.name)} { ${(c.enumValues ?? []).map((v) => safeIdent(v.replace(/[^A-Za-z0-9_]/g, "_"), "java", "VALUE")).join(", ")} }`);
    }
    if (composite) {
      imports.add("java.io.Serializable");
      L.push("", `    public static class ${cls}Id implements Serializable {`);
      for (const pk of t.primaryKey) {
        const c = t.columns.find((x) => x.name === pk);
        if (c) L.push(`        private ${jType(c)} ${safeIdent(camel(c.name), "java")};`);
      }
      L.push("", "        public boolean equals(Object o) {", "            if (this == o) return true;", `            if (!(o instanceof ${cls}Id other)) return false;`, `            return ${t.primaryKey.map((pk) => `java.util.Objects.equals(${safeIdent(camel(pk), "java")}, other.${safeIdent(camel(pk), "java")})`).join(" && ")};`, "        }", "", "        public int hashCode() {", `            return java.util.Objects.hash(${t.primaryKey.map((pk) => safeIdent(camel(pk), "java")).join(", ")});`, "        }", "    }");
    }
    if (!o.lombok) {
      L.push("", `    public ${cls}() {}`);
      for (const f of fields) {
        const P = pascal(f.name);
        L.push("", `    public ${f.type} get${P}() { return ${f.name}; }`, `    public void set${P}(${f.type} ${f.name}) { this.${f.name} = ${f.name}; }`);
      }
    }
    L.push("}");
    const head: string[] = [`// ${cls}.java`];
    if (o.pkg.trim()) head.push(`package ${o.pkg.trim()};`, "");
    const sorted = [...imports].sort((a, b) => (a.startsWith("java.") === b.startsWith("java.") ? a.localeCompare(b) : a.startsWith("java.") ? 1 : -1));
    head.push(...sorted.map((i) => `import ${i};`), "");
    files.push(head.join("\n") + "\n" + L.join("\n"));
  }
  return files.join("\n\n") + "\n";
}

export type { ForeignKey };
