// String-literal escaping for Java, JavaScript, SQL, CSV and XML, each with its unescape.

const h4 = (n: number) => n.toString(16).toUpperCase().padStart(4, "0");
const h2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");

/** Remove one pair of matching outer quotes (and Java/JS "a" + "b" concatenation) if the whole input is a literal. */
function stripLiteral(s: string, quotes: string[]): { body: string; quote: string | null } {
  const t = s.trim();
  for (const q of quotes) {
    if (t.length >= 2 * q.length && t.startsWith(q) && t.endsWith(q)) {
      const inner = t.slice(q.length, -q.length);
      // "a" + "b" or "a" +\n "b"
      if (q.length === 1) {
        const parts = inner.split(new RegExp(`(?<!\\\\)${q}\\s*\\+\\s*${q}`));
        return { body: parts.join(""), quote: q };
      }
      return { body: inner, quote: q };
    }
  }
  return { body: s, quote: null };
}

// ---------------------------------------------------------------- Java
export type JavaOpts = { quotes: boolean; unicode: boolean; textBlock: boolean; split: boolean };

export function javaEscape(s: string, o: JavaOpts): string {
  if (o.textBlock) {
    const body = s.replace(/\\/g, "\\\\").replace(/"""/g, '\\"""').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, (ch) => "\\u" + h4(ch.charCodeAt(0)));
    const enc = o.unicode ? body.replace(/[^\x00-\x7f]/g, (ch) => "\\u" + h4(ch.charCodeAt(0))) : body;
    return `"""\n${enc}${enc.endsWith("\n") ? "" : "\\\n"}"""`;
  }
  const esc = (line: string) => {
    let out = "";
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      const c = line.charCodeAt(i);
      if (ch === "\\") out += "\\\\";
      else if (ch === '"') out += '\\"';
      else if (ch === "\n") out += "\\n";
      else if (ch === "\r") out += "\\r";
      else if (ch === "\t") out += "\\t";
      else if (ch === "\b") out += "\\b";
      else if (ch === "\f") out += "\\f";
      else if (c < 0x20 || c === 0x7f || c === 0x2028 || c === 0x2029) out += "\\u" + h4(c);
      else if (o.unicode && c > 0x7e) out += "\\u" + h4(c);
      else out += ch;
    }
    return out;
  };
  if (o.split && s.includes("\n")) {
    const lines = s.split(/(?<=\n)/);
    return lines.map((l) => `"${esc(l)}"`).join(" +\n");
  }
  return o.quotes ? `"${esc(s)}"` : esc(s);
}

export function javaUnescape(src: string): string {
  let s = src.trim();
  if (s.startsWith('"""') && s.endsWith('"""')) {
    // Text block: drop the opening line, strip incidental indentation.
    const inner = s.slice(3, -3).replace(/^[ \t]*\r?\n/, "");
    const lines = inner.split("\n");
    const ind = Math.min(...lines.filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)![0].length), /^[ \t]*/.exec(lines[lines.length - 1])![0].length);
    s = lines.map((l) => l.slice(Number.isFinite(ind) ? ind : 0).replace(/[ \t]+$/, "")).join("\n");
  } else s = stripLiteral(src, ['"', "'"]).body;
  return s.replace(/\\(u+[0-9a-fA-F]{4}|[0-3]?[0-7]{1,2}|[btnfrs"'\\]|\r?\n)/g, (m, e: string) => {
    if (e[0] === "u") return String.fromCharCode(parseInt(e.replace(/^u+/, ""), 16));
    if (/^[0-7]/.test(e)) return String.fromCharCode(parseInt(e, 8));
    if (e === "\n" || e === "\r\n") return "";
    return ({ b: "\b", t: "\t", n: "\n", f: "\f", r: "\r", s: " ", '"': '"', "'": "'", "\\": "\\" } as Record<string, string>)[e] ?? m;
  });
}

// ---------------------------------------------------------------- JavaScript
export type JsQuote = "'" | '"' | "`" | "none";
export type JsOpts = { quote: JsQuote; unicode: "keep" | "u" | "ucurly"; scriptSafe: boolean };

export function jsEscape(s: string, o: JsOpts): string {
  let out = "";
  const cps = Array.from(s);
  for (let i = 0; i < cps.length; i++) {
    const ch = cps[i];
    const c = ch.codePointAt(0)!;
    const next = cps[i + 1];
    if (ch === "\\") out += "\\\\";
    else if (o.quote !== "none" && ch === o.quote) out += "\\" + ch;
    else if (o.quote === "`" && ch === "$" && next === "{") out += "\\$";
    else if (o.quote === "`" && ch === "\n") out += "\n";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (ch === "\b") out += "\\b";
    else if (ch === "\f") out += "\\f";
    else if (ch === "\v") out += "\\v";
    else if (c === 0) out += next && /[0-9]/.test(next) ? "\\x00" : "\\0";
    else if (c < 0x20 || c === 0x7f) out += "\\x" + h2(c);
    else if (c === 0x2028 || c === 0x2029) out += "\\u" + h4(c);
    else if (o.scriptSafe && ch === "<" && /^\/script|^!--/i.test(cps.slice(i + 1, i + 8).join(""))) out += "\\x3C";
    else if (o.unicode !== "keep" && c > 0x7e) {
      if (o.unicode === "ucurly") out += `\\u{${c.toString(16).toUpperCase()}}`;
      else if (c > 0xffff) out += "\\u" + h4(ch.charCodeAt(0)) + "\\u" + h4(ch.charCodeAt(1));
      else out += c <= 0xff ? "\\x" + h2(c) : "\\u" + h4(c);
    } else out += ch;
  }
  return o.quote === "none" ? out : o.quote + out + o.quote;
}

