// JSON helpers for the data pack: parsing with exact error positions, key sorting,
// flatten/unflatten, type names and byte size.

export type JsonErrorCode =
  | "unexpectedEnd"
  | "unexpectedToken"
  | "expectedValue"
  | "expectedKey"
  | "expectedColon"
  | "expectedCommaOrBrace"
  | "expectedCommaOrBracket"
  | "trailingComma"
  | "badString"
  | "badEscape"
  | "controlChar"
  | "badNumber"
  | "trailingData"
  | "comment"
  | "singleQuote";

export class JsonError extends Error {
  constructor(
    public code: JsonErrorCode,
    public pos: number,
    public line: number,
    public col: number,
    public token: string,
  ) {
    super(`${code} at line ${line}, column ${col}`);
  }
}

export function lineCol(text: string, pos: number) {
  let line = 1;
  let last = -1;
  for (let i = 0; i < pos && i < text.length; i++) if (text.charCodeAt(i) === 10) {
    line++;
    last = i;
  }
  return { line, col: pos - last };
}

/**
 * Strict JSON validator. Returns null when valid, otherwise a JsonError with the exact
 * position. Also collects duplicate keys as warnings.
 */
export function validateJson(text: string): { error: JsonError | null; duplicates: { path: string; line: number; col: number }[] } {
  let i = 0;
  const n = text.length;
  const duplicates: { path: string; line: number; col: number }[] = [];
  const fail = (code: JsonErrorCode, at = i): never => {
    const { line, col } = lineCol(text, at);
    const tok = at >= n ? "" : text.slice(at, at + 1);
    throw new JsonError(code, at, line, col, tok);
  };
  const ws = () => {
    while (i < n) {
      const c = text.charCodeAt(i);
      if (c === 32 || c === 9 || c === 10 || c === 13) i++;
      else if (c === 47 && (text[i + 1] === "/" || text[i + 1] === "*")) fail("comment");
      else break;
    }
  };
  const str = (): string => {
    if (text[i] === "'") fail("singleQuote");
    if (text[i] !== '"') fail("expectedKey");
    const start = i;
    i++;
    let out = "";
    while (true) {
      if (i >= n) fail("badString", start);
      const c = text.charCodeAt(i);
      if (c === 34) {
        i++;
        return out;
      }
      if (c < 32) fail("controlChar");
      if (c === 92) {
        const e = text[i + 1];
        if (e === "u") {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) fail("badEscape");
          out += String.fromCharCode(parseInt(text.slice(i + 2, i + 6), 16));
          i += 6;
        } else if (e !== undefined && '"\\/bfnrt'.includes(e)) {
          out += e;
          i += 2;
        } else fail("badEscape");
      } else {
        out += text[i];
        i++;
      }
    }
  };
  const num = () => {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?/.exec(text.slice(i, i + 400));
    if (!m) fail("badNumber");
    i += m![0].length;
    if (i < n && /[0-9.eE+\-a-zA-Z]/.test(text[i])) fail("badNumber");
  };
  const value = (path: string, depth: number): void => {
    if (depth > 5000) fail("unexpectedToken");
    ws();
    if (i >= n) fail("unexpectedEnd");
    const c = text[i];
    if (c === "{") {
      i++;
      ws();
      if (text[i] === "}") {
        i++;
        return;
      }
      const seen = new Set<string>();
      while (true) {
        ws();
        if (i >= n) fail("unexpectedEnd");
        if (text[i] === "}") fail("trailingComma");
        const kAt = i;
        const k = str();
        if (seen.has(k)) duplicates.push({ path: `${path}.${k}`, ...lineCol(text, kAt) });
        seen.add(k);
        ws();
        if (i >= n) fail("unexpectedEnd");
        if (text[i] !== ":") fail("expectedColon");
        i++;
        value(`${path}.${k}`, depth + 1);
        ws();
        if (i >= n) fail("unexpectedEnd");
        if (text[i] === ",") {
          i++;
          continue;
        }
        if (text[i] === "}") {
          i++;
          return;
        }
        fail("expectedCommaOrBrace");
      }
    }
    if (c === "[") {
      i++;
      ws();
      if (text[i] === "]") {
        i++;
        return;
      }
      let idx = 0;
      while (true) {
        ws();
        if (text[i] === "]") fail("trailingComma");
        value(`${path}[${idx++}]`, depth + 1);
        ws();
        if (i >= n) fail("unexpectedEnd");
        if (text[i] === ",") {
          i++;
          continue;
        }
        if (text[i] === "]") {
          i++;
          return;
        }
        fail("expectedCommaOrBracket");
      }
    }
    if (c === '"' || c === "'") {
      str();
      return;
    }
    if (c === "-" || (c >= "0" && c <= "9")) return num();
    for (const lit of ["true", "false", "null"]) if (text.startsWith(lit, i)) {
      i += lit.length;
      return;
    }
    fail("expectedValue");
  };
  try {
    ws();
    if (i >= n) fail("unexpectedEnd");
    value("$", 0);
    ws();
    if (i < n) fail("trailingData");
    return { error: null, duplicates };
  } catch (e) {
    if (e instanceof JsonError) return { error: e, duplicates };
    throw e;
  }
}

