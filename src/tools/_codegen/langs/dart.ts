import type { Model, Ty } from "../infer";
import { camel, quote, safeIdent } from "../naming";

export type DartOptions = {
  style: "manual" | "json_serializable";
  copyWith: boolean;
  dates: boolean; // DateTime for ISO timestamps
  requiredNamed: boolean; // named required constructor params
  fileName: string; // for json_serializable part directive
  toStringEq: boolean; // toString override
};

const q = (s: string) => quote(s, "'").replace(/\$/g, "\\$");

export function renderDart(m: Model, o: DartOptions): string {
  const ty = (t: Ty): string => {
    switch (t.k) {
      case "string":
        return o.dates && t.fmt === "date-time" ? "DateTime" : "String";
      case "int":
        return "int";
      case "float":
        return "double";
      case "bool":
        return "bool";
      case "any":
      case "union":
        return "dynamic";
      case "ref":
        return t.name;
      case "array":
        return `List<${ty(t.of)}${t.itemNullable && t.of.k !== "any" && t.of.k !== "union" ? "?" : ""}>`;
    }
  };
  // Expression turning raw JSON `v` into type t.
  const from = (t: Ty, v: string, nullable: boolean): string => {
    const n = nullable ? "?" : "";
    switch (t.k) {
      case "string":
        if (o.dates && t.fmt === "date-time") return nullable ? `${v} == null ? null : DateTime.parse(${v} as String)` : `DateTime.parse(${v} as String)`;
        return `${v} as String${n}`;
      case "int":
        return `(${v} as num${n})${n}.toInt()`;
      case "float":
        return `(${v} as num${n})${n}.toDouble()`;
      case "bool":
        return `${v} as bool${n}`;
      case "any":
      case "union":
        return v;
      case "ref":
        return nullable ? `${v} == null ? null : ${t.name}.fromJson(${v} as Map<String, dynamic>)` : `${t.name}.fromJson(${v} as Map<String, dynamic>)`;
      case "array": {
        const item = from(t.of, "e", t.itemNullable);
        const mapped = item === "e" ? `(${v} as List<dynamic>${n})${n}.toList()` : `(${v} as List<dynamic>${n})${n}.map((e) => ${item}).toList()`;
        return mapped;
      }
    }
  };
  const to = (t: Ty, v: string, nullable: boolean): string => {
    const n = nullable ? "?" : "";
    switch (t.k) {
      case "string":
        return o.dates && t.fmt === "date-time" ? `${v}${n}.toIso8601String()` : v;
      case "ref":
        return `${v}${n}.toJson()`;
      case "array": {
        const inner = to(t.of, "e", t.itemNullable);
        return inner === "e" ? v : `${v}${n}.map((e) => ${inner}).toList()`;
      }
      default:
        return v;
    }
  };
  const blocks = m.classes.map((c) => {
    const used = new Set<string>();
    const props = c.fields.map((f) => {
      let name = safeIdent(camel(f.key) || "field", "dart");
      while (used.has(name)) name += "_";
      used.add(name);
      const nullable = f.nullable || f.optional || f.ty.k === "any" || f.ty.k === "union";
      const t = ty(f.ty);
      return { f, name, t, nullable, decl: t === "dynamic" ? t : t + (nullable ? "?" : "") };
    });
    const L: string[] = [];
    if (o.style === "json_serializable") L.push("@JsonSerializable()");
    L.push(`class ${c.name} {`);
    for (const p of props) {
      if (o.style === "json_serializable" && p.name !== p.f.key) L.push(`  @JsonKey(name: ${q(p.f.key)})`);
      L.push(`  final ${p.decl} ${p.name};`);
    }
    L.push("");
    if (!props.length) L.push(`  const ${c.name}();`);
    else {
      L.push(`  const ${c.name}({`);
      for (const p of props) L.push(`    ${!p.nullable || o.requiredNamed ? "required " : ""}this.${p.name},`);
      L.push("  });");
    }
    L.push("");
    if (o.style === "json_serializable") {
      L.push(`  factory ${c.name}.fromJson(Map<String, dynamic> json) => _$${c.name}FromJson(json);`);
      L.push("");
      L.push(`  Map<String, dynamic> toJson() => _$${c.name}ToJson(this);`);
    } else {
      L.push(`  factory ${c.name}.fromJson(Map<String, dynamic> json) {`);
      L.push(`    return ${c.name}(`);
      for (const p of props) L.push(`      ${p.name}: ${from(p.f.ty, `json[${q(p.f.key)}]`, p.nullable)},`);
      L.push("    );");
      L.push("  }");
      L.push("");
      L.push("  Map<String, dynamic> toJson() {");
      L.push("    return {");
      for (const p of props) L.push(`      ${q(p.f.key)}: ${to(p.f.ty, p.name, p.nullable)},`);
      L.push("    };");
      L.push("  }");
    }
    if (o.copyWith && props.length) {
      L.push("");
      L.push(`  ${c.name} copyWith({`);
      for (const p of props) L.push(`    ${p.t === "dynamic" ? "dynamic" : p.t + "?"} ${p.name},`);
      L.push("  }) {");
      L.push(`    return ${c.name}(`);
      for (const p of props) L.push(`      ${p.name}: ${p.name} ?? this.${p.name},`);
      L.push("    );");
      L.push("  }");
    }
    if (o.toStringEq) {
      L.push("");
      L.push("  @override");
      L.push(`  String toString() => '${c.name}(${props.map((p) => `${p.name}: $${p.name}`).join(", ")})';`);
    }
    L.push("}");
    return L.join("\n");
  });
  if (m.root.k !== "ref") {
    const rn = m.root.k === "array" && m.root.of.k === "ref" ? m.root.of.name + "List" : m.rootName;
    blocks.push(`typedef ${rn} = ${ty(m.root)};`);
  }
  const head: string[] = [];
  if (o.style === "json_serializable") {
    const file = (o.fileName.trim() || "model").replace(/\.dart$/, "");
    head.push("import 'package:json_annotation/json_annotation.dart';", "", `part '${file}.g.dart';`, "");
  }
  return (head.length ? head.join("\n") + "\n" : "") + blocks.join("\n\n") + "\n";
}
