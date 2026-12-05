// Format conversion helpers shared by the data-2 and data-3 packs. Pure functions, no React.

type T = Record<string, string>;

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Fill {name} placeholders (same as kit fmt, usable outside React files). */
export const fill = (s: string | undefined, vars: Record<string, string | number>) => (s ?? "").replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));

/** Line and column (1-based) of a character offset. */
export function lineCol(text: string, pos: number) {
  let line = 1;
  let last = -1;
  for (let i = 0; i < pos && i < text.length; i++)
    if (text.charCodeAt(i) === 10) {
      line++;
      last = i;
    }
  return { line, col: pos - last };
}

/** JSON.parse with a "line X, column Y" message built from the engine's error (t.invalidJson: "Invalid JSON at line {line}, column {col}"). */
export function parseJson(text: string, t: T): unknown {
  const s = text.replace(/^\uFEFF/, "");
  try {
    return JSON.parse(s);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const lc = /line (\d+) column (\d+)/.exec(msg);
    const pos = /position (\d+)/.exec(msg);
    let where: { line: number; col: number } | null = null;
    if (lc) where = { line: +lc[1], col: +lc[2] };
    else if (pos) where = lineCol(s, +pos[1]);
    else if (/unexpected end/i.test(msg)) where = lineCol(s, s.length);
    const detail = msg.replace(/^JSON\.parse:\s*/, "").replace(/ in JSON at position \d+.*$/, "").replace(/ at line \d+ column \d+.*$/, "");
    throw new Error(where ? `${fill(t.invalidJson, where)}: ${detail}` : `${fill(t.invalidJson, { line: "?", col: "?" })}: ${detail}`);
  }
}

export function sortKeysDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeysDeep);
  if (isObj(v) && !(v instanceof Date))
    return Object.fromEntries(
      Object.keys(v)
        .sort((a, b) => a.localeCompare(b))
        .map((k) => [k, sortKeysDeep(v[k])]),
    );
  return v;
}

export const jsonIndent = (s: string): string | number | undefined => (s === "min" ? undefined : s === "tab" ? "\t" : +s);

export const indentOptions = (t: T, withMin = true) => [
  { value: "2", label: `2 ${t.spaces}` },
  { value: "4", label: `4 ${t.spaces}` },
  { value: "tab", label: t.tab },
  ...(withMin ? [{ value: "min", label: t.minify }] : []),
];

/** Replace values a target format cannot hold. */
export function mapDeep(v: unknown, fn: (x: unknown) => unknown): unknown {
  const r = fn(v);
  if (Array.isArray(r)) return r.map((x) => mapDeep(x, fn));
  if (isObj(r) && !(r instanceof Date)) return Object.fromEntries(Object.entries(r).map(([k, x]) => [k, mapDeep(x, fn)]));
  return r;
}

/** Flatten nested objects/arrays to one level with a key separator. Arrays use index keys or "[i]". */
export function flatten(v: unknown, sep = ".", arrays: "dot" | "bracket" | "keep" = "dot", prefix = "", out: Record<string, unknown> = {}): Record<string, unknown> {
  if (isObj(v) && !(v instanceof Date)) {
    const keys = Object.keys(v);
    if (!keys.length && prefix) out[prefix] = {};
    for (const k of keys) flatten(v[k], sep, arrays, prefix ? prefix + sep + k : k, out);
  } else if (Array.isArray(v) && arrays !== "keep") {
    if (!v.length && prefix) out[prefix] = [];
    v.forEach((x, i) => flatten(x, sep, arrays, arrays === "bracket" ? `${prefix}[${i}]` : prefix ? prefix + sep + i : String(i), out));
  } else out[prefix] = v;
  return out;
}

