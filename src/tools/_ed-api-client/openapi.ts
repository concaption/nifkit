// OpenAPI 3.x / Swagger 2.0 (JSON or YAML) and HAR files, turned into a collection.
import { paramsFromUrl, syncPathVars } from "./prepare";
import { kv, newAuth, newCollection, newRequest, uid, type Auth, type Collection, type KV, type Node } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

export const isOpenApi = (j: Any) => !!j && typeof j === "object" && (typeof j.openapi === "string" || j.swagger === "2.0" || j.swagger === 2) && j.paths;
export const isHar = (j: Any) => !!j && typeof j === "object" && j.log && Array.isArray(j.log.entries);

function deref(root: Any, v: Any, depth = 0): Any {
  if (!v || typeof v !== "object" || depth > 20) return v;
  if (typeof v.$ref === "string" && v.$ref.startsWith("#/")) {
    const target = v.$ref
      .slice(2)
      .split("/")
      .reduce((o: Any, k: string) => (o ? o[k.replace(/~1/g, "/").replace(/~0/g, "~")] : undefined), root);
    return deref(root, target, depth + 1);
  }
  return v;
}

/** A plausible example value for a JSON schema. */
function sample(root: Any, schema: Any, depth = 0): unknown {
  const s = deref(root, schema);
  if (!s || depth > 8) return null;
  if (s.example !== undefined) return s.example;
  if (s.default !== undefined) return s.default;
  if (Array.isArray(s.enum) && s.enum.length) return s.enum[0];
  if (s.allOf) return Object.assign({}, ...s.allOf.map((x: Any) => sample(root, x, depth + 1)).filter((x: unknown) => x && typeof x === "object"));
  if (s.oneOf || s.anyOf) return sample(root, (s.oneOf ?? s.anyOf)[0], depth + 1);
  const type = Array.isArray(s.type) ? s.type.find((x: string) => x !== "null") : s.type;
  if (type === "object" || s.properties) {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(s.properties ?? {})) o[k] = sample(root, v, depth + 1);
    return o;
  }
  if (type === "array") return [sample(root, s.items, depth + 1)];
  if (type === "integer" || type === "number") return 0;
  if (type === "boolean") return true;
  if (type === "string") {
    const f = s.format;
    return f === "date-time" ? new Date(0).toISOString() : f === "date" ? "2024-01-01" : f === "email" ? "user@example.com" : f === "uuid" ? "00000000-0000-0000-0000-000000000000" : f === "uri" ? "https://example.com" : "string";
  }
  return null;
}