export function jsUnescape(src: string): string {
  const { body } = stripLiteral(src, ["`", '"', "'"]);
  return body.replace(/\\(x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]{1,6}\}|u[0-9a-fA-F]{4}|[0-3][0-7]{0,2}|[4-7][0-7]?|\r\n|[\s\S])/g, (m, e: string) => {
    if (e[0] === "x") return String.fromCharCode(parseInt(e.slice(1), 16));
    if (e.startsWith("u{")) {
      const v = parseInt(e.slice(2, -1), 16);
      if (v > 0x10ffff) throw new Error("bad-escape");
      return String.fromCodePoint(v);
    }
    if (e[0] === "u") return String.fromCharCode(parseInt(e.slice(1), 16));
    if (/^[0-7]/.test(e)) return e === "0" ? "\0" : String.fromCharCode(parseInt(e, 8));
    if (e === "\n" || e === "\r\n" || e === "\r" || e === "\u2028" || e === "\u2029") return "";
    return ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v" } as Record<string, string>)[e] ?? e;
  });
}

// ---------------------------------------------------------------- SQL
export type Dialect = "standard" | "postgres" | "mysql" | "mssql" | "oracle" | "sqlite";
export type SqlOpts = { dialect: Dialect; kind: "value" | "identifier"; perLine: boolean; inList: boolean; nullEmpty: boolean; numbers: boolean; nPrefix: boolean; likeEscape: boolean };

