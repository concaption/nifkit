import type { Model, Ty } from "../infer";
import { camel, quote } from "../naming";

export type PhpOptions = {
  namespace: string;
  readonly: boolean;
  final: boolean;
  fromArray: boolean;
  jsonSerializable: boolean;
  strictTypes: boolean;
  dates: boolean;
  propCase: "camel" | "keep";
};

const sq = (s: string) => quote(s, "'");

export function renderPhp(m: Model, o: PhpOptions): string {
  let needDate = false;
  const ty = (t: Ty): string => {
    switch (t.k) {
      case "string":
        if (o.dates && t.fmt === "date-time") return (needDate = true), "\\DateTimeImmutable";
        return "string";
      case "int":
        return "int";
      case "float":
        return "float";
      case "bool":
        return "bool";
      case "any":
        return "mixed";
      case "union":
        return t.of.some((x) => x.k === "array" || x.k === "any") ? "mixed" : [...new Set(t.of.map(ty))].join("|");
      case "ref":
        return t.name;
      case "array":
        return "array";
    }
  };
  const docTy = (t: Ty): string => (t.k === "array" ? `list<${docTy(t.of)}${t.itemNullable ? "|null" : ""}>` : ty(t));
  const fromExpr = (t: Ty, v: string, nullable: boolean): string => {
    const wrap = (e: string) => (nullable ? `isset(${v}) ? ${e} : null` : e);
    switch (t.k) {
      case "ref":
        return wrap(`${t.name}::fromArray(${v})`);
      case "string":
        if (o.dates && t.fmt === "date-time") return wrap(`new \\DateTimeImmutable(${v})`);
        return nullable ? `${v} ?? null` : `(string) ${v}`;
      case "int":
        return nullable ? `isset(${v}) ? (int) ${v} : null` : `(int) ${v}`;
      case "float":
        return nullable ? `isset(${v}) ? (float) ${v} : null` : `(float) ${v}`;
      case "bool":
        return nullable ? `isset(${v}) ? (bool) ${v} : null` : `(bool) ${v}`;
      case "array": {
        const inner = t.of.k === "ref" || (o.dates && t.of.k === "string" && t.of.fmt === "date-time") ? fromExpr(t.of, "$item", t.itemNullable) : null;
        const e = inner ? `array_map(static fn ($item) => ${inner}, ${v})` : v;
        return nullable ? `isset(${v}) ? ${e} : null` : e;
      }
      default:
        return nullable ? `${v} ?? null` : v;
    }
  };
  const toExpr = (t: Ty, v: string, nullable: boolean): string => {
    const n = nullable ? "?" : "";
    if (t.k === "ref") return `${v}${n}->toArray()`;
    if (o.dates && t.k === "string" && t.fmt === "date-time") return `${v}${n}->format(\\DateTimeInterface::ATOM)`;
    if (t.k === "array") {
      const inner = t.of.k === "ref" || (o.dates && t.of.k === "string" && t.of.fmt === "date-time") ? toExpr(t.of, "$item", t.itemNullable) : null;
      if (!inner) return v;
      const e = `array_map(static fn ($item) => ${inner}, ${v})`;
      return nullable ? `${v} === null ? null : ${e}` : e;
    }
    return v;
  };
  const blocks = m.classes.map((c) => {
    const used = new Set<string>();
    const props = c.fields.map((f) => {
      let name = o.propCase === "camel" ? camel(f.key) || "field" : f.key.replace(/[^A-Za-z0-9_]/g, "_") || "field";
      if (/^\d/.test(name)) name = "_" + name;
      while (used.has(name)) name += "_";
      used.add(name);
      const nullable = f.nullable || f.optional;
      let t = ty(f.ty);
      if (nullable && t !== "mixed") t = t.includes("|") ? t + "|null" : "?" + t;
      return { f, name, t, nullable };
    });
    const L: string[] = [];
    const impl = o.jsonSerializable ? " implements \\JsonSerializable" : "";
    L.push(`${o.final ? "final " : ""}${o.readonly ? "readonly " : ""}class ${c.name}${impl}`, "{");
    if (props.length) {
      const docs = props.filter((p) => p.f.ty.k === "array");
      if (docs.length) {
        L.push("    /**");
        docs.forEach((p) => L.push(`     * @param ${docTy(p.f.ty)}${p.nullable ? "|null" : ""} $${p.name}`));
        L.push("     */");
      }
      L.push("    public function __construct(");
      // Required parameters first: PHP deprecates optional-before-required.
      const sorted = [...props].sort((a, b) => Number(a.nullable) - Number(b.nullable));
      sorted.forEach((p) => L.push(`        public ${o.readonly ? "" : ""}${p.t} $${p.name}${p.nullable ? " = null" : ""},`));
      L.push("    ) {", "    }");
    }
    if (o.fromArray) {
      L.push("");
      L.push("    public static function fromArray(array $data): self");
      L.push("    {");
      L.push("        return new self(");
      props.forEach((p) => L.push(`            ${p.name}: ${fromExpr(p.f.ty, `$data[${sq(p.f.key)}]`, p.nullable)},`));
      L.push("        );");
      L.push("    }");
      L.push("");
      L.push("    public function toArray(): array");
      L.push("    {");
      L.push("        return [");
      props.forEach((p) => L.push(`            ${sq(p.f.key)} => ${toExpr(p.f.ty, `$this->${p.name}`, p.nullable)},`));
      L.push("        ];");
      L.push("    }");
    }
    if (o.jsonSerializable) {
      L.push("");
      L.push("    public function jsonSerialize(): array");
      L.push("    {");
      L.push(o.fromArray ? "        return $this->toArray();" : "        return get_object_vars($this);");
      L.push("    }");
    }
    L.push("}");
    return L.join("\n");
  });
  void needDate;
  const head = ["<?php", ""];
  if (o.strictTypes) head.push("declare(strict_types=1);", "");
  if (o.namespace.trim()) head.push(`namespace ${o.namespace.trim()};`, "");
  if (!blocks.length) blocks.push(`// The JSON root is ${docTy(m.root)}, not an object.`);
  return (head.length ? head.join("\n") + "\n" : "") + blocks.join("\n\n") + "\n";
}
