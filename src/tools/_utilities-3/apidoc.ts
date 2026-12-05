// Infer a schema from sample JSON and render API docs: field table (Markdown / HTML),
// OpenAPI 3 path item (YAML / JSON) and JSON Schema.

export type JType = "string" | "integer" | "number" | "boolean" | "null" | "object" | "array";

export interface SNode {
  types: Set<JType>;
  count: number;
  props: Map<string, SNode>;
  items: SNode | null;
  example: unknown;
  formats: Set<string>;
  enumVals: Set<string>;
}

const newNode = (): SNode => ({ types: new Set(), count: 0, props: new Map(), items: null, example: undefined, formats: new Set(), enumVals: new Set() });

function formatOf(s: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(s)) return "date-time";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return "date";
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return "email";
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return "uuid";
  if (/^https?:\/\/\S+$/.test(s)) return "uri";
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(s)) return "ipv4";
  return null;
}

export function infer(v: unknown, node: SNode = newNode()): SNode {
  node.count++;
  if (v === null) node.types.add("null");
  else if (Array.isArray(v)) {
    node.types.add("array");
    node.items ??= newNode();
    for (const x of v) infer(x, node.items);
  } else if (typeof v === "object") {
    node.types.add("object");
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (!node.props.has(k)) node.props.set(k, newNode());
      infer(x, node.props.get(k)!);
    }
  } else if (typeof v === "string") {
    node.types.add("string");
    const f = formatOf(v);
    node.formats.add(f ?? "");
    if (v.length <= 40) node.enumVals.add(v);
  } else if (typeof v === "number") node.types.add(Number.isInteger(v) ? "integer" : "number");
  else if (typeof v === "boolean") node.types.add("boolean");
  if (node.example === undefined && v !== null && (typeof v !== "object" || Array.isArray(v))) node.example = v;
  if (node.example === undefined && v !== null && typeof v === "object") node.example = v;
  return node;
}

export interface Field {
  path: string;
  depth: number;
  type: string;
  format: string;
  required: boolean;
  nullable: boolean;
  example: string;
}

function mainType(n: SNode): JType | "mixed" | "unknown" {
  const t = [...n.types].filter((x) => x !== "null");
  if (t.includes("integer") && t.includes("number")) return t.length === 2 ? "number" : "mixed";
  if (t.length === 1) return t[0];
  if (!t.length) return n.types.has("null") ? "null" : "unknown";
  return "mixed";
}

function fmtOf(n: SNode): string {
  const f = [...n.formats];
  return f.length === 1 && f[0] ? f[0] : "";
}

function typeLabel(n: SNode): string {
  const m = mainType(n);
  if (m === "array") {
    const it = n.items ? mainType(n.items) : "unknown";
    return `array<${it === "unknown" ? "any" : it}>`;
  }
  if (m === "mixed") return [...n.types].filter((x) => x !== "null").join(" | ");
  return m;
}

function exampleText(n: SNode): string {
  const m = mainType(n);
  if (m === "object" || n.example === undefined) return "";
  if (m === "array") {
    const it = n.items ? mainType(n.items) : "unknown";
    if (it === "object") return "";
    const s = JSON.stringify(n.example);
    return s.length > 60 ? s.slice(0, 57) + "..." : s;
  }
  const s = typeof n.example === "string" ? n.example : JSON.stringify(n.example);
  return s.length > 60 ? s.slice(0, 57) + "..." : s;
}

export function flatten(root: SNode, requiredMode: "present" | "none"): Field[] {
  const out: Field[] = [];
  const walk = (n: SNode, path: string, depth: number, parentCount: number) => {
    for (const [k, c] of n.props) {
      const p = path ? `${path}.${k}` : k;
      const nonNull = c.count - (c.types.has("null") ? countNulls(c) : 0);
      out.push({
        path: p,
        depth,
        type: typeLabel(c),
        format: fmtOf(c),
        required: requiredMode === "present" && c.count === parentCount && nonNull > 0,
        nullable: c.types.has("null"),
        example: exampleText(c),
      });
      if (c.types.has("object")) walk(c, p, depth + 1, c.count - countNulls(c));
      if (c.types.has("array") && c.items?.types.has("object")) walk(c.items, `${p}[]`, depth + 1, c.items.count);
    }
  };
  if (root.types.has("array") && root.items?.types.has("object")) walk(root.items, "[]", 0, root.items.count);
  else walk(root, "", 0, root.count);
  return out;
}

