// OpenAPI 3.x / Swagger 2.0 helpers: local $ref resolution, operation listing, example generation.
export type Obj = Record<string, unknown>;
export const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"] as const;

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** Follow a local "#/a/b" pointer. Returns undefined for external or broken refs. */
export function pointer(doc: Obj, ref: string): unknown {
  if (!ref.startsWith("#")) return undefined;
  let cur: unknown = doc;
  for (const raw of ref.slice(1).split("/").filter(Boolean)) {
    const k = decodeURIComponent(raw).replace(/~1/g, "/").replace(/~0/g, "~");
    if (!isObj(cur) && !Array.isArray(cur)) return undefined;
    cur = (cur as Obj)[k];
  }
  return cur;
}

/** Dereference one level (repeatedly, up to 20 hops). */
export function deref<T = Obj>(doc: Obj, v: unknown): { v: T | undefined; ref?: string } {
  let ref: string | undefined;
  let hops = 0;
  while (isObj(v) && typeof v.$ref === "string" && hops++ < 20) {
    ref = v.$ref;
    v = pointer(doc, v.$ref);
  }
  return { v: v as T | undefined, ref };
}

export const refName = (ref?: string) => (ref ? ref.split("/").pop() ?? ref : undefined);

export type Param = { name: string; in: string; required: boolean; description?: string; schema?: Obj; deprecated?: boolean; example?: unknown };
export type Body = { required: boolean; description?: string; content: { type: string; schema?: Obj; example?: unknown }[] };
export type Resp = { code: string; description?: string; content: { type: string; schema?: Obj; example?: unknown }[]; headers: string[] };
export type Op = { id: string; method: string; path: string; summary?: string; description?: string; operationId?: string; tags: string[]; deprecated: boolean; params: Param[]; body?: Body; responses: Resp[]; security: string[] };

export type Spec = { doc: Obj; version: "3" | "2"; versionLabel: string; title: string; apiVersion: string; description?: string; servers: string[]; ops: Op[]; tags: { name: string; description?: string }[]; schemas: [string, Obj][]; securitySchemes: [string, Obj][] };

function swagger2Schema(p: Obj): Obj {
  // Swagger 2 non-body params keep type info on the param itself.
  const s: Obj = {};
  for (const k of ["type", "format", "items", "enum", "default", "minimum", "maximum", "pattern", "minLength", "maxLength"]) if (p[k] !== undefined) s[k] = p[k];
  return s;
}

