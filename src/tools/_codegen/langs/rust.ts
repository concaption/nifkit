import { uses, type Model, type Ty } from "../infer";
import { camel, quote, safeIdent, snake } from "../naming";

export type RustOptions = {
  pub: boolean;
  derives: string[]; // extra derives besides Serialize/Deserialize: Debug, Clone, PartialEq, Default
  skipNone: boolean; // skip_serializing_if = "Option::is_none"
  renameAll: boolean; // use rename_all = "camelCase" when every key is camelCase
  chrono: boolean;
  i32: boolean;
};

export function renderRust(m: Model, o: RustOptions): string {
  let needChrono = false;
  const ty = (t: Ty): string => {
    switch (t.k) {
      case "string":
        if (o.chrono && t.fmt === "date-time") return (needChrono = true), "DateTime<Utc>";
        return "String";
      case "int":
        return o.i32 && !t.big ? "i32" : "i64";
      case "float":
        return "f64";
      case "bool":
        return "bool";
      case "any":
      case "union":
        return "serde_json::Value";
      case "ref":
        return t.name;
      case "array":
        return `Vec<${t.itemNullable ? `Option<${ty(t.of)}>` : ty(t.of)}>`;
    }
  };
  const p = o.pub ? "pub " : "";
  const derive = `#[derive(${[...o.derives, "Serialize", "Deserialize"].join(", ")})]`;
  const blocks = m.classes.map((c) => {
    // rename_all works when converting every snake_case name back to camelCase gives the key.
    const camelAll = o.renameAll && c.fields.length > 0 && c.fields.every((f) => camel(snake(f.key)) === f.key) && c.fields.some((f) => snake(f.key) !== f.key);
    const lines = [derive];
    if (camelAll) lines.push('#[serde(rename_all = "camelCase")]');
    lines.push(`${p}struct ${c.name} {`);
    const used = new Set<string>();
    for (const f of c.fields) {
      let name = safeIdent(snake(f.key) || "field", "rust");
      while (used.has(name)) name += "_";
      used.add(name);
      const attrs: string[] = [];
      const bare = name.replace(/^r#/, "");
      if (!camelAll && bare !== f.key) attrs.push(`rename = ${quote(f.key)}`);
      if (camelAll && camel(bare) !== f.key) attrs.push(`rename = ${quote(f.key)}`);
      let t = ty(f.ty);
      if (f.optional || f.nullable) {
        t = `Option<${t}>`;
        if (f.optional) attrs.push("default");
        if (o.skipNone) attrs.push('skip_serializing_if = "Option::is_none"');
      }
      if (attrs.length) lines.push(`    #[serde(${attrs.join(", ")})]`);
      lines.push(`    ${p}${name}: ${t},`);
    }
    lines.push("}");
    return lines.join("\n");
  });
  if (m.root.k !== "ref") {
    const rn = m.root.k === "array" && m.root.of.k === "ref" ? m.root.of.name + "List" : m.rootName;
    blocks.push(`${p}type ${rn} = ${ty(m.root)};`);
  }
  const head = ["use serde::{Deserialize, Serialize};"];
  if (needChrono) head.push("use chrono::{DateTime, Utc};");
  head.push("");
  const deps = ['// Cargo.toml: serde = { version = "1", features = ["derive"] }' + (uses(m, (t) => t.k === "any" || t.k === "union") ? ', serde_json = "1"' : "") + (needChrono ? ', chrono = { version = "0.4", features = ["serde"] }' : "")];
  return [...deps, "", ...head].join("\n") + "\n" + blocks.join("\n\n") + "\n";
}