function sqlValue(v: string, o: SqlOpts): string {
  if (o.nullEmpty && v === "") return "NULL";
  if (o.numbers && /^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v.trim())) return v.trim();
  let s = v;
  if (o.likeEscape) s = o.dialect === "mssql" ? s.replace(/([[%_])/g, "[$1]") : s.replace(/([\\%_])/g, "\\$1");
  if (o.dialect === "mysql") {
    s = s.replace(/[\0\b\t\n\r\x1a"'\\]/g, (ch) => ({ "\0": "\\0", "\b": "\\b", "\t": "\\t", "\n": "\\n", "\r": "\\r", "\x1a": "\\Z", '"': '\\"', "'": "\\'", "\\": "\\\\" })[ch]!);
    return `'${s}'`;
  }
  if (o.dialect === "postgres" && /[\0-\x08\x0b\x0c\x0e-\x1f]/.test(s)) {
    // E'' string: backslash escapes for control characters (plain '' strings keep backslashes literally).
    s = s.replace(/\\/g, "\\\\").replace(/'/g, "''").replace(/[\0-\x1f]/g, (ch) => ({ "\b": "\\b", "\t": "\\t", "\n": "\\n", "\r": "\\r", "\f": "\\f" })[ch] ?? "\\x" + h2(ch.charCodeAt(0)));
    return `E'${s}'`;
  }
  s = s.replace(/'/g, "''");
  const n = o.dialect === "mssql" && o.nPrefix && /[^\x00-\x7f]/.test(s) ? "N" : "";
  return `${n}'${s}'`;
}

function sqlIdent(v: string, d: Dialect): string {
  if (d === "mysql") return "`" + v.replace(/`/g, "``") + "`";
  if (d === "mssql") return "[" + v.replace(/]/g, "]]") + "]";
  return '"' + v.replace(/"/g, '""') + '"';
}

export function sqlEscape(s: string, o: SqlOpts): string {
  const one = (v: string) => (o.kind === "identifier" ? sqlIdent(v, o.dialect) : sqlValue(v, o));
  if (!o.perLine) return one(s);
  const vals = s.split(/\r?\n/).filter((l) => l !== "" || o.nullEmpty);
  const items = vals.map(one);
  return o.inList ? `(${items.join(", ")})` : items.join(",\n");
}

export function sqlUnescape(src: string, d: Dialect): string {
  const one = (raw: string) => {
    const s = raw.trim().replace(/,$/, "").trim();
    if (/^NULL$/i.test(s)) return "";
    let m: RegExpExecArray | null;
    if ((m = /^[Ee]'([\s\S]*)'$/.exec(s))) return m[1].replace(/''/g, "'").replace(/\\(x[0-9a-fA-F]{1,2}|[0-7]{1,3}|[\s\S])/g, (_, e: string) => (e[0] === "x" ? String.fromCharCode(parseInt(e.slice(1), 16)) : /^[0-7]/.test(e) ? String.fromCharCode(parseInt(e, 8)) : ({ b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" } as Record<string, string>)[e] ?? e));
    if ((m = /^[Nn]?'([\s\S]*)'$/.exec(s))) {
      let v = m[1].replace(/''/g, "'");
      if (d === "mysql") v = v.replace(/\\([\s\S])/g, (_, e: string) => ({ "0": "\0", b: "\b", t: "\t", n: "\n", r: "\r", Z: "\x1a" } as Record<string, string>)[e] ?? e);
      return v;
    }
    if ((m = /^[qQ]'(.)([\s\S]*)(.)'$/.exec(s))) return m[2];
    if ((m = /^"([\s\S]*)"$/.exec(s))) return m[1].replace(/""/g, '"');
    if ((m = /^`([\s\S]*)`$/.exec(s))) return m[1].replace(/``/g, "`");
    if ((m = /^\[([\s\S]*)\]$/.exec(s))) return m[1].replace(/]]/g, "]");
    return s;
  };
  let s = src.trim();
  if (s.startsWith("(") && s.endsWith(")")) s = s.slice(1, -1);
  // Split a list of literals on commas outside quotes.
  const parts: string[] = [];
  let cur = "";
  let q = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      cur += ch;
      if (ch === "\\" && d === "mysql" && q === "'") {
        cur += s[++i] ?? "";
        continue;
      }
      if (ch === (q === "[" ? "]" : q)) {
        if (s[i + 1] === ch) {
          cur += s[++i];
          continue;
        }
        q = "";
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`" || ch === "[") q = ch;
    if (ch === "," || ch === "\n") {
      if (cur.trim()) parts.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map(one).join("\n");
}

// ---------------------------------------------------------------- CSV
export type CsvOpts = { delimiter: string; quote: string; always: boolean; perLine: boolean; joinRow: boolean; formula: boolean };

export function csvField(v: string, o: CsvOpts): string {
  let s = v;
  if (o.formula && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  const needs = o.always || s.includes(o.delimiter) || s.includes(o.quote) || /[\r\n]/.test(s) || /^\s|\s$/.test(s);
  return needs ? o.quote + s.split(o.quote).join(o.quote + o.quote) + o.quote : s;
}

export function csvEscape(s: string, o: CsvOpts): string {
  if (!o.perLine) return csvField(s, o);
  const vals = s.split(/\r?\n/);
  const fields = vals.map((v) => csvField(v, o));
  return o.joinRow ? fields.join(o.delimiter) : fields.join("\n");
}

/** Parse CSV text into rows of values. Throws "unclosed-quote". */
export function csvParse(s: string, delimiter: string, quote: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = "";
  let inQ = false;
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === quote) {
        if (s[i + 1] === quote) {
          f += quote;
          i++;
        } else inQ = false;
      } else f += ch;
      continue;
    }
    if (ch === quote && (f === "" || /^\s*$/.test(f)) && !quoted) {
      inQ = true;
      quoted = true;
      f = "";
    } else if (ch === delimiter) {
      row.push(f);
      f = "";
      quoted = false;
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(f);
      rows.push(row);
      row = [];
      f = "";
      quoted = false;
    } else if (!(quoted && /\s/.test(ch))) f += ch;
  }
  if (inQ) throw new Error("unclosed-quote");
  if (f !== "" || row.length || quoted) {
    row.push(f);
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------- XML
export type XmlOpts = { context: "text" | "attribute" | "all" | "cdata"; nonAscii: boolean; stripInvalid: boolean };

const INVALID_XML = /[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

export function xmlEscape(s: string, o: XmlOpts): { out: string; removed: number } {
  let removed = 0;
  let src = s;
  if (o.stripInvalid)
    src = src.replace(INVALID_XML, () => {
      removed++;
      return "";
    });
  if (o.context === "cdata") return { out: "<![CDATA[" + src.split("]]>").join("]]]]><![CDATA[>") + "]]>", removed };
  let out = src.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  if (o.context === "text" || o.context === "all") out = out.replace(/>/g, "&gt;");
  else out = out.replace(/]]>/g, "]]&gt;");
  if (o.context !== "text") out = out.replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  if (o.context === "attribute") out = out.replace(/\t/g, "&#9;").replace(/\n/g, "&#10;").replace(/\r/g, "&#13;");
  if (o.nonAscii) out = Array.from(out, (ch) => (ch.codePointAt(0)! > 0x7e ? `&#x${ch.codePointAt(0)!.toString(16).toUpperCase()};` : ch)).join("");
  return { out, removed };
}

export function xmlUnescape(s: string): { out: string; unknown: string[] } {
  const unknown = new Set<string>();
  const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  let out = "";
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>/g;
  let last = 0;
  let m: RegExpExecArray | null;
  const decode = (part: string) =>
    part.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[A-Za-z][\w.-]*);/g, (all, e: string) => {
      if (e[0] === "#") {
        const v = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return v > 0x10ffff ? all : String.fromCodePoint(v);
      }
      if (e in NAMED) return NAMED[e];
      unknown.add(all);
      return all;
    });
  while ((m = re.exec(s))) {
    out += decode(s.slice(last, m.index)) + m[1];
    last = m.index + m[0].length;
  }
  out += decode(s.slice(last));
  return { out, unknown: [...unknown] };
}