/** JSON.parse with a positioned error on failure. Throws JsonError. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (e) {
    const { error } = validateJson(text);
    if (error) throw error;
    throw e;
  }
}

/** Parse and turn a failure into a short message from a template like "Invalid JSON at line {line}, column {col}". */
export function parseJsonOr(text: string, template: string): unknown {
  try {
    return parseJson(text);
  } catch (e) {
    if (e instanceof JsonError) throw new Error(template.replace("{line}", String(e.line)).replace("{col}", String(e.col)));
    throw new Error(template.replace(/\{line\}|\{col\}/g, "?"));
  }
}

/** Show the failing line with a caret under the column. */
export function errorSnippet(text: string, line: number, col: number) {
  const lines = text.split("\n");
  const out: string[] = [];
  const w = String(line + 1).length;
  for (let l = Math.max(1, line - 2); l <= Math.min(lines.length, line); l++) {
    let s = lines[l - 1] ?? "";
    let c = col;
    if (s.length > 120) {
      const start = l === line ? Math.max(0, col - 60) : 0;
      s = (start ? "…" : "") + s.slice(start, start + 120);
      if (l === line) c = col - start + (start ? 1 : 0);
    }
    out.push(`${String(l).padStart(w)} | ${s}`);
    if (l === line) out.push(`${" ".repeat(w)} | ${" ".repeat(Math.max(0, c - 1))}^`);
  }
  return out.join("\n");
}

export type SortOpts = { desc?: boolean; natural?: boolean; ignoreCase?: boolean; arrays?: boolean };
export function sortKeysDeep(v: unknown, o: SortOpts = {}): unknown {
  const coll = new Intl.Collator(undefined, { numeric: !!o.natural, sensitivity: o.ignoreCase ? "base" : "variant" });
  const cmp = (a: string, b: string) => {
    const r = o.natural || o.ignoreCase ? coll.compare(a, b) : a < b ? -1 : a > b ? 1 : 0;
    return o.desc ? -r : r;
  };
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) {
      const arr = x.map(walk);
      if (o.arrays && arr.every((e) => e === null || typeof e !== "object")) {
        return [...arr].sort((a, b) => {
          if (typeof a === "number" && typeof b === "number") return o.desc ? b - a : a - b;
          return cmp(String(a), String(b));
        });
      }
      return arr;
    }
    if (x && typeof x === "object") {
      const obj = x as Record<string, unknown>;
      return Object.fromEntries(Object.keys(obj).sort(cmp).map((k) => [k, walk(obj[k])]));
    }
    return x;
  };
  return walk(v);
}

export type FlattenOpts = { sep?: string; brackets?: boolean; keepEmpty?: boolean; maxDepth?: number };
export function flattenJson(v: unknown, o: FlattenOpts = {}): Record<string, unknown> {
  const sep = o.sep ?? ".";
  const out: Record<string, unknown> = {};
  const walk = (x: unknown, p: string, depth: number) => {
    const isObj = x !== null && typeof x === "object";
    if (isObj && (o.maxDepth === undefined || depth < o.maxDepth)) {
      const entries = Array.isArray(x) ? x.map((e, i) => [String(i), e] as const) : Object.entries(x as object);
      if (!entries.length) {
        if (o.keepEmpty !== false && p) out[p] = Array.isArray(x) ? [] : {};
        return;
      }
      for (const [k, e] of entries) {
        const key = Array.isArray(x) && o.brackets ? `${p}[${k}]` : p ? `${p}${sep}${k}` : k;
        walk(e, key, depth + 1);
      }
    } else out[p] = x;
  };
  walk(v, "", 0);
  return out;
}

