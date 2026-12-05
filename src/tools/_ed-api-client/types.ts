// Data model of the API client: collections of folders and requests, environments, history and open tabs.
// Everything here is plain data (plus Blobs for file fields), so it can go straight into IndexedDB.

export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;

export type KV = {
  id: string;
  key: string;
  value: string;
  on: boolean;
  desc?: string;
  /** form-data rows only */
  type?: "text" | "file";
  file?: Blob | null;
  fileName?: string;
  /** variables only */
  secret?: boolean;
};

export type AuthType = "inherit" | "none" | "bearer" | "basic" | "apikey" | "oauth2";
export type OAuthGrant = "manual" | "client_credentials" | "pkce";

export type OAuth = {
  grant: OAuthGrant;
  accessToken: string;
  prefix: string;
  addTo: "header" | "query";
  tokenUrl: string;
  authUrl: string;
  clientId: string;
  clientSecret: string;
  scope: string;
  redirectUri: string;
  clientAuth: "body" | "basic";
};

export type Auth = {
  type: AuthType;
  bearer: string;
  user: string;
  pass: string;
  keyName: string;
  keyValue: string;
  keyIn: "header" | "query";
  oauth: OAuth;
};

export type BodyMode = "none" | "json" | "raw" | "urlencoded" | "formdata" | "binary" | "graphql";
export type RawLang = "text" | "xml" | "html" | "javascript";

export type Body = {
  mode: BodyMode;
  json: string;
  raw: string;
  rawLang: RawLang;
  urlencoded: KV[];
  formdata: KV[];
  binary: Blob | null;
  binaryName: string;
  gqlQuery: string;
  gqlVars: string;
};

export type ReqSettings = { timeout: number; follow: boolean; credentials: boolean };

export type Request = {
  id: string;
  name: string;
  method: string;
  url: string;
  params: KV[];
  pathVars: KV[];
  headers: KV[];
  body: Body;
  auth: Auth;
  pre: string;
  test: string;
  settings: ReqSettings;
  desc: string;
};

export type Folder = { id: string; name: string; items: Node[]; auth: Auth; pre: string; test: string; desc: string; open: boolean };
export type Node = ({ kind: "folder" } & Folder) | ({ kind: "request" } & Request);

export type Collection = { id: string; name: string; items: Node[]; auth: Auth; vars: KV[]; pre: string; test: string; desc: string; open: boolean };

export type Env = { id: string; name: string; vars: KV[] };

export type TestResult = { name: string; pass: boolean; error?: string; phase: "pre" | "post" };
export type LogLine = { level: "log" | "info" | "warn" | "error" | "net"; text: string; at: number };

export type ResponseData = {
  status: number;
  statusText: string;
  ms: number;
  size: number;
  headers: [string, string][];
  type: string;
  url: string;
  redirected: boolean;
  /** null when the body was not kept (history over 1 MB) */
  body: Blob | null;
  text: string;
  at: number;
};

export type RunResult = {
  response: ResponseData | null;
  error: { kind: "cors" | "timeout" | "cancelled" | "url" | "script" | "other"; message: string } | null;
  tests: TestResult[];
  logs: LogLine[];
};

export type Tab = {
  id: string;
  req: Request;
  /** where the request is saved, if anywhere */
  ref: { col: string; id: string } | null;
  dirty: boolean;
};

export type HistoryEntry = { id: string; at: number; req: Request; status: number; ms: number; size: number; response: ResponseData | null };

export type Workspace = { collections: Collection[]; envs: Env[]; globals: KV[]; activeEnv: string | null };

// ---------------------------------------------------------------- factories

export const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));

export const kv = (key = "", value = "", on = true, extra: Partial<KV> = {}): KV => ({ id: uid(), key, value, on, ...extra });

export const newOAuth = (): OAuth => ({ grant: "manual", accessToken: "", prefix: "Bearer", addTo: "header", tokenUrl: "", authUrl: "", clientId: "", clientSecret: "", scope: "", redirectUri: "", clientAuth: "body" });

export const newAuth = (type: AuthType = "inherit"): Auth => ({ type, bearer: "", user: "", pass: "", keyName: "X-API-Key", keyValue: "", keyIn: "header", oauth: newOAuth() });

export const newBody = (): Body => ({ mode: "none", json: "", raw: "", rawLang: "text", urlencoded: [], formdata: [], binary: null, binaryName: "", gqlQuery: "", gqlVars: "" });

export function newRequest(over: Partial<Request> = {}): Request {
  return {
    id: uid(),
    name: "",
    method: "GET",
    url: "",
    params: [],
    pathVars: [],
    headers: [],
    body: newBody(),
    auth: newAuth("inherit"),
    pre: "",
    test: "",
    settings: { timeout: 30, follow: true, credentials: false },
    desc: "",
    ...over,
  };
}

export const newFolder = (name: string): Node => ({ kind: "folder", id: uid(), name, items: [], auth: newAuth("inherit"), pre: "", test: "", desc: "", open: true });

export const newCollection = (name: string, items: Node[] = []): Collection => ({ id: uid(), name, items, auth: newAuth("none"), vars: [], pre: "", test: "", desc: "", open: true });

/** Fill in any field missing from older or imported data. */
export function normRequest(r: Partial<Request>): Request {
  const base = newRequest();
  return {
    ...base,
    ...r,
    body: { ...base.body, ...(r.body ?? {}) },
    auth: { ...base.auth, ...(r.auth ?? {}), oauth: { ...base.auth.oauth, ...(r.auth?.oauth ?? {}) } },
    settings: { ...base.settings, ...(r.settings ?? {}) },
    params: r.params ?? [],
    pathVars: r.pathVars ?? [],
    headers: r.headers ?? [],
  };
}

export function cloneReq(r: Request, fresh = false): Request {
  const c = structuredClone(r);
  if (fresh) c.id = uid();
  return c;
}

/** Deep copy of a node with new ids throughout. */
export function cloneNode(n: Node): Node {
  const c = structuredClone(n);
  const walk = (x: Node) => {
    x.id = uid();
    if (x.kind === "folder") x.items.forEach(walk);
  };
  walk(c);
  return c;
}

export const methodColor: Record<string, string> = {
  GET: "text-semantic-success",
  POST: "text-semantic-warning",
  PUT: "text-brand-primary",
  PATCH: "text-brand-primary",
  DELETE: "text-semantic-error",
  HEAD: "text-text-secondary",
  OPTIONS: "text-text-secondary",
};
