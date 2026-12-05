// OpenAPI 3.x / Swagger 2.0 -> TypeScript: component schemas as types, plus per-operation parameter,
// request body and response types, and optional typed fetch functions.
import { camel, pascal } from "./naming";

export type OpenApiOptions = {
  style: "interface" | "type";
  enums: "union" | "enum";
  operations: boolean;
  client: boolean;
  dates: "string" | "Date";
  readonly: boolean;
};

type S = { [k: string]: unknown };
const isObj = (v: unknown): v is S => !!v && typeof v === "object" && !Array.isArray(v);
const IDENT = /^[A-Za-z_$][\w$]*$/;
const key = (k: string) => (IDENT.test(k) ? k : JSON.stringify(k));
// Schema names that would shadow globals the generated code uses.
const GLOBALS = new Set(["Error", "ApiError", "Date", "Blob", "File", "Record", "Array", "Object", "Promise", "Response", "Request", "RequestInit", "URL", "FormData", "Map", "Set", "String", "Number", "Boolean", "Symbol", "Partial", "Readonly", "ReadonlyArray"]);
const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];

export class OpenApiError extends Error {}

export function openApiToTs(spec: unknown, o: OpenApiOptions): { code: string; notes: string[] } {
  if (!isObj(spec) || (!spec.openapi && !spec.swagger)) throw new OpenApiError("NOT_OPENAPI");
  const v2 = !!spec.swagger;
  const notes: string[] = [];
  const schemas: S = (v2 ? (spec.definitions as S) : ((spec.components as S | undefined)?.schemas as S)) ?? {};
  const compParams: S = (v2 ? (spec.parameters as S) : ((spec.components as S | undefined)?.parameters as S)) ?? {};
  const compBodies: S = ((spec.components as S | undefined)?.requestBodies as S) ?? {};
  const compResponses: S = (v2 ? (spec.responses as S) : ((spec.components as S | undefined)?.responses as S)) ?? {};
  const names = new Map<string, string>();
  const used = new Set<string>();
  const nameFor = (raw: string) => {
    if (names.has(raw)) return names.get(raw)!;
    let n = pascal(raw) || "Schema";
    if (/^\d/.test(n)) n = "_" + n;
    if (GLOBALS.has(n)) n += "Model";
    let i = 2;
    const base = n;
    while (used.has(n)) n = base + i++;
    used.add(n);
    names.set(raw, n);
    return n;
  };
  for (const k of Object.keys(schemas)) nameFor(k);

  const resolve = (ref: string): S | undefined => {
    if (!ref.startsWith("#/")) return undefined;
    let cur: unknown = spec;
    for (const part of ref.slice(2).split("/")) cur = isObj(cur) ? cur[part.replace(/~1/g, "/").replace(/~0/g, "~")] : undefined;
    return isObj(cur) ? cur : undefined;
  };
  const deref = (s: unknown): S => {
    let cur = s;
    for (let i = 0; i < 10 && isObj(cur) && typeof cur.$ref === "string"; i++) cur = resolve(cur.$ref as string);
    return isObj(cur) ? cur : {};
  };
  const refName = (ref: string) => {
    const m = /^#\/(?:components\/schemas|definitions)\/(.+)$/.exec(ref);
    if (m) {
      const raw = m[1].replace(/~1/g, "/").replace(/~0/g, "~");
      return schemas[raw] !== undefined ? nameFor(raw) : null;
    }
    if (!ref.startsWith("#/")) notes.push(`External $ref not resolved: ${ref}`);
    return null;
  };
  const lit = (v: unknown) => (typeof v === "string" ? JSON.stringify(v) : v === null ? "null" : String(v));
  const ro = o.readonly ? "readonly " : "";

  const ty = (s: unknown, pad: string): string => {
    if (s === true || s === undefined) return "unknown";
    if (s === false) return "never";
    if (!isObj(s)) return "unknown";
    if (typeof s.$ref === "string") {
      const n = refName(s.$ref);
      return n ?? ty(deref(s), pad);
    }
    const nullable = s.nullable === true || s["x-nullable"] === true;
    const wrap = (t: string) => (nullable && !/\bnull\b/.test(t) ? `${t} | null` : t);
    if (s.const !== undefined) return wrap(lit(s.const));
    if (Array.isArray(s.enum)) return wrap(s.enum.map(lit).join(" | ") || "never");
    const combos = (list: unknown, sep: string) => (Array.isArray(list) ? list.map((x) => paren(ty(x, pad))).join(sep) : "");
    if (Array.isArray(s.allOf)) {
      const parts = s.allOf.map((x) => paren(ty(x, pad)));
      const own = s.properties ? [objType(s, pad)] : [];
      return wrap([...parts, ...own].join(" & "));
    }
    if (Array.isArray(s.oneOf)) return wrap(combos(s.oneOf, " | "));
    if (Array.isArray(s.anyOf)) return wrap(combos(s.anyOf, " | "));
    let t = s.type;
    if (Array.isArray(t)) {
      const types = t.filter((x) => x !== "null");
      const inner = types.map((x) => ty({ ...s, type: x }, pad)).join(" | ") || "null";
      return t.includes("null") ? `${inner} | null` : inner;
    }
    if (!t) t = s.properties || s.additionalProperties ? "object" : s.items ? "array" : undefined;
    switch (t) {
      case "string":
        if (s.format === "binary") return wrap("Blob");
        if (o.dates === "Date" && (s.format === "date-time" || s.format === "date")) return wrap("Date");
        return wrap("string");
      case "integer":
      case "number":
        return wrap("number");
      case "boolean":
        return wrap("boolean");
      case "null":
        return "null";
      case "array": {
        const inner = paren(ty(s.items, pad));
        return wrap(o.readonly ? `ReadonlyArray<${ty(s.items, pad)}>` : `${inner}[]`);
      }
      case "object":
        return wrap(objType(s, pad));
      case "file":
        return wrap("Blob");
      default:
        return "unknown";
    }
  };
  const paren = (t: string) => (/[|&]/.test(t) && !/^\{[\s\S]*\}$/.test(t) ? `(${t})` : t);
  const docLines = (s: S, pad: string) => {
    const parts: string[] = [];
    if (typeof s.description === "string" && s.description.trim()) parts.push(...s.description.trim().split("\n"));
    else if (typeof s.title === "string") parts.push(s.title);
    if (s.format && typeof s.format === "string" && !["int32", "int64", "float", "double"].includes(s.format)) parts.push(`@format ${s.format}`);
    if (s.default !== undefined) parts.push(`@default ${JSON.stringify(s.default)}`);
    if (s.deprecated) parts.push("@deprecated");
    if (!parts.length) return [];
    const safe = parts.map((p) => p.replace(/\*\//g, "* /"));
    return safe.length === 1 ? [`${pad}/** ${safe[0]} */`] : [`${pad}/**`, ...safe.map((p) => `${pad} * ${p}`), `${pad} */`];
  };
  const objType = (s: S, pad: string): string => {
    const props = isObj(s.properties) ? s.properties : {};
    const req = new Set(Array.isArray(s.required) ? (s.required as string[]) : []);
    const inner = pad + "  ";
    const lines: string[] = [];
    for (const [k, p] of Object.entries(props)) {
      const pd = deref(p);
      const t = ty(p, inner);
      const optional = !req.has(k);
      lines.push(...docLines(isObj(p) && !p.$ref ? p : {}, inner));
      lines.push(`${inner}${ro || (pd.readOnly ? "readonly " : "")}${key(k)}${optional ? "?" : ""}: ${t};`);
    }
    const ap = s.additionalProperties;
    if (ap === true || isObj(ap)) lines.push(`${inner}[key: string]: ${ap === true ? "unknown" : ty(ap, inner)};`);
    if (!lines.length) return ap === false ? "Record<string, never>" : "Record<string, unknown>";
    return `{\n${lines.join("\n")}\n${pad}}`;
  };

  const out: string[] = [];
  const info = isObj(spec.info) ? spec.info : {};
  out.push(`// ${String(info.title ?? "API")}${info.version ? ` ${String(info.version)}` : ""} (${v2 ? "Swagger " + String(spec.swagger) : "OpenAPI " + String(spec.openapi)})`, "");

  for (const [raw, s] of Object.entries(schemas)) {
    const n = nameFor(raw);
    const sd = isObj(s) ? s : {};
    out.push(...docLines(sd, ""));
    const isEnum = Array.isArray(sd.enum) && sd.enum.every((x) => typeof x === "string");
    if (isEnum && o.enums === "enum") {
      out.push(`export enum ${n} {`, ...(sd.enum as string[]).map((x) => `  ${IDENT.test(x) ? x : JSON.stringify(x)} = ${JSON.stringify(x)},`), "}", "");
      continue;
    }
    const t = ty(isObj(s) && s.$ref ? s : { ...sd, description: undefined }, "");
    const plainObject = /^\{[\s\S]*\}$/.test(t);
    if (plainObject && o.style === "interface") out.push(`export interface ${n} ${t}`, "");
    else out.push(`export type ${n} = ${t};`, "");
  }

  if (!o.operations && !o.client) return { code: out.join("\n").trimEnd() + "\n", notes };

  const paths = isObj(spec.paths) ? spec.paths : {};
  const fns: string[] = [];
  const opNames = new Set<string>();
  for (const [path, item] of Object.entries(paths)) {
    if (!isObj(item)) continue;
    const shared = Array.isArray(item.parameters) ? item.parameters : [];
    for (const m of METHODS) {
      const op = item[m];
      if (!isObj(op)) continue;
      let base = pascal(typeof op.operationId === "string" ? op.operationId : `${m} ${path.replace(/\{([^}]+)\}/g, "by $1")}`) || "Operation";
      let i = 2;
      const orig = base;
      while (opNames.has(base)) base = orig + i++;
      opNames.add(base);
      const params = [...shared, ...(Array.isArray(op.parameters) ? op.parameters : [])].map((p) => {
        if (isObj(p) && typeof p.$ref === "string") {
          const m2 = /parameters\/(.+)$/.exec(p.$ref);
          return deref(m2 ? compParams[m2[1]] ?? p : p);
        }
        return deref(p);
      });
      const groups: Record<string, string[]> = { path: [], query: [], header: [] };
      let v2Body: S | null = null;
      const formFields: string[] = [];
      for (const p of params) {
        const where = String(p.in);
        const schema = v2 ? (p.schema ?? p) : p.schema;
        if (where === "body") v2Body = p;
        else if (where === "formData") formFields.push(`  ${key(String(p.name))}${p.required ? "" : "?"}: ${ty(schema, "  ")};`);
        else if (groups[where]) groups[where].push(...docLines({ description: p.description }, "  "), `  ${key(String(p.name))}${p.required || where === "path" ? "" : "?"}: ${ty(schema, "  ")};`);
      }
      out.push(`// ${m.toUpperCase()} ${path}${typeof op.summary === "string" ? ` - ${op.summary}` : ""}`);
      const declared: Record<string, boolean> = {};
      for (const [g, lines] of Object.entries(groups)) {
        if (!lines.length) continue;
        const n = `${base}${pascal(g)}Params`;
        out.push(`export interface ${n} {`, ...lines, "}");
        declared[g] = true;
      }
      let bodyType: string | null = null;
      let bodyMedia = "application/json";
      if (v2Body) bodyType = ty((v2Body as S).schema, "");
      else if (formFields.length) {
        bodyType = `{\n${formFields.join("\n")}\n}`;
        bodyMedia = "multipart/form-data";
      } else if (op.requestBody) {
        let rb = op.requestBody as S;
        if (typeof rb.$ref === "string") {
          const m2 = /requestBodies\/(.+)$/.exec(rb.$ref);
          rb = deref(m2 ? compBodies[m2[1]] ?? rb : rb);
        }
        const content = isObj(rb.content) ? rb.content : {};
        const media = Object.keys(content).find((x) => x.includes("json")) ?? Object.keys(content)[0];
        if (media) {
          bodyMedia = media;
          bodyType = ty((content[media] as S).schema, "");
        }
      }
      if (bodyType) out.push(`export type ${base}Body = ${bodyType};`);
      // Responses: 2xx joined into the main response type, errors into an error type.
      const responses = isObj(op.responses) ? op.responses : {};
      const ok: string[] = [];
      const err: string[] = [];
      for (const [code, r0] of Object.entries(responses)) {
        let r = r0 as S;
        if (isObj(r) && typeof r.$ref === "string") {
          const m2 = /responses\/(.+)$/.exec(r.$ref);
          r = deref(m2 ? compResponses[m2[1]] ?? r : r);
        }
        let t = "void";
        if (v2) t = r.schema ? ty(r.schema, "") : "void";
        else if (isObj(r.content)) {
          const media = Object.keys(r.content).find((x) => x.includes("json")) ?? Object.keys(r.content)[0];
          t = media ? ty((r.content[media] as S).schema, "") : "void";
        }
        (/^2/.test(code) || (code === "default" && !Object.keys(responses).some((c2) => /^2/.test(c2))) ? ok : err).push(t);
      }
      const uniq = (a: string[]) => [...new Set(a)];
      out.push(`export type ${base}Response = ${uniq(ok).map(paren).join(" | ") || "void"};`);
      if (err.length && uniq(err).some((x) => x !== "void")) out.push(`export type ${base}Error = ${uniq(err.filter((x) => x !== "void")).map(paren).join(" | ")};`);
      out.push("");

      if (o.client) {
        const argParts: string[] = [];
        if (declared.path) argParts.push(`path: ${base}PathParams`);
        else if (path.includes("{")) argParts.push("path: Record<string, string | number>");
        if (bodyType) argParts.push(`body: ${base}Body`);
        if (declared.query) argParts.push(`query${groups.query.some((l) => /^\s+[\w"$-]+:/.test(l)) ? "" : "?"}: ${base}QueryParams`);
        if (declared.header) argParts.push(`headers?: ${base}HeaderParams`);
        const url = "`${baseUrl}" + path.replace(/\{([^}]+)\}/g, (_, p: string) => "${encodeURIComponent(String(args.path[" + JSON.stringify(p) + "]))}") + "`";
        const fname = camel(base) || "operation";
        const isJson = bodyMedia.includes("json");
        fns.push(
          `export async function ${fname}(${argParts.length ? `args: { ${argParts.join("; ")} }${argParts.every((a) => /^\w+\?:/.test(a)) ? " = {}" : ""}, ` : ""}init?: RequestInit): Promise<${base}Response> {`,
          `  const url = new URL(${url});`,
          ...(declared.query ? [`  for (const [k, v] of Object.entries(args.query ?? {})) if (v !== undefined && v !== null) url.searchParams.append(k, String(v));`] : []),
          `  const res = await fetch(url, {`,
          `    ...init,`,
          `    method: ${JSON.stringify(m.toUpperCase())},`,
          `    headers: { ${bodyType && isJson ? `"Content-Type": ${JSON.stringify(bodyMedia)}, ` : ""}${declared.header ? "...(args.headers as Record<string, string>), " : ""}...(init?.headers as Record<string, string>) },`,
          ...(bodyType ? [`    body: ${isJson ? "JSON.stringify(args.body)" : bodyMedia === "multipart/form-data" ? "toFormData(args.body as Record<string, unknown>)" : "args.body as BodyInit"},`] : []),
          `  });`,
          `  if (!res.ok) throw new ApiError(res.status, await res.text());`,
          `  const text = await res.text();`,
          `  return (text ? JSON.parse(text) : undefined) as ${base}Response;`,
          `}`,
          "",
        );
      }
    }
  }
  if (o.client && fns.length) {
    const server = v2 ? `${spec.schemes && Array.isArray(spec.schemes) ? spec.schemes[0] : "https"}://${String(spec.host ?? "api.example.com")}${String(spec.basePath ?? "")}` : String((Array.isArray(spec.servers) && isObj(spec.servers[0]) ? spec.servers[0].url : "") || "https://api.example.com");
    out.push(
      "// ---- Client --------------------------------------------------------------",
      `export let baseUrl = ${JSON.stringify(server.replace(/\/$/, ""))};`,
      "export const setBaseUrl = (url: string) => { baseUrl = url.replace(/\\/$/, \"\"); };",
      "",
      "export class ApiError extends Error {",
      "  constructor(public status: number, public body: string) {",
      "    super(`HTTP ${status}`);",
      "  }",
      "}",
      "",
    );
    if (fns.some((l) => l.includes("toFormData("))) out.push("const toFormData = (o: Record<string, unknown>) => {", "  const fd = new FormData();", "  for (const [k, v] of Object.entries(o)) if (v !== undefined) fd.append(k, v instanceof Blob ? v : String(v));", "  return fd;", "};", "");
    if (/^\//.test(server) || server.includes("{")) notes.push(`Server URL "${server}" is relative or templated: call setBaseUrl() with the full URL.`);
    out.push(...fns);
  }
  return { code: out.join("\n").trimEnd() + "\n", notes };
}

export const OPENAPI_SAMPLE = `openapi: 3.0.3
info:
  title: Pet Store
  version: 1.2.0
servers:
  - url: https://api.petstore.example/v1
paths:
  /pets:
    get:
      operationId: listPets
      summary: List pets
      parameters:
        - name: limit
          in: query
          schema: { type: integer, maximum: 100 }
        - name: status
          in: query
          schema: { $ref: '#/components/schemas/PetStatus' }
      responses:
        '200':
          description: A page of pets
          content:
            application/json:
              schema:
                type: object
                required: [items]
                properties:
                  items: { type: array, items: { $ref: '#/components/schemas/Pet' } }
                  next: { type: string, nullable: true }
    post:
      operationId: createPet
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/NewPet' }
      responses:
        '201':
          description: Created
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Pet' }
        '422':
          description: Invalid
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }
  /pets/{petId}:
    get:
      operationId: getPet
      parameters:
        - name: petId
          in: path
          required: true
          schema: { type: string, format: uuid }
      responses:
        '200':
          description: The pet
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Pet' }
components:
  schemas:
    PetStatus:
      type: string
      enum: [available, pending, sold]
    NewPet:
      type: object
      required: [name]
      properties:
        name: { type: string, description: Display name }
        tag: { type: string }
        status: { $ref: '#/components/schemas/PetStatus' }
    Pet:
      allOf:
        - $ref: '#/components/schemas/NewPet'
        - type: object
          required: [id, createdAt]
          properties:
            id: { type: string, format: uuid, readOnly: true }
            createdAt: { type: string, format: date-time }
            photos:
              type: array
              items: { type: string, format: uri }
            attributes:
              type: object
              additionalProperties: { type: string }
    Error:
      type: object
      required: [code, message]
      properties:
        code: { type: integer }
        message: { type: string }
`;
