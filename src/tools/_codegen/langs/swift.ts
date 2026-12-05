import { uses, type Model, type Ty } from "../infer";
import { camel, quote, safeIdent } from "../naming";

export type SwiftOptions = {
  protocol: "Codable" | "Decodable" | "Encodable";
  mutable: boolean; // var vs let
  codingKeys: "auto" | "always"; // CodingKeys only when needed, or always
  types: boolean; // Date / UUID / URL for detected formats
  hashable: boolean;
  pub: boolean;
};

const JSON_VALUE = `enum JSONValue: Codable, Hashable {
    case string(String)
    case number(Double)
    case bool(Bool)
    case object([String: JSONValue])
    case array([JSONValue])
    case null

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let v = try? c.decode(Bool.self) { self = .bool(v) }
        else if let v = try? c.decode(Double.self) { self = .number(v) }
        else if let v = try? c.decode(String.self) { self = .string(v) }
        else if let v = try? c.decode([JSONValue].self) { self = .array(v) }
        else { self = .object(try c.decode([String: JSONValue].self)) }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .string(let v): try c.encode(v)
        case .number(let v): try c.encode(v)
        case .bool(let v): try c.encode(v)
        case .object(let v): try c.encode(v)
        case .array(let v): try c.encode(v)
        case .null: try c.encodeNil()
        }
    }
}`;

export function renderSwift(m: Model, o: SwiftOptions): string {
  const pub = o.pub ? "public " : "";
  let needDate = false;
  const ty = (t: Ty): string => {
    switch (t.k) {
      case "string":
        if (o.types && t.fmt === "date-time") return (needDate = true), "Date";
        if (o.types && t.fmt === "uuid") return "UUID";
        if (o.types && t.fmt === "uri") return "URL";
        return "String";
      case "int":
        return "Int";
      case "float":
        return "Double";
      case "bool":
        return "Bool";
      case "any":
      case "union":
        return "JSONValue";
      case "ref":
        return t.name;
      case "array":
        return `[${ty(t.of)}${t.itemNullable ? "?" : ""}]`;
    }
  };
  const protos = [o.protocol, o.hashable && "Hashable"].filter(Boolean).join(", ");
  const blocks = m.classes.map((c) => {
    const used = new Set<string>();
    const props = c.fields.map((f) => {
      let name = safeIdent(camel(f.key) || "field", "swift");
      while (used.has(name)) name += "_";
      used.add(name);
      return { key: f.key, name, t: ty(f.ty) + (f.optional || f.nullable ? "?" : "") };
    });
    const lines = [`${pub}struct ${c.name}: ${protos} {`];
    props.forEach((p) => lines.push(`    ${pub}${o.mutable ? "var" : "let"} ${p.name}: ${p.t}`));
    const needKeys = o.codingKeys === "always" || props.some((p) => p.name.replace(/`/g, "") !== p.key);
    if (needKeys && props.length) {
      lines.push("", "    enum CodingKeys: String, CodingKey {");
      props.forEach((p) => lines.push(`        case ${p.name}${p.name.replace(/`/g, "") !== p.key ? ` = ${quote(p.key)}` : ""}`));
      lines.push("    }");
    }
    lines.push("}");
    return lines.join("\n");
  });
  if (m.root.k !== "ref") {
    const rn = m.root.k === "array" && m.root.of.k === "ref" ? m.root.of.name + "List" : m.rootName;
    blocks.push(`${pub}typealias ${rn} = ${ty(m.root)}`);
  }
  if (uses(m, (t) => t.k === "any" || t.k === "union")) blocks.push(JSON_VALUE.replace(/^enum/, `${pub}enum`).replace(/\n    (init|func) /g, `\n    ${pub}$1 `));
  const head = ["import Foundation", ""];
  if (needDate) head.push("// Decode dates with: decoder.dateDecodingStrategy = .iso8601", "");
  return (head.length ? head.join("\n") + "\n" : "") + blocks.join("\n\n") + "\n";
}
