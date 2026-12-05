// Heuristic index advisor: reads SELECT / UPDATE / DELETE statements, finds equality, range, join,
// ORDER BY and GROUP BY columns per table and proposes composite indexes (equality first, then one range
// or the sort columns). It never sees data or statistics, so every suggestion is a starting point.
import { ID, QID, STR, matchParen, protect, splitTopLevel, statements, identName, type Protected } from "./dialect";
import { findTable, type Table } from "./ddl";

export type AdvDialect = "postgres" | "mysql" | "sqlite" | "sqlserver" | "oracle";
export type Reason = { key: string; vars?: Record<string, string> };
export type Suggestion = { table: string; columns: string[]; include: string[]; reasons: Reason[]; sql: string; coveredBy?: string; expression?: boolean };
export type Advice = { suggestions: Suggestion[]; warnings: Reason[]; tables: string[] };

const KW = new Set(
  "where on join left right inner outer full cross natural group order limit offset having union using set values select as and or not lateral straight_join fetch for window except intersect returning".split(" "),
);

type Ref = { table: string; alias: string };
type Pred = { table: string; col: string; kind: "eq" | "range" | "join" | "in" | "null" | "prefix" };

function norm(p: Protected, s: string) {
  return identName(p, s).toLowerCase();
}

export function advise(sqlText: string, schema: Table[], dialect: AdvDialect): Advice {
  const p = protect(sqlText, { identQuotes: dialect === "mysql" ? "`" : dialect === "sqlserver" ? '"[' : '"', stringQuotes: "'", backslash: dialect === "mysql", hashComments: dialect === "mysql" });
  const code = p.code.replace(new RegExp(`${String.fromCharCode(0xe002)}\\d+${String.fromCharCode(0xe002)}`, "g"), " ");
  const suggestions: Suggestion[] = [];
  const warnings: Reason[] = [];
  const allTables = new Set<string>();
  const warn = (key: string, vars?: Record<string, string>) => {
    if (!warnings.some((w) => w.key === key && JSON.stringify(w.vars) === JSON.stringify(vars))) warnings.push({ key, vars });
  };

  for (const stmt of statements(code)) {
    // Treat each subquery body like its own statement too (simple approach: analyse the flattened text).
    const refs: Ref[] = [];
    const fromRe = new RegExp(`\\b(FROM|JOIN|UPDATE|INTO)\\s+(${QID})(?:\\s+(?:AS\\s+)?(${ID}))?`, "gi");
    for (const m of stmt.matchAll(fromRe)) {
      if (m[1].toUpperCase() === "INTO") continue;
      const name = norm(p, m[2].split(".").pop()!.trim());
      if (KW.has(name)) continue;
      const alias = m[3] && !KW.has(m[3].toLowerCase()) ? norm(p, m[3]) : name;
      refs.push({ table: name, alias });
      allTables.add(name);
      // Comma-separated FROM list: FROM a x, b y
      if (m[1].toUpperCase() === "FROM") {
        const after = stmt.slice((m.index ?? 0) + m[0].length);
        const stop = after.search(/\b(WHERE|GROUP|ORDER|LIMIT|HAVING|UNION|JOIN|LEFT|RIGHT|INNER|CROSS|FULL)\b|;|\)/i);
        const seg = stop >= 0 ? after.slice(0, stop) : after;
        for (const part of splitTopLevel(seg).slice(1)) {
          const pm = new RegExp(`^\\s*(${QID})(?:\\s+(?:AS\\s+)?(${ID}))?\\s*$`, "i").exec(part);
          if (pm) {
            const n = norm(p, pm[1].split(".").pop()!.trim());
            refs.push({ table: n, alias: pm[2] ? norm(p, pm[2]) : n });
            allTables.add(n);
          }
        }
      }
    }
    if (!refs.length) continue;
    if (/\bSELECT\s+(DISTINCT\s+)?\*/i.test(stmt)) warn("wSelectStar");

    const resolve = (ref: string): { table: string; col: string } | null => {
      const parts = ref.split(".").map((x) => norm(p, x.trim()));
      if (parts.length >= 2) {
        const col = parts[parts.length - 1];
        const a = parts[parts.length - 2];
        const r = refs.find((x) => x.alias === a) ?? refs.find((x) => x.table === a);
        return r ? { table: r.table, col } : null;
      }
      const col = parts[0];
      if (refs.length === 1) return { table: refs[0].table, col };
      const owner = refs.find((r) => findTable(schema, r.table)?.columns.some((c) => c.name.toLowerCase() === col));
      return owner ? { table: owner.table, col } : null;
    };

    const preds: Pred[] = [];
    const colRe = `(${QID})`;
    const analyseCond = (cond: string) => {
      if (/\bOR\b/i.test(cond.replace(/\([^()]*\)/g, ""))) warn("wOr");
      for (const raw of splitAnd(cond)) {
        const c = raw.trim().replace(/^\(+|\)+$/g, (m) => m).trim();
        let m: RegExpExecArray | null;
        if ((m = new RegExp(`^${colRe}\\s*=\\s*${colRe}$`).exec(c)) && !/^\d/.test(m[2])) {
          const a = resolve(m[1]);
          const b = resolve(m[2]);
          if (a && b && a.table !== b.table) {
            preds.push({ ...a, kind: "join" }, { ...b, kind: "join" });
            continue;
          }
          if (a) preds.push({ ...a, kind: "eq" });
          continue;
        }
        if ((m = new RegExp(`^${colRe}\\s*(=|<=>|IS\\s+NOT\\s+DISTINCT\\s+FROM)\\s*(${STR}|[-+]?[\\d.]+|\\?|\\$\\d+|:\\w+|@\\w+|TRUE|FALSE|NULL|CURRENT_\\w+|NOW\\(\\))$`, "i").exec(c))) {
          const a = resolve(m[1]);
          if (a) preds.push({ ...a, kind: "eq" });
          continue;
        }
        if ((m = new RegExp(`^(${STR}|[-+]?[\\d.]+|\\?|\\$\\d+|:\\w+)\\s*=\\s*${colRe}$`, "i").exec(c))) {
          const a = resolve(m[2]);
          if (a) preds.push({ ...a, kind: "eq" });
          continue;
        }
        if ((m = new RegExp(`^${colRe}\\s+IN\\s*\\(`, "i").exec(c))) {
          const a = resolve(m[1]);
          if (a) preds.push({ ...a, kind: "in" });
          continue;
        }
        if ((m = new RegExp(`^${colRe}\\s+IS\\s+(NOT\\s+)?NULL$`, "i").exec(c))) {
          const a = resolve(m[1]);
          if (a && !m[2]) preds.push({ ...a, kind: "null" });
          continue;
        }
        if ((m = new RegExp(`^${colRe}\\s*(<|>|<=|>=)\\s*`, "i").exec(c)) || (m = new RegExp(`^${colRe}\\s+BETWEEN\\s+`, "i").exec(c))) {
          const a = resolve(m[1]);
          if (a) preds.push({ ...a, kind: "range" });
          continue;
        }
        if ((m = new RegExp(`^${colRe}\\s+(I?LIKE)\\s+(${STR})`, "i").exec(c))) {
          const a = resolve(m[1]);
          const pat = p.strings[Number(m[3].slice(1, -1))];
          if (a && /^[%_]/.test(pat)) warn("wLeadingWildcard", { col: a.col });
          else if (a && m[2].toUpperCase() === "ILIKE") warn("wIlike", { col: a.col });
          else if (a) preds.push({ ...a, kind: "prefix" });
          continue;
        }
        if ((m = new RegExp(`^${colRe}\\s*(<>|!=)`, "i").exec(c)) || /^\s*NOT\s+/i.test(c) || new RegExp(`^${colRe}\\s+NOT\\s+IN\\b`, "i").test(c)) {
          const a = m ? resolve(m[1]) : null;
          if (a) warn("wNotEqual", { col: a.col });
          continue;
        }
        if ((m = new RegExp(`^(\\w+)\\s*\\(\\s*${colRe}[^)]*\\)\\s*(=|<|>|<=|>=|LIKE|IN|BETWEEN)`, "i").exec(c))) {
          const a = resolve(m[2]);
          if (a) {
            warn("wFunction", { fn: m[1].toUpperCase(), col: a.col });
            if (dialect === "postgres" || dialect === "oracle" || dialect === "mysql" || dialect === "sqlite") {
              const expr = `${m[1].toLowerCase()}(${a.col})`;
              suggestions.push(make(a.table, [expr], [], [{ key: "rExpression", vars: { expr } }], dialect, true));
            }
          }
        }
      }
    };

    for (const m of stmt.matchAll(/\bWHERE\b/gi)) analyseCond(clause(stmt, (m.index ?? 0) + 5, /\b(GROUP\s+BY|ORDER\s+BY|LIMIT|HAVING|UNION|OFFSET|FETCH|RETURNING|WINDOW|FOR\s+UPDATE)\b|;/i));
    for (const m of stmt.matchAll(/\bON\b/gi)) analyseCond(clause(stmt, (m.index ?? 0) + 2, /\b(WHERE|GROUP\s+BY|ORDER\s+BY|LIMIT|HAVING|UNION|JOIN|LEFT|RIGHT|INNER|CROSS|FULL|NATURAL)\b|;/i));
    for (const m of stmt.matchAll(new RegExp(`\\bUSING\\s*\\(([^)]*)\\)`, "gi"))) {
      for (const col of m[1].split(",").map((x) => norm(p, x.trim()))) for (const r of refs) preds.push({ table: r.table, col, kind: "join" });
    }

    const order: { table: string; col: string; desc: boolean }[] = [];
    const om = /\bORDER\s+BY\b/i.exec(stmt);
    if (om) {
      for (const part of splitTopLevel(clause(stmt, om.index + om[0].length, /\b(LIMIT|OFFSET|FETCH|FOR|UNION)\b|;|\)\s*$/i))) {
        const pm = new RegExp(`^\\s*(${QID})\\s*(ASC|DESC)?(\\s+NULLS\\s+(FIRST|LAST))?\\s*$`, "i").exec(part);
        const r = pm ? resolve(pm[1]) : null;
        if (r) order.push({ ...r, desc: /DESC/i.test(pm![2] ?? "") });
      }
    }
    const group: { table: string; col: string }[] = [];
    const gm = /\bGROUP\s+BY\b/i.exec(stmt);
    if (gm) {
      for (const part of splitTopLevel(clause(stmt, gm.index + gm[0].length, /\b(HAVING|ORDER|LIMIT|UNION|WINDOW)\b|;/i))) {
        const r = new RegExp(`^\\s*(${QID})\\s*$`).test(part) ? resolve(part.trim()) : null;
        if (r) group.push(r);
      }
    }
    // Select-list columns, for covering suggestions.
    const sel: { table: string; col: string }[] = [];
    const sm = /\bSELECT\s+(DISTINCT\s+)?/i.exec(stmt);
    if (sm) {
      const from = stmt.slice(sm.index).search(/\bFROM\b/i);
      if (from > 0) {
        for (const part of splitTopLevel(stmt.slice(sm.index + sm[0].length, sm.index + from))) {
          const pm = new RegExp(`^\\s*(${QID})(\\s+(AS\\s+)?${ID})?\\s*$`, "i").exec(part);
          const r = pm ? resolve(pm[1]) : null;
          if (r) sel.push(r);
        }
      }
    }

    // Build one suggestion per table.
    for (const ref of uniq(refs.map((r) => r.table))) {
      const mine = preds.filter((x) => x.table === ref);
      const eq = uniq(mine.filter((x) => x.kind === "eq" || x.kind === "null").map((x) => x.col));
      const ins = uniq(mine.filter((x) => x.kind === "in").map((x) => x.col)).filter((c) => !eq.includes(c));
      const ranges = uniq(mine.filter((x) => x.kind === "range" || x.kind === "prefix").map((x) => x.col)).filter((c) => !eq.includes(c) && !ins.includes(c));
      const joins = uniq(mine.filter((x) => x.kind === "join").map((x) => x.col)).filter((c) => !eq.includes(c));
      const reasons: Reason[] = [];
      const key: string[] = [...eq, ...ins];
      if (eq.length) reasons.push({ key: "rEquality", vars: { cols: eq.join(", ") } });
      if (ins.length) reasons.push({ key: "rIn", vars: { cols: ins.join(", ") } });
      const ord = order.filter((o) => o.table === ref);
      const orderAllHere = ord.length > 0 && ord.length === order.length;
      const grp = group.filter((g) => g.table === ref);
      if (ranges.length) {
        key.push(ranges[0]);
        reasons.push({ key: "rRange", vars: { col: ranges[0] } });
        if (ranges.length > 1) reasons.push({ key: "rMoreRanges", vars: { cols: ranges.slice(1).join(", ") } });
        if (orderAllHere && ord[0].col !== ranges[0]) reasons.push({ key: "rSortAfterRange" });
      } else if (orderAllHere) {
        const mixed = ord.some((o) => o.desc !== ord[0].desc);
        for (const o of ord) if (!key.includes(o.col)) key.push(o.col + (mixed && o.desc ? " DESC" : ""));
        reasons.push({ key: mixed ? "rOrderMixed" : "rOrder", vars: { cols: ord.map((o) => o.col).join(", ") } });
        if (ins.length) reasons.push({ key: "rInThenSort", vars: { cols: ins.join(", ") } });
      } else if (grp.length && grp.length === group.length) {
        for (const g of grp) if (!key.includes(g.col)) key.push(g.col);
        reasons.push({ key: "rGroup", vars: { cols: grp.map((g) => g.col).join(", ") } });
      }
      if (key.length) {
        const keyCols = key.map((k) => k.replace(/ DESC$/, ""));
        const include = uniq(sel.filter((s) => s.table === ref).map((s) => s.col)).filter((c) => !keyCols.includes(c));
        const s = make(ref, key, include.length && include.length <= 4 ? include : [], reasons, dialect);
        suggestions.push(s);
      }
      for (const j of joins) {
        const t = findTable(schema, ref);
        const isPk = t ? t.primaryKey.length === 1 && t.primaryKey[0].toLowerCase() === j : j === "id";
        if (isPk) continue;
        if (key.length && key[0] === j) continue;
        suggestions.push(make(ref, [j], [], [{ key: "rJoin", vars: { col: j } }], dialect));
      }
    }
  }

  // De-duplicate, drop prefixes of longer suggestions, and check existing indexes from the schema.
  const out: Suggestion[] = [];
  for (const s of suggestions) {
    if (out.some((o) => o.table === s.table && startsWith(o.columns, s.columns))) {
      const o = out.find((x) => x.table === s.table && startsWith(x.columns, s.columns))!;
      for (const r of s.reasons) if (!o.reasons.some((x) => x.key === r.key && JSON.stringify(x.vars) === JSON.stringify(r.vars))) o.reasons.push(r);
      continue;
    }
    for (let i = out.length - 1; i >= 0; i--)
      if (out[i].table === s.table && startsWith(s.columns, out[i].columns) && !out[i].expression) {
        s.reasons.unshift(...out[i].reasons);
        out.splice(i, 1);
      }
    out.push(s);
  }
  for (const s of out) {
    const t = findTable(schema, s.table);
    if (!t) continue;
    const cols = s.columns.map((c) => c.replace(/ DESC$/, "").toLowerCase());
    const pk = t.primaryKey.map((c) => c.toLowerCase());
    if (startsWith(pk, cols)) s.coveredBy = "PRIMARY KEY";
    const ix = t.indexes.find((i) => startsWith(i.columns.map((c) => c.toLowerCase()), cols));
    if (ix) s.coveredBy = ix.name ?? "index";
    for (const c of cols) if (!c.includes("(") && !t.columns.some((x) => x.name.toLowerCase() === c)) s.reasons.push({ key: "rUnknownColumn", vars: { col: c } });
  }
  return { suggestions: out, warnings, tables: [...allTables] };
}

