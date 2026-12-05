// GraphQL SDL -> TypeScript. The schema is parsed with graphql-js (loaded on demand by the tool);
// this module only walks the AST, so it imports types only.
import type { DocumentNode, FieldDefinitionNode, InputValueDefinitionNode, TypeNode, StringValueNode } from "graphql";

export type GqlOptions = {
  enums: "union" | "enum" | "const";
  maybe: "null" | "Maybe";
  optionalNullable: boolean; // nullable fields become `field?:`
  typename: boolean;
  args: boolean; // QueryUserArgs types
  readonly: boolean;
  scalars: string; // "DateTime=string\nJSON=unknown"
  exported: boolean;
};

const BUILTIN: Record<string, string> = { ID: "string", String: "string", Int: "number", Float: "number", Boolean: "boolean" };

const doc = (d: StringValueNode | undefined, pad: string) => {
  if (!d?.value) return [];
  const lines = d.value.split("\n");
  return lines.length === 1 ? [`${pad}/** ${lines[0].replace(/\*\//g, "* /")} */`] : [`${pad}/**`, ...lines.map((l) => `${pad} * ${l.replace(/\*\//g, "* /")}`), `${pad} */`];
};

export function gqlToTs(ast: DocumentNode, o: GqlOptions): string {
  const ex = o.exported ? "export " : "";
  const ro = o.readonly ? "readonly " : "";
  const scalars: Record<string, string> = {};
  for (const line of o.scalars.split(/[\n,]/)) {
    const m = /^\s*(\w+)\s*[=:]\s*(.+?)\s*$/.exec(line);
    if (m) scalars[m[1]] = m[2];
  }
  const defs = ast.definitions;
  const customScalars = defs.filter((d) => d.kind === "ScalarTypeDefinition").map((d) => (d as { name: { value: string } }).name.value);
  const out: string[] = [];
  if (o.maybe === "Maybe") out.push(`${ex}type Maybe<T> = T | null;`, "");
  if (customScalars.length) {
    out.push(`${ex}type Scalars = {`);
    for (const [k, v] of Object.entries(BUILTIN)) out.push(`  ${k}: ${v};`);
    for (const s of customScalars) out.push(`  ${s}: ${scalars[s] ?? "unknown"};`);
    out.push("};", "");
  }
  const named = (n: string) => BUILTIN[n] ?? (customScalars.includes(n) ? `Scalars["${n}"]` : scalars[n] ?? n);
  const ty = (t: TypeNode, nullable = true): string => {
    if (t.kind === "NonNullType") return ty(t.type, false);
    const inner = t.kind === "ListType" ? `${o.readonly ? "ReadonlyArray<" : "Array<"}${ty(t.type)}>` : named(t.name.value);
    return nullable ? (o.maybe === "Maybe" ? `Maybe<${inner}>` : `${inner} | null`) : inner;
  };
  const field = (f: FieldDefinitionNode | InputValueDefinitionNode, input: boolean) => {
    const nullable = f.type.kind !== "NonNullType";
    const hasDefault = input && "defaultValue" in f && !!f.defaultValue;
    const opt = (nullable && o.optionalNullable) || hasDefault ? "?" : "";
    const lines = doc(f.description, "  ");
    const dep = f.directives?.find((d) => d.name.value === "deprecated");
    if (dep) {
      const reason = dep.arguments?.find((a) => a.name.value === "reason")?.value;
      lines.push(`  /** @deprecated${reason && reason.kind === "StringValue" ? " " + reason.value : ""} */`);
    }
    lines.push(`  ${ro}${f.name.value}${opt}: ${ty(f.type)};`);
    return lines;
  };
  const argTypes: string[] = [];
  // Extensions (extend type Query { ... }) merge into the base definition.
  const merged = new Map<string, { kind: string; node: (typeof defs)[number]; fields: FieldDefinitionNode[] | InputValueDefinitionNode[]; interfaces: string[] }>();
  for (const d of defs) {
    if (!("name" in d) || !d.name) continue;
    const kind = d.kind.replace("Extension", "Definition");
    const key = d.name.value;
    const fields = ("fields" in d && d.fields ? [...d.fields] : []) as FieldDefinitionNode[];
    const interfaces = "interfaces" in d && d.interfaces ? d.interfaces.map((i) => i.name.value) : [];
    const prev = merged.get(key);
    if (prev && (kind === "ObjectTypeDefinition" || kind === "InputObjectTypeDefinition" || kind === "InterfaceTypeDefinition")) {
      (prev.fields as FieldDefinitionNode[]).push(...fields);
      prev.interfaces.push(...interfaces);
    } else if (!prev) merged.set(key, { kind, node: d, fields, interfaces });
  }
  for (const [name, { kind, node, fields, interfaces }] of merged) {
    const desc = "description" in node ? (node.description as StringValueNode | undefined) : undefined;
    if (kind === "ScalarTypeDefinition") continue;
    if (kind === "EnumTypeDefinition") {
      const values = "values" in node && node.values ? node.values.map((v) => v.name.value) : [];
      out.push(...doc(desc, ""));
      if (o.enums === "enum") out.push(`${ex}enum ${name} {`, ...values.map((v) => `  ${v} = "${v}",`), "}");
      else if (o.enums === "const") out.push(`${ex}const ${name} = {`, ...values.map((v) => `  ${v}: "${v}",`), "} as const;", `${ex}type ${name} = (typeof ${name})[keyof typeof ${name}];`);
      else out.push(`${ex}type ${name} = ${values.map((v) => `"${v}"`).join(" | ") || "never"};`);
      out.push("");
      continue;
    }
    if (kind === "UnionTypeDefinition") {
      const types = "types" in node && node.types ? node.types.map((t) => t.name.value) : [];
      out.push(...doc(desc, ""), `${ex}type ${name} = ${types.join(" | ") || "never"};`, "");
      continue;
    }
    const input = kind === "InputObjectTypeDefinition";
    out.push(...doc(desc, ""));
    const ext = interfaces.length && kind !== "InputObjectTypeDefinition" ? ` extends ${[...new Set(interfaces)].join(", ")}` : "";
    out.push(`${ex}interface ${name}${ext} {`);
    if (o.typename && !input) out.push(`  ${ro}__typename?: "${name}";`);
    for (const f of fields) {
      out.push(...field(f, input));
      if (o.args && !input && "arguments" in f && f.arguments?.length) {
        const an = `${name}${f.name.value[0].toUpperCase()}${f.name.value.slice(1)}Args`;
        argTypes.push(`${ex}interface ${an} {`, ...f.arguments.flatMap((a) => field(a, true)), "}", "");
      }
    }
    out.push("}", "");
  }
  return [...out, ...argTypes].join("\n").trimEnd() + "\n";
}

export const GQL_SAMPLE = `"""A person who can sign in."""
type User implements Node {
  id: ID!
  name: String!
  email: String
  role: Role!
  posts(first: Int = 10, after: String): [Post!]!
  createdAt: DateTime!
}

interface Node {
  id: ID!
}

type Post implements Node {
  id: ID!
  title: String!
  body: String @deprecated(reason: "Use content")
  content: JSON
  author: User!
  tags: [String!]
}

enum Role {
  ADMIN
  EDITOR
  VIEWER
}

union SearchResult = User | Post

input CreatePostInput {
  title: String!
  content: JSON
  draft: Boolean = true
}

scalar DateTime
scalar JSON

type Query {
  me: User
  search(term: String!): [SearchResult!]!
}

type Mutation {
  createPost(input: CreatePostInput!): Post!
}
`;
