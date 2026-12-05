import { dependencyOrder, type Field, type Model, type Ty } from "../infer";
import { quote, safeIdent, snake } from "../naming";

export type PyVersion = "3.8" | "3.10" | "3.11";

export type PythonOptions = {
  style: "dataclass" | "typeddict";
  version: PyVersion;
  dates: boolean;
  fromDict: boolean; // dataclass: from_dict / to_dict helpers
  frozen: boolean; // dataclass(frozen=True), slots
  slots: boolean;
};

export type PydanticOptions = {
  version: PyVersion;
  dates: boolean;
  emailStr: boolean;
  frozen: boolean;
  forbidExtra: boolean;
  optionalDefault: boolean; // optional fields default to None
};

/** Python type expressions for a version, tracking the imports they need. */
class PyTypes {
  typing = new Set<string>();
  other = new Map<string, Set<string>>();
  constructor(private version: PyVersion, private dates: boolean, private extra: (t: Ty) => string | null = () => null) {}
  imp(mod: string, name: string) {
    if (mod === "typing") this.typing.add(name);
    else {
      if (!this.other.has(mod)) this.other.set(mod, new Set());
      this.other.get(mod)!.add(name);
    }
  }
  list(x: string) {
    if (this.version === "3.8") return this.imp("typing", "List"), `List[${x}]`;
    return `list[${x}]`;
  }
  optional(x: string) {
    if (this.version === "3.8") return this.imp("typing", "Optional"), `Optional[${x}]`;
    return `${x} | None`;
  }
  union(xs: string[]) {
    if (this.version === "3.8") return this.imp("typing", "Union"), `Union[${xs.join(", ")}]`;
    return xs.join(" | ");
  }
  ty(t: Ty, quoteRefs = false): string {
    const e = this.extra(t);
    if (e) return e;
    switch (t.k) {
      case "string":
        if (this.dates && t.fmt === "date-time") return this.imp("datetime", "datetime"), "datetime";
        if (this.dates && t.fmt === "date") return this.imp("datetime", "date"), "date";
        if (this.dates && t.fmt === "uuid") return this.imp("uuid", "UUID"), "UUID";
        return "str";
      case "int":
        return "int";
      case "float":
        return "float";
      case "bool":
        return "bool";
      case "any":
        return this.imp("typing", "Any"), "Any";
      case "ref":
        return quoteRefs ? `"${t.name}"` : t.name;
      case "array":
        return this.list(t.itemNullable ? this.optional(this.ty(t.of, quoteRefs)) : this.ty(t.of, quoteRefs));
      case "union":
        return this.union(t.of.map((x) => this.ty(x, quoteRefs)));
    }
  }
  header(future = false) {
    const out: string[] = [];
    if (future) out.push("from __future__ import annotations", "");
    const std = [...this.other.entries()].filter(([m]) => ["dataclasses", "datetime", "uuid", "enum"].includes(m));
    const third = [...this.other.entries()].filter(([m]) => !["dataclasses", "datetime", "uuid", "enum"].includes(m) && m !== "typing_extensions");
    for (const [m, names] of std.sort()) out.push(`from ${m} import ${[...names].sort().join(", ")}`);
    if (this.typing.size) out.push(`from typing import ${[...this.typing].sort().join(", ")}`);
    const te = this.other.get("typing_extensions");
    if (te) out.push(`from typing_extensions import ${[...te].sort().join(", ")}`);
    if (third.length) {
      out.push("");
      for (const [m, names] of third.sort()) out.push(`from ${m} import ${[...names].sort().join(", ")}`);
    }
    return out.join("\n");
  }
}

const pyName = (key: string) => safeIdent(snake(key) || "field", "python");

export function renderPython(m: Model, o: PythonOptions): string {
  const T = new PyTypes(o.version, o.dates);
  const body: string[] = [];
  const classes = dependencyOrder(m.classes);
  if (o.style === "typeddict") {
    const nr = o.version === "3.11" ? "typing" : "typing_extensions";
    for (const c of classes) {
      T.imp("typing", "TypedDict");
      const allValid = c.fields.every((f) => /^[A-Za-z_]\w*$/.test(f.key) && f.key !== safeIdent(f.key, "python") + "x");
      const items = c.fields.map((f) => {
        let t = T.ty(f.ty, !allValid);
        if (f.nullable) t = T.optional(t);
        if (f.optional) {
          T.imp(nr, "NotRequired");
          t = `NotRequired[${t}]`;
        }
        return { key: f.key, t };
      });
      const keywordKey = c.fields.some((f) => /^[A-Za-z_]\w*$/.test(f.key) && safeIdent(f.key, "python") !== f.key);
      if (allValid && !keywordKey) {
        body.push(`class ${c.name}(TypedDict):`);
        if (!items.length) body.push("    pass");
        items.forEach((i) => body.push(`    ${i.key}: ${i.t}`));
      } else {
        // Keys that are not identifiers (or are keywords) need the functional form.
        body.push(`${c.name} = TypedDict("${c.name}", {`);
        items.forEach((i) => body.push(`    ${quote(i.key)}: ${i.t},`));
        body.push("})");
      }
      body.push("", "");
    }
  } else {
    T.imp("dataclasses", "dataclass");
    for (const c of classes) {
      const args = [o.frozen && "frozen=True", o.slots && o.version !== "3.8" && "slots=True"].filter(Boolean).join(", ");
      body.push(`@dataclass${args ? `(${args})` : ""}`);
      body.push(`class ${c.name}:`);
      // Required fields first: Python forbids a field without a default after one with a default.
      const sorted = [...c.fields].sort((a, b) => Number(a.optional) - Number(b.optional));
      if (!sorted.length) body.push("    pass");
      for (const f of sorted) {
        let t = T.ty(f.ty);
        if (f.nullable || f.optional) t = T.optional(t);
        body.push(`    ${pyName(f.key)}: ${t}${f.optional ? " = None" : ""}`);
      }
      if (o.fromDict) {
        T.imp("typing", "Any");
        body.push("");
        body.push("    @classmethod");
        body.push(`    def from_dict(cls, data: ${o.version === "3.8" ? (T.imp("typing", "Dict"), "Dict[str, Any]") : "dict[str, Any]"}) -> "${c.name}":`);
        body.push("        return cls(");
        for (const f of sorted) body.push(`            ${pyName(f.key)}=${fromExpr(f, `data.get(${quote(f.key)})`, o.dates)},`);
        body.push("        )");
        body.push("");
        body.push(`    def to_dict(self) -> ${o.version === "3.8" ? "Dict[str, Any]" : "dict[str, Any]"}:`);
        body.push("        return {");
        for (const f of c.fields) body.push(`            ${quote(f.key)}: ${toExpr(f.ty, `self.${pyName(f.key)}`, o.dates)},`);
        body.push("        }");
      }
      body.push("", "");
    }
  }
  if (m.root.k !== "ref") {
    const rn = m.root.k === "array" && m.root.of.k === "ref" ? m.root.of.name + "List" : m.rootName;
    body.push(`${rn} = ${T.ty(m.root)}`);
  }
  const head = T.header(o.style === "dataclass");
  return (head ? head + "\n\n\n" : "") + body.join("\n").trimEnd() + "\n";
}

