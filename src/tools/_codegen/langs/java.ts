import { type Model, type Ty } from "../infer";
import { camel, pascal, quote, safeIdent } from "../naming";

export type JavaOptions = {
  style: "plain" | "lombok" | "record";
  annotations: "jackson" | "gson" | "none";
  pkg: string;
  nested: boolean; // one file, nested static classes
  primitives: boolean; // int/double/boolean for required non-null fields
  dates: boolean; // java.time types for ISO strings
};

export function renderJava(m: Model, o: JavaOptions): string {
  const imports = new Set<string>();
  const box: Record<string, string> = { int: "Integer", long: "Long", double: "Double", boolean: "Boolean" };
  const ty = (t: Ty, prim: boolean): string => {
    switch (t.k) {
      case "string":
        if (o.dates && t.fmt === "date-time") return imports.add("java.time.OffsetDateTime"), "OffsetDateTime";
        if (o.dates && t.fmt === "date") return imports.add("java.time.LocalDate"), "LocalDate";
        if (o.dates && t.fmt === "uuid") return imports.add("java.util.UUID"), "UUID";
        return "String";
      case "int":
        return prim ? (t.big ? "long" : "int") : t.big ? "Long" : "Integer";
      case "float":
        return prim ? "double" : "Double";
      case "bool":
        return prim ? "boolean" : "Boolean";
      case "any":
      case "union":
        return "Object";
      case "ref":
        return t.name;
      case "array":
        imports.add("java.util.List");
        return `List<${ty(t.of, false)}>`;
    }
  };
  if (o.annotations === "jackson") {
    imports.add("com.fasterxml.jackson.annotation.JsonIgnoreProperties");
    if (m.classes.some((c) => c.fields.some((f) => fieldName(f.key) !== f.key))) imports.add("com.fasterxml.jackson.annotation.JsonProperty");
  }
  if (o.annotations === "gson" && m.classes.some((c) => c.fields.some((f) => fieldName(f.key) !== f.key))) imports.add("com.google.gson.annotations.SerializedName");
  if (o.style === "lombok") ["lombok.AllArgsConstructor", "lombok.Builder", "lombok.Data", "lombok.NoArgsConstructor"].forEach((x) => imports.add(x));

  function fieldName(key: string) {
    return safeIdent(camel(key) || "field", "java");
  }
  const ann = (key: string, name: string) => {
    if (name === key) return "";
    if (o.annotations === "jackson") return `@JsonProperty(${quote(key)}) `;
    if (o.annotations === "gson") return `@SerializedName(${quote(key)}) `;
    return "";
  };

  const blocks: string[] = [];
  m.classes.forEach((c, idx) => {
    const isRoot = idx === 0;
    const mod = o.nested && !isRoot ? "public static " : "public ";
    const head: string[] = [];
    if (o.annotations === "jackson") head.push("@JsonIgnoreProperties(ignoreUnknown = true)");
    const fields = c.fields.map((f) => {
      const name = fieldName(f.key);
      return { name, type: ty(f.ty, o.primitives && !f.optional && !f.nullable), ann: ann(f.key, name) };
    });
    const lines: string[] = [];
    if (o.style === "record") {
      head.forEach((h) => lines.push(h));
      lines.push(`${mod}record ${c.name}(`);
      fields.forEach((f, i) => lines.push(`    ${f.ann}${f.type} ${f.name}${i < fields.length - 1 ? "," : ""}`));
      lines.push(") {}");
    } else {
      if (o.style === "lombok") head.push("@Data", "@Builder", "@NoArgsConstructor", "@AllArgsConstructor");
      head.forEach((h) => lines.push(h));
      lines.push(`${mod}class ${c.name} {`);
      fields.forEach((f) => lines.push(`    ${f.ann}private ${f.type} ${f.name};`));
      if (o.style === "plain" && fields.length) {
        lines.push("");
        lines.push(`    public ${c.name}() {}`);
        for (const f of fields) {
          const P = pascal(f.name.replace(/_$/, "")) || "Field";
          const getter = f.type === "boolean" ? (/^is[A-Z]/.test(f.name) ? f.name : "is" + P) : "get" + P;
          lines.push("");
          lines.push(`    public ${f.type} ${getter}() { return ${f.name}; }`);
          const S = f.type === "boolean" && /^is[A-Z]/.test(f.name) ? f.name.slice(2) : P;
          lines.push(`    public void set${S}(${f.type} ${f.name}) { this.${f.name} = ${f.name}; }`);
        }
      }
      lines.push("}");
    }
    blocks.push(lines.join("\n"));
  });

  const header: string[] = [];
  if (o.pkg.trim()) header.push(`package ${o.pkg.trim()};`, "");
  if (imports.size) header.push(...[...imports].sort().map((i) => `import ${i};`), "");
  if (!m.classes.length) return (header.length ? header.join("\n") + "\n" : "") + `// The JSON root is not an object: ${ty(m.root, false)}\n`;
  if (o.nested && blocks.length > 1) {
    const [root, ...rest] = blocks;
    const close = root.lastIndexOf("}");
    const inner = rest.map((b) => b.replace(/^(?=.)/gm, "    ")).join("\n\n");
    // A record body is "{}" on its closing line: open it so nested types fit.
    const rootBody = root.endsWith(") {}") ? root.slice(0, -1) + "\n" + inner + "\n}" : root.slice(0, close) + "\n" + inner + "\n}";
    return (header.length ? header.join("\n") + "\n" : "") + rootBody + "\n";
  }
  if (blocks.length === 1) return (header.length ? header.join("\n") + "\n" : "") + blocks[0] + "\n";
  // Separate files: each class with its own package and imports, marked by its file name.
  return blocks.map((b, i) => `// ${m.classes[i].name}.java\n` + (header.length ? header.join("\n") + "\n" : "") + b).join("\n\n") + "\n";
}
