// The send pipeline: pre-request scripts -> build -> fetch -> post-response scripts.
import { buildSpec, draftOf, fetchBody, isForbidden, type Spec } from "./prepare";
import { runScripts, type ScriptVars } from "./scripts";
import type { Container } from "./tree";
import { kv, type KV, type LogLine, type Request, type ResponseData, type RunResult, type TestResult } from "./types";
import { buildScope, type VarScope } from "./vars";

export type RunVars = { globals: KV[]; collection: KV[]; environment: KV[] | null };

const toRecord = (l: KV[]) => Object.fromEntries(l.filter((v) => v.on && v.key.trim()).map((v) => [v.key.trim(), v.value]));

/** Write a script's variable changes back into a KV list, keeping order, descriptions and secret flags. */
export function mergeVars(list: KV[], rec: Record<string, string>): KV[] {
  const before = toRecord(list);
  if (JSON.stringify(before) === JSON.stringify(rec)) return list;
  const out: KV[] = [];
  for (const v of list) {
    const k = v.key.trim();
    if (!v.on || !k) {
      out.push(v);
      continue;
    }
    if (!(k in rec)) continue; // unset
    out.push(rec[k] === v.value ? v : { ...v, value: rec[k] });
  }
  for (const [k, val] of Object.entries(rec)) if (!(k in before)) out.push(kv(k, val));
  return out;
}

export type Labels = { pre: string; post: string; collection: string; folder: string; request: string };

export async function runRequest(opts: {
  req: Request;
  chain: Container[];
  vars: RunVars;
  signal: AbortSignal;
  labels: Labels;
  onVars: (v: RunVars) => void;
}): Promise<RunResult & { spec: Spec | null }> {
  const { req, chain, signal, labels } = opts;
  let vars = opts.vars;
  const logs: LogLine[] = [];
  const tests: TestResult[] = [];
  const now = () => Date.now();
  const sv = (): ScriptVars => ({ globals: toRecord(vars.globals), environment: vars.environment ? toRecord(vars.environment) : null, collection: toRecord(vars.collection) });
  const applyVars = (o: ScriptVars) => {
    vars = {
      globals: mergeVars(vars.globals, o.globals),
      collection: mergeVars(vars.collection, o.collection),
      environment: vars.environment && o.environment ? mergeVars(vars.environment, o.environment) : vars.environment,
    };
    opts.onVars(vars);
  };
  const scriptList = (key: "pre" | "test") => {
    const out: { label: string; code: string }[] = [];
    chain.forEach((c, i) => c[key].trim() && out.push({ label: `${i === 0 ? labels.collection : labels.folder} "${c.name}"`, code: c[key] }));
    if (req[key].trim()) out.push({ label: labels.request, code: req[key] });
    return out;
  };

  // 1. Pre-request
  let draft = draftOf(req);
  const pre = scriptList("pre");
  if (pre.length) {
    const out = await runScripts({ phase: "pre", scripts: pre, vars: sv(), request: draft, requestName: req.name });
    logs.push(...out.logs);
    tests.push(...out.tests.map((t) => ({ ...t, phase: "pre" as const })));
    applyVars(out.vars);
    draft = out.request;
    if (out.error) {
      const msg = out.error === "timeout" ? `${labels.pre}: timeout` : out.error;
      if (!out.logs.some((l) => l.text === out.error)) logs.push({ level: "error", text: msg, at: now() });
      return { response: null, error: { kind: "script", message: msg }, tests, logs, spec: null };
    }
  }

  // 2. Build
  const scope: VarScope = buildScope(vars.globals, vars.collection, vars.environment ?? []);
  const spec = buildSpec(req, chain, scope, pre.length ? draft : undefined);
  let url: string;
  try {
    url = new URL(spec.url).href;
  } catch {
    return { response: null, error: { kind: "url", message: spec.url }, tests, logs, spec };
  }
  const headers = new Headers();
  for (const [k, v] of spec.headers) {
    if (isForbidden(k)) {
      logs.push({ level: "warn", text: `"${k}" is set by the browser and cannot be changed by a page; it was not sent as written.`, at: now() });
      continue;
    }
    try {
      headers.append(k, v);
    } catch {
      logs.push({ level: "warn", text: `Skipped invalid header "${k}"`, at: now() });
    }
  }
  logs.push({ level: "net", text: `${spec.method} ${url}`, at: now() });

  // 3. Fetch
  const ac = new AbortController();
  const onAbort = () => ac.abort("user");
  signal.addEventListener("abort", onAbort);
  const timeoutS = req.settings.timeout;
  const timer = timeoutS > 0 ? setTimeout(() => ac.abort("timeout"), timeoutS * 1000) : null;
  const t0 = performance.now();
  let response: ResponseData;
  try {
    const r = await fetch(url, {
      method: spec.method,
      headers,
      body: fetchBody(spec),
      signal: ac.signal,
      credentials: req.settings.credentials ? "include" : "omit",
      redirect: req.settings.follow ? "follow" : "manual",
      cache: "no-store",
    });
    const buf = await r.arrayBuffer();
    const ms = Math.round(performance.now() - t0);
    const type = r.headers.get("content-type") ?? "";
    const blob = new Blob([buf], { type });
    const text = new TextDecoder().decode(buf.byteLength > 50 * 1024 * 1024 ? buf.slice(0, 50 * 1024 * 1024) : buf);
    response = {
      status: r.type === "opaqueredirect" ? 0 : r.status,
      statusText: r.type === "opaqueredirect" ? "redirect (not followed)" : r.statusText,
      ms,
      size: buf.byteLength,
      headers: [...r.headers.entries()],
      type,
      url: r.url,
      redirected: r.redirected,
      body: blob,
      text,
      at: Date.now(),
    };
    logs.push({ level: "net", text: `${response.status} ${response.statusText} - ${ms} ms - ${buf.byteLength} B`, at: now() });
  } catch (e) {
    const reason = ac.signal.aborted ? ac.signal.reason : null;
    const kind = reason === "timeout" ? "timeout" : reason === "user" ? "cancelled" : e instanceof TypeError ? "cors" : "other";
    const message = e instanceof Error ? e.message : String(e);
    logs.push({ level: "error", text: `${kind === "cors" ? "Network error" : kind}: ${message}`, at: now() });
    return { response: null, error: { kind, message }, tests, logs, spec };
  } finally {
    if (timer) clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }

  // 4. Post-response
  const post = scriptList("test");
  if (post.length) {
    const out = await runScripts({
      phase: "post",
      scripts: post,
      vars: sv(),
      request: { method: spec.method, url, headers: spec.headers, body: spec.body?.type === "text" ? spec.body.text : null },
      response: { code: response.status, status: response.statusText, headers: response.headers, body: response.text, responseTime: response.ms, size: response.size },
      requestName: req.name,
    });
    logs.push(...out.logs);
    tests.push(...out.tests.map((t) => ({ ...t, phase: "post" as const })));
    applyVars(out.vars);
    if (out.error) {
      const msg = out.error === "timeout" ? `${labels.post}: timeout` : out.error;
      if (!out.logs.some((l) => l.text === out.error)) logs.push({ level: "error", text: msg, at: now() });
    }
  }
  return { response, error: null, tests, logs, spec };
}