// Number of null samples is not tracked separately; a node seen only as null has no other types.
function countNulls(n: SNode): number {
  return n.types.size === 1 && n.types.has("null") ? n.count : 0;
}

/* ---------- JSON Schema / OpenAPI ---------- */

type Obj = Record<string, unknown>;

export function toSchema(n: SNode, opts: { required: boolean; examples: boolean; openapi: boolean }, parentCount = n.count): Obj {
  const m = mainType(n);
  const s: Obj = {};
  const nullable = n.types.has("null") && m !== "null";
  if (m === "mixed") {
    s[opts.openapi ? "oneOf" : "anyOf"] = [...n.types].filter((x) => x !== "null").map((t) => ({ type: t }));
  } else if (m === "unknown") {
    /* any */
  } else if (opts.openapi) {
    s.type = m === "null" ? "string" : m;
    if (nullable || m === "null") s.nullable = true;
  } else s.type = nullable ? [m, "null"] : m;
  const f = fmtOf(n);
  if (f) s.format = f;
  if (m === "object") {
    const props: Obj = {};
    const req: string[] = [];
    for (const [k, c] of n.props) {
      props[k] = toSchema(c, opts, n.count);
      if (opts.required && c.count === n.count && !(c.types.size === 1 && c.types.has("null"))) req.push(k);
    }
    s.properties = props;
    if (req.length) s.required = req;
  }
  if (m === "array") s.items = n.items && n.items.count ? toSchema(n.items, opts) : {};
  if (opts.examples && m !== "object" && m !== "array" && n.example !== undefined) s.example = n.example;
  void parentCount;
  return s;
}

export interface Endpoint {
  method: string;
  path: string;
  summary: string;
  description: string;
  status: string;
  request: SNode | null;
  response: SNode | null;
  query: { name: string; example: string; type: string }[];
  pathParams: string[];
}

