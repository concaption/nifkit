// Postman collection (v2.0 / v2.1) -> OpenAPI 3.0 document.
import { isObj } from "../_data-2/convert";

type Doc = Record<string, unknown>;
type KV = { key?: string; value?: unknown; disabled?: boolean; description?: unknown; type?: string; src?: unknown };

const desc = (d: unknown): string | undefined => (typeof d === "string" ? d : isObj(d) && typeof d.content === "string" ? d.content : undefined);

/** JSON Schema (OpenAPI 3.0 flavour) inferred from a sample value. */
export function inferSchema(v: unknown, depth = 0): Doc {
  if (v === null) return { nullable: true };
  if (Array.isArray(v)) {
    if (!v.length) return { type: "array", items: {} };
    const objs = v.filter(isObj);
    if (objs.length === v.length && depth < 12) {
      // Merge keys of every element; a key missing somewhere is not required.
      const props: Doc = {};
      const count: Record<string, number> = {};
      for (const o of objs)
        for (const [k, x] of Object.entries(o)) {
          count[k] = (count[k] ?? 0) + 1;
          if (!(k in props) || (props[k] as Doc).nullable) props[k] = inferSchema(x, depth + 1);
        }
      return { type: "array", items: { type: "object", properties: props } };
    }
    return { type: "array", items: inferSchema(v[0], depth + 1) };
  }
  if (isObj(v)) {
    if (depth > 12) return { type: "object" };
    return { type: "object", properties: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, inferSchema(x, depth + 1)])) };
  }
  if (typeof v === "number") return { type: Number.isInteger(v) ? "integer" : "number" };
  if (typeof v === "boolean") return { type: "boolean" };
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return { type: "string", format: "date-time" };
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { type: "string", format: "date" };
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) return { type: "string", format: "email" };
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return { type: "string", format: "uuid" };
  if (/^https?:\/\//.test(s)) return { type: "string", format: "uri" };
  return { type: "string" };
}