/** Turn flat dotted keys (with optional [i] indexes) into a nested object. Returns conflicts found. */
export function unflatten(entries: [string, unknown][], sep = ".", brackets = true): { value: Record<string, unknown>; conflicts: string[] } {
  const root: Record<string, unknown> = {};
  const conflicts: string[] = [];
  for (const [key, val] of entries) {
    const parts: (string | number)[] = [];
    for (const seg of sep ? key.split(sep) : [key]) {
      const m = brackets ? /^(.*?)((?:\[\d+\])+)$/.exec(seg) : null;
      if (m) {
        if (m[1]) parts.push(m[1]);
        for (const n of m[2].matchAll(/\[(\d+)\]/g)) parts.push(+n[1]);
      } else parts.push(seg);
    }
    let cur: Record<string, unknown> | unknown[] = root;
    let ok = true;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      const nextIsIndex = typeof parts[i + 1] === "number";
      const existing = (cur as Record<string | number, unknown>)[p as never];
      if (existing === undefined) {
        const made = nextIsIndex ? [] : {};
        (cur as Record<string | number, unknown>)[p as never] = made as never;
        cur = made;
      } else if (typeof existing === "object" && existing !== null) cur = existing as Record<string, unknown>;
      else {
        conflicts.push(key);
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const last = parts[parts.length - 1];
    const prev = (cur as Record<string | number, unknown>)[last as never];
    if (prev !== undefined && typeof prev === "object" && prev !== null) {
      conflicts.push(key);
      continue;
    }
    (cur as Record<string | number, unknown>)[last as never] = val as never;
  }
  // Sparse arrays from [3] without [0..2]: fill holes with null.
  const fix = (v: unknown): unknown => {
    if (Array.isArray(v)) return Array.from(v, (x) => (x === undefined ? null : fix(x)));
    if (isObj(v)) for (const k of Object.keys(v)) v[k] = fix(v[k]);
    return v;
  };
  fix(root);
  return { value: root, conflicts };
}

/** "true" -> true, "42" -> 42, "null" -> null; everything else stays a string. */
export function coerce(s: string): unknown {
  const v = s.trim();
  if (v === "true" || v === "TRUE" || v === "True") return true;
  if (v === "false" || v === "FALSE" || v === "False") return false;
  if (v === "null" || v === "NULL") return null;
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?$/.test(v)) {
    const n = Number(v);
    if (Number.isSafeInteger(n) || !/^-?\d+$/.test(v)) return n;
  }
  return s;
}

// ---------------------------------------------------------------- XML

export type XmlToJsonOpts = {
  attrPrefix: string; // "@", "_", "$" or "" (merge with children)
  textKey: string; // "#text"
  attrs: boolean;
  types: boolean;
  alwaysArray: boolean;
  stripNs: boolean;
  trim: boolean;
  comments: boolean;
};

export function parseXmlDoc(src: string, t: T): Document {
  const doc = new DOMParser().parseFromString(src.replace(/^\uFEFF/, ""), "application/xml");
  const pe = doc.getElementsByTagName("parsererror")[0];
  if (pe) {
    const text = (pe.textContent ?? "").replace(/\s+/g, " ").trim();
    const line = /line(?: number)?\s*(\d+)/i.exec(text);
    const col = /column\s*(\d+)/i.exec(text);
    let message = text
      .replace(/^This page contains the following errors:\s*/i, "")
      .replace(/Below is a rendering of the page up to the first error\.?/i, "")
      .replace(/^error on line \d+ at column \d+:\s*/i, "")
      .replace(/^XML Parsing Error:\s*/i, "")
      .replace(/Location:.*$/i, "")
      .trim();
    if (line) message = `${fill(t.invalidXmlAt, { line: line[1], col: col?.[1] ?? "?" })}: ${message}`;
    else message = `${t.invalidXml}: ${message}`;
    throw new Error(message);
  }
  return doc;
}