export function parseEndpointPath(raw: string): { path: string; pathParams: string[]; query: { name: string; example: string; type: string }[] } {
  const [p, qs = ""] = raw.trim().split("?");
  let path = (p || "/").replace(/:([A-Za-z_]\w*)/g, "{$1}");
  try {
    if (/^https?:\/\//.test(path)) path = decodeURI(new URL(path).pathname);
  } catch {
    /* keep */
  }
  if (!path.startsWith("/")) path = "/" + path;
  const pathParams = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  const query = qs
    ? qs.split("&").filter(Boolean).map((kv) => {
        const [k, v = ""] = kv.split("=");
        const val = decodeURIComponent(v.replace(/\+/g, " "));
        return { name: decodeURIComponent(k), example: val, type: /^-?\d+$/.test(val) ? "integer" : /^-?\d*\.\d+$/.test(val) ? "number" : /^(true|false)$/.test(val) ? "boolean" : "string" };
      })
    : [];
  return { path, pathParams, query };
}

export function openapi(e: Endpoint, descs: Record<string, string>, opts: { required: boolean; examples: boolean }): Obj {
  const so = { ...opts, openapi: true };
  const addDescs = (schema: Obj, prefix: string, root: "req" | "res") => {
    const props = schema.properties as Obj | undefined;
    if (props)
      for (const [k, v] of Object.entries(props)) {
        const path = prefix ? `${prefix}.${k}` : k;
        const d = descs[`${root}:${path}`];
        if (d) (v as Obj).description = d;
        addDescs(v as Obj, path, root);
      }
    const items = schema.items as Obj | undefined;
    if (items) addDescs(items, `${prefix}[]`, root);
  };
  const op: Obj = {};
  if (e.summary) op.summary = e.summary;
  if (e.description) op.description = e.description;
  const params: Obj[] = [
    ...e.pathParams.map((n) => ({ name: n, in: "path", required: true, schema: { type: "string" } })),
    ...e.query.map((q) => ({ name: q.name, in: "query", required: false, schema: { type: q.type }, ...(opts.examples && q.example ? { example: q.type === "string" ? q.example : JSON.parse(q.example) } : {}) })),
  ];
  if (params.length) op.parameters = params;
  if (e.request) {
    const schema = toSchema(e.request, so);
    addDescs(schema, "", "req");
    op.requestBody = { required: true, content: { "application/json": { schema } } };
  }
  const resp: Obj = { description: descs["status"] || "Successful response" };
  if (e.response) {
    const schema = toSchema(e.response, so);
    addDescs(schema, "", "res");
    resp.content = { "application/json": { schema } };
  }
  op.responses = { [e.status || "200"]: resp };
  return { openapi: "3.0.3", info: { title: e.summary || "API", version: "1.0.0" }, paths: { [e.path]: { [e.method.toLowerCase()]: op } } };
}

export function jsonSchema(n: SNode, title: string, opts: { required: boolean; examples: boolean }): Obj {
  return { $schema: "https://json-schema.org/draft/2020-12/schema", ...(title ? { title } : {}), ...toSchema(n, { ...opts, openapi: false }) };
}

/* ---------- YAML ---------- */

function yamlScalar(v: unknown): string {
  if (v === null) return "null";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  const s = String(v);
  if (s === "" || /^[\s-?:,[\]{}#&*!|>'"%@`]|: |\s#|\s$|^(true|false|null|yes|no|on|off|~)$/i.test(s) || /^[-+]?(\d|\.\d)/.test(s) || /\n/.test(s)) return JSON.stringify(s);
  return s;
}

export function toYaml(v: unknown, indent = 0): string {
  const pad = "  ".repeat(indent);
  if (Array.isArray(v)) {
    if (!v.length) return "[]";
    return v
      .map((x) => {
        if (x && typeof x === "object" && Object.keys(x).length) {
          const inner = toYaml(x, indent + 1).replace(/^\s+/, "");
          return `${pad}- ${inner}`;
        }
        return `${pad}- ${x && typeof x === "object" ? (Array.isArray(x) ? "[]" : "{}") : yamlScalar(x)}`;
      })
      .join("\n");
  }
  if (v && typeof v === "object") {
    const entries = Object.entries(v as Obj);
    if (!entries.length) return "{}";
    return entries
      .map(([k, x]) => {
        const key = /^[\w$./{}-]+$/.test(k) && !/^\d/.test(k) ? k : JSON.stringify(k);
        if (x && typeof x === "object" && (Array.isArray(x) ? x.length : Object.keys(x).length)) return `${pad}${key}:\n${toYaml(x, indent + 1)}`;
        if (x && typeof x === "object") return `${pad}${key}: ${Array.isArray(x) ? "[]" : "{}"}`;
        return `${pad}${key}: ${yamlScalar(x)}`;
      })
      .join("\n");
  }
  return pad + yamlScalar(v);
}

/* ---------- Markdown / HTML ---------- */

const mdCell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface Labels {
  field: string;
  type: string;
  required: string;
  description: string;
  example: string;
  yes: string;
  no: string;
  nullable: string;
  request: string;
  response: string;
  pathParams: string;
  queryParams: string;
  exampleRequest: string;
  exampleResponse: string;
  status: string;
  in: string;
}

export function markdown(e: Endpoint, req: Field[], res: Field[], descs: Record<string, string>, L: Labels, reqJson: string, resJson: string): string {
  const out: string[] = [`## ${e.method.toUpperCase()} ${e.path}`, ""];
  if (e.summary) out.push(`**${e.summary}**`, "");
  if (e.description) out.push(e.description, "");
  const params = [...e.pathParams.map((p) => ({ n: p, where: "path", t: "string", ex: "" })), ...e.query.map((q) => ({ n: q.name, where: "query", t: q.type, ex: q.example }))];
  if (params.length) {
    out.push(`### ${L.pathParams} / ${L.queryParams}`, "", `| ${L.field} | ${L.in} | ${L.type} | ${L.example} |`, "| --- | --- | --- | --- |");
    for (const p of params) out.push(`| \`${mdCell(p.n)}\` | ${p.where} | ${p.t} | ${p.ex ? "`" + mdCell(p.ex) + "`" : ""} |`);
    out.push("");
  }
  const table = (title: string, fields: Field[], root: "req" | "res") => {
    if (!fields.length) return;
    out.push(`### ${title}`, "", `| ${L.field} | ${L.type} | ${L.required} | ${L.description} | ${L.example} |`, "| --- | --- | --- | --- | --- |");
    for (const f of fields)
      out.push(`| \`${mdCell(f.path)}\` | ${f.type}${f.format ? ` (${f.format})` : ""}${f.nullable ? `, ${L.nullable}` : ""} | ${f.required ? L.yes : L.no} | ${mdCell(descs[`${root}:${f.path}`] ?? "")} | ${f.example ? "`" + mdCell(f.example) + "`" : ""} |`);
    out.push("");
  };
  table(L.request, req, "req");
  if (reqJson) out.push(`### ${L.exampleRequest}`, "", "```json", reqJson, "```", "");
  table(`${L.response} (${L.status} ${e.status || "200"})`, res, "res");
  if (resJson) out.push(`### ${L.exampleResponse}`, "", "```json", resJson, "```", "");
  return out.join("\n").trimEnd() + "\n";
}

export function html(e: Endpoint, req: Field[], res: Field[], descs: Record<string, string>, L: Labels, reqJson: string, resJson: string): string {
  const out: string[] = [`<h2><code>${esc(e.method.toUpperCase())} ${esc(e.path)}</code></h2>`];
  if (e.summary) out.push(`<p><strong>${esc(e.summary)}</strong></p>`);
  if (e.description) out.push(`<p>${esc(e.description)}</p>`);
  const params = [...e.pathParams.map((p) => [p, "path", "string", ""]), ...e.query.map((q) => [q.name, "query", q.type, q.example])];
  if (params.length) {
    out.push(`<h3>${esc(L.pathParams)} / ${esc(L.queryParams)}</h3>`, "<table>", `  <thead><tr><th>${esc(L.field)}</th><th>${esc(L.in)}</th><th>${esc(L.type)}</th><th>${esc(L.example)}</th></tr></thead>`, "  <tbody>");
    for (const [n, w, t, ex] of params) out.push(`    <tr><td><code>${esc(n)}</code></td><td>${w}</td><td>${t}</td><td>${ex ? `<code>${esc(ex)}</code>` : ""}</td></tr>`);
    out.push("  </tbody>", "</table>");
  }
  const table = (title: string, fields: Field[], root: "req" | "res") => {
    if (!fields.length) return;
    out.push(`<h3>${esc(title)}</h3>`, "<table>", `  <thead><tr><th>${esc(L.field)}</th><th>${esc(L.type)}</th><th>${esc(L.required)}</th><th>${esc(L.description)}</th><th>${esc(L.example)}</th></tr></thead>`, "  <tbody>");
    for (const f of fields)
      out.push(
        `    <tr><td><code>${esc(f.path)}</code></td><td>${esc(f.type)}${f.format ? ` (${esc(f.format)})` : ""}${f.nullable ? `, ${esc(L.nullable)}` : ""}</td><td>${f.required ? esc(L.yes) : esc(L.no)}</td><td>${esc(descs[`${root}:${f.path}`] ?? "")}</td><td>${f.example ? `<code>${esc(f.example)}</code>` : ""}</td></tr>`,
      );
    out.push("  </tbody>", "</table>");
  };
  table(L.request, req, "req");
  if (reqJson) out.push(`<h3>${esc(L.exampleRequest)}</h3>`, `<pre><code class="language-json">${esc(reqJson)}</code></pre>`);
  table(`${L.response} (${L.status} ${e.status || "200"})`, res, "res");
  if (resJson) out.push(`<h3>${esc(L.exampleResponse)}</h3>`, `<pre><code class="language-json">${esc(resJson)}</code></pre>`);
  return out.join("\n") + "\n";
}