export function analyze(doc: Obj): Spec {
  if (!isObj(doc)) throw new Error("not-object");
  const v3 = typeof doc.openapi === "string";
  const v2 = doc.swagger === "2.0" || doc.swagger === 2;
  if (!v3 && !v2) throw new Error("not-openapi");
  const info = (isObj(doc.info) ? doc.info : {}) as Obj;
  const servers: string[] = [];
  if (v3 && Array.isArray(doc.servers))
    for (const s of doc.servers as Obj[]) {
      if (!isObj(s) || typeof s.url !== "string") continue;
      let u = s.url;
      if (isObj(s.variables)) for (const [k, vv] of Object.entries(s.variables as Obj)) if (isObj(vv) && vv.default !== undefined) u = u.replaceAll(`{${k}}`, String(vv.default));
      servers.push(u);
    }
  if (v2 && doc.host) {
    const schemes = Array.isArray(doc.schemes) && doc.schemes.length ? (doc.schemes as string[]) : ["https"];
    for (const sc of schemes) servers.push(`${sc}://${doc.host}${(doc.basePath as string) ?? ""}`);
  } else if (v2 && doc.basePath) servers.push(String(doc.basePath));
  const globalSec = Array.isArray(doc.security) ? (doc.security as Obj[]).flatMap((x) => Object.keys(x ?? {})) : [];
  const consumes = Array.isArray(doc.consumes) ? (doc.consumes as string[]) : ["application/json"];
  const produces = Array.isArray(doc.produces) ? (doc.produces as string[]) : ["application/json"];
  const ops: Op[] = [];
  const paths = isObj(doc.paths) ? (doc.paths as Obj) : {};
  for (const [path, rawItem] of Object.entries(paths)) {
    const item = deref<Obj>(doc, rawItem).v;
    if (!isObj(item)) continue;
    const shared = Array.isArray(item.parameters) ? (item.parameters as unknown[]) : [];
    for (const m of METHODS) {
      const op = item[m];
      if (!isObj(op)) continue;
      const map = new Map<string, Param>();
      let body: Body | undefined;
      const form: Param[] = [];
      for (const raw of [...shared, ...(Array.isArray(op.parameters) ? (op.parameters as unknown[]) : [])]) {
        const p = deref<Obj>(doc, raw).v;
        if (!isObj(p) || typeof p.name !== "string") continue;
        if (v2 && p.in === "body") {
          body = { required: !!p.required, description: p.description as string, content: ((op.consumes as string[]) ?? consumes).map((type) => ({ type, schema: p.schema as Obj })) };
          continue;
        }
        const param: Param = { name: p.name, in: String(p.in), required: !!p.required || p.in === "path", description: p.description as string | undefined, schema: v3 ? (p.schema as Obj) : swagger2Schema(p), deprecated: !!p.deprecated, example: p.example };
        if (v2 && p.in === "formData") form.push(param);
        else map.set(`${p.in}:${p.name}`, param);
      }
      if (v2 && form.length && !body) {
        const props: Obj = {};
        for (const f of form) props[f.name] = { ...(f.schema ?? {}), description: f.description };
        const cs = (op.consumes as string[]) ?? consumes;
        body = { required: form.some((f) => f.required), content: [{ type: cs.find((x) => x.includes("form")) ?? "application/x-www-form-urlencoded", schema: { type: "object", properties: props, required: form.filter((f) => f.required).map((f) => f.name) } }] };
      }
      if (v3 && op.requestBody) {
        const rb = deref<Obj>(doc, op.requestBody).v;
        if (isObj(rb)) body = { required: !!rb.required, description: rb.description as string, content: Object.entries((rb.content as Obj) ?? {}).map(([type, mt]) => ({ type, schema: (mt as Obj)?.schema as Obj, example: (mt as Obj)?.example ?? firstExample(doc, (mt as Obj)?.examples) })) };
      }
      const responses: Resp[] = [];
      for (const [code, rawR] of Object.entries(isObj(op.responses) ? (op.responses as Obj) : {})) {
        const r = deref<Obj>(doc, rawR).v;
        if (!isObj(r)) continue;
        const content = v3
          ? Object.entries((r.content as Obj) ?? {}).map(([type, mt]) => ({ type, schema: (mt as Obj)?.schema as Obj, example: (mt as Obj)?.example ?? firstExample(doc, (mt as Obj)?.examples) }))
          : r.schema
            ? [{ type: ((op.produces as string[]) ?? produces)[0] ?? "application/json", schema: r.schema as Obj, example: isObj(r.examples) ? Object.values(r.examples as Obj)[0] : undefined }]
            : [];
        responses.push({ code, description: r.description as string, content, headers: Object.keys((r.headers as Obj) ?? {}) });
      }
      responses.sort((a, b) => a.code.localeCompare(b.code));
      const sec = Array.isArray(op.security) ? (op.security as Obj[]).flatMap((x) => Object.keys(x ?? {})) : globalSec;
      ops.push({
        id: `${m} ${path}`,
        method: m,
        path,
        summary: op.summary as string,
        description: op.description as string,
        operationId: op.operationId as string,
        tags: Array.isArray(op.tags) && op.tags.length ? (op.tags as string[]) : [],
        deprecated: !!op.deprecated,
        params: [...map.values()],
        body,
        responses,
        security: [...new Set(sec)],
      });
    }
  }
  const declared: { name: string; description?: string }[] = Array.isArray(doc.tags) ? (doc.tags as Obj[]).filter(isObj).map((x) => ({ name: String(x.name), description: x.description as string | undefined })) : [];
  const seen = new Set(declared.map((x) => x.name));
  for (const o of ops) for (const tg of o.tags) if (!seen.has(tg)) (seen.add(tg), declared.push({ name: tg }));
  const comps = v3 ? ((doc.components as Obj)?.schemas as Obj) : (doc.definitions as Obj);
  const secs = v3 ? ((doc.components as Obj)?.securitySchemes as Obj) : (doc.securityDefinitions as Obj);
  return {
    doc,
    version: v3 ? "3" : "2",
    versionLabel: v3 ? `OpenAPI ${doc.openapi}` : "Swagger 2.0",
    title: String(info.title ?? ""),
    apiVersion: String(info.version ?? ""),
    description: info.description as string | undefined,
    servers,
    ops,
    tags: declared,
    schemas: Object.entries(isObj(comps) ? comps : {}) as [string, Obj][],
    securitySchemes: Object.entries(isObj(secs) ? secs : {}) as [string, Obj][],
  };
}