function startsWith(a: string[], b: string[]) {
  if (b.length > a.length) return false;
  return b.every((x, i) => x.replace(/ DESC$/, "") === a[i].replace(/ DESC$/, ""));
}

function uniq<T>(a: T[]) {
  return [...new Set(a)];
}

function splitAnd(cond: string): string[] {
  const out: string[] = [];
  let d = 0;
  let cur = "";
  const words = cond.split(/(\s+|\(|\))/);
  let between = false;
  for (const w of words) {
    if (w === "(") d++;
    if (w === ")") d--;
    if (/^BETWEEN$/i.test(w)) between = true;
    if (d === 0 && /^AND$/i.test(w)) {
      if (between) {
        between = false;
        cur += w;
        continue;
      }
      out.push(cur);
      cur = "";
      continue;
    }
    cur += w;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean).map((x) => (/^\(/.test(x) && matchParen(x, 0) === x.length - 1 ? x.slice(1, -1) : x));
}

/** Text from start until the stop pattern at depth 0 (or a closing parenthesis that ends a subquery). */
function clause(s: string, start: number, stop: RegExp): string {
  let d = 0;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (ch === "(") d++;
    else if (ch === ")") {
      if (d === 0) return s.slice(start, i);
      d--;
    } else if (d === 0) {
      const m = stop.exec(s.slice(i, i + 40));
      if (m && m.index === 0 && (i === start || /[\s;)]/.test(s[i - 1]) || s[i] === ";")) return s.slice(start, i);
    }
  }
  return s.slice(start);
}

function make(table: string, columns: string[], include: string[], reasons: Reason[], d: AdvDialect, expression = false): Suggestion {
  const name = `idx_${table}_${columns.map((c) => c.replace(/ DESC$/, "").replace(/\W+/g, "_").replace(/^_|_$/g, "")).join("_")}`.slice(0, d === "oracle" ? 30 : 63);
  const incl = include.length && (d === "postgres" || d === "sqlserver");
  const key = incl ? columns : [...columns, ...include];
  const cols = key.map((c) => (expression ? (d === "mysql" ? `(${c})` : c) : c)).join(", ");
  let sql = `CREATE INDEX ${name} ON ${table} (${cols})`;
  if (incl) sql += ` INCLUDE (${include.join(", ")})`;
  if (!incl && include.length) reasons = [...reasons, { key: "rCovering", vars: { cols: include.join(", ") } }];
  else if (incl) reasons = [...reasons, { key: "rInclude", vars: { cols: include.join(", ") } }];
  return { table, columns, include: incl ? include : [], reasons, sql: sql + ";", expression };
}
