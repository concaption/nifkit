// Postman Collection v2.0 / v2.1 helpers: flatten the item tree, resolve {{variables}}, inherit auth, build cURL.
import { shQuote } from "./curl";

type O = Record<string, unknown>;
const isObj = (v: unknown): v is O => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (v === undefined || v === null ? "" : typeof v === "string" ? v : JSON.stringify(v));

export type KV = { key: string; value: string; disabled?: boolean; type?: string; description?: string };
export type Auth = { type: string; params: KV[] } | null;
export type PmRequest = {
  id: string;
  name: string;
  path: string[];
  method: string;
  url: string;
  headers: KV[];
  query: KV[];
  body: { mode: string; raw?: string; language?: string; fields?: KV[]; graphql?: { query: string; variables: string }; file?: string } | null;
  auth: Auth;
  authFrom?: string;
  description: string;
  scripts: { listen: string; code: string }[];
  examples: { name: string; status: string; code?: number; body: string; headers: KV[] }[];
};
export type PmFolder = { id: string; name: string; description: string; children: (PmFolder | PmRequest)[] };
export type Collection = { name: string; description: string; schema: string; variables: KV[]; root: PmFolder; requests: PmRequest[]; scripts: { listen: string; code: string }[] };

const kvs = (v: unknown): KV[] => (Array.isArray(v) ? v.filter(isObj).map((x) => ({ key: str(x.key ?? x.name), value: str(x.value ?? x.src ?? ""), disabled: !!x.disabled, type: x.type ? String(x.type) : undefined, description: typeof x.description === "string" ? x.description : isObj(x.description) ? str(x.description.content) : undefined })) : []);
const desc = (d: unknown) => (typeof d === "string" ? d : isObj(d) ? str(d.content) : "");

function auth(a: unknown): Auth {
  if (!isObj(a) || typeof a.type !== "string") return null;
  if (a.type === "noauth") return { type: "noauth", params: [] };
  const raw = a[a.type];
  // v2.1: array of {key,value}; v2.0: object map
  const params = Array.isArray(raw) ? kvs(raw) : isObj(raw) ? Object.entries(raw).map(([key, value]) => ({ key, value: str(value) })) : [];
  return { type: a.type, params };
}

