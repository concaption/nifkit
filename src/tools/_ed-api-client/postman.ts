// Postman Collection v2.0 / v2.1 and environment JSON: import and export. Scripts are kept as text.
import { paramsFromUrl, syncPathVars } from "./prepare";
import { kv, newAuth, newCollection, newRequest, uid, type Auth, type Body, type Collection, type Env, type KV, type Node, type Request } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

const str = (v: unknown) => (v === undefined || v === null ? "" : typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v));

function kvList(list: Any): KV[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((x) => x && typeof x === "object")
    .map((x) => kv(str(x.key), str(x.value), !x.disabled && x.enabled !== false, { desc: typeof x.description === "string" ? x.description : x.description?.content ?? "", secret: x.type === "secret" }));
}

/** v2.1 stores auth params as [{key, value}], v2.0 as an object. */
function authParams(p: Any): Record<string, string> {
  if (!p) return {};
  if (Array.isArray(p)) return Object.fromEntries(p.map((x: Any) => [x.key, str(x.value)]));
  return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, str(v)]));
}

export function importAuth(a: Any, fallback: Auth["type"]): Auth {
  const out = newAuth(fallback);
  if (!a) return out;
  if (a.type === "noauth") return newAuth("none");
  const p = authParams(a[a.type]);
  switch (a.type) {
    case "bearer":
      return { ...out, type: "bearer", bearer: p.token ?? "" };
    case "basic":
      return { ...out, type: "basic", user: p.username ?? "", pass: p.password ?? "" };
    case "apikey":
      return { ...out, type: "apikey", keyName: p.key ?? "X-API-Key", keyValue: p.value ?? "", keyIn: p.in === "query" ? "query" : "header" };
    case "oauth2":
      return {
        ...out,
        type: "oauth2",
        oauth: {
          ...out.oauth,
          accessToken: p.accessToken ?? "",
          prefix: p.headerPrefix ?? "Bearer",
          addTo: p.addTokenTo === "queryParams" ? "query" : "header",
          tokenUrl: p.accessTokenUrl ?? "",
          authUrl: p.authUrl ?? "",
          clientId: p.clientId ?? "",
          clientSecret: p.clientSecret ?? "",
          scope: p.scope ?? "",
          redirectUri: p.redirect_uri ?? "",
          grant: p.grant_type === "client_credentials" ? "client_credentials" : p.grant_type === "authorization_code_with_pkce" ? "pkce" : "manual",
          clientAuth: p.client_authentication === "header" ? "basic" : "body",
        },
      };
    default:
      return out;
  }
}

function scriptOf(events: Any, listen: string): string {
  if (!Array.isArray(events)) return "";
  const e = events.find((x: Any) => x?.listen === listen);
  const exec = e?.script?.exec;
  return Array.isArray(exec) ? exec.join("\n") : str(exec);
}

function urlOf(u: Any): { raw: string; pathVars: KV[] } {
  if (!u) return { raw: "", pathVars: [] };
  if (typeof u === "string") return { raw: u, pathVars: [] };
  let raw = str(u.raw);
  if (!raw) {
    const host = Array.isArray(u.host) ? u.host.join(".") : str(u.host);
    const path = Array.isArray(u.path) ? u.path.map((p: Any) => (typeof p === "string" ? p : str(p?.value))).join("/") : str(u.path);
    raw = `${u.protocol ? `${u.protocol}://` : ""}${host}${u.port ? `:${u.port}` : ""}${path ? `/${path}` : ""}`;
    const q = Array.isArray(u.query) ? u.query.filter((x: Any) => !x.disabled) : [];
    if (q.length) raw += "?" + q.map((x: Any) => (x.value === null || x.value === undefined ? str(x.key) : `${str(x.key)}=${str(x.value)}`)).join("&");
  }
  return { raw, pathVars: kvList(u.variable) };
}

