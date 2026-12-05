// Parsers and writers for flat config formats: .env, INI and Java .properties.

import { coerce, flatten, isObj } from "../_data-2/convert";

export type Issue = { line: number; msg: string };

// ---------------------------------------------------------------- .env

export type EnvEntry = { key: string; value: string; line: number; literal?: boolean };

/** Parse a dotenv file: comments, `export`, single/double/backtick quotes, multi-line quoted values, inline comments. */
export function parseEnv(src: string): { entries: EnvEntry[]; issues: Issue[]; dupes: string[] } {
  const entries: EnvEntry[] = [];
  const issues: Issue[] = [];
  const seen = new Set<string>();
  const dupes: string[] = [];
  const lines = src.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*[=:]\s?(.*)$/.exec(line);
    if (!m) {
      issues.push({ line: i + 1, msg: line.length > 60 ? line.slice(0, 60) + "..." : line });
      continue;
    }
    const key = m[1];
    let rest = m[2].trimStart();
    const start = i;
    let value: string;
    const q = rest[0];
    if (q === '"' || q === "'" || q === "`") {
      // Find the closing quote, possibly on a later line.
      let body = rest.slice(1);
      let end = findClose(body, q);
      while (end < 0 && i + 1 < lines.length) {
        i++;
        body += "\n" + lines[i];
        end = findClose(body, q);
      }
      if (end < 0) {
        issues.push({ line: start + 1, msg: `${key}: unclosed ${q}` });
        value = body;
      } else value = body.slice(0, end);
      if (q === '"') value = value.replace(/\\([nrt"\\$])/g, (_, ch) => ({ n: "\n", r: "\r", t: "\t" })[ch as "n"] ?? ch);
    } else {
      // Unquoted: strip an inline comment (" #") and surrounding space.
      const hash = rest.search(/\s#/);
      if (hash >= 0) rest = rest.slice(0, hash);
      value = rest.trim();
    }
    if (seen.has(key)) dupes.push(key);
    seen.add(key);
    entries.push({ key, value, line: start + 1, literal: q === "'" });
  }
  return { entries, issues, dupes };
}

function findClose(s: string, q: string) {
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && q !== "'") i++;
    else if (s[i] === q) return i;
  }
  return -1;
}

/** Expand ${VAR} and $VAR references using earlier keys (and nothing from the real environment). */
export function expandEnv(entries: EnvEntry[]): EnvEntry[] {
  const vals: Record<string, string> = {};
  return entries.map((e) => {
    if (e.literal) {
      vals[e.key] = e.value;
      return e;
    }
    const v = e.value.replace(/\\\$/g, "\u0000").replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)(?::?-([^}]*))?\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (_, a, def, b) => vals[a ?? b] ?? def ?? "").replace(/\u0000/g, "$");
    vals[e.key] = v;
    return { ...e, value: v };
  });
}

export type EnvQuote = "auto" | "double" | "single" | "none";

export function envValue(v: unknown, quote: EnvQuote): string {
  const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (quote === "none") return s.replace(/\n/g, "\\n");
  const needs = s === "" || /[\s#"'`$\\=]/.test(s);
  if (quote === "single" && !s.includes("'") && !s.includes("\n")) return `'${s}'`;
  if (quote === "double" || quote === "single" || needs) return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\$/g, "\\$")}"`;
  return s;
}

/** Make a string a valid env var name. */
export function envKey(k: string, upper: boolean) {
  let n = k.replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  if (upper) n = n.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase();
  if (/^\d/.test(n)) n = "_" + n;
  return n || "_";
}

// ---------------------------------------------------------------- INI

export type IniOpts = { nested: boolean; types: boolean; dupes: "array" | "last" };

