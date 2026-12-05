// Translate a subset of SQL (SELECT / INSERT / UPDATE / DELETE) into MongoDB shell queries.
import { parseInserts, tokenize, type Tok } from "./sqlinsert";

type Doc = Record<string, unknown>;
type Col = { col: string };
type Agg = { fn: string; arg: string | "*"; distinct: boolean };
type Operand = Col | { lit: unknown } | Agg;
export type Style = "shell" | "node";

const isCol = (o: Operand): o is Col => "col" in o;
const isAgg = (o: Operand): o is Agg => "fn" in o;

class P {
  i = 0;
  constructor(
    public toks: Tok[],
    public alias: Set<string>,
  ) {}
  peek(o = 0) {
    return this.toks[this.i + o];
  }
  kw(...w: string[]) {
    const t = this.peek();
    return !!t && t.k === "word" && w.includes(t.v.toUpperCase());
  }
  take(...w: string[]) {
    if (this.kw(...w)) return this.toks[this.i++].v.toUpperCase();
    return null;
  }
  expect(v: string) {
    const t = this.peek();
    if (!t || (t.v !== v && t.v.toUpperCase() !== v)) throw new Error(`Expected "${v}" ${t ? `near "${t.raw}"` : "at the end"}`);
    this.i++;
  }
  ident(): string {
    const t = this.peek();
    if (!t || (t.k !== "word" && t.k !== "ident")) throw new Error(`Expected a name ${t ? `near "${t.raw}"` : "at the end"}`);
    this.i++;
    let name = t.v;
    while (this.peek()?.v === "." && this.peek(1)) {
      this.i++;
      const n = this.toks[this.i++];
      name = this.alias.has(name) ? n.v : `${name}.${n.v}`;
    }
    return name;
  }
}

const AGG = ["COUNT", "SUM", "AVG", "MIN", "MAX"];

function operand(p: P): Operand {
  const t = p.peek();
  if (!t) throw new Error("Unexpected end of query");
  if (t.k === "str") return p.i++, { lit: t.v };
  if (t.k === "num") return p.i++, { lit: Number(t.v) };
  if (t.v === "-" && p.peek(1)?.k === "num") {
    p.i += 2;
    return { lit: -Number(p.toks[p.i - 1].v) };
  }
  if (t.v === "?" || (t.k === "word" && t.v.startsWith(":"))) return p.i++, { lit: `<${t.v}>` };
  if (t.k === "word") {
    const u = t.v.toUpperCase();
    if (u === "NULL") return p.i++, { lit: null };
    if (u === "TRUE" || u === "FALSE") return p.i++, { lit: u === "TRUE" };
    if (AGG.includes(u) && p.peek(1)?.v === "(") {
      p.i += 2;
      const distinct = !!p.take("DISTINCT");
      let arg: string = "*";
      if (p.peek()?.v === "*") p.i++;
      else arg = p.ident();
      p.expect(")");
      return { fn: u, arg, distinct };
    }
  }
  return { col: p.ident() };
}

const likeToRegex = (pat: string) => ("^" + pat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".") + "$").replace(/^\^\.\*/, "").replace(/\.\*\$$/, "");
const FLIP: Record<string, string> = { "<": ">", ">": "<", "<=": ">=", ">=": "<=", "=": "=", "!=": "!=", "<>": "<>" };
const OPS: Record<string, string> = { "=": "$eq", "!=": "$ne", "<>": "$ne", "<": "$lt", ">": "$gt", "<=": "$lte", ">=": "$gte" };

type Ctx = { aggField: (a: Agg) => string };

function fieldOf(o: Operand, ctx?: Ctx): string {
  if (isCol(o)) return o.col;
  if (isAgg(o) && ctx) return ctx.aggField(o);
  throw new Error("Expected a column");
}