function firstExample(doc: Obj, ex: unknown) {
  if (!isObj(ex)) return undefined;
  const first = Object.values(ex)[0];
  const d = deref<Obj>(doc, first).v;
  return isObj(d) ? d.value : undefined;
}

/** Merge allOf members into one schema (shallow on properties/required). */
export function flatten(doc: Obj, s: unknown, depth = 0): Obj {
  const { v } = deref<Obj>(doc, s);
  if (!isObj(v)) return {};
  if (!Array.isArray(v.allOf) || depth > 8) return v;
  const out: Obj = { ...v, allOf: undefined };
  const props: Obj = { ...((v.properties as Obj) ?? {}) };
  const req = new Set<string>((v.required as string[]) ?? []);
  for (const part of v.allOf as unknown[]) {
    const f = flatten(doc, part, depth + 1);
    Object.assign(props, (f.properties as Obj) ?? {});
    for (const r of (f.required as string[]) ?? []) req.add(r);
    for (const [k, val] of Object.entries(f)) if (!["properties", "required", "allOf"].includes(k) && out[k] === undefined) out[k] = val;
  }
  if (Object.keys(props).length) out.properties = props;
  if (req.size) out.required = [...req];
  if (!out.type && out.properties) out.type = "object";
  return out;
}

/** Short type label: "string(date-time)", "array<Pet>", "Pet". */
export function typeLabel(doc: Obj, s: unknown): string {
  if (!isObj(s)) return "any";
  if (typeof s.$ref === "string") return refName(s.$ref)!;
  if (s.oneOf || s.anyOf) return ((s.oneOf ?? s.anyOf) as unknown[]).map((x) => typeLabel(doc, x)).join(" | ");
  if (s.allOf) return ((s.allOf as unknown[]).map((x) => typeLabel(doc, x)).join(" & "));
  let t = Array.isArray(s.type) ? (s.type as string[]).join(" | ") : (s.type as string | undefined);
  if (!t) t = s.properties ? "object" : s.items ? "array" : s.enum ? "enum" : "any";
  if (t === "array") return `array<${typeLabel(doc, s.items)}>`;
  if (s.format) t += `(${s.format})`;
  if (s.nullable) t += " | null";
  return t;
}

