// A small value tree for MongoDB queries, printed for mongosh, Node.js, PyMongo and Extended JSON.

export type MV =
  | { k: "str"; v: string }
  | { k: "num"; v: number }
  | { k: "bool"; v: boolean }
  | { k: "null" }
  | { k: "date"; v: string }
  | { k: "oid"; v: string }
  | { k: "regex"; v: string; flags: string }
  | { k: "arr"; items: MV[] }
  | { k: "obj"; entries: [string, MV][] };

export type Flavor = "shell" | "node" | "python" | "json";

const q = (s: string) => JSON.stringify(s);
const key = (k: string, f: Flavor) => (f === "shell" || f === "node") && /^[A-Za-z_$][\w$]*$/.test(k) ? k : q(k);

export function print(v: MV, f: Flavor, indent = 0): string {
  const pad = "  ".repeat(indent + 1);
  const end = "  ".repeat(indent);
  switch (v.k) {
    case "str":
      return q(v.v);
    case "num":
      return String(v.v);
    case "bool":
      return f === "python" ? (v.v ? "True" : "False") : String(v.v);
    case "null":
      return f === "python" ? "None" : "null";
    case "date":
      if (f === "shell") return `ISODate(${q(v.v)})`;
      if (f === "node") return `new Date(${q(v.v)})`;
      if (f === "python") return `datetime.fromisoformat(${q(v.v.replace(/Z$/, "+00:00"))})`;
      return `{ "$date": ${q(v.v)} }`;
    case "oid":
      if (f === "shell") return `ObjectId(${q(v.v)})`;
      if (f === "node") return `new ObjectId(${q(v.v)})`;
      if (f === "python") return `ObjectId(${q(v.v)})`;
      return `{ "$oid": ${q(v.v)} }`;
    case "regex":
      if (f === "shell" || f === "node") return `/${v.v.replace(/\//g, "\\/")}/${v.flags}`;
      if (f === "python") return `{"$regex": ${q(v.v)}${v.flags ? `, "$options": ${q(v.flags)}` : ""}}`;
      return `{ "$regularExpression": { "pattern": ${q(v.v)}, "options": ${q(v.flags)} } }`;
    case "arr":
      if (!v.items.length) return "[]";
      if (v.items.every((x) => x.k !== "obj" && x.k !== "arr")) return `[${v.items.map((x) => print(x, f, indent)).join(", ")}]`;
      return `[\n${v.items.map((x) => pad + print(x, f, indent + 1)).join(",\n")}\n${end}]`;
    case "obj": {
      if (!v.entries.length) return "{}";
      const inner = v.entries.map(([k, x]) => `${key(k, f)}: ${print(x, f, indent + 1)}`);
      const flat = `{ ${inner.join(", ")} }`;
      if (flat.length <= 60 && !flat.includes("\n")) return f === "python" ? `{${inner.join(", ")}}` : flat;
      return `{\n${inner.map((x) => pad + x).join(",\n")}\n${end}}`;
    }
  }
}

export type Kind = "auto" | "string" | "number" | "boolean" | "date" | "objectId" | "null";

const OID = /^[0-9a-f]{24}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

export function scalar(raw: string, kind: Kind): MV {
  const s = raw.trim();
  switch (kind) {
    case "string":
      return { k: "str", v: raw };
    case "number":
      return { k: "num", v: Number(s) || 0 };
    case "boolean":
      return { k: "bool", v: /^(true|1|yes)$/i.test(s) };
    case "null":
      return { k: "null" };
    case "objectId":
      return { k: "oid", v: s };
    case "date":
      return { k: "date", v: toIso(s) };
    default:
      if (s === "") return { k: "str", v: "" };
      if (/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(s)) return { k: "num", v: Number(s) };
      if (s === "true" || s === "false") return { k: "bool", v: s === "true" };
      if (s === "null") return { k: "null" };
      if (OID.test(s)) return { k: "oid", v: s };
      if (ISO.test(s)) return { k: "date", v: toIso(s) };
      return { k: "str", v: raw };
  }
}

function toIso(s: string) {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? s + "T00:00:00Z" : s);
  return Number.isNaN(d.getTime()) ? s : d.toISOString();
}