function predicate(p: P, ctx?: Ctx): Doc {
  if (p.peek()?.v === "(") {
    p.i++;
    const e = orExpr(p, ctx);
    p.expect(")");
    return e;
  }
  let left = operand(p);
  const not = !!p.take("NOT");
  if (p.take("IN")) {
    p.expect("(");
    const list: unknown[] = [];
    while (p.peek() && p.peek().v !== ")") {
      const o = operand(p);
      if (!("lit" in o)) throw new Error("IN (...) supports values only");
      list.push(o.lit);
      if (p.peek()?.v === ",") p.i++;
    }
    p.expect(")");
    return { [fieldOf(left, ctx)]: { [not ? "$nin" : "$in"]: list } };
  }
  if (p.take("BETWEEN")) {
    const a = operand(p);
    p.expect("AND");
    const b = operand(p);
    if (!("lit" in a) || !("lit" in b)) throw new Error("BETWEEN supports values only");
    const f = fieldOf(left, ctx);
    return not ? { $or: [{ [f]: { $lt: a.lit } }, { [f]: { $gt: b.lit } }] } : { [f]: { $gte: a.lit, $lte: b.lit } };
  }
  const like = p.take("LIKE", "ILIKE");
  if (like) {
    const o = operand(p);
    if (!("lit" in o) || typeof o.lit !== "string") throw new Error("LIKE needs a string pattern");
    const rx: Doc = { $regex: likeToRegex(o.lit), ...(like === "ILIKE" ? { $options: "i" } : {}) };
    return { [fieldOf(left, ctx)]: not ? { $not: rx } : rx };
  }
  if (p.take("IS")) {
    const neg = !!p.take("NOT");
    p.expect("NULL");
    return { [fieldOf(left, ctx)]: neg ? { $ne: null } : null };
  }
  if (not) throw new Error(`Unexpected NOT near "${p.peek()?.raw ?? ""}"`);
  const opTok = p.peek();
  if (!opTok || !(opTok.v in OPS)) throw new Error(`Expected a comparison ${opTok ? `near "${opTok.raw}"` : "at the end"}`);
  p.i++;
  let op = opTok.v;
  let right = operand(p);
  if ("lit" in left && !("lit" in right)) {
    [left, right] = [right, left];
    op = FLIP[op];
  }
  if ("lit" in right) {
    const f = fieldOf(left, ctx);
    return op === "=" ? { [f]: right.lit } : { [f]: { [OPS[op]]: right.lit } };
  }
  return { $expr: { [OPS[op]]: ["$" + fieldOf(left, ctx), "$" + fieldOf(right, ctx)] } };
}

function notExpr(p: P, ctx?: Ctx): Doc {
  if (p.take("NOT")) return { $nor: [notExpr(p, ctx)] };
  return predicate(p, ctx);
}

function andExpr(p: P, ctx?: Ctx): Doc {
  const parts = [notExpr(p, ctx)];
  while (p.take("AND")) parts.push(notExpr(p, ctx));
  if (parts.length === 1) return parts[0];
  // Merge into one object when no key repeats (field ranges merge too).
  const merged: Doc = {};
  for (const d of parts)
    for (const [k, v] of Object.entries(d)) {
      if (!(k in merged)) merged[k] = v;
      else if (isPlainOps(merged[k]) && isPlainOps(v) && !Object.keys(v as Doc).some((x) => x in (merged[k] as Doc))) merged[k] = { ...(merged[k] as Doc), ...(v as Doc) };
      else return { $and: parts };
    }
  return merged;
}
const isPlainOps = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).every((k) => k.startsWith("$") && k !== "$regex");

function orExpr(p: P, ctx?: Ctx): Doc {
  const parts = [andExpr(p, ctx)];
  while (p.take("OR")) parts.push(andExpr(p, ctx));
  return parts.length === 1 ? parts[0] : { $or: parts };
}

// ---------------------------------------------------------------- output

const KEY = /^[A-Za-z_$][\w$]*$/;
export function js(v: unknown, indent: string, depth = 0): string {
  const pad = indent.repeat(depth + 1);
  const end = indent.repeat(depth);
  const nl = indent ? "\n" : "";
  const sp = indent ? " " : "";
  if (v === undefined) return "undefined";
  if (v === null || typeof v !== "object") return typeof v === "string" ? JSON.stringify(v) : String(v);
  if (Array.isArray(v)) {
    if (!v.length) return "[]";
    const inner = v.map((x) => js(x, indent, depth + 1));
    const flat = `[${inner.join(", ")}]`;
    if (!indent || (flat.length < 60 && !flat.includes("\n"))) return flat;
    return `[${nl}${inner.map((x) => pad + x).join("," + nl)}${nl}${end}]`;
  }
  const e = Object.entries(v as Doc);
  if (!e.length) return "{}";
  const inner = e.map(([k, x]) => `${KEY.test(k) ? k : JSON.stringify(k)}:${sp}${js(x, indent, depth + 1)}`);
  const flat = `{ ${inner.join(", ")} }`;
  if (!indent || (flat.length < 60 && !flat.includes("\n"))) return indent ? flat : `{${inner.join(",")}}`;
  return `{${nl}${inner.map((x) => pad + x).join("," + nl)}${nl}${end}}`;
}

