import type { Model, Ty } from "../infer";
import { camel, quote, safeIdent } from "../naming";

export type KotlinOptions = {
  pkg: string;
  lib: "kotlinx" | "moshi" | "gson" | "jackson" | "none";
  mutable: boolean; // var instead of val
  defaults: boolean; // nullable/optional = null
  annotateAll: boolean; // name annotation on every property
};

export function renderKotlin(m: Model, o: KotlinOptions): string {
  const imports = new Set<string>();
  const ty = (t: Ty): string => {
    switch (t.k) {
      case "string":
        return "String";
      case "int":
        return t.big ? "Long" : "Int";
      case "float":
        return "Double";
      case "bool":
        return "Boolean";
      case "any":
      case "union":
        if (o.lib === "kotlinx") return imports.add("kotlinx.serialization.json.JsonElement"), "JsonElement";
        return "Any";
      case "ref":
        return t.name;
      case "array":
        return `List<${ty(t.of)}${t.itemNullable ? "?" : ""}>`;
    }
  };
  const nameAnn = (key: string, name: string) => {
    if (!o.annotateAll && key === name.replace(/`/g, "")) return "";
    switch (o.lib) {
      case "kotlinx":
        imports.add("kotlinx.serialization.SerialName");
        return `@SerialName(${quote(key)}) `;
      case "moshi":
        imports.add("com.squareup.moshi.Json");
        return `@Json(name = ${quote(key)}) `;
      case "gson":
        imports.add("com.google.gson.annotations.SerializedName");
        return `@SerializedName(${quote(key)}) `;
      case "jackson":
        imports.add("com.fasterxml.jackson.annotation.JsonProperty");
        return `@JsonProperty(${quote(key)}) `;
      default:
        return "";
    }
  };
  const blocks = m.classes.map((c) => {
    const lines: string[] = [];
    if (o.lib === "kotlinx") imports.add("kotlinx.serialization.Serializable"), lines.push("@Serializable");
    if (o.lib === "moshi") imports.add("com.squareup.moshi.JsonClass"), lines.push("@JsonClass(generateAdapter = true)");
    if (!c.fields.length) {
      lines.push(`class ${c.name}`);
      return lines.join("\n");
    }
    lines.push(`data class ${c.name}(`);
    const used = new Set<string>();
    c.fields.forEach((f, i) => {
      let name = safeIdent(camel(f.key) || "field", "kotlin");
      while (used.has(name)) name += "_";
      used.add(name);
      const opt = f.nullable || f.optional;
      const t = ty(f.ty) + (opt ? "?" : "");
      const def = opt && o.defaults ? " = null" : "";
      lines.push(`    ${nameAnn(f.key, name)}${o.mutable ? "var" : "val"} ${name}: ${t}${def}${i < c.fields.length - 1 ? "," : ""}`);
    });
    lines.push(")");
    return lines.join("\n");
  });
  if (m.root.k !== "ref") {
    const rn = m.root.k === "array" && m.root.of.k === "ref" ? m.root.of.name + "List" : m.rootName;
    blocks.push(`typealias ${rn} = ${ty(m.root)}`);
  }
  const head: string[] = [];
  if (o.pkg.trim()) head.push(`package ${o.pkg.trim()}`, "");
  if (imports.size) head.push(...[...imports].sort().map((i) => `import ${i}`), "");
  return (head.length ? head.join("\n") + "\n" : "") + blocks.join("\n\n") + "\n";
}