function importBody(b: Any, req: Request) {
  const body: Body = req.body;
  if (!b || !b.mode || b.disabled) return;
  if (b.mode === "raw") {
    const lang = b.options?.raw?.language;
    const text = str(b.raw);
    const ct = req.headers.find((h) => h.key.toLowerCase() === "content-type")?.value ?? "";
    if (lang === "json" || (!lang && /json/i.test(ct))) {
      body.mode = "json";
      body.json = text;
    } else {
      body.mode = "raw";
      body.raw = text;
      body.rawLang = lang === "xml" ? "xml" : lang === "html" ? "html" : lang === "javascript" ? "javascript" : /xml/i.test(ct) ? "xml" : "text";
    }
  } else if (b.mode === "urlencoded") {
    body.mode = "urlencoded";
    body.urlencoded = kvList(b.urlencoded);
  } else if (b.mode === "formdata") {
    body.mode = "formdata";
    body.formdata = (Array.isArray(b.formdata) ? b.formdata : []).map((x: Any) =>
      x.type === "file"
        ? kv(str(x.key), "", !x.disabled, { type: "file", file: null, fileName: (Array.isArray(x.src) ? x.src[0] : str(x.src)).split(/[\\/]/).pop() || "", desc: str(x.description) })
        : kv(str(x.key), str(x.value), !x.disabled, { type: "text", desc: str(x.description) }),
    );
  } else if (b.mode === "file") {
    body.mode = "binary";
    body.binaryName = str(b.file?.src).split(/[\\/]/).pop() || "";
  } else if (b.mode === "graphql") {
    body.mode = "graphql";
    body.gqlQuery = str(b.graphql?.query);
    body.gqlVars = str(b.graphql?.variables);
  }
}

function importItem(it: Any): Node {
  if (Array.isArray(it.item)) {
    return {
      kind: "folder",
      id: uid(),
      name: str(it.name) || "Folder",
      items: it.item.map(importItem),
      auth: importAuth(it.auth, "inherit"),
      pre: scriptOf(it.event, "prerequest"),
      test: scriptOf(it.event, "test"),
      desc: str(typeof it.description === "object" ? it.description?.content : it.description),
      open: false,
    };
  }
  const r = it.request ?? {};
  const rq = typeof r === "string" ? { url: r, method: "GET" } : r;
  const u = urlOf(rq.url);
  const req = newRequest({
    name: str(it.name) || u.raw || "Request",
    method: str(rq.method || "GET").toUpperCase(),
    url: u.raw,
    headers: kvList(Array.isArray(rq.header) ? rq.header : []),
    auth: importAuth(rq.auth, "inherit"),
    pre: scriptOf(it.event, "prerequest"),
    test: scriptOf(it.event, "test"),
    desc: str(typeof rq.description === "object" ? rq.description?.content : rq.description),
  });
  importBody(rq.body, req);
  // Disabled query rows live only in the url object.
  req.params = paramsFromUrl(req.url, []);
  if (rq.url && typeof rq.url === "object" && Array.isArray(rq.url.query)) {
    for (const q of rq.url.query) if (q.disabled) req.params.push(kv(str(q.key), str(q.value), false, { desc: str(q.description) }));
    req.params.forEach((p) => {
      const src = rq.url.query.find((q: Any) => str(q.key) === p.key && !q.disabled);
      if (src?.description) p.desc = str(typeof src.description === "object" ? src.description.content : src.description);
    });
  }
  req.pathVars = syncPathVars(req.url, u.pathVars);
  return { kind: "request", ...req };
}

export function isPostmanCollection(j: Any) {
  return !!j && typeof j === "object" && j.info && Array.isArray(j.item);
}

export function importCollection(j: Any): Collection {
  const col = newCollection(str(j.info?.name) || "Imported collection", j.item.map(importItem));
  col.auth = importAuth(j.auth, "none");
  if (col.auth.type === "inherit") col.auth.type = "none";
  col.vars = kvList(j.variable);
  col.pre = scriptOf(j.event, "prerequest");
  col.test = scriptOf(j.event, "test");
  col.desc = str(typeof j.info?.description === "object" ? j.info.description.content : j.info?.description);
  return col;
}

export function isPostmanEnv(j: Any) {
  return !!j && typeof j === "object" && Array.isArray(j.values) && !j.info;
}

export function importEnv(j: Any): Env {
  return { id: uid(), name: str(j.name) || "Imported environment", vars: kvList(j.values) };
}

// ---------------------------------------------------------------- export (v2.1)

function exportAuth(a: Auth): Any {
  const p = (o: Record<string, string>) => Object.entries(o).map(([key, value]) => ({ key, value, type: "string" }));
  switch (a.type) {
    case "inherit":
      return undefined;
    case "none":
      return { type: "noauth" };
    case "bearer":
      return { type: "bearer", bearer: p({ token: a.bearer }) };
    case "basic":
      return { type: "basic", basic: p({ username: a.user, password: a.pass }) };
    case "apikey":
      return { type: "apikey", apikey: p({ key: a.keyName, value: a.keyValue, in: a.keyIn }) };
    case "oauth2": {
      const o = a.oauth;
      return {
        type: "oauth2",
        oauth2: p({
          accessToken: o.accessToken,
          headerPrefix: o.prefix,
          addTokenTo: o.addTo === "query" ? "queryParams" : "header",
          grant_type: o.grant === "client_credentials" ? "client_credentials" : o.grant === "pkce" ? "authorization_code_with_pkce" : "authorization_code",
          accessTokenUrl: o.tokenUrl,
          authUrl: o.authUrl,
          clientId: o.clientId,
          clientSecret: o.clientSecret,
          scope: o.scope,
          redirect_uri: o.redirectUri,
          client_authentication: o.clientAuth === "basic" ? "header" : "body",
        }),
      };
    }
  }
}

