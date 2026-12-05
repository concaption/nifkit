import type { Model, Ty } from "../infer";
import { pascal, quote, safeIdent } from "../naming";

export type CSharpOptions = {
  namespace: string;
  kind: "class" | "record";
  serializer: "stj" | "newtonsoft" | "none";
  nullable: boolean; // nullable reference types (string?)
  required: boolean; // C# 11 required members
  init: boolean; // { get; init; }
  attrAlways: boolean; // attribute on every property, not just renamed ones
  dates: boolean;
};

export function renderCSharp(m: Model, o: CSharpOptions): string {
  const usings = new Set<string>();
  const valueTypes = new Set(["int", "long", "double", "bool", "DateTimeOffset", "DateOnly", "Guid"]);
  const ty = (t: Ty): string => {
    switch (t.k) {
      case "string":
        if (o.dates && t.fmt === "date-time") return "DateTimeOffset";
        if (o.dates && t.fmt === "date") return "DateOnly";
        if (o.dates && t.fmt === "uuid") return "Guid";
        return "string";
      case "int":
        return t.big ? "long" : "int";
      case "float":
        return "double";
      case "bool":
        return "bool";
      case "any":
      case "union":
        return o.serializer === "newtonsoft" ? (usings.add("Newtonsoft.Json.Linq"), "JToken") : o.serializer === "stj" ? "JsonElement" : "object";
      case "ref":
        return t.name;
      case "array":
        usings.add("System.Collections.Generic");
        return `List<${ty(t.of)}${t.itemNullable && (o.nullable || valueTypes.has(ty(t.of))) ? "?" : ""}>`;
    }
  };
  if (o.serializer === "stj") usings.add("System.Text.Json.Serialization");
  if (o.serializer === "newtonsoft") usings.add("Newtonsoft.Json");
  if (o.serializer === "stj" && m.classes.some((c) => c.fields.some((f) => f.ty.k === "any" || f.ty.k === "union" || (f.ty.k === "array" && (f.ty.of.k === "any" || f.ty.of.k === "union"))))) usings.add("System.Text.Json");
  if (o.dates) usings.add("System");

  const attr = (key: string, name: string) => {
    if (o.serializer === "none" || (!o.attrAlways && name === key)) return null;
    return o.serializer === "stj" ? `[JsonPropertyName(${quote(key)})]` : `[JsonProperty(${quote(key)})]`;
  };
  const ind = o.namespace.trim() ? "" : "";
  const blocks = m.classes.map((c) => {
    const used = new Set<string>([c.name]);
    const lines = [`${ind}public ${o.kind === "record" ? "record" : "class"} ${c.name}`, `${ind}{`];
    c.fields.forEach((f, i) => {
      let name = safeIdent(pascal(f.key) || "Field", "csharp");
      while (used.has(name)) name += "_";
      used.add(name);
      let t = ty(f.ty);
      const isValue = valueTypes.has(t);
      const optional = f.nullable || f.optional;
      if (optional && (isValue || o.nullable)) t += "?";
      const reqd = o.required && !optional ? "required " : "";
      const a = attr(f.key, name);
      if (i) lines.push("");
      if (a) lines.push(`${ind}    ${a}`);
      const init = !optional && !o.required && o.nullable && !isValue ? (t.startsWith("List<") ? " = new();" : t === "string" ? " = string.Empty;" : " = default!;") : "";
      lines.push(`${ind}    public ${reqd}${t} ${name} { get; ${o.init ? "init" : "set"}; }${init}`);
    });
    lines.push(`${ind}}`);
    return lines.join("\n");
  });
  if (m.root.k !== "ref" && !m.classes.length) blocks.push(`// The JSON root is ${ty(m.root)}, not an object.`);
  const head: string[] = [];
  if (usings.size) head.push(...[...usings].sort((a, b) => (a.startsWith("System") === b.startsWith("System") ? a.localeCompare(b) : a.startsWith("System") ? -1 : 1)).map((u) => `using ${u};`), "");
  if (o.nullable) head.push("#nullable enable", "");
  if (o.namespace.trim()) head.push(`namespace ${o.namespace.trim()};`, "");
  let body = blocks.join("\n\n");
  if (m.root.k === "array" && m.root.of.k === "ref") body += `\n\n// Deserialize the root array as List<${m.root.of.name}>.`;
  return (head.length ? head.join("\n") + "\n" : "") + body + "\n";
}
