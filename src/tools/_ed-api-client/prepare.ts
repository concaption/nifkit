// Turning a saved request into something fetch() can send: query/URL sync, path variables, auth inheritance,
// variable substitution and body encoding. The `Spec` it produces also feeds the code generators.
import type { Auth, KV, Request } from "./types";
import { kv } from "./types";
import type { Container } from "./tree";
import { resolve, type VarScope } from "./vars";

// ---------------------------------------------------------------- URL <-> params

/** Split a raw URL into base, query string and hash without touching encoding (it may contain {{vars}}). */
export function splitUrl(url: string): { base: string; query: string | null; hash: string } {
  let rest = url;
  let hash = "";
  const h = rest.indexOf("#");
  if (h >= 0) {
    hash = rest.slice(h);
    rest = rest.slice(0, h);
  }
  const q = rest.indexOf("?");
  if (q < 0) return { base: rest, query: null, hash };
  return { base: rest.slice(0, q), query: rest.slice(q + 1), hash };
}

export function parseQuery(q: string): [string, string][] {
  if (!q) return [];
  return q
    .split("&")
    .filter((p) => p !== "")
    .map((p) => {
      const i = p.indexOf("=");
      return i < 0 ? [p, ""] : [p.slice(0, i), p.slice(i + 1)];
    });
}

/** New params list after the URL was edited: enabled rows follow the URL, disabled rows stay. */
export function paramsFromUrl(url: string, old: KV[]): KV[] {
  const pairs = parseQuery(splitUrl(url).query ?? "");
  const out: KV[] = [];
  let i = 0;
  for (const row of old) {
    if (!row.on) {
      out.push(row);
      continue;
    }
    const p = pairs[i++];
    if (!p) continue;
    out.push(row.key === p[0] && row.value === p[1] ? row : { ...row, key: p[0], value: p[1] });
  }
  for (; i < pairs.length; i++) out.push(kv(pairs[i][0], pairs[i][1]));
  return out;
}

/** New URL after the params table was edited. */
export function urlFromParams(url: string, params: KV[]): string {
  const { base, hash } = splitUrl(url);
  const on = params.filter((p) => p.on && (p.key || p.value));
  if (!on.length) return base + hash;
  return `${base}?${on.map((p) => (p.value === "" ? p.key : `${p.key}=${p.value}`)).join("&")}${hash}`;
}

const PATH_VAR = /(?:^|\/):([A-Za-z_][\w.-]*)/g;

/** Path variables (`/users/:id`) in the URL's path part. */
export function pathVarNames(url: string): string[] {
  let { base } = splitUrl(url);
  base = base.replace(/^[a-z][\w+.-]*:\/\/[^/]*/i, "");
  const out: string[] = [];
  for (const m of base.matchAll(PATH_VAR)) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}

export function syncPathVars(url: string, old: KV[]): KV[] {
  const names = pathVarNames(url);
  return names.map((n) => old.find((v) => v.key === n) ?? kv(n, ""));
}

// ---------------------------------------------------------------- auth

/** The auth that applies: the request's own, or the nearest folder / collection one when set to inherit. */
export function effectiveAuth(req: { auth: Auth }, chain: Container[]): Auth {
  if (req.auth.type !== "inherit") return req.auth;
  for (let i = chain.length - 1; i >= 0; i--) if (chain[i].auth.type !== "inherit") return chain[i].auth;
  return { ...req.auth, type: "none" };
}