type Item = { expr: Operand; alias: string | null };

export function sqlToMongo(sql: string, style: Style, pretty: boolean): { code: string; notes: string[] } {
  const ind = pretty ? "  " : "";
  const statements = splitStatements(sql);
  if (!statements.length) throw new Error("Empty query");
  const notes: string[] = [];
  const out = statements.map((s) => one(s, style, ind, notes));
  return { code: out.join("\n\n"), notes };
}

function splitStatements(sql: string) {
  const toks = tokenize(sql, true);
  const parts: Tok[][] = [[]];
  for (const t of toks) {
    if (t.v === ";") parts.push([]);
    else parts[parts.length - 1].push(t);
  }
  return parts
    .filter((p) => p.length)
    .map((p) => ({ toks: p, text: sql.slice(p[0].pos, p[p.length - 1].pos + p[p.length - 1].raw.length) }));
}

function coll(name: string, style: Style) {
  return style === "node" ? `db.collection(${JSON.stringify(name)})` : KEY.test(name) ? `db.${name}` : `db.getCollection(${JSON.stringify(name)})`;
}

function one(s: { toks: Tok[]; text: string }, style: Style, ind: string, notes: string[]): string {
  const p = new P(s.toks, new Set());
  const first = p.peek()?.v.toUpperCase();
  const arr = style === "node" ? ".toArray()" : "";
  if (first === "INSERT") {
    const r = parseInserts(s.text + ";", true);
    const tb = r.tables[0];
    if (!tb) throw new Error("Only INSERT ... VALUES is supported");
    const docs = tb.rows.map((row) => Object.fromEntries(row.map((v, i) => [tb.columns?.[i] ?? `field${i + 1}`, v])));
    return docs.length === 1 ? `${coll(tb.name, style)}.insertOne(${js(docs[0], ind)})` : `${coll(tb.name, style)}.insertMany(${js(docs, ind)})`;
  }
  if (first === "DELETE") {
    p.i++;
    p.expect("FROM");
    const t = p.ident();
    const filter = p.take("WHERE") ? orExpr(p) : {};
    if (!p.take("WHERE") && !Object.keys(filter).length) notes.push(`DELETE without WHERE removes every document in "${t}".`);
    return `${coll(t, style)}.deleteMany(${js(filter, ind)})`;
  }
  if (first === "UPDATE") {
    p.i++;
    const t = p.ident();
    p.expect("SET");
    const $set: Doc = {};
    const $inc: Doc = {};
    const $unset: Doc = {};
    do {
      const f = p.ident();
      p.expect("=");
      // col = col + n  /  col = col - n
      if (p.peek()?.k !== "str" && p.peek()?.v === f.split(".").pop() && ["+", "-"].includes(p.peek(1)?.v ?? "") && p.peek(2)?.k === "num") {
        const sign = p.peek(1).v === "-" ? -1 : 1;
        $inc[f] = sign * Number(p.peek(2).v);
        p.i += 3;
      } else {
        const o = operand(p);
        if (!("lit" in o)) throw new Error("SET supports values and col = col + n only");
        if (o.lit === null) $unset[f] = "";
        else $set[f] = o.lit;
      }
    } while (p.peek()?.v === "," && p.i++);
    const filter = p.take("WHERE") ? orExpr(p) : {};
    const update: Doc = {};
    if (Object.keys($set).length) update.$set = $set;
    if (Object.keys($inc).length) update.$inc = $inc;
    if (Object.keys($unset).length) update.$unset = $unset;
    return `${coll(t, style)}.updateMany(${js(filter, ind)}, ${js(update, ind)})`;
  }
  if (first !== "SELECT") throw new Error("Supported: SELECT, INSERT ... VALUES, UPDATE, DELETE");
  p.i++;
  const distinct = !!p.take("DISTINCT");
  // Select list: parse after FROM so table aliases are known. Find FROM first.
  const listStart = p.i;
  let depth = 0;
  while (p.peek() && !(depth === 0 && p.kw("FROM"))) {
    if (p.peek().v === "(") depth++;
    if (p.peek().v === ")") depth--;
    p.i++;
  }
  const listEnd = p.i;
  p.expect("FROM");
  const table = p.ident();
  if (p.take("AS") || (p.peek()?.k === "word" && !p.kw("WHERE", "GROUP", "ORDER", "LIMIT", "HAVING", "OFFSET", "JOIN", "INNER", "LEFT", "RIGHT"))) p.alias.add(p.ident());
  p.alias.add(table);
  if (p.kw("JOIN", "INNER", "LEFT", "RIGHT", "CROSS", "FULL")) throw new Error("JOINs are not supported. Use $lookup in an aggregation by hand.");
  const afterFrom = p.i;
  // Parse the select list.
  p.i = listStart;
  const items: Item[] = [];
  let star = false;
  while (p.i < listEnd) {
    if (p.peek().v === "*") {
      star = true;
      p.i++;
    } else {
      const expr = operand(p);
      let alias: string | null = null;
      if (p.take("AS")) alias = p.ident();
      else if (p.i < listEnd && p.peek().v !== ",") alias = p.ident();
      items.push({ expr, alias });
    }
    if (p.i < listEnd && p.peek().v === ",") p.i++;
    else if (p.i < listEnd) throw new Error(`Unsupported expression near "${p.peek().raw}"`);
  }
  p.i = afterFrom;
  const where = p.take("WHERE") ? orExpr(p) : null;
  let group: string[] = [];
  if (p.take("GROUP")) {
    p.expect("BY");
    do group.push(p.ident());
    while (p.peek()?.v === "," && p.i++);
  }
  const aggs = items.filter((it) => isAgg(it.expr));
  const aggName = (a: Agg) => {
    const hit = items.find((it) => isAgg(it.expr) && it.expr.fn === a.fn && it.expr.arg === a.arg && it.expr.distinct === a.distinct);
    return hit?.alias ?? (a.arg === "*" ? a.fn.toLowerCase() : `${a.fn.toLowerCase()}_${a.arg.replace(/\./g, "_")}`);
  };
  const extraAggs: Agg[] = [];
  const ctx: Ctx = {
    aggField: (a) => {
      if (!aggs.some((it) => isAgg(it.expr) && it.expr.fn === a.fn && it.expr.arg === a.arg) && !extraAggs.some((x) => x.fn === a.fn && x.arg === a.arg)) extraAggs.push(a);
      return aggName(a);
    },
  };
  let having: Doc | null = null;
  if (p.take("HAVING")) having = orExpr(p, ctx);
  const sort: Doc = {};
  if (p.take("ORDER")) {
    p.expect("BY");
    do {
      const o = operand(p);
      const f = isAgg(o) ? aggName(o) : fieldOf(o);
      sort[f] = p.take("DESC") ? -1 : (p.take("ASC"), 1);
    } while (p.peek()?.v === "," && p.i++);
  }
  let limit: number | null = null;
  let skip: number | null = null;
  if (p.take("LIMIT")) {
    const a = Number(p.toks[p.i++]?.v);
    if (p.peek()?.v === ",") {
      p.i++;
      skip = a;
      limit = Number(p.toks[p.i++]?.v);
    } else limit = a;
  }
  if (p.take("OFFSET")) skip = Number(p.toks[p.i++]?.v);
  if (p.take("FETCH")) {
    p.take("FIRST", "NEXT");
    limit = Number(p.toks[p.i++]?.v);
  }
  if (p.peek()) throw new Error(`Unsupported clause near "${p.peek().raw}"`);

  const c = coll(table, style);
  const filter = where ?? {};
  const plainCols = items.filter((it) => isCol(it.expr));

  // COUNT(*) alone, no grouping -> countDocuments
  if (!group.length && items.length === 1 && isAgg(items[0].expr) && items[0].expr.fn === "COUNT" && items[0].expr.arg === "*" && !having) return `${c}.countDocuments(${js(filter, ind)})`;
  // SELECT DISTINCT col -> distinct()
  if (distinct && !group.length && items.length === 1 && isCol(items[0].expr) && !Object.keys(sort).length && limit === null) return `${c}.distinct(${JSON.stringify((items[0].expr as Col).col)}, ${js(filter, ind)})`;

  const needsAgg = group.length > 0 || aggs.length > 0 || distinct || plainCols.some((it) => it.alias && it.alias !== (it.expr as Col).col);
  if (!needsAgg) {
    const proj: Doc = {};
    if (!star && plainCols.length) {
      for (const it of plainCols) proj[(it.expr as Col).col] = 1;
      if (!("_id" in proj)) proj._id = 0;
    }
    let q = `${c}.find(${js(filter, ind)}${Object.keys(proj).length ? `, ${js(proj, ind)}` : ""})`;
    if (Object.keys(sort).length) q += `.sort(${js(sort, "")})`;
    if (skip) q += `.skip(${skip})`;
    if (limit !== null) q += `.limit(${limit})`;
    return q + arr;
  }

  const pipeline: Doc[] = [];
  if (where) pipeline.push({ $match: where });
  if (distinct && !group.length && !aggs.length) group = plainCols.map((it) => (it.expr as Col).col);
  if (group.length || aggs.length || extraAggs.length) {
    const key = (g: string) => g.replace(/\./g, "_");
    const g: Doc = { _id: group.length === 0 ? null : group.length === 1 ? "$" + group[0] : Object.fromEntries(group.map((x) => [key(x), "$" + x])) };
    const accumulators: [string, Agg][] = [...aggs.map((it) => [aggName(it.expr as Agg), it.expr as Agg] as [string, Agg]), ...extraAggs.map((a) => [aggName(a), a] as [string, Agg])];
    const sizes: string[] = [];
    for (const [name, a] of accumulators) {
      if (a.fn === "COUNT" && a.distinct) {
        g[name] = { $addToSet: "$" + a.arg };
        sizes.push(name);
      } else if (a.fn === "COUNT") g[name] = a.arg === "*" ? { $sum: 1 } : { $sum: { $cond: [{ $ifNull: ["$" + a.arg, false] }, 1, 0] } };
      else g[name] = { ["$" + a.fn.toLowerCase()]: "$" + a.arg };
    }
    pipeline.push({ $group: g });
    if (sizes.length) pipeline.push({ $set: Object.fromEntries(sizes.map((n) => [n, { $size: "$" + n }])) });
    if (having) pipeline.push({ $match: having });
    const proj: Doc = { _id: 0 };
    for (const it of plainCols) {
      const col = (it.expr as Col).col;
      if (!group.includes(col)) notes.push(`"${col}" is not in GROUP BY; it was left out.`);
      else proj[it.alias ?? key(col)] = group.length === 1 ? "$_id" : "$_id." + key(col);
    }
    for (const [name] of accumulators) if (!extraAggs.some((a) => aggName(a) === name)) proj[name] = 1;
    pipeline.push({ $project: proj });
    if (Object.keys(sort).length) {
      // After $project: sort by output names (alias, group column or aggregate name).
      const out: Doc = {};
      for (const [k, v] of Object.entries(sort)) {
        const it = items.find((x) => isCol(x.expr) && x.expr.col === k);
        out[it ? (it.alias ?? key(k)) : group.includes(k) ? key(k) : k] = v;
      }
      pipeline.push({ $sort: out });
    }
  } else {
    const proj: Doc = { _id: 0 };
    for (const it of plainCols) proj[it.alias ?? (it.expr as Col).col] = "$" + (it.expr as Col).col;
    if (Object.keys(sort).length) {
      const out: Doc = {};
      for (const [k, v] of Object.entries(sort)) {
        const it = items.find((x) => x.alias === k && isCol(x.expr));
        out[it ? (it.expr as Col).col : k] = v;
      }
      pipeline.push({ $sort: out });
    }
    pipeline.push({ $project: proj });
  }
  if (skip) pipeline.push({ $skip: skip });
  if (limit !== null) pipeline.push({ $limit: limit });
  return `${c}.aggregate(${js(pipeline, ind)})${arr}`;
}