const asStr = (v: unknown) => (v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

function securityAuth(root: Any, req: Any[] | undefined, v3: boolean): Auth | null {
  const schemes = v3 ? root.components?.securitySchemes : root.securityDefinitions;
  if (!schemes || !req || !req.length) return null;
  const name = Object.keys(req[0] ?? {})[0];
  const s = deref(root, schemes[name]);
  if (!s) return null;
  const a = newAuth("none");
  if ((s.type === "http" && s.scheme?.toLowerCase() === "bearer") || s.type === "oauth2" || s.type === "openIdConnect") {
    if (s.type === "oauth2") {
      const flows = s.flows ?? {};
      const cc = flows.clientCredentials ?? (s.flow === "application" ? s : null);
      const ac = flows.authorizationCode ?? (s.flow === "accessCode" ? s : null);
      return { ...a, type: "oauth2", oauth: { ...a.oauth, grant: cc ? "client_credentials" : ac ? "pkce" : "manual", tokenUrl: (cc ?? ac)?.tokenUrl ?? "", authUrl: ac?.authorizationUrl ?? "", accessToken: "{{accessToken}}" } };
    }
    return { ...a, type: "bearer", bearer: "{{bearerToken}}" };
  }
  if ((s.type === "http" && s.scheme?.toLowerCase() === "basic") || s.type === "basic") return { ...a, type: "basic", user: "{{username}}", pass: "{{password}}" };
  if (s.type === "apiKey") return { ...a, type: "apikey", keyName: s.name ?? "X-API-Key", keyValue: "{{apiKey}}", keyIn: s.in === "query" ? "query" : "header" };
  return null;
}

export function importOpenApi(root: Any): Collection {
  const v3 = typeof root.openapi === "string";
  let base = "";
  if (v3) {
    const sv = root.servers?.[0];
    base = sv?.url ?? "";
    for (const [k, v] of Object.entries<Any>(sv?.variables ?? {})) base = base.replace(`{${k}}`, asStr(v.default));
  } else {
    const scheme = root.schemes?.includes("https") ? "https" : root.schemes?.[0] ?? "https";
    base = root.host ? `${scheme}://${root.host}${root.basePath ?? ""}` : root.basePath ?? "";
  }
  base = base.replace(/\/$/, "");
  const col = newCollection(asStr(root.info?.title) || "OpenAPI import");
  col.desc = asStr(root.info?.description);
  col.vars = [kv("baseUrl", base || "https://api.example.com")];
  col.auth = securityAuth(root, root.security, v3) ?? newAuth("none");
  const folders = new Map<string, Node & { kind: "folder" }>();
  const loose: Node[] = [];
  const METHODS = ["get", "post", "put", "patch", "delete", "head", "options"];

  for (const [path, itemRaw] of Object.entries<Any>(root.paths ?? {})) {
    const item = deref(root, itemRaw);
    for (const m of METHODS) {
      const op = item?.[m];
      if (!op) continue;
      const params: Any[] = [...(item.parameters ?? []), ...(op.parameters ?? [])].map((p) => deref(root, p));
      const url = "{{baseUrl}}" + path.replace(/\{([^}]+)\}/g, ":$1");
      const req = newRequest({ name: asStr(op.summary) || asStr(op.operationId) || `${m.toUpperCase()} ${path}`, method: m.toUpperCase(), url, desc: asStr(op.description) });
      const ex = (p: Any) => asStr(p.example ?? p.schema?.example ?? p.schema?.default ?? p.default ?? (p.schema?.enum ?? p.enum)?.[0] ?? "");
      const q: KV[] = [];
      for (const p of params) {
        if (p.in === "query") q.push(kv(p.name, ex(p), !!p.required, { desc: asStr(p.description) }));
        if (p.in === "header") req.headers.push(kv(p.name, ex(p), !!p.required, { desc: asStr(p.description) }));
      }
      const on = q.filter((x) => x.on);
      if (on.length) req.url += "?" + on.map((x) => `${x.key}=${x.value}`).join("&");
      req.params = [...paramsFromUrl(req.url, []), ...q.filter((x) => !x.on)];
      req.params.forEach((p) => (p.desc = q.find((x) => x.key === p.key)?.desc ?? p.desc));
      req.pathVars = syncPathVars(req.url, params.filter((p) => p.in === "path").map((p) => kv(p.name, ex(p), true, { desc: asStr(p.description) })));

      // Body
      if (v3 && op.requestBody) {
        const rb = deref(root, op.requestBody);
        const content = rb?.content ?? {};
        const type = Object.keys(content).find((t) => t.includes("json")) ?? Object.keys(content)[0];
        const media = type ? content[type] : null;
        const value = media?.example ?? (media?.examples ? deref(root, Object.values<Any>(media.examples)[0])?.value : undefined) ?? sample(root, media?.schema);
        if (type?.includes("json")) {
          req.body.mode = "json";
          req.body.json = JSON.stringify(value ?? {}, null, 2);
        } else if (type === "application/x-www-form-urlencoded" || type === "multipart/form-data") {
          const props = deref(root, media?.schema)?.properties ?? {};
          const rows = Object.entries<Any>(props).map(([k, s]) => {
            const ds = deref(root, s);
            return type === "multipart/form-data" && ds?.format === "binary" ? kv(k, "", true, { type: "file", file: null, fileName: "" }) : kv(k, asStr(sample(root, ds)), true, { type: "text" });
          });
          if (type === "multipart/form-data") (req.body.mode = "formdata"), (req.body.formdata = rows);
          else (req.body.mode = "urlencoded"), (req.body.urlencoded = rows);
        } else if (type) {
          req.body.mode = type.includes("octet") ? "binary" : "raw";
          req.body.raw = typeof value === "string" ? value : "";
          req.body.rawLang = type.includes("xml") ? "xml" : "text";
        }
        if (type && !type.includes("form")) req.headers.push(kv("Content-Type", type));
      } else if (!v3) {
        const bp = params.find((p) => p.in === "body");
        const fd = params.filter((p) => p.in === "formData");
        if (bp) {
          req.body.mode = "json";
          req.body.json = JSON.stringify(sample(root, bp.schema) ?? {}, null, 2);
        } else if (fd.length) {
          const multi = fd.some((p) => p.type === "file") || (op.consumes ?? root.consumes ?? []).includes("multipart/form-data");
          const rows = fd.map((p) => (p.type === "file" ? kv(p.name, "", true, { type: "file", file: null, fileName: "" }) : kv(p.name, ex(p), true, { type: "text" })));
          if (multi) (req.body.mode = "formdata"), (req.body.formdata = rows);
          else (req.body.mode = "urlencoded"), (req.body.urlencoded = rows);
        }
      }
      const accept = v3 ? Object.keys(deref(root, op.responses?.["200"] ?? op.responses?.["201"])?.content ?? {})[0] : (op.produces ?? root.produces)?.[0];
      if (accept) req.headers.push(kv("Accept", accept));
      const opAuth = op.security ? securityAuth(root, op.security, v3) : null;
      if (op.security && op.security.length === 0) req.auth = newAuth("none");
      else if (opAuth && JSON.stringify(opAuth) !== JSON.stringify(col.auth)) req.auth = opAuth;

      const node: Node = { kind: "request", ...req };
      const tag = op.tags?.[0];
      if (tag) {
        if (!folders.has(tag)) {
          const f: Node & { kind: "folder" } = { kind: "folder", id: uid(), name: tag, items: [], auth: newAuth("inherit"), pre: "", test: "", desc: "", open: false };
          folders.set(tag, f);
        }
        folders.get(tag)!.items.push(node);
      } else loose.push(node);
    }
  }
  col.items = [...folders.values(), ...loose];
  return col;
}