/** Parse a JSON body that may contain {{variables}} in places where a value goes. */
function parseBody(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    try {
      return JSON.parse(raw.replace(/(:\s*|\[\s*|,\s*)\{\{([^}]+)\}\}/g, '$1"{{$2}}"').replace(/\/\/[^\n"]*$/gm, ""));
    } catch {
      return undefined;
    }
  }
}

const camel = (s: string) =>
  s
    .replace(/[^\p{L}\p{N}]+(.)?/gu, (_, ch: string | undefined) => (ch ? ch.toUpperCase() : ""))
    .replace(/^./, (ch) => ch.toLowerCase()) || "operation";

type Url = { base: string; path: string; query: KV[]; pathVars: KV[] };

function readUrl(u: unknown): Url {
  if (typeof u === "string") {
    const m = /^((?:[a-z]+:\/\/)?[^/?#]*)([^?#]*)(?:\?([^#]*))?/i.exec(u.trim()) ?? ["", u, "", ""];
    const query = (m[3] ?? "")
      .split("&")
      .filter(Boolean)
      .map((kv) => {
        const [k, ...r] = kv.split("=");
        return { key: decodeURIComponent(k), value: decodeURIComponent(r.join("=")) };
      });
    return { base: m[1] ?? "", path: m[2] || "/", query, pathVars: [] };
  }
  if (!isObj(u)) return { base: "", path: "/", query: [], pathVars: [] };
  const host = Array.isArray(u.host) ? u.host.join(".") : String(u.host ?? "");
  const proto = u.protocol ? `${u.protocol}://` : "";
  const port = u.port ? `:${u.port}` : "";
  const path = Array.isArray(u.path) ? "/" + u.path.map((p) => (isObj(p) ? String(p.value ?? "") : String(p))).join("/") : u.path ? "/" + String(u.path).replace(/^\//, "") : "/";
  if (!host && typeof u.raw === "string") {
    const r = readUrl(u.raw);
    return { ...r, query: Array.isArray(u.query) ? (u.query as KV[]) : r.query, pathVars: Array.isArray(u.variable) ? (u.variable as KV[]) : [] };
  }
  return { base: proto + host + port, path, query: Array.isArray(u.query) ? (u.query as KV[]) : [], pathVars: Array.isArray(u.variable) ? (u.variable as KV[]) : [] };
}

function securityFrom(auth: unknown, schemes: Doc): Doc[] | null {
  if (!isObj(auth) || !auth.type) return null;
  const type = String(auth.type);
  const params: Record<string, unknown> = {};
  const list = auth[type];
  if (Array.isArray(list)) {
    for (const kv of list as KV[]) if (kv.key) params[kv.key] = kv.value;
  } else if (isObj(list)) Object.assign(params, list);
  if (type === "noauth") return [];
  if (type === "bearer") {
    schemes.bearerAuth = { type: "http", scheme: "bearer" };
    return [{ bearerAuth: [] }];
  }
  if (type === "basic") {
    schemes.basicAuth = { type: "http", scheme: "basic" };
    return [{ basicAuth: [] }];
  }
  if (type === "digest") {
    schemes.digestAuth = { type: "http", scheme: "digest" };
    return [{ digestAuth: [] }];
  }
  if (type === "apikey") {
    const where = String(params.in ?? "header");
    const name = String(params.key ?? "X-API-Key");
    const id = `apiKey${where === "query" ? "Query" : "Header"}`;
    schemes[id] = { type: "apiKey", in: where === "query" ? "query" : "header", name };
    return [{ [id]: [] }];
  }
  if (type === "oauth2") {
    const tokenUrl = String(params.accessTokenUrl ?? "https://example.com/oauth/token");
    const authUrl = String(params.authUrl ?? "https://example.com/oauth/authorize");
    const grant = String(params.grant_type ?? "authorization_code");
    const flows: Doc =
      grant === "client_credentials"
        ? { clientCredentials: { tokenUrl, scopes: {} } }
        : grant === "password_credentials"
          ? { password: { tokenUrl, scopes: {} } }
          : grant === "implicit"
            ? { implicit: { authorizationUrl: authUrl, scopes: {} } }
            : { authorizationCode: { authorizationUrl: authUrl, tokenUrl, scopes: {} } };
    schemes.oauth2 = { type: "oauth2", flows };
    return [{ oauth2: [] }];
  }
  return null;
}

const SKIP_HEADERS = new Set(["content-type", "authorization", "accept", "content-length", "host", "user-agent", "cookie"]);

export function postmanToOpenApi(col: unknown, o: { examples: boolean; tagsFromFolders: boolean }): { doc: Doc; notes: string[]; ops: number } {
  if (!isObj(col) || !Array.isArray(col.item)) throw new Error("item");
  const notes: string[] = [];
  const info = isObj(col.info) ? col.info : {};
  const vars: Record<string, string> = {};
  for (const v of (Array.isArray(col.variable) ? col.variable : []) as KV[]) if (v.key) vars[v.key] = String(v.value ?? "");
  const schemes: Doc = {};
  const globalSec = securityFrom(col.auth, schemes);
  const paths: Record<string, Doc> = {};
  const servers = new Map<string, Doc>();
  const tags: { name: string; description?: string }[] = [];
  const opIds = new Set<string>();
  let ops = 0;

  const toServer = (base: string) => {
    if (!base) return;
    const used: Doc = {};
    const url = base.replace(/\{\{([^}]+)\}\}/g, (_, k: string) => {
      const v = vars[k];
      if (v !== undefined && !/\{\{/.test(v)) return v;
      used[k] = { default: v ?? "" };
      return `{${k}}`;
    });
    const full = /^[a-z]+:\/\//i.test(url) || url.startsWith("{") ? url : `https://${url}`;
    if (!servers.has(full)) servers.set(full, { url: full, ...(Object.keys(used).length ? { variables: used } : {}) });
  };

  const walk = (items: unknown[], folders: string[], inheritedAuth: unknown) => {
    for (const it of items) {
      if (!isObj(it)) continue;
      if (Array.isArray(it.item)) {
        const name = String(it.name ?? "Folder");
        if (o.tagsFromFolders && !folders.length && !tags.some((t) => t.name === name)) tags.push({ name, ...(desc(it.description) ? { description: desc(it.description) } : {}) });
        walk(it.item, [...folders, name], it.auth ?? inheritedAuth);
        continue;
      }
      const req = typeof it.request === "string" ? { url: it.request, method: "GET" } : it.request;
      if (!isObj(req)) continue;
      const method = String(req.method ?? "GET").toLowerCase();
      const url = readUrl(req.url);
      toServer(url.base);
      // :param and {{var}} in the path become {param}
      let path = url.path.replace(/\/+$/, "") || "/";
      const pathParams = new Set<string>();
      path = path
        .split("/")
        .map((seg) => {
          const m = /^:(.+)$/.exec(seg) ?? /^\{\{(.+)\}\}$/.exec(seg);
          if (m) {
            pathParams.add(m[1]);
            return `{${m[1]}}`;
          }
          return seg.replace(/\{\{([^}]+)\}\}/g, (_, k: string) => (pathParams.add(k), `{${k}}`));
        })
        .join("/");
      const op: Doc = { summary: String(it.name ?? `${method.toUpperCase()} ${path}`) };
      const d = desc(req.description) ?? desc(it.description);
      if (d) op.description = d;
      if (o.tagsFromFolders && folders.length) op.tags = [folders[0]];
      let id = camel(String(it.name ?? `${method} ${path}`));
      for (let n = 2; opIds.has(id); n++) id = `${camel(String(it.name ?? method))}${n}`;
      opIds.add(id);
      op.operationId = id;
      const params: Doc[] = [];
      for (const p of pathParams) {
        const pv = url.pathVars.find((v) => v.key === p);
        params.push({ name: p, in: "path", required: true, schema: { type: "string" }, ...(desc(pv?.description) ? { description: desc(pv?.description) } : {}), ...(o.examples && pv?.value ? { example: String(pv.value) } : {}) });
      }
      for (const q of url.query) {
        if (!q.key) continue;
        const isInt = /^-?\d+$/.test(String(q.value ?? ""));
        params.push({ name: q.key, in: "query", schema: { type: isInt ? "integer" : "string" }, ...(desc(q.description) ? { description: desc(q.description) } : {}), ...(o.examples && q.value !== undefined && q.value !== "" ? { example: isInt ? Number(q.value) : q.value } : {}) });
      }
      for (const h of (Array.isArray(req.header) ? req.header : []) as KV[]) {
        if (!h.key || SKIP_HEADERS.has(h.key.toLowerCase())) continue;
        params.push({ name: h.key, in: "header", schema: { type: "string" }, ...(desc(h.description) ? { description: desc(h.description) } : {}), ...(o.examples && h.value ? { example: h.value } : {}) });
      }
      if (params.length) op.parameters = params;

      // Body
      const body = isObj(req.body) ? req.body : null;
      if (body && body.mode && !body.disabled) {
        const content: Doc = {};
        if (body.mode === "raw" && typeof body.raw === "string" && body.raw.trim()) {
          const lang = isObj(body.options) && isObj(body.options.raw) ? String(body.options.raw.language ?? "") : "";
          const ctHeader = ((Array.isArray(req.header) ? req.header : []) as KV[]).find((h) => h.key?.toLowerCase() === "content-type")?.value;
          const parsed = lang === "json" || !lang ? parseBody(body.raw) : undefined;
          if (parsed !== undefined) content[String(ctHeader ?? "application/json")] = { schema: inferSchema(parsed), ...(o.examples ? { example: parsed } : {}) };
          else {
            const ct = String(ctHeader ?? (lang === "xml" ? "application/xml" : lang === "html" ? "text/html" : "text/plain"));
            content[ct] = { schema: { type: "string" }, ...(o.examples ? { example: body.raw } : {}) };
          }
        } else if (body.mode === "urlencoded" || body.mode === "formdata") {
          const list = ((body[body.mode as string] ?? []) as KV[]).filter((f) => f.key && !f.disabled);
          const props: Doc = {};
          for (const f of list) props[f.key!] = f.type === "file" ? { type: "string", format: "binary" } : { type: "string", ...(o.examples && f.value ? { example: f.value } : {}) };
          content[body.mode === "formdata" ? "multipart/form-data" : "application/x-www-form-urlencoded"] = { schema: { type: "object", properties: props } };
        } else if (body.mode === "graphql" && isObj(body.graphql)) {
          content["application/json"] = { schema: { type: "object", properties: { query: { type: "string" }, variables: { type: "object" } } }, ...(o.examples ? { example: { query: body.graphql.query, variables: parseBody(String(body.graphql.variables ?? "{}")) ?? {} } } : {}) };
        } else if (body.mode === "file") content["application/octet-stream"] = { schema: { type: "string", format: "binary" } };
        if (Object.keys(content).length) op.requestBody = { content };
      }

      // Responses from saved examples
      const responses: Doc = {};
      for (const r of (Array.isArray(it.response) ? it.response : []) as Doc[]) {
        const code = String(r.code ?? 200);
        if (responses[code]) continue;
        const resp: Doc = { description: String(r.status ?? r.name ?? "Response") };
        const ct = ((Array.isArray(r.header) ? r.header : []) as KV[]).find((h) => h.key?.toLowerCase() === "content-type");
        if (typeof r.body === "string" && r.body.trim()) {
          const parsed = parseBody(r.body);
          const type = String(ct?.value ?? (parsed !== undefined ? "application/json" : "text/plain")).split(";")[0];
          resp.content = { [type]: parsed !== undefined ? { schema: inferSchema(parsed), ...(o.examples ? { example: parsed } : {}) } : { schema: { type: "string" }, ...(o.examples ? { example: r.body } : {}) } };
        }
        responses[code] = resp;
      }
      if (!Object.keys(responses).length) responses["200"] = { description: "Successful response" };
      op.responses = responses;

      const sec = securityFrom(req.auth ?? it.auth ?? inheritedAuth, schemes);
      if (sec && JSON.stringify(sec) !== JSON.stringify(globalSec)) op.security = sec;

      paths[path] ??= {};
      if (paths[path][method]) notes.push(`Duplicate ${method.toUpperCase()} ${path}: kept the first ("${(paths[path][method] as Doc).summary}").`);
      else {
        paths[path][method] = op;
        ops++;
      }
    }
  };
  walk(col.item, [], col.auth);

  const doc: Doc = {
    openapi: "3.0.3",
    info: { title: String(info.name ?? "API"), ...(desc(info.description) ? { description: desc(info.description) } : {}), version: String(isObj(info.version) ? `${info.version.major ?? 1}.${info.version.minor ?? 0}.${info.version.patch ?? 0}` : (info.version ?? "1.0.0")) },
  };
  if (servers.size) doc.servers = [...servers.values()];
  if (tags.length) doc.tags = tags;
  if (globalSec?.length) doc.security = globalSec;
  doc.paths = paths;
  if (Object.keys(schemes).length) doc.components = { securitySchemes: schemes };
  if (!ops) notes.push("No requests found in the collection.");
  return { doc, notes, ops };
}