/** Expression that converts a raw JSON value into the field's Python type (dataclass from_dict). */
function fromExpr(f: Field, src: string, dates: boolean): string {
  const conv = (t: Ty, v: string): string | null => {
    if (t.k === "ref") return `${t.name}.from_dict(${v})`;
    if (t.k === "array") {
      const inner = conv(t.of, "x");
      return inner ? `[${inner} for x in ${v}]` : null;
    }
    if (dates && t.k === "string" && t.fmt === "date-time") return `datetime.fromisoformat(${v}.replace("Z", "+00:00"))`;
    if (dates && t.k === "string" && t.fmt === "date") return `date.fromisoformat(${v})`;
    if (dates && t.k === "string" && t.fmt === "uuid") return `UUID(${v})`;
    return null;
  };
  const inner = conv(f.ty, "v");
  if (!inner) return src;
  if (f.optional || f.nullable) return `(lambda v: None if v is None else ${inner})(${src})`;
  return inner.replace(/\bv\b/g, src.replace(/data\.get\((.*)\)/, "data[$1]"));
}

function toExpr(t: Ty, v: string, dates: boolean): string {
  const conv = (t: Ty, x: string): string | null => {
    if (t.k === "ref") return `${x}.to_dict()`;
    if (t.k === "array") {
      const inner = conv(t.of, "x");
      return inner ? `[${inner} for x in ${x}]` : null;
    }
    if (dates && t.k === "string" && (t.fmt === "date-time" || t.fmt === "date")) return `${x}.isoformat()`;
    if (dates && t.k === "string" && t.fmt === "uuid") return `str(${x})`;
    return null;
  };
  const inner = conv(t, v);
  return inner ? `None if ${v} is None else ${inner}` : v;
}

export function renderPydantic(m: Model, o: PydanticOptions): string {
  const T: PyTypes = new PyTypes(o.version, o.dates, (t): string | null => {
    if (t.k === "string" && o.emailStr && t.fmt === "email") return T.imp("pydantic", "EmailStr"), "EmailStr";
    if (t.k === "string" && o.dates && t.fmt === "uri") return T.imp("pydantic", "HttpUrl"), "HttpUrl";
    return null;
  });
  T.imp("pydantic", "BaseModel");
  const body: string[] = [];
  for (const c of dependencyOrder(m.classes)) {
    body.push(`class ${c.name}(BaseModel):`);
    const cfg: string[] = [];
    const fields = c.fields.map((f) => {
      const name = pyName(f.key);
      let t = T.ty(f.ty);
      if (f.nullable || (f.optional && o.optionalDefault)) t = T.optional(t);
      const hasDefault = f.optional && o.optionalDefault;
      let rhs = hasDefault ? " = None" : "";
      if (name !== f.key) {
        T.imp("pydantic", "Field");
        rhs = ` = Field(${hasDefault ? "None, " : ""}alias=${quote(f.key)})`;
      }
      return { name, line: `    ${name}: ${t}${rhs}`, alias: name !== f.key };
    });
    if (fields.some((f) => f.alias)) cfg.push("populate_by_name=True");
    if (o.frozen) cfg.push("frozen=True");
    if (o.forbidExtra) cfg.push('extra="forbid"');
    if (cfg.length) {
      T.imp("pydantic", "ConfigDict");
      body.push(`    model_config = ConfigDict(${cfg.join(", ")})`, "");
    }
    if (!fields.length) body.push("    pass");
    fields.forEach((f) => body.push(f.line));
    body.push("", "");
  }
  if (m.root.k !== "ref") {
    T.imp("pydantic", "RootModel");
    const rn = m.root.k === "array" && m.root.of.k === "ref" ? m.root.of.name + "List" : m.rootName;
    body.push(`class ${rn}(RootModel[${T.ty(m.root)}]):`, "    pass");
  }
  return T.header() + "\n\n\n" + body.join("\n").trimEnd() + "\n";
}
