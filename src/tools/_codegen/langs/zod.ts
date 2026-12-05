import { dependencyOrder, type Model, type Ty } from "../infer";
import { quote } from "../naming";

export type ZodOptions = {
  version: "3" | "4";
  suffix: string; // "Schema"
  types: boolean; // export z.infer types
  formats: boolean; // .datetime(), .email() ...
  strict: boolean; // .strict() objects
  nullish: boolean; // optional + nullable -> .nullish()
};

const ident = (k: string) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : quote(k));

export function renderZod(m: Model, o: ZodOptions): string {
  const v4 = o.version === "4";
  const name = (n: string) => n + o.suffix;
  const str = (fmt?: string) => {
    if (!o.formats || !fmt) return "z.string()";
    if (v4) {
      const f: Record<string, string> = { "date-time": "z.iso.datetime()", date: "z.iso.date()", time: "z.iso.time()", uuid: "z.uuid()", email: "z.email()", uri: "z.url()" };
      return f[fmt] ?? "z.string()";
    }
    const f: Record<string, string> = { "date-time": "z.string().datetime({ offset: true })", date: "z.string().date()", time: "z.string().time()", uuid: "z.string().uuid()", email: "z.string().email()", uri: "z.string().url()" };
    return f[fmt] ?? "z.string()";
  };
  const ty = (t: Ty): string => {
    switch (t.k) {
      case "string":
        return str(t.fmt);
      case "int":
        return v4 ? "z.int()" : "z.number().int()";
      case "float":
        return "z.number()";
      case "bool":
        return "z.boolean()";
      case "any":
        return "z.unknown()";
      case "ref":
        return name(t.name);
      case "array":
        return `z.array(${ty(t.of)}${t.itemNullable ? ".nullable()" : ""})`;
      case "union":
        return `z.union([${t.of.map(ty).join(", ")}])`;
    }
  };
  const mods = (opt: boolean, nul: boolean) => (opt && nul && o.nullish ? ".nullish()" : (nul ? ".nullable()" : "") + (opt ? ".optional()" : ""));
  const out: string[] = ['import { z } from "zod";', ""];
  for (const c of dependencyOrder(m.classes)) {
    out.push(`export const ${name(c.name)} = ${o.strict && v4 ? "z.strictObject" : "z.object"}({`);
    for (const f of c.fields) out.push(`  ${ident(f.key)}: ${ty(f.ty)}${mods(f.optional, f.nullable)},`);
    out.push(`})${o.strict ? (v4 ? "" : ".strict()") : ""};`);
    if (o.types) out.push(`export type ${c.name} = z.infer<typeof ${name(c.name)}>;`);
    out.push("");
  }
  if (m.root.k !== "ref") {
    const rn = m.root.k === "array" && m.root.of.k === "ref" ? m.root.of.name + "List" : m.rootName;
    out.push(`export const ${name(rn)} = ${ty(m.root)}${m.rootNullable ? ".nullable()" : ""};`);
    if (o.types) out.push(`export type ${rn} = z.infer<typeof ${name(rn)}>;`);
  }
  return out.join("\n").trimEnd() + "\n";
}