export function parseIni(src: string, o: IniOpts): { value: Record<string, unknown>; issues: Issue[] } {
  const root: Record<string, unknown> = {};
  const issues: Issue[] = [];
  let cur: Record<string, unknown> = root;
  const lines = src.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    // Continuation lines ending with a backslash.
    while (line.endsWith("\\") && i + 1 < lines.length) line = line.slice(0, -1) + lines[++i].trim();
    if (!line || line[0] === ";" || line[0] === "#") continue;
    const sec = /^\[\s*([^\]]+?)\s*\]\s*(?:[;#].*)?$/.exec(line);
    if (sec) {
      const parts = o.nested ? sec[1].split(".").map((p) => p.trim()) : [sec[1]];
      cur = root;
      for (const p of parts) {
        if (!isObj(cur[p])) cur[p] = {};
        cur = cur[p] as Record<string, unknown>;
      }
      continue;
    }
    const kv = /^([^=:]+?)\s*[=:]\s*(.*)$/.exec(line);
    if (!kv) {
      // A bare key (no value), as in my.cnf "skip-networking".
      if (/^[\w.-]+$/.test(line)) cur[line] = o.types ? true : "";
      else issues.push({ line: i + 1, msg: line.length > 60 ? line.slice(0, 60) + "..." : line });
      continue;
    }
    let key = kv[1].trim();
    let raw = kv[2];
    let val: unknown;
    const q = raw[0];
    if ((q === '"' || q === "'") && raw.lastIndexOf(q) > 0) {
      val = raw.slice(1, raw.lastIndexOf(q));
      if (q === '"') val = (val as string).replace(/\\(.)/g, (_, ch) => ({ n: "\n", t: "\t", r: "\r" })[ch as "n"] ?? ch);
    } else {
      const cm = raw.search(/\s[;#]/);
      if (cm >= 0) raw = raw.slice(0, cm);
      raw = raw.trim();
      val = o.types ? coerce(raw) : raw;
      if (o.types && raw === "") val = "";
    }
    const isArr = key.endsWith("[]");
    if (isArr) key = key.slice(0, -2).trim();
    if (isArr) {
      const prev = cur[key];
      cur[key] = Array.isArray(prev) ? [...prev, val] : prev === undefined ? [val] : [prev, val];
    } else if (key in cur && o.dupes === "array" && !isObj(cur[key])) {
      const prev = cur[key];
      cur[key] = Array.isArray(prev) ? [...prev, val] : [prev, val];
    } else cur[key] = val;
  }
  return { value: root, issues };
}

const iniVal = (v: unknown, quote: boolean) => {
  const s = v === null || v === undefined ? "" : String(v);
  const looksTyped = /^(true|false|yes|no|on|off|null|-?\d+(\.\d+)?)$/i.test(s);
  if (quote && (s === "" || /^\s|\s$|[;#="]/.test(s) || (typeof v === "string" && looksTyped))) return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
  return s.replace(/\n/g, "\\n");
};

export type IniWriteOpts = { sep: string; arrays: "brackets" | "repeat" | "comma"; quote: boolean; nested: "dotted" | "flatten" };

export function writeIni(v: unknown, o: IniWriteOpts): string {
  if (!isObj(v)) throw new Error("object");
  const out: string[] = [];
  const pair = (k: string, x: unknown) => {
    if (Array.isArray(x)) {
      if (o.arrays === "comma") out.push(`${k}${o.sep}${x.map((y) => (typeof y === "object" && y !== null ? JSON.stringify(y) : String(y ?? ""))).join(",")}`);
      else for (const y of x) out.push(`${k}${o.arrays === "brackets" ? "[]" : ""}${o.sep}${typeof y === "object" && y !== null ? JSON.stringify(y) : iniVal(y, o.quote)}`);
    } else out.push(`${k}${o.sep}${iniVal(x, o.quote)}`);
  };
  const section = (name: string, obj: Record<string, unknown>) => {
    const scalars = Object.entries(obj).filter(([, x]) => !isObj(x));
    const subs = Object.entries(obj).filter(([, x]) => isObj(x)) as [string, Record<string, unknown>][];
    if (name && (scalars.length || !subs.length)) {
      if (out.length) out.push("");
      out.push(`[${name}]`);
    }
    for (const [k, x] of scalars) pair(k, x);
    for (const [k, x] of subs) {
      if (!name || o.nested === "dotted") section(name ? `${name}.${k}` : k, x);
      else for (const [fk, fx] of Object.entries(flatten(x, ".", "keep"))) pair(`${k}.${fk}`, fx);
    }
  };
  section("", v);
  return out.join("\n").replace(/^\n+/, "") + "\n";
}

// ---------------------------------------------------------------- .properties

/** Parse Java .properties: # and ! comments, = : or whitespace separators, backslash continuations, \uXXXX escapes. */
export function parseProperties(src: string): { entries: [string, string][]; issues: Issue[] } {
  const entries: [string, string][] = [];
  const issues: Issue[] = [];
  const lines = src.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const unesc = (s: string) =>
    s.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_, e: string) => {
      if (e[0] === "u" && e.length === 5) return String.fromCharCode(parseInt(e.slice(1), 16));
      return ({ n: "\n", t: "\t", r: "\r", f: "\f" })[e as "n"] ?? e;
    });
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].replace(/^[ \t\f]+/, "");
    if (!line || line[0] === "#" || line[0] === "!") continue;
    const start = i;
    // Odd number of trailing backslashes = continuation.
    while (/(^|[^\\])(\\\\)*\\$/.test(line) && i + 1 < lines.length) line = line.slice(0, -1) + lines[++i].replace(/^[ \t\f]+/, "");
    let k = 0;
    let key = "";
    while (k < line.length) {
      const ch = line[k];
      if (ch === "\\") {
        key += line.slice(k, k + 2);
        k += 2;
        continue;
      }
      if (ch === "=" || ch === ":" || ch === " " || ch === "\t" || ch === "\f") break;
      key += ch;
      k++;
    }
    while (k < line.length && /[ \t\f]/.test(line[k])) k++;
    if (line[k] === "=" || line[k] === ":") k++;
    while (k < line.length && /[ \t\f]/.test(line[k])) k++;
    if (!key) {
      issues.push({ line: start + 1, msg: line.slice(0, 60) });
      continue;
    }
    entries.push([unesc(key), unesc(line.slice(k))]);
  }
  return { entries, issues };
}

/** Escape a key or value for a .properties file. `ascii` writes non-ASCII as \uXXXX (needed for Java 8 and older). */
export function propEscape(s: string, isKey: boolean, ascii: boolean) {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const code = s.charCodeAt(i);
    if (ch === "\\") out += "\\\\";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (ch === "\f") out += "\\f";
    else if ((isKey && (ch === "=" || ch === ":" || ch === " ")) || ch === "#" || ch === "!") out += (i === 0 || isKey ? "\\" : "") + ch;
    else if (!isKey && ch === " " && i === 0) out += "\\ ";
    else if (ascii && (code < 0x20 || code > 0x7e)) out += "\\u" + code.toString(16).toUpperCase().padStart(4, "0");
    else out += ch;
  }
  return out;
}