function urlOf(u: unknown): { raw: string; query: KV[] } {
  if (typeof u === "string") return { raw: u, query: [] };
  if (!isObj(u)) return { raw: "", query: [] };
  const query = kvs(u.query);
  let raw = str(u.raw);
  if (!raw) {
    const host = Array.isArray(u.host) ? u.host.join(".") : str(u.host);
    const path = Array.isArray(u.path) ? u.path.map((p) => (isObj(p) ? str(p.value) : str(p))).join("/") : str(u.path);
    raw = (u.protocol ? `${u.protocol}://` : "") + host + (u.port ? `:${u.port}` : "") + (path ? "/" + path.replace(/^\//, "") : "");
    const q = query.filter((x) => !x.disabled).map((x) => `${x.key}=${x.value}`);
    if (q.length) raw += "?" + q.join("&");
  }
  // path variables (:id) from url.variable
  for (const v of kvs(u.variable)) if (v.key && v.value) raw = raw.replace(new RegExp(`:${v.key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=/|$|\\?)`, "g"), v.value);
  return { raw, query };
}

const events = (e: unknown) => (Array.isArray(e) ? e.filter(isObj).map((x) => ({ listen: str(x.listen), code: Array.isArray((x.script as O)?.exec) ? ((x.script as O).exec as string[]).join("\n") : str((x.script as O)?.exec) })).filter((x) => x.code.trim()) : []);

export function parseCollection(j: unknown): Collection {
  if (!isObj(j) || !Array.isArray(j.item)) throw new Error("not-collection");
  const info = isObj(j.info) ? j.info : {};
  const requests: PmRequest[] = [];
  let n = 0;
  function walk(items: unknown[], path: string[], inherited: Auth, from: string): (PmFolder | PmRequest)[] {
    const out: (PmFolder | PmRequest)[] = [];
    for (const it of items) {
      if (!isObj(it)) continue;
      const name = str(it.name) || "(unnamed)";
      if (Array.isArray(it.item)) {
        const a = auth(it.auth);
        out.push({ id: `f${n++}`, name, description: desc(it.description), children: walk(it.item, [...path, name], a ?? inherited, a ? name : from) });
        continue;
      }
      const rq = typeof it.request === "string" ? { url: it.request, method: "GET" } : isObj(it.request) ? it.request : null;
      if (!rq) continue;
      const u = urlOf(rq.url);
      const b = isObj(rq.body) ? rq.body : null;
      let body: PmRequest["body"] = null;
      if (b && typeof b.mode === "string" && !b.disabled) {
        const m = b.mode;
        if (m === "raw") body = { mode: m, raw: str(b.raw), language: str(((b.options as O)?.raw as O)?.language) || undefined };
        else if (m === "urlencoded" || m === "formdata") body = { mode: m, fields: kvs(b[m]) };
        else if (m === "graphql") body = { mode: m, graphql: { query: str((b.graphql as O)?.query), variables: str((b.graphql as O)?.variables) } };
        else if (m === "file") body = { mode: m, file: str((b.file as O)?.src) };
      }
      const own = auth(rq.auth);
      const r: PmRequest = {
        id: `r${n++}`,
        name,
        path,
        method: str(rq.method || "GET").toUpperCase(),
        url: u.raw,
        query: u.query,
        headers: kvs(rq.header),
        body,
        auth: own ?? inherited,
        authFrom: own ? undefined : from,
        description: desc(rq.description ?? it.description),
        scripts: events(it.event),
        examples: (Array.isArray(it.response) ? it.response : []).filter(isObj).map((x) => ({ name: str(x.name), status: str(x.status), code: typeof x.code === "number" ? x.code : undefined, body: str(x.body), headers: kvs(x.header) })),
      };
      requests.push(r);
      out.push(r);
    }
    return out;
  }
  const rootAuth = auth(j.auth);
  const root: PmFolder = { id: "root", name: str(info.name), description: desc(info.description), children: walk(j.item, [], rootAuth, "collection") };
  return { name: str(info.name), description: desc(info.description), schema: str(info.schema), variables: kvs(j.variable), root, requests, scripts: events(j.event) };
}

const VAR = /\{\{\s*([^{}]+?)\s*\}\}/g;
export function sub(s: string, vars: Map<string, string>, missing?: Set<string>) {
  return s.replace(VAR, (m, k: string) => {
    if (vars.has(k)) return vars.get(k)!;
    if (k.startsWith("$")) return m; // dynamic variables ($guid, $timestamp) stay
    missing?.add(k);
    return m;
  });
}

/** Resolved request: url, headers (with auth applied), body string or form fields. */
export function resolve(r: PmRequest, vars: Map<string, string>) {
  const missing = new Set<string>();
  const s = (x: string) => sub(x, vars, missing);
  let url = s(r.url);
  const headers: [string, string][] = r.headers.filter((h) => !h.disabled && h.key).map((h) => [s(h.key), s(h.value)]);
  const p = (k: string) => s(r.auth?.params.find((x) => x.key === k)?.value ?? "");
  let user: string | undefined;
  if (r.auth) {
    if (r.auth.type === "bearer") headers.push(["Authorization", `Bearer ${p("token")}`]);
    else if (r.auth.type === "basic") user = `${p("username")}:${p("password")}`;
    else if (r.auth.type === "apikey") {
      const where = p("in") || "header";
      if (where === "query") url += (url.includes("?") ? "&" : "?") + `${encodeURIComponent(p("key"))}=${encodeURIComponent(p("value"))}`;
      else headers.push([p("key") || "X-API-Key", p("value")]);
    } else if (r.auth.type === "oauth2") {
      const tok = p("accessToken");
      if (tok) headers.push(["Authorization", `${p("headerPrefix") || "Bearer"} ${tok}`]);
    }
  }
  let body: string | null = null;
  let form: [string, string, "text" | "file"][] | undefined;
  const has = (k: string) => headers.some(([h]) => h.toLowerCase() === k);
  if (r.body) {
    if (r.body.mode === "raw") {
      body = s(r.body.raw ?? "");
      if (!has("content-type") && r.body.language === "json") headers.push(["Content-Type", "application/json"]);
      if (!has("content-type") && r.body.language === "xml") headers.push(["Content-Type", "application/xml"]);
    } else if (r.body.mode === "urlencoded") {
      body = (r.body.fields ?? []).filter((f) => !f.disabled).map((f) => `${encodeURIComponent(s(f.key))}=${encodeURIComponent(s(f.value))}`).join("&").replace(/%7B%7B/gi, "{{").replace(/%7D%7D/gi, "}}");
      if (!has("content-type")) headers.push(["Content-Type", "application/x-www-form-urlencoded"]);
    } else if (r.body.mode === "formdata") form = (r.body.fields ?? []).filter((f) => !f.disabled).map((f) => [s(f.key), s(f.value), f.type === "file" ? "file" : "text"]);
    else if (r.body.mode === "graphql") {
      let variables: unknown = undefined;
      try {
        variables = r.body.graphql?.variables ? JSON.parse(s(r.body.graphql.variables)) : undefined;
      } catch {
        variables = s(r.body.graphql?.variables ?? "");
      }
      body = JSON.stringify({ query: s(r.body.graphql?.query ?? ""), variables });
      if (!has("content-type")) headers.push(["Content-Type", "application/json"]);
    }
  }
  return { url, headers, body, form, user, missing: [...missing] };
}

export function curlOf(r: PmRequest, vars: Map<string, string>) {
  const x = resolve(r, vars);
  const parts = ["curl"];
  if (r.method !== "GET" || r.body?.mode === "file") parts.push("-X " + r.method);
  parts.push(shQuote(x.url));
  if (x.user) parts.push("-u " + shQuote(x.user));
  for (const [k, v] of x.headers) parts.push("-H " + shQuote(`${k}: ${v}`));
  if (x.form) for (const [k, v, t] of x.form) parts.push("-F " + shQuote(`${k}=${t === "file" ? "@" + v : v}`));
  else if (x.body !== null && x.body !== "") parts.push("--data-raw " + shQuote(x.body));
  else if (r.body?.mode === "file" && r.body.file) parts.push("--data-binary " + shQuote("@" + r.body.file));
  const urlAt = parts.findIndex((x, i) => i > 0 && !x.startsWith("-"));
  return [parts.slice(0, urlAt + 1).join(" "), ...parts.slice(urlAt + 1)].join(" \\\n  ");
}