export function xmlToJson(src: string, o: XmlToJsonOpts, t: T): unknown {
  const doc = parseXmlDoc(src, t);
  const name = (n: string) => (o.stripNs ? n.replace(/^[^:]+:/, "") : n);
  const val = (s: string): unknown => (o.types ? coerce(s) : s);
  const conv = (el: Element): unknown => {
    const obj: Record<string, unknown> = {};
    let hasContent = false;
    if (o.attrs)
      for (const a of Array.from(el.attributes)) {
        if (o.stripNs && (a.name === "xmlns" || a.name.startsWith("xmlns:"))) continue;
        obj[o.attrPrefix + name(a.name)] = val(a.value);
        hasContent = true;
      }
    const texts: string[] = [];
    const add = (k: string, v: unknown) => {
      if (k in obj) {
        const cur = obj[k];
        if (Array.isArray(cur) && (o.alwaysArray || (cur as unknown[] & { _multi?: boolean })._multi)) cur.push(v);
        else {
          const arr = [cur, v] as unknown[] & { _multi?: boolean };
          Object.defineProperty(arr, "_multi", { value: true, enumerable: false });
          obj[k] = arr;
        }
      } else obj[k] = o.alwaysArray ? [v] : v;
      hasContent = true;
    };
    for (const k of Array.from(el.childNodes)) {
      if (k.nodeType === Node.ELEMENT_NODE) add(name(k.nodeName), conv(k as Element));
      else if (k.nodeType === Node.TEXT_NODE || k.nodeType === Node.CDATA_SECTION_NODE) {
        const s = o.trim ? (k.nodeValue ?? "").trim() : (k.nodeValue ?? "");
        if (s && (o.trim || s.trim())) texts.push(s);
      } else if (k.nodeType === Node.COMMENT_NODE && o.comments) add("#comment", (k.nodeValue ?? "").trim());
    }
    const text = texts.join(o.trim ? " " : "");
    if (!hasContent) return text === "" ? (o.types ? null : "") : val(text);
    if (text) obj[o.textKey] = val(text);
    return obj;
  };
  const root = doc.documentElement;
  return { [name(root.nodeName)]: conv(root) };
}

export type JsonToXmlOpts = {
  root: string;
  item: string;
  attrPrefix: string; // keys starting with this become attributes ("" = none)
  textKey: string;
  indent: string; // "" = minified
  declaration: boolean;
  cdata: boolean;
  arrays: "repeat" | "wrap";
};

const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;").replace(/\n/g, "&#10;");

/** Make a string a valid XML element name. */
export function xmlName(k: string, fallback = "item") {
  let n = k.replace(/[^\p{L}\p{N}_.:-]/gu, "_");
  if (!n) n = fallback;
  if (!/^[\p{L}_]/u.test(n)) n = "_" + n;
  return n;
}

export function jsonToXml(value: unknown, o: JsonToXmlOpts): string {
  const nl = o.indent ? "\n" : "";
  const out: string[] = [];
  if (o.declaration) out.push('<?xml version="1.0" encoding="UTF-8"?>');
  const scalar = (v: unknown) => {
    const s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : String(v);
    if (o.cdata && /[<>&]/.test(s) && !s.includes("]]>")) return `<![CDATA[${s}]]>`;
    return escText(s);
  };
  const el = (tag: string, v: unknown, depth: number) => {
    const pad = o.indent.repeat(depth);
    const name = xmlName(tag, o.item);
    if (Array.isArray(v)) {
      if (o.arrays === "wrap") {
        if (!v.length) return void out.push(`${pad}<${name}/>`);
        out.push(`${pad}<${name}>`);
        for (const x of v) el(o.item, x, depth + 1);
        out.push(`${pad}</${name}>`);
      } else for (const x of v) el(tag, x, depth);
      return;
    }
    if (isObj(v) && !(v instanceof Date)) {
      let attrs = "";
      let text: unknown = undefined;
      const kids: [string, unknown][] = [];
      for (const [k, x] of Object.entries(v)) {
        if (o.attrPrefix && k.startsWith(o.attrPrefix) && k.length > o.attrPrefix.length && !isObj(x) && !Array.isArray(x)) attrs += ` ${xmlName(k.slice(o.attrPrefix.length))}="${escAttr(x === null ? "" : String(x))}"`;
        else if (k === o.textKey) text = x;
        else kids.push([k, x]);
      }
      if (!kids.length && text === undefined) return void out.push(`${pad}<${name}${attrs}/>`);
      if (!kids.length) return void out.push(`${pad}<${name}${attrs}>${scalar(text)}</${name}>`);
      out.push(`${pad}<${name}${attrs}>`);
      if (text !== undefined) out.push(o.indent.repeat(depth + 1) + scalar(text));
      for (const [k, x] of kids) el(k, x, depth + 1);
      out.push(`${pad}</${name}>`);
      return;
    }
    if (v === null || v === undefined || v === "") return void out.push(`${pad}<${name}/>`);
    out.push(`${pad}<${name}>${scalar(v)}</${name}>`);
  };
  // A single-key object whose value is an object uses that key as the root.
  if (isObj(value) && Object.keys(value).length === 1 && isObj(Object.values(value)[0]) && !o.root) {
    const [k, v] = Object.entries(value)[0];
    el(k, v, 0);
  } else if (Array.isArray(value)) {
    const root = xmlName(o.root || "root");
    out.push(`<${root}>`);
    for (const x of value) el(o.item, x, 1);
    out.push(`</${root}>`);
  } else el(o.root || "root", value, 0);
  return out.join(nl);
}

