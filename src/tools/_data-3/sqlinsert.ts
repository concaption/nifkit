// Read rows out of SQL INSERT statements (MySQL, PostgreSQL, SQLite, SQL Server dumps).

export type Tok = { k: "word" | "ident" | "str" | "num" | "punct"; v: string; raw: string; pos: number };

/** SQL tokenizer: words, quoted identifiers, strings, numbers, punctuation. Comments are skipped. */
export function tokenize(src: string, backslash = true): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "-" && src[i + 1] === "-") {
      while (i < n && src[i] !== "\n") i++;
      continue;
    }
    if (ch === "#" && (i === 0 || src[i - 1] === "\n")) {
      while (i < n && src[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      const e = src.indexOf("*/", i + 2);
      i = e < 0 ? n : e + 2;
      continue;
    }
    const start = i;
    // String literal, with optional N / E / X / B prefix.
    const pre = /^[nNeExXbB]'/.test(src.slice(i, i + 2)) ? src[i].toUpperCase() : "";
    if (ch === "'" || pre) {
      if (pre) i++;
      i++;
      let s = "";
      while (i < n) {
        const c = src[i];
        if (c === "'" && src[i + 1] === "'") {
          s += "'";
          i += 2;
        } else if (c === "'") {
          i++;
          break;
        } else if (c === "\\" && (backslash || pre === "E")) {
          const e = src[i + 1];
          s += ({ n: "\n", r: "\r", t: "\t", "0": "\u0000", b: "\b", Z: "\u001a" } as Record<string, string>)[e] ?? e;
          i += 2;
        } else {
          s += c;
          i++;
        }
      }
      if (pre === "X") s = hexToText(s);
      out.push({ k: "str", v: s, raw: src.slice(start, i), pos: start });
      continue;
    }
    if (ch === '"' || ch === "`" || ch === "[") {
      const close = ch === "[" ? "]" : ch;
      i++;
      let s = "";
      while (i < n) {
        if (src[i] === close && src[i + 1] === close) {
          s += close;
          i += 2;
        } else if (src[i] === close) {
          i++;
          break;
        } else s += src[i++];
      }
      out.push({ k: "ident", v: s, raw: src.slice(start, i), pos: start });
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
      const m = /^(0x[0-9a-fA-F]+|\d*\.?\d+(?:[eE][-+]?\d+)?)/.exec(src.slice(i));
      const v = m ? m[0] : ch;
      i += v.length;
      out.push({ k: "num", v, raw: v, pos: start });
      continue;
    }
    if (/[\p{L}_@$]/u.test(ch)) {
      while (i < n && /[\p{L}\p{N}_@$]/u.test(src[i])) i++;
      const v = src.slice(start, i);
      out.push({ k: "word", v, raw: v, pos: start });
      continue;
    }
    // Multi-char operators.
    const two = src.slice(i, i + 2);
    if (["<=", ">=", "<>", "!=", "::", "||"].includes(two)) {
      out.push({ k: "punct", v: two, raw: two, pos: start });
      i += 2;
      continue;
    }
    out.push({ k: "punct", v: ch, raw: ch, pos: start });
    i++;
  }
  return out;
}

function hexToText(h: string) {
  const bytes = new Uint8Array((h.match(/../g) ?? []).map((x) => parseInt(x, 16)));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return "0x" + h;
  }
}

export type InsertResult = { tables: { name: string; columns: string[] | null; rows: unknown[][] }[]; skipped: number; warnings: string[] };

const upper = (t?: Tok) => (t && t.k === "word" ? t.v.toUpperCase() : "");