/** Build an example value for a schema. */
export function example(doc: Obj, s: unknown, depth = 0, seen: Set<string> = new Set()): unknown {
  if (!isObj(s)) return null;
  if (typeof s.$ref === "string") {
    if (seen.has(s.$ref) || depth > 8) return {};
    const next = new Set(seen).add(s.$ref);
    return example(doc, pointer(doc, s.$ref), depth + 1, next);
  }
  if (s.example !== undefined) return s.example;
  if (Array.isArray(s.examples) && s.examples.length) return s.examples[0];
  if (s.const !== undefined) return s.const;
  if (s.default !== undefined) return s.default;
  if (Array.isArray(s.enum) && s.enum.length) return s.enum[0];
  if (s.allOf) return example(doc, flatten(doc, s), depth + 1, seen);
  if (Array.isArray(s.oneOf ?? s.anyOf)) return example(doc, ((s.oneOf ?? s.anyOf) as unknown[])[0], depth + 1, seen);
  const type = Array.isArray(s.type) ? (s.type as string[]).find((x) => x !== "null") : (s.type as string | undefined) ?? (s.properties ? "object" : s.items ? "array" : undefined);
  switch (type) {
    case "object": {
      const o: Obj = {};
      for (const [k, v] of Object.entries((s.properties as Obj) ?? {})) {
        o[k] = example(doc, v, depth + 1, seen);
      }
      if (!Object.keys(o).length && isObj(s.additionalProperties)) o.key = example(doc, s.additionalProperties, depth + 1, seen);
      return o;
    }
    case "array":
      return depth > 10 ? [] : [example(doc, s.items, depth + 1, seen)];
    case "integer":
      return typeof s.minimum === "number" ? s.minimum : 0;
    case "number":
      return typeof s.minimum === "number" ? s.minimum : 0.0;
    case "boolean":
      return true;
    case "string": {
      const f = s.format as string | undefined;
      if (f === "date-time") return "2026-01-01T00:00:00Z";
      if (f === "date") return "2026-01-01";
      if (f === "time") return "12:00:00";
      if (f === "email") return "user@example.com";
      if (f === "uuid") return "3fa85f64-5717-4562-b3fc-2c963f66afa6";
      if (f === "uri" || f === "url") return "https://example.com";
      if (f === "ipv4") return "192.0.2.1";
      if (f === "byte") return "U3dhZ2dlcg==";
      if (f === "binary") return "<binary>";
      if (f === "password") return "********";
      return "string";
    }
    default:
      return null;
  }
}

const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

export function curlFor(spec: Spec, op: Op, server: string) {
  const qs = op.params.filter((p) => p.in === "query" && p.required).map((p) => `${encodeURIComponent(p.name)}=${encodeURIComponent(String(p.example ?? example(spec.doc, p.schema) ?? ""))}`);
  const url = server.replace(/\/$/, "") + op.path + (qs.length ? "?" + qs.join("&") : "");
  const out = ["curl"];
  if (op.method !== "get") out.push("-X " + op.method.toUpperCase());
  out.push(shq(url));
  for (const p of op.params.filter((p) => p.in === "header")) out.push("-H " + shq(`${p.name}: ${String(p.example ?? example(spec.doc, p.schema) ?? "")}`));
  for (const name of op.security) {
    const sch = spec.securitySchemes.find(([n]) => n === name)?.[1];
    if (!sch) continue;
    const ty = String(sch.type);
    if ((ty === "http" && String(sch.scheme).toLowerCase() === "bearer") || ty === "oauth2" || ty === "openIdConnect") out.push('-H "Authorization: Bearer $TOKEN"');
    else if (ty === "http" || ty === "basic") out.push("-u " + shq("user:password"));
    else if (ty === "apiKey" && sch.in === "header") out.push(`-H "${String(sch.name).replace(/["$`\\]/g, "")}: $API_KEY"`);
    break;
  }
  const c = op.body?.content[0];
  if (c) {
    out.push("-H " + shq(`Content-Type: ${c.type}`));
    const ex = c.example ?? example(spec.doc, c.schema);
    if (c.type.includes("json")) out.push("--data-raw " + shq(JSON.stringify(ex, null, 2)));
    else if (c.type.includes("form-urlencoded") && isObj(ex)) out.push("--data-raw " + shq(new URLSearchParams(Object.entries(ex).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)])).toString()));
    else if (c.type.includes("multipart") && isObj(ex)) for (const [k, v] of Object.entries(ex)) out.push("-F " + shq(`${k}=${typeof v === "string" ? v : JSON.stringify(v)}`));
    else out.push("--data-binary @file");
  }
  const urlAt = out.findIndex((x, i) => i > 0 && !x.startsWith("-"));
  return [out.slice(0, urlAt + 1).join(" "), ...out.slice(urlAt + 1)].join(" \\\n  ");
}
