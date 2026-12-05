// Helpers for the SQL dialect converters. Strings, quoted identifiers and comments are swapped for
// placeholder tokens first, so rewrites only ever touch real SQL code, then restored in the target style.

const S = String.fromCharCode(0xe000); // string literal
const I = String.fromCharCode(0xe001); // quoted identifier
const C = String.fromCharCode(0xe002); // comment

export type Protected = { code: string; strings: string[]; idents: string[]; comments: string[] };

export type ProtectOpts = {
  identQuotes: string; // characters that quote identifiers in the source, e.g. '`' or '"'
  stringQuotes: string; // e.g. "'" or "'\""
  backslash: boolean; // backslash escapes inside strings (MySQL)
  hashComments: boolean;
};

export function protect(sql: string, o: ProtectOpts): Protected {
  const strings: string[] = [];
  const idents: string[] = [];
  const comments: string[] = [];
  let out = "";
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const ch = sql[i];
    if ((ch === "-" && sql[i + 1] === "-") || (o.hashComments && ch === "#")) {
      let j = i;
      while (j < n && sql[j] !== "\n") j++;
      comments.push("--" + sql.slice(i + (ch === "#" ? 1 : 2), j));
      out += C + (comments.length - 1) + C;
      i = j;
      continue;
    }
    if (ch === "/" && sql[i + 1] === "*") {
      const e = sql.indexOf("*/", i + 2);
      const j = e < 0 ? n : e + 2;
      comments.push(sql.slice(i, j));
      out += C + (comments.length - 1) + C;
      i = j;
      continue;
    }
    if (o.stringQuotes.includes(ch)) {
      let j = i + 1;
      let s = "";
      while (j < n) {
        const d = sql[j];
        if (o.backslash && d === "\\" && j + 1 < n) {
          s += d + sql[j + 1];
          j += 2;
          continue;
        }
        if (d === ch) {
          if (sql[j + 1] === ch) {
            s += ch === "'" ? "''" : d;
            j += 2;
            continue;
          }
          break;
        }
        s += d;
        j++;
      }
      // Normalise double-quoted strings to single-quote content.
      if (ch === '"') s = s.replace(/'/g, "''");
      strings.push(s);
      out += S + (strings.length - 1) + S;
      i = j + 1;
      continue;
    }
    if (o.identQuotes.includes(ch) || (ch === "[" && o.identQuotes.includes("["))) {
      const close = ch === "[" ? "]" : ch;
      let j = i + 1;
      let s = "";
      while (j < n) {
        if (sql[j] === close) {
          if (sql[j + 1] === close) {
            s += close;
            j += 2;
            continue;
          }
          break;
        }
        s += sql[j++];
      }
      idents.push(s);
      out += I + (idents.length - 1) + I;
      i = j + 1;
      continue;
    }
    out += ch;
    i++;
  }
  return { code: out, strings, idents, comments };
}

export function restore(p: Protected, code: string, o: { ident: (name: string) => string; str: (content: string) => string }) {
  return code
    .replace(new RegExp(`${C}(\\d+)${C}`, "g"), (_, k) => p.comments[Number(k)])
    .replace(new RegExp(`${S}(\\d+)${S}`, "g"), (_, k) => o.str(p.strings[Number(k)]))
    .replace(new RegExp(`${I}(\\d+)${I}`, "g"), (_, k) => o.ident(p.idents[Number(k)]));
}

/** Regex source matching an identifier: bare word or quoted placeholder, optionally schema-qualified. */
export const ID = `(?:${I}\\d+${I}|[A-Za-z_][\\w$#]*)`;
export const QID = `${ID}(?:\\s*\\.\\s*${ID})?`;
export const STR = `${S}\\d+${S}`;
export const isStrTok = (s: string) => new RegExp(`^${STR}$`).test(s.trim());
export const strIndex = (s: string) => Number(s.trim().slice(1, -1));
export const identName = (p: Protected, tok: string) => {
  const m = new RegExp(`^${I}(\\d+)${I}$`).exec(tok.trim());
  return m ? p.idents[Number(m[1])] : tok.trim();
};

/** Index of the parenthesis matching the "(" at position i. */
export function matchParen(s: string, i: number) {
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "(") d++;
    else if (s[j] === ")" && --d === 0) return j;
  }
  return -1;
}

export function splitTopLevel(s: string, sep = ","): string[] {
  const out: string[] = [];
  let d = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") d++;
    if (ch === ")") d--;
    if (ch === sep && d === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** Rewrite every call NAME(args) (case-insensitive). fn gets the top-level args; return null to leave as is. */
export function rewriteCall(code: string, name: string, fn: (args: string[]) => string | null): string {
  const re = new RegExp(`\\b${name}\\s*\\(`, "gi");
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) {
    const open = m.index + m[0].length - 1;
    const close = matchParen(code, open);
    if (close < 0) break;
    const inner = rewriteCall(code.slice(open + 1, close), name, fn);
    const rep = fn(splitTopLevel(inner).map((a) => a.trim()));
    out += code.slice(last, m.index) + (rep ?? code.slice(m.index, open + 1) + inner + ")");
    last = close + 1;
    re.lastIndex = close + 1;
  }
  return out + code.slice(last);
}

/** Split protected code into statements on top-level semicolons (keeps the semicolons). */
export function statements(code: string): string[] {
  const out: string[] = [];
  let d = 0;
  let cur = "";
  for (const ch of code) {
    cur += ch;
    if (ch === "(") d++;
    else if (ch === ")") d--;
    else if (ch === ";" && d <= 0) {
      out.push(cur);
      cur = "";
      d = 0;
    }
  }
  if (cur.trim()) out.push(cur);
  return out;
}

/** Find "CREATE ... TABLE name (" in a statement. Returns positions or null. */
export function createTableParts(stmt: string) {
  const m = new RegExp(`^(\\s*(?:${C}\\d+${C}\\s*)*CREATE\\s+(?:OR\\s+REPLACE\\s+)?(?:(?:GLOBAL\\s+|LOCAL\\s+)?(?:TEMPORARY|TEMP)\\s+|UNLOGGED\\s+)?TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?)(${QID})\\s*\\(`, "i").exec(stmt);
  if (!m) return null;
  const open = m.index + m[0].length - 1;
  const close = matchParen(stmt, open);
  if (close < 0) return null;
  return { head: m[1], name: m[2], body: stmt.slice(open + 1, close), tail: stmt.slice(close + 1) };
}

/** Split "name TYPE rest" of a column definition: [name, type, rest]. Type includes (args) and trailing words. */
export function splitColumn(item: string, stop: RegExp): [string, string, string] | null {
  const m = new RegExp(`^\\s*(${ID})\\s+`).exec(item);
  if (!m) return null;
  let i = m[0].length;
  const rest = item.slice(i);
  // Type ends at the first stop keyword at depth 0.
  let d = 0;
  let j = 0;
  for (; j < rest.length; j++) {
    const ch = rest[j];
    if (ch === "(") d++;
    else if (ch === ")") d--;
    else if (d === 0 && /\s/.test(ch)) {
      const after = rest.slice(j + 1);
      if (stop.test(after)) break;
    }
  }
  i = j;
  return [m[1], rest.slice(0, i).trim(), rest.slice(i)];
}

export const PLACEHOLDER_RE = { S, I, C };