/** Parse INSERT statements. Column names come from the INSERT, or from a CREATE TABLE seen earlier. */
export function parseInserts(src: string, backslash: boolean): InsertResult {
  const toks = tokenize(src, backslash);
  const byName = new Map<string, InsertResult["tables"][number]>();
  const created = new Map<string, string[]>();
  const warnings: string[] = [];
  let skipped = 0;
  let i = 0;
  const name = (): string => {
    // schema.table or db.schema.table: keep the last part.
    let n = "";
    while (i < toks.length && (toks[i].k === "word" || toks[i].k === "ident")) {
      n = toks[i].v;
      i++;
      if (toks[i]?.v === ".") i++;
      else break;
    }
    return n;
  };
  const skipStatement = () => {
    let depth = 0;
    while (i < toks.length) {
      const v = toks[i].v;
      if (v === "(") depth++;
      else if (v === ")") depth--;
      else if (v === ";" && depth <= 0) {
        i++;
        return;
      }
      i++;
    }
  };
  const value = (): unknown => {
    // A value expression up to the next top-level comma or closing paren.
    const startTok = i;
    let depth = 0;
    while (i < toks.length) {
      const v = toks[i].v;
      if (toks[i].k === "punct") {
        if (v === "(") depth++;
        else if (v === ")") {
          if (depth === 0) break;
          depth--;
        } else if (v === "," && depth === 0) break;
      }
      i++;
    }
    let part = toks.slice(startTok, i);
    // Drop casts: 'x'::date, CAST is left as text.
    const cast = part.findIndex((t) => t.v === "::");
    if (cast > 0) part = part.slice(0, cast);
    if (part.length === 1) return literal(part[0]);
    if (part.length === 2 && part[0].v === "-" && part[1].k === "num") return -Number(part[1].v);
    if (part.length === 2 && part[0].k === "word" && /^(DATE|TIMESTAMP|TIME|N)$/i.test(part[0].v) && part[1].k === "str") return part[1].v;
    if (!part.length) return null;
    return src.slice(part[0].pos, part[part.length - 1].pos + part[part.length - 1].raw.length);
  };
  while (i < toks.length) {
    const w = upper(toks[i]);
    if (w === "CREATE" && upper(toks[i + 1]) === "TABLE") {
      i += 2;
      while (["IF", "NOT", "EXISTS"].includes(upper(toks[i]))) i++;
      const tn = name();
      if (toks[i]?.v === "(") {
        i++;
        const cols: string[] = [];
        let depth = 0;
        let atStart = true;
        while (i < toks.length) {
          const tk = toks[i];
          if (tk.v === "(") depth++;
          else if (tk.v === ")") {
            if (depth === 0) break;
            depth--;
          } else if (tk.v === "," && depth === 0) {
            atStart = true;
            i++;
            continue;
          } else if (atStart && depth === 0) {
            atStart = false;
            if (!(tk.k === "word" && /^(PRIMARY|UNIQUE|KEY|INDEX|CONSTRAINT|FOREIGN|CHECK|FULLTEXT|SPATIAL)$/i.test(tk.v))) cols.push(tk.v);
          }
          i++;
        }
        created.set(tn.toLowerCase(), cols);
      }
      skipStatement();
      continue;
    }
    if (w === "INSERT" || w === "REPLACE") {
      const stmtStart = i;
      i++;
      while (["IGNORE", "LOW_PRIORITY", "DELAYED", "HIGH_PRIORITY", "OR", "REPLACE", "ROLLBACK", "ABORT", "FAIL"].includes(upper(toks[i]))) i++;
      if (upper(toks[i]) === "INTO") i++;
      const tn = name();
      let cols: string[] | null = null;
      if (toks[i]?.v === "(") {
        i++;
        cols = [];
        while (i < toks.length && toks[i].v !== ")") {
          if (toks[i].v !== ",") cols.push(toks[i].v);
          i++;
        }
        i++;
      }
      if (!["VALUES", "VALUE"].includes(upper(toks[i]))) {
        warnings.push(src.slice(toks[stmtStart].pos, toks[stmtStart].pos + 80).split(";")[0].replace(/\s+/g, " ").trim());
        skipped++;
        skipStatement();
        continue;
      }
      i++;
      const t = byName.get(tn.toLowerCase()) ?? { name: tn, columns: cols ?? created.get(tn.toLowerCase()) ?? null, rows: [] };
      byName.set(tn.toLowerCase(), t);
      if (cols && !t.columns) t.columns = cols;
      while (toks[i]?.v === "(") {
        i++;
        const row: unknown[] = [];
        while (i < toks.length && toks[i].v !== ")") {
          row.push(value());
          if (toks[i]?.v === ",") i++;
        }
        i++;
        t.rows.push(row);
        if (toks[i]?.v === ",") i++;
        else break;
      }
      skipStatement();
      continue;
    }
    skipStatement();
  }
  return { tables: [...byName.values()], skipped, warnings };
}

function literal(t: Tok): unknown {
  if (t.k === "str") return t.v;
  if (t.k === "num") {
    if (/^0x/i.test(t.v)) return t.v;
    const n = Number(t.v);
    return Number.isSafeInteger(n) || /[.eE]/.test(t.v) ? n : t.v;
  }
  if (t.k === "word") {
    const u = t.v.toUpperCase();
    if (u === "NULL") return null;
    if (u === "TRUE") return true;
    if (u === "FALSE") return false;
    if (u === "DEFAULT") return null;
  }
  return t.v;
}