export function b64(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

// ---------------------------------------------------------------- spec

export type SpecBody =
  | { type: "text"; text: string; contentType: string }
  | { type: "urlencoded"; fields: [string, string][] }
  | { type: "multipart"; fields: { key: string; value?: string; fileName?: string; file?: Blob | null; contentType?: string }[] }
  | { type: "binary"; fileName: string; file: Blob | null; contentType: string };

export type Spec = { method: string; url: string; headers: [string, string][]; body: SpecBody | null; bodyDropped: boolean };

/** What a pre-request script can see and change. */
export type Draft = { method: string; url: string; headers: [string, string][]; body: string | null };

export function draftOf(r: Request): Draft {
  return { method: r.method, url: r.url, headers: r.headers.filter((h) => h.on && h.key.trim()).map((h) => [h.key.trim(), h.value]), body: rawBody(r) };
}

/** The request body as one string, for the body modes that have one. */
export function rawBody(r: Request): string | null {
  const b = r.body;
  if (b.mode === "json") return b.json;
  if (b.mode === "raw") return b.raw;
  if (b.mode === "graphql") return graphqlText(b.gqlQuery, b.gqlVars, (s) => s);
  return null;
}

function graphqlText(query: string, vars: string, res: (s: string) => string) {
  let variables: unknown = undefined;
  const v = res(vars).trim();
  if (v) {
    try {
      variables = JSON.parse(v);
    } catch {
      variables = undefined;
    }
  }
  return JSON.stringify(variables === undefined ? { query: res(query) } : { query: res(query), variables });
}

const RAW_TYPES: Record<string, string> = { text: "text/plain", xml: "application/xml", html: "text/html", javascript: "application/javascript" };

export const noBodyMethod = (m: string) => m === "GET" || m === "HEAD";

export function withScheme(u: string) {
  const s = u.trim();
  if (!s) return s;
  if (/^[a-z][\w+.-]*:\/\//i.test(s)) return s;
  return (/^(localhost|127\.|\[::1\]|0\.0\.0\.0)/i.test(s) ? "http://" : "https://") + s;
}

/** Resolve variables, auth and body into a concrete request. `draft` carries pre-request script changes. */
export function buildSpec(r: Request, chain: Container[], scope: VarScope, draft?: Draft): Spec {
  const res = (s: string) => resolve(s, scope);
  const d = draft ?? draftOf(r);
  const method = d.method.toUpperCase();

  // URL: path variables, then variables, then auth query.
  let url = d.url;
  const pv = new Map(r.pathVars.map((v) => [v.key, v.value]));
  {
    const sp = splitUrl(url);
    const m = sp.base.match(/^([a-z][\w+.-]*:\/\/[^/]*)?(.*)$/i)!;
    const path = (m[2] ?? "").replace(PATH_VAR, (all, name: string) => (pv.has(name) ? all.replace(`:${name}`, encodeURIComponent(res(pv.get(name)!))) : all));
    url = (m[1] ?? "") + path + (sp.query !== null ? `?${sp.query}` : "") + sp.hash;
  }
  url = withScheme(res(url));

  const headers: [string, string][] = d.headers.map(([k, v]) => [res(k), res(v)]);
  const has = (k: string) => headers.some(([x]) => x.toLowerCase() === k.toLowerCase());
  const addQuery = (k: string, v: string) => {
    const sp = splitUrl(url);
    const pair = `${encodeURIComponent(k)}=${encodeURIComponent(v)}`;
    url = `${sp.base}?${sp.query ? `${sp.query}&` : ""}${pair}${sp.hash}`;
  };

  const auth = effectiveAuth(r, chain);
  if (auth.type === "bearer" && auth.bearer && !has("authorization")) headers.push(["Authorization", `Bearer ${res(auth.bearer)}`]);
  if (auth.type === "basic" && (auth.user || auth.pass) && !has("authorization")) headers.push(["Authorization", `Basic ${b64(`${res(auth.user)}:${res(auth.pass)}`)}`]);
  if (auth.type === "apikey" && auth.keyName) {
    if (auth.keyIn === "query") addQuery(res(auth.keyName), res(auth.keyValue));
    else if (!has(res(auth.keyName))) headers.push([res(auth.keyName), res(auth.keyValue)]);
  }
  if (auth.type === "oauth2" && auth.oauth.accessToken) {
    const tok = res(auth.oauth.accessToken);
    if (auth.oauth.addTo === "query") addQuery("access_token", tok);
    else if (!has("authorization")) headers.push(["Authorization", `${auth.oauth.prefix ? `${auth.oauth.prefix} ` : ""}${tok}`]);
  }

  // Body
  let body: SpecBody | null = null;
  const b = r.body;
  const changed = draft !== undefined && draft.body !== rawBody(r);
  if (b.mode !== "none") {
    if (changed && d.body !== null) body = { type: "text", text: res(d.body), contentType: b.mode === "raw" ? RAW_TYPES[b.rawLang] : "application/json" };
    else if (b.mode === "json") body = { type: "text", text: res(b.json), contentType: "application/json" };
    else if (b.mode === "raw") body = { type: "text", text: res(b.raw), contentType: RAW_TYPES[b.rawLang] };
    else if (b.mode === "graphql") body = { type: "text", text: graphqlText(b.gqlQuery, b.gqlVars, res), contentType: "application/json" };
    else if (b.mode === "urlencoded") body = { type: "urlencoded", fields: b.urlencoded.filter((x) => x.on && x.key.trim()).map((x) => [res(x.key.trim()), res(x.value)]) };
    else if (b.mode === "formdata")
      body = {
        type: "multipart",
        fields: b.formdata
          .filter((x) => x.on && x.key.trim())
          .map((x) => (x.type === "file" ? { key: res(x.key.trim()), fileName: x.fileName || "file", file: x.file ?? null, contentType: x.file?.type || undefined } : { key: res(x.key.trim()), value: res(x.value) })),
      };
    else if (b.mode === "binary") body = { type: "binary", fileName: b.binaryName || "file", file: b.binary, contentType: b.binary?.type || "application/octet-stream" };
  }
  let bodyDropped = false;
  if (body && noBodyMethod(method)) {
    body = null;
    bodyDropped = true;
  }
  if (body) {
    if (body.type === "multipart") {
      // The browser writes the boundary itself.
      for (let i = headers.length - 1; i >= 0; i--) if (headers[i][0].toLowerCase() === "content-type") headers.splice(i, 1);
    } else if (!has("content-type")) {
      headers.push(["Content-Type", body.type === "urlencoded" ? "application/x-www-form-urlencoded" : body.contentType]);
    }
  }
  return { method, url, headers, body, bodyDropped };
}

export function encodeForm(fields: [string, string][]) {
  return fields.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
}

/** The fetch() body for a spec. */
export function fetchBody(s: Spec): BodyInit | undefined {
  const b = s.body;
  if (!b) return undefined;
  if (b.type === "text") return b.text;
  if (b.type === "urlencoded") return encodeForm(b.fields);
  if (b.type === "binary") return b.file ?? undefined;
  const f = new FormData();
  for (const x of b.fields) {
    if (x.fileName !== undefined) {
      if (x.file) f.append(x.key, x.file, x.fileName);
    } else f.append(x.key, x.value ?? "");
  }
  return f;
}

// ---------------------------------------------------------------- browser limits

/** Headers a browser will not let a page set (fetch drops them silently). */
export const FORBIDDEN = new Set([
  "accept-charset",
  "accept-encoding",
  "access-control-request-headers",
  "access-control-request-method",
  "connection",
  "content-length",
  "cookie",
  "cookie2",
  "date",
  "dnt",
  "expect",
  "host",
  "keep-alive",
  "origin",
  "referer",
  "set-cookie",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "user-agent",
  "via",
]);

export const isForbidden = (k: string) => {
  const l = k.trim().toLowerCase();
  return FORBIDDEN.has(l) || l.startsWith("sec-") || l.startsWith("proxy-");
};

export const COMMON_HEADERS = [
  "Accept",
  "Accept-Language",
  "Authorization",
  "Cache-Control",
  "Content-Type",
  "Content-Encoding",
  "Content-Language",
  "If-Match",
  "If-None-Match",
  "If-Modified-Since",
  "If-Unmodified-Since",
  "Pragma",
  "Range",
  "X-API-Key",
  "X-Requested-With",
  "X-Request-ID",
  "X-Correlation-ID",
  "X-Forwarded-For",
  "Idempotency-Key",
  "Prefer",
  "Origin",
  "Cookie",
  "User-Agent",
];

export const HEADER_VALUES: Record<string, string[]> = {
  accept: ["application/json", "*/*", "text/plain", "text/html", "application/xml", "application/vnd.api+json"],
  "content-type": ["application/json", "application/x-www-form-urlencoded", "multipart/form-data", "text/plain", "application/xml", "text/html", "application/octet-stream"],
  "cache-control": ["no-cache", "no-store", "max-age=0"],
  authorization: ["Bearer {{token}}", "Basic "],
  prefer: ["return=representation", "return=minimal"],
};