const exec = (code: string) => code.split("\n");
function events(pre: string, test: string) {
  const ev: Any[] = [];
  if (pre.trim()) ev.push({ listen: "prerequest", script: { type: "text/javascript", exec: exec(pre) } });
  if (test.trim()) ev.push({ listen: "test", script: { type: "text/javascript", exec: exec(test) } });
  return ev.length ? ev : undefined;
}
const kvOut = (l: KV[]) => l.filter((x) => x.key || x.value).map((x) => ({ key: x.key, value: x.value, ...(x.on ? {} : { disabled: true }), ...(x.desc ? { description: x.desc } : {}) }));

function exportBody(r: Request): Any {
  const b = r.body;
  switch (b.mode) {
    case "none":
      return undefined;
    case "json":
      return { mode: "raw", raw: b.json, options: { raw: { language: "json" } } };
    case "raw":
      return { mode: "raw", raw: b.raw, options: { raw: { language: b.rawLang } } };
    case "urlencoded":
      return { mode: "urlencoded", urlencoded: kvOut(b.urlencoded) };
    case "formdata":
      return {
        mode: "formdata",
        formdata: b.formdata.filter((x) => x.key).map((x) => (x.type === "file" ? { key: x.key, type: "file", src: x.fileName ?? "", ...(x.on ? {} : { disabled: true }) } : { key: x.key, value: x.value, type: "text", ...(x.on ? {} : { disabled: true }) })),
      };
    case "binary":
      return { mode: "file", file: { src: b.binaryName } };
    case "graphql":
      return { mode: "graphql", graphql: { query: b.gqlQuery, variables: b.gqlVars } };
  }
}

function exportUrl(r: Request): Any {
  const q = r.url.indexOf("?");
  const base = q < 0 ? r.url.split("#")[0] : r.url.slice(0, q);
  const m = base.match(/^(?:([a-z][\w+.-]*):\/\/)?([^/]*)(\/.*)?$/i);
  const out: Any = { raw: r.url };
  if (m) {
    if (m[1]) out.protocol = m[1];
    if (m[2]) out.host = m[2].split(".");
    if (m[3]) out.path = m[3].slice(1).split("/");
  }
  if (r.params.length) out.query = kvOut(r.params);
  if (r.pathVars.length) out.variable = r.pathVars.map((v) => ({ key: v.key, value: v.value }));
  return out;
}

function exportNode(n: Node): Any {
  if (n.kind === "folder") return { name: n.name, item: n.items.map(exportNode), ...(n.desc ? { description: n.desc } : {}), auth: exportAuth(n.auth), event: events(n.pre, n.test) };
  return {
    name: n.name,
    event: events(n.pre, n.test),
    request: { method: n.method, header: kvOut(n.headers), body: exportBody(n), url: exportUrl(n), auth: exportAuth(n.auth), ...(n.desc ? { description: n.desc } : {}) },
    response: [],
  };
}

export function exportCollection(c: Collection): string {
  const j = {
    info: { _postman_id: c.id, name: c.name, description: c.desc || undefined, schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json" },
    item: c.items.map(exportNode),
    auth: exportAuth(c.auth),
    event: events(c.pre, c.test),
    variable: c.vars.filter((v) => v.key).map((v) => ({ key: v.key, value: v.value, ...(v.on ? {} : { disabled: true }), ...(v.secret ? { type: "secret" } : {}) })),
  };
  return JSON.stringify(j, null, 2);
}

export function exportEnv(e: { id: string; name: string; vars: KV[] }, scope: "environment" | "globals" = "environment"): string {
  return JSON.stringify(
    {
      id: e.id,
      name: e.name,
      values: e.vars.filter((v) => v.key).map((v) => ({ key: v.key, value: v.value, type: v.secret ? "secret" : "default", enabled: v.on })),
      _postman_variable_scope: scope,
      _postman_exported_using: "Nifkit API client",
    },
    null,
    2,
  );
}