/** Reads relaxed JSON (unquoted keys, single quotes, ObjectId(), ISODate(), /re/) into a value tree. */
export function parseRelaxed(text: string): MV {
  let i = 0;
  const s = text;
  const ws = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  const fail = (): never => {
    throw new Error(`Unexpected ${s[i] ? `"${s[i]}"` : "end"} at ${i}`);
  };
  const str = (): string => {
    const quote = s[i++];
    let out = "";
    while (i < s.length && s[i] !== quote) {
      if (s[i] === "\\") {
        const n = s[++i];
        out += n === "n" ? "\n" : n === "t" ? "\t" : n;
        i++;
      } else out += s[i++];
    }
    if (s[i] !== quote) fail();
    i++;
    return out;
  };
  const ident = () => {
    const m = /^[A-Za-z_$][\w$.]*/.exec(s.slice(i));
    if (!m) fail();
    i += m![0].length;
    return m![0];
  };
  const value = (): MV => {
    ws();
    const ch = s[i];
    if (ch === "{") {
      i++;
      const entries: [string, MV][] = [];
      ws();
      while (s[i] !== "}") {
        ws();
        const k = s[i] === '"' || s[i] === "'" ? str() : ident();
        ws();
        if (s[i++] !== ":") fail();
        entries.push([k, value()]);
        ws();
        if (s[i] === ",") i++;
        else if (s[i] !== "}") fail();
        ws();
      }
      i++;
      return { k: "obj", entries };
    }
    if (ch === "[") {
      i++;
      const items: MV[] = [];
      ws();
      while (s[i] !== "]") {
        items.push(value());
        ws();
        if (s[i] === ",") i++;
        else if (s[i] !== "]") fail();
        ws();
      }
      i++;
      return { k: "arr", items };
    }
    if (ch === '"' || ch === "'") return { k: "str", v: str() };
    if (ch === "/") {
      i++;
      let pat = "";
      while (i < s.length && s[i] !== "/") {
        if (s[i] === "\\") pat += s[i++];
        pat += s[i++];
      }
      i++;
      const fl = /^[imsx]*/.exec(s.slice(i))![0];
      i += fl.length;
      return { k: "regex", v: pat, flags: fl };
    }
    const num = /^-?\d+(\.\d+)?(e[+-]?\d+)?/i.exec(s.slice(i));
    if (num) {
      i += num[0].length;
      return { k: "num", v: Number(num[0]) };
    }
    const id = ident();
    if (id === "true" || id === "false") return { k: "bool", v: id === "true" };
    if (id === "null") return { k: "null" };
    ws();
    if (s[i] === "(") {
      i++;
      ws();
      const arg = s[i] === ")" ? "" : (value() as { v?: string }).v ?? "";
      ws();
      if (s[i++] !== ")") fail();
      if (/ObjectId$/.test(id)) return { k: "oid", v: String(arg) };
      if (/ISODate$|Date$/.test(id)) return { k: "date", v: arg ? toIso(String(arg)) : new Date().toISOString() };
      return { k: "str", v: String(arg) };
    }
    return fail();
  };
  const v = value();
  ws();
  if (i < s.length) fail();
  // Extended JSON wrappers back to typed values.
  const unwrap = (x: MV): MV => {
    if (x.k === "arr") return { k: "arr", items: x.items.map(unwrap) };
    if (x.k !== "obj") return x;
    if (x.entries.length === 1) {
      const [k, inner] = x.entries[0];
      if (k === "$oid" && inner.k === "str") return { k: "oid", v: inner.v };
      if (k === "$date" && inner.k === "str") return { k: "date", v: inner.v };
    }
    if (x.entries.length >= 1 && x.entries[0][0] === "$regex" && x.entries[0][1].k === "str") {
      const opt = x.entries.find(([k]) => k === "$options")?.[1];
      if (x.entries.length === 1 || (x.entries.length === 2 && opt?.k === "str")) return { k: "regex", v: x.entries[0][1].v, flags: opt?.k === "str" ? opt.v : "" };
    }
    return { k: "obj", entries: x.entries.map(([k, y]) => [k, unwrap(y)]) };
  };
  return unwrap(v);
}

/** Plain-text form of a scalar for an input box. */
export function scalarText(v: MV): string {
  switch (v.k) {
    case "str":
    case "date":
    case "oid":
    case "regex":
      return v.v;
    case "num":
      return String(v.v);
    case "bool":
      return String(v.v);
    case "null":
      return "null";
    case "arr":
      return v.items.map(scalarText).join(", ");
    default:
      return print(v, "shell");
  }
}

export function kindOf(v: MV): Kind {
  return v.k === "str" ? "string" : v.k === "num" ? "number" : v.k === "bool" ? "boolean" : v.k === "date" ? "date" : v.k === "oid" ? "objectId" : v.k === "null" ? "null" : "auto";
}
