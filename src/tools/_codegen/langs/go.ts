import type { Model, Ty } from "../infer";
import { safeIdent, words } from "../naming";

export type GoOptions = {
  pkg: string;
  omitempty: boolean;
  pointers: boolean; // nullable/optional -> *T
  inline: boolean; // nested structs inline instead of named
  time: boolean; // time.Time for ISO timestamps
  anyKeyword: boolean; // "any" (Go 1.18+) vs interface{}
  int64: boolean;
};

const INITIALISMS = new Set("acl api ascii cpu css dns eof guid html http https id ip json lhs qps ram rhs rpc sla smtp sql ssh tcp tls ttl udp ui uid uuid uri url utf8 vm xml xmpp xsrf xss".split(" "));

/** Go-style exported name: "user_id" -> "UserID", "api-url" -> "APIURL". */
export function goName(key: string) {
  const n = words(key)
    .map((w) => (INITIALISMS.has(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join("");
  return safeIdent(n || "Field", "go");
}

export function renderGo(m: Model, o: GoOptions): string {
  let needTime = false;
  const byName = new Map(m.classes.map((c) => [c.name, c]));
  const anyT = o.anyKeyword ? "any" : "interface{}";
  const ty = (t: Ty, depth: number): string => {
    switch (t.k) {
      case "string":
        if (o.time && t.fmt === "date-time") return (needTime = true), "time.Time";
        return "string";
      case "int":
        return o.int64 || t.big ? "int64" : "int";
      case "float":
        return "float64";
      case "bool":
        return "bool";
      case "any":
      case "union":
        return anyT;
      case "array":
        return "[]" + (t.itemNullable && o.pointers && t.of.k !== "any" ? "*" : "") + ty(t.of, depth);
      case "ref":
        if (o.inline) return structBody(byName.get(t.name)!.fields, depth);
        return t.name;
    }
  };
  const structBody = (fields: { key: string; ty: Ty; optional: boolean; nullable: boolean }[], depth: number): string => {
    const pad = "\t".repeat(depth + 1);
    const rows = fields.map((f) => {
      let t = ty(f.ty, depth + 1);
      const ptr = o.pointers && (f.nullable || f.optional) && !t.startsWith("[]") && t !== anyT && !t.startsWith("struct");
      if (ptr) t = "*" + t;
      const tag = `\`json:"${f.key}${o.omitempty && (f.optional || f.nullable) ? ",omitempty" : ""}"\``;
      return { name: goName(f.key), t, tag };
    });
    // Unique field names (two keys can map to the same Go name).
    const seen = new Map<string, number>();
    for (const r of rows) {
      const n = seen.get(r.name) ?? 0;
      seen.set(r.name, n + 1);
      if (n) r.name += n + 1;
    }
    const w1 = Math.max(0, ...rows.map((r) => r.name.length));
    const w2 = Math.max(0, ...rows.filter((r) => !r.t.includes("\n")).map((r) => r.t.length));
    if (!rows.length) return "struct{}";
    return `struct {\n${rows.map((r) => `${pad}${r.name.padEnd(w1)} ${r.t.includes("\n") ? r.t : r.t.padEnd(w2)} ${r.tag}`).join("\n")}\n${"\t".repeat(depth)}}`;
  };
  const decls: string[] = [];
  const classes = o.inline ? m.classes.slice(0, 1) : m.classes;
  for (const c of classes) decls.push(`type ${c.name} ${structBody(c.fields, 0)}`);
  if (m.root.k !== "ref") {
    if (m.root.k === "array" && m.root.of.k === "ref") decls.push(`type ${m.root.of.name}List []${m.root.of.name}`);
    else decls.unshift(`type ${m.rootName} ${ty(m.root, 0)}`);
  }
  const head = [`package ${o.pkg.trim() || "main"}`, ""];
  if (needTime) head.push('import "time"', "");
  return (head.length ? head.join("\n") + "\n" : "") + decls.join("\n\n") + "\n";
}