const SKIP_HAR = new Set([":authority", ":method", ":path", ":scheme", "content-length", "host", "connection", "accept-encoding"]);

export function importHar(j: Any, name: string): Collection {
  const col = newCollection(name || "HAR import");
  for (const e of j.log.entries) {
    const r = e.request;
    if (!r?.url) continue;
    const u = String(r.url);
    let label = u;
    try {
      const p = new URL(u);
      label = p.host + p.pathname;
    } catch {}
    const req = newRequest({ name: `${r.method} ${label}`.slice(0, 100), method: String(r.method || "GET").toUpperCase(), url: u, auth: newAuth("none") });
    req.headers = (r.headers ?? []).filter((h: Any) => !SKIP_HAR.has(String(h.name).toLowerCase())).map((h: Any) => kv(h.name, h.value));
    req.params = paramsFromUrl(u, []);
    const pd = r.postData;
    if (pd) {
      const mt = String(pd.mimeType ?? "").toLowerCase();
      if (Array.isArray(pd.params) && pd.params.length && mt.includes("multipart")) {
        req.body.mode = "formdata";
        req.body.formdata = pd.params.map((p: Any) => (p.fileName ? kv(p.name, "", true, { type: "file", file: null, fileName: p.fileName }) : kv(p.name, p.value ?? "", true, { type: "text" })));
        req.headers = req.headers.filter((h) => h.key.toLowerCase() !== "content-type");
      } else if (mt.includes("x-www-form-urlencoded")) {
        req.body.mode = "urlencoded";
        req.body.urlencoded = Array.isArray(pd.params) && pd.params.length ? pd.params.map((p: Any) => kv(decodeURIComponent(p.name), decodeURIComponent(String(p.value ?? "").replace(/\+/g, " ")))) : String(pd.text ?? "").split("&").filter(Boolean).map((s) => kv(...(s.split("=").map((x) => decodeURIComponent(x.replace(/\+/g, " "))) as [string, string])));
      } else if (mt.includes("json")) {
        req.body.mode = "json";
        try {
          req.body.json = JSON.stringify(JSON.parse(pd.text), null, 2);
        } catch {
          req.body.json = String(pd.text ?? "");
        }
      } else if (pd.text) {
        req.body.mode = "raw";
        req.body.raw = String(pd.text);
        req.body.rawLang = mt.includes("xml") ? "xml" : mt.includes("html") ? "html" : "text";
      }
    }
    col.items.push({ kind: "request", ...req });
  }
  return col;
}
