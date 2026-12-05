// Infer GraphQL SDL type definitions from sample JSON.
import { isObj } from "../_data-2/convert";

type Shape =
  | { k: "scalar"; name: string }
  | { k: "object"; fields: Map<string, { s: Shape; nullable: boolean }>; hint: string }
  | { k: "list"; of: Shape; itemNull: boolean }
  | { k: "null" };

export type GqlOpts = { root: string; required: boolean; ids: boolean; dateTime: boolean; inputs: boolean; query: boolean };

const pascal = (s: string) =>
  s
    .replace(/[^A-Za-z0-9]+(.)?/g, (_, ch: string | undefined) => (ch ? ch.toUpperCase() : ""))
    .replace(/^./, (ch) => ch.toUpperCase())
    .replace(/^(\d)/, "T$1") || "Type";
const fieldName = (s: string) => {
  let n = s.replace(/[^_A-Za-z0-9]/g, "_");
  if (!/^[_A-Za-z]/.test(n)) n = "_" + n;
  return n.startsWith("__") ? "f" + n : n;
};
const singular = (s: string) => (/ies$/i.test(s) ? s.slice(0, -3) + "y" : /(ss|us|is)$/i.test(s) ? s : /(xes|ches|shes|sses)$/i.test(s) ? s.slice(0, -2) : /s$/i.test(s) ? s.slice(0, -1) : s + "Item");

function scalarOf(v: unknown, key: string, o: GqlOpts): string {
  if (typeof v === "boolean") return "Boolean";
  if (o.ids && (/^id$/i.test(key) || /(Id|_id|ID)$/.test(key)) && (typeof v === "string" || typeof v === "number")) return "ID";
  if (typeof v === "number") return Number.isInteger(v) && Math.abs(v) <= 2147483647 ? "Int" : "Float";
  if (o.dateTime && typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return "DateTime";
  return "String";
}

function shapeOf(v: unknown, key: string, o: GqlOpts): Shape {
  if (v === null || v === undefined) return { k: "null" };
  if (Array.isArray(v)) {
    let of: Shape = { k: "null" };
    let itemNull = false;
    for (const x of v) {
      if (x === null) itemNull = true;
      of = merge(of, shapeOf(x, singular(key), o));
    }
    return { k: "list", of, itemNull };
  }
  if (isObj(v)) {
    const fields = new Map<string, { s: Shape; nullable: boolean }>();
    for (const [k, x] of Object.entries(v)) fields.set(k, { s: shapeOf(x, k, o), nullable: x === null });
    return { k: "object", fields, hint: key };
  }
  return { k: "scalar", name: scalarOf(v, key, o) };
}

function merge(a: Shape, b: Shape): Shape {
  if (a.k === "null") return b;
  if (b.k === "null") return a;
  if (a.k === "scalar" && b.k === "scalar") {
    if (a.name === b.name) return a;
    if ((a.name === "Int" && b.name === "Float") || (a.name === "Float" && b.name === "Int")) return { k: "scalar", name: "Float" };
    if (a.name === "ID" || b.name === "ID") return { k: "scalar", name: "ID" };
    return { k: "scalar", name: "String" };
  }
  if (a.k === "list" && b.k === "list") return { k: "list", of: merge(a.of, b.of), itemNull: a.itemNull || b.itemNull };
  if (a.k === "object" && b.k === "object") {
    const fields = new Map<string, { s: Shape; nullable: boolean }>();
    for (const [k, f] of a.fields) {
      const g = b.fields.get(k);
      fields.set(k, g ? { s: merge(f.s, g.s), nullable: f.nullable || g.nullable } : { ...f, nullable: true });
    }
    for (const [k, g] of b.fields) if (!a.fields.has(k)) fields.set(k, { ...g, nullable: true });
    return { k: "object", fields, hint: a.hint };
  }
  return a;
}

export function jsonToGraphql(v: unknown, o: GqlOpts): { sdl: string; notes: string[] } {
  const notes: string[] = [];
  let root = shapeOf(v, o.root, o);
  let rootIsList = false;
  if (root.k === "list") {
    rootIsList = true;
    root = root.of;
  }
  if (root.k !== "object") throw new Error("object");
  const types: { name: string; body: string; sig: string }[] = [];
  const used = new Set<string>(["Query", "Mutation", "Subscription", "String", "Int", "Float", "Boolean", "ID", "DateTime"]);
  let needsDateTime = false;

  const typeName = (s: Shape & { k: "object" }, hint: string): string => {
    const sig = sigOf(s);
    const same = types.find((t) => t.sig === sig);
    if (same) return same.name;
    let name = pascal(hint);
    for (let n = 2; used.has(name); n++) name = `${pascal(hint)}${n}`;
    used.add(name);
    const entry = { name, body: "", sig };
    types.push(entry);
    const lines: string[] = [];
    for (const [k, f] of s.fields) lines.push(`  ${fieldName(k)}: ${ref(f.s, k, f.nullable)}`);
    entry.body = lines.join("\n");
    return name;
  };
  const ref = (s: Shape, key: string, nullable: boolean): string => {
    const bang = o.required && !nullable ? "!" : "";
    if (s.k === "null") {
      notes.push(`"${key}" is always null; typed as String.`);
      return "String";
    }
    if (s.k === "scalar") {
      if (s.name === "DateTime") needsDateTime = true;
      return s.name + bang;
    }
    if (s.k === "list") {
      if (s.of.k === "null") notes.push(`"${key}" is an empty array; typed as [String].`);
      const inner = s.of.k === "null" ? "String" : ref(s.of, singular(key), s.itemNull);
      return `[${inner}]${bang}`;
    }
    return typeName(s, key) + bang;
  };
  const rootName = typeName(root as Shape & { k: "object" }, o.root || "Root");
  let out = types.map((t) => `type ${t.name} {\n${t.body}\n}`).join("\n\n");
  if (o.inputs) out += "\n\n" + types.map((t) => `input ${t.name}Input {\n${t.body.replace(/: (\[?)([A-Za-z0-9_]+)/g, (m, br: string, n: string) => (types.some((x) => x.name === n) ? `: ${br}${n}Input` : m))}\n}`).join("\n\n");
  if (o.query) {
    const field = rootName.charAt(0).toLowerCase() + rootName.slice(1);
    out += `\n\ntype Query {\n  ${rootIsList ? `${field}s: [${rootName}!]!` : `${field}: ${rootName}`}\n}`;
  }
  if (needsDateTime) out = `scalar DateTime\n\n${out}`;
  return { sdl: out + "\n", notes: [...new Set(notes)] };
}

function sigOf(s: Shape): string {
  if (s.k === "object") return `{${[...s.fields].map(([k, f]) => `${k}:${sigOf(f.s)}${f.nullable ? "?" : ""}`).join(",")}}`;
  if (s.k === "list") return `[${sigOf(s.of)}]`;
  if (s.k === "scalar") return s.name;
  return "null";
}