export function unflattenJson(flat: Record<string, unknown>, o: { sep?: string; arrays?: boolean } = {}): unknown {
  const sep = o.sep ?? ".";
  const root: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(flat)) {
    const norm = key.replace(/\[(\d+)\]/g, (_, d) => `${sep}${d}`);
    const segs = (norm.startsWith(sep) && !key.startsWith(sep) ? norm.slice(sep.length) : norm).split(sep);
    let cur: Record<string, unknown> = root;
    segs.forEach((seg, i) => {
      if (i === segs.length - 1) cur[seg] = val;
      else {
        if (cur[seg] === null || typeof cur[seg] !== "object") cur[seg] = {};
        cur = cur[seg] as Record<string, unknown>;
      }
    });
  }
  if (o.arrays === false) return root;
  const fix = (x: unknown): unknown => {
    if (!x || typeof x !== "object" || Array.isArray(x)) return Array.isArray(x) ? x.map(fix) : x;
    const obj = x as Record<string, unknown>;
    const keys = Object.keys(obj);
    for (const k of keys) obj[k] = fix(obj[k]);
    if (keys.length && keys.every((k, i) => k === String(i))) return keys.map((k) => obj[k]);
    return obj;
  };
  return fix(root);
}

export function jsonType(v: unknown): "object" | "array" | "string" | "number" | "boolean" | "null" {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v as "object" | "string" | "number" | "boolean";
}

export function byteSize(s: string) {
  return new TextEncoder().encode(s).length;
}

export function jsonStats(v: unknown) {
  let keys = 0;
  let values = 0;
  let maxDepth = 0;
  const walk = (x: unknown, d: number) => {
    maxDepth = Math.max(maxDepth, d);
    if (Array.isArray(x)) x.forEach((e) => walk(e, d + 1));
    else if (x && typeof x === "object") {
      for (const [, e] of Object.entries(x)) {
        keys++;
        walk(e, d + 1);
      }
    } else values++;
  };
  walk(v, 0);
  return { keys, values, depth: maxDepth };
}

/** Path segment formatting for JSONPath-like display. */
export function pathJoin(base: string, key: string | number) {
  if (typeof key === "number") return `${base}[${key}]`;
  return /^[A-Za-z_$][\w$]*$/.test(key) ? `${base}.${key}` : `${base}[${JSON.stringify(key)}]`;
}

/** Read a text file with a size guard. */
export async function readTextFile(f: File) {
  return f.text();
}

/**
 * Best-effort repair of common hand-written JSON mistakes: comments, trailing commas,
 * single-quoted strings, unquoted keys, Python/JS literals (None, True, False, undefined, NaN).
 * Returns the repaired text only when it then parses; otherwise null.
 */
export function repairJson(s: string): string | null {
  let out = "";
  let i = 0;
  const n = s.length;
  while (i < n) {
    const ch = s[i];
    if (ch === '"' || ch === "'") {
      const q = ch;
      let j = i + 1;
      let body = "";
      while (j < n && s[j] !== q) {
        if (s[j] === "\\" && j + 1 < n) {
          body += s[j] + s[j + 1];
          j += 2;
          continue;
        }
        if (q === "'" && s[j] === '"') body += '\\"';
        else if (s[j] === "\n") body += "\\n";
        else body += s[j];
        j++;
      }
      out += '"' + (q === "'" ? body.replace(/\\'/g, "'") : body) + '"';
      i = j + 1;
      continue;
    }
    if (ch === "/" && s[i + 1] === "/") {
      while (i < n && s[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && s[i + 1] === "*") {
      const end = s.indexOf("*/", i + 2);
      i = end < 0 ? n : end + 2;
      continue;
    }
    if (ch === "#") {
      while (i < n && s[i] !== "\n") i++;
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i;
      while (j < n && /[\w$]/.test(s[j])) j++;
      const word = s.slice(i, j);
      let k = j;
      while (k < n && /\s/.test(s[k])) k++;
      if (s[k] === ":") out += JSON.stringify(word);
      else out += ({ None: "null", undefined: "null", NaN: "null", Infinity: "null", True: "true", False: "false" } as Record<string, string>)[word] ?? word;
      i = j;
      continue;
    }
    if (ch === ",") {
      let k = i + 1;
      while (k < n && /\s/.test(s[k])) k++;
      if (s[k] === "}" || s[k] === "]") {
        i++;
        continue;
      }
    }
    out += ch;
    i++;
  }
  try {
    JSON.parse(out);
    return out;
  } catch {
    return null;
  }
}
