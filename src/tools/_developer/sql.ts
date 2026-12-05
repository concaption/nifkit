// Small SQL tokenizer: enough for minifying and syntax colouring (formatting uses sql-formatter).
export type Tok = { k: "ws" | "comment" | "string" | "ident" | "number" | "word" | "punct" | "param"; s: string };

export function tokenize(sql: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const ch = sql[i];
    const two = sql.slice(i, i + 2);
    let m: RegExpExecArray | null;
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < n && /\s/.test(sql[j])) j++;
      out.push({ k: "ws", s: sql.slice(i, j) });
      i = j;
    } else if (two === "--" || (ch === "#" && !/[\w#]/.test(sql[i + 1] ?? ""))) {
      let j = sql.indexOf("\n", i);
      if (j < 0) j = n;
      out.push({ k: "comment", s: sql.slice(i, j) });
      i = j;
    } else if (two === "/*") {
      let j = sql.indexOf("*/", i + 2);
      j = j < 0 ? n : j + 2;
      out.push({ k: "comment", s: sql.slice(i, j) });
      i = j;
    } else if (ch === "'" || ch === '"' || ch === "`") {
      let j = i + 1;
      while (j < n) {
        if (sql[j] === "\\" && ch === "'") j += 2;
        else if (sql[j] === ch) {
          if (sql[j + 1] === ch) j += 2;
          else break;
        } else j++;
      }
      out.push({ k: ch === "'" ? "string" : "ident", s: sql.slice(i, j + 1) });
      i = j + 1;
    } else if (ch === "[" && /^\[[^\]\n]*\]/.test(sql.slice(i))) {
      const j = sql.indexOf("]", i);
      out.push({ k: "ident", s: sql.slice(i, j + 1) });
      i = j + 1;
    } else if ((m = /^\$([A-Za-z_]\w*)?\$/.exec(sql.slice(i)))) {
      const tag = m[0];
      const j = sql.indexOf(tag, i + tag.length);
      const end = j < 0 ? n : j + tag.length;
      out.push({ k: "string", s: sql.slice(i, end) });
      i = end;
    } else if ((m = /^(?:0x[0-9a-fA-F]+|\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+)/.exec(sql.slice(i)))) {
      out.push({ k: "number", s: m[0] });
      i += m[0].length;
    } else if ((m = /^(?:[:@$?][A-Za-z_0-9]*)/.exec(sql.slice(i))) && (ch !== ":" || /[A-Za-z_]/.test(sql[i + 1] ?? ""))) {
      out.push({ k: "param", s: m[0] });
      i += m[0].length;
    } else if ((m = /^[\p{L}_][\p{L}\p{N}_$]*/u.exec(sql.slice(i)))) {
      out.push({ k: "word", s: m[0] });
      i += m[0].length;
    } else {
      out.push({ k: "punct", s: ch });
      i++;
    }
  }
  return out;
}

export const KEYWORDS = new Set(
  `select from where and or not in is null like ilike between exists as on join inner left right full outer cross natural using group by order having limit offset fetch first next rows only union all intersect except distinct insert into values update set delete create table view index unique primary key foreign references drop alter add column constraint default check case when then else end with recursive returning asc desc nulls if replace temporary temp database schema grant revoke begin commit rollback transaction truncate merge matched over partition window lateral cascade restrict collate escape top procedure function trigger declare return returns language exec execute show describe explain analyze vacuum pragma upsert conflict do nothing interval true false any some cast`.split(/\s+/),
);

/** Collapse SQL onto one line. Strings and quoted names are kept exactly. */
export function minifySql(sql: string, keepComments: boolean) {
  const toks = tokenize(sql);
  let out = "";
  let pendingSpace = false;
  const tight = /^[(),;.=<>!+\-*/%|&^~]$/;
  for (const t of toks) {
    if (t.k === "ws") {
      pendingSpace = true;
      continue;
    }
    if (t.k === "comment") {
      if (!keepComments) {
        pendingSpace = true;
        continue;
      }
      // line comments would swallow the rest of the line: convert them to block comments
      const body = t.s.startsWith("/*") ? t.s : `/* ${t.s.replace(/^(--|#)\s?/, "").replace(/\*\//g, "* /")} */`;
      out += (out && !/\s$/.test(out) ? " " : "") + body + " ";
      pendingSpace = false;
      continue;
    }
    const last = out.slice(-1);
    if (pendingSpace && out && last !== " " && !tight.test(t.s) && !tight.test(last)) out += " ";
    else if ((last === "-" && t.s[0] === "-") || (last === "/" && t.s[0] === "*") || (last === "*" && t.s[0] === "/")) out += " "; // never create a comment marker
    out += t.s;
    pendingSpace = false;
  }
  return out.trim();
}