// ---------------------------------------------------------------- TOML

/** TOML has no null and needs an object at the top. Returns the prepared value and notes. */
export function prepareToml(v: unknown, nulls: "drop" | "empty", rootKey: string, t: T): { value: Record<string, unknown>; notes: string[] } {
  const notes: string[] = [];
  let nullCount = 0;
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) {
      const out: unknown[] = [];
      for (const y of x) {
        if (y === null || y === undefined) {
          nullCount++;
          if (nulls === "empty") out.push("");
        } else out.push(walk(y));
      }
      return out;
    }
    if (isObj(x) && !(x instanceof Date)) {
      const o: Record<string, unknown> = {};
      for (const [k, y] of Object.entries(x)) {
        if (y === null || y === undefined) {
          nullCount++;
          if (nulls === "empty") o[k] = "";
          continue;
        }
        o[k] = walk(y);
      }
      return o;
    }
    return x;
  };
  let root = walk(v);
  if (!isObj(root)) {
    notes.push(fill(t.wrappedRoot, { key: rootKey || "items" }));
    root = { [rootKey || "items"]: root };
  }
  if (nullCount) notes.push(fill(nulls === "drop" ? t.nullsDropped : t.nullsEmptied, { n: nullCount }));
  return { value: root as Record<string, unknown>, notes };
}

/** TOML dates come back as Date subclasses; turn them into ISO-like strings for JSON and YAML. */
export function tomlPlain(v: unknown): unknown {
  return mapDeep(v, (x) => (x instanceof Date ? (typeof (x as Date & { toISOString(): string }).toISOString === "function" ? x.toISOString() : String(x)) : typeof x === "bigint" ? x.toString() : x));
}

/** Rows (array of objects) to a header list + cell grid. Nested values flattened with dots or kept as JSON. */
export function objectsToTable(arr: unknown[], nested: "flatten" | "json"): { headers: string[]; rows: unknown[][] } {
  const headers: string[] = [];
  const seen = new Set<string>();
  const flat = arr.map((x) => {
    let o: Record<string, unknown>;
    if (isObj(x)) o = nested === "flatten" ? flatten(x, ".", "dot") : x;
    else o = { value: x };
    for (const k of Object.keys(o))
      if (!seen.has(k)) {
        seen.add(k);
        headers.push(k);
      }
    return o;
  });
  const rows = flat.map((o) => headers.map((h) => (o[h] === undefined ? null : isObj(o[h]) || Array.isArray(o[h]) ? JSON.stringify(o[h]) : o[h])));
  return { headers, rows };
}
