/// <reference lib="webworker" />
// Runs pre-request and post-response scripts with a Postman-compatible `pm` subset. A fresh worker is created
// for each run and terminated afterwards. Network, storage and nested workers are removed from the global scope
// before any user code runs, and a worker never has the page or the DOM.

type Pair = [string, string];
type In = {
  phase: "pre" | "post";
  scripts: { label: string; code: string }[];
  vars: { globals: Record<string, string>; environment: Record<string, string> | null; collection: Record<string, string> };
  request: { method: string; url: string; headers: Pair[]; body: string | null };
  response?: { code: number; status: string; headers: Pair[]; body: string; responseTime: number; size: number };
  requestName: string;
};

const post = self.postMessage.bind(self);
const scope = globalThis as unknown as Record<string, unknown>;
for (const k of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "indexedDB", "caches", "BroadcastChannel", "Worker", "SharedWorker", "WebTransport", "navigator"]) {
  try {
    Object.defineProperty(scope, k, { value: undefined, configurable: false, writable: false });
  } catch {
    try {
      scope[k] = undefined;
    } catch {}
  }
}

// ---------------------------------------------------------------- formatting

function show(v: unknown, depth = 0): string {
  if (typeof v === "string") return depth ? JSON.stringify(v) : v;
  if (v === undefined) return "undefined";
  if (typeof v === "function") return `[Function ${v.name || "anonymous"}]`;
  if (v instanceof Error) return `${v.name}: ${v.message}`;
  if (typeof v === "object" && v !== null) {
    try {
      return JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x === undefined ? null : x), 2);
    } catch {
      return String(v);
    }
  }
  return String(v);
}

// ---------------------------------------------------------------- expect

class AssertionError extends Error {
  constructor(m: string) {
    super(m);
    this.name = "AssertionError";
  }
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a as object);
  const kb = Object.keys(b as object);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

const typeOf = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);

type Flags = { not: boolean; deep: boolean; own: boolean };

function expect(actual: unknown, msg?: string): unknown {
  const flags: Flags = { not: false, deep: false, own: false };
  const check = (ok: boolean, positive: string, negative: string) => {
    if (ok === flags.not) throw new AssertionError(`${msg ? msg + ": " : ""}${flags.not ? negative : positive}`);
  };
  const s = (v: unknown) => show(v, 1);
  const chain: Record<string, unknown> = {};
  const words = ["to", "be", "been", "is", "that", "which", "and", "has", "have", "with", "at", "of", "same", "but", "does", "still"];
  for (const w of words) Object.defineProperty(chain, w, { get: () => proxy });
  const getter = (name: string, fn: () => void) => Object.defineProperty(chain, name, { get: () => (fn(), proxy) });
  getter("not", () => (flags.not = !flags.not));
  getter("deep", () => (flags.deep = true));
  getter("own", () => (flags.own = true));
  const isResponse = () => !!actual && typeof actual === "object" && typeof (actual as { code?: unknown }).code === "number" && typeof (actual as { json?: unknown }).json === "function";
  getter("ok", () =>
    isResponse()
      ? check((actual as { code: number }).code === 200, `expected response code to be 200 but got ${(actual as { code: number }).code}`, "expected response code not to be 200")
      : check(!!actual, `expected ${s(actual)} to be truthy`, `expected ${s(actual)} to be falsy`),
  );
  getter("true", () => check(actual === true, `expected ${s(actual)} to be true`, `expected ${s(actual)} not to be true`));
  getter("false", () => check(actual === false, `expected ${s(actual)} to be false`, `expected ${s(actual)} not to be false`));
  getter("null", () => check(actual === null, `expected ${s(actual)} to be null`, `expected ${s(actual)} not to be null`));
  getter("undefined", () => check(actual === undefined, `expected ${s(actual)} to be undefined`, `expected ${s(actual)} not to be undefined`));
  getter("NaN", () => check(Number.isNaN(actual), `expected ${s(actual)} to be NaN`, `expected ${s(actual)} not to be NaN`));
  getter("exist", () => check(actual !== null && actual !== undefined, `expected value to exist`, `expected ${s(actual)} not to exist`));
  getter("empty", () => {
    const len = typeof actual === "string" || Array.isArray(actual) ? actual.length : actual && typeof actual === "object" ? Object.keys(actual).length : -1;
    check(len === 0, `expected ${s(actual)} to be empty`, `expected ${s(actual)} not to be empty`);
  });
  // pm.response.to.be.ok / success / error and friends
  const statusOf = () => (actual as { code?: number })?.code ?? NaN;
  getter("success", () => check(statusOf() >= 200 && statusOf() < 300, `expected response code to be 2XX but got ${statusOf()}`, `expected response code not to be 2XX`));
  getter("clientError", () => check(statusOf() >= 400 && statusOf() < 500, `expected response code to be 4XX but got ${statusOf()}`, `expected response code not to be 4XX`));
  getter("serverError", () => check(statusOf() >= 500, `expected response code to be 5XX but got ${statusOf()}`, `expected response code not to be 5XX`));
  getter("json", () => {
    const r = actual as { json?: () => unknown };
    let ok = true;
    try {
      r.json?.();
    } catch {
      ok = false;
    }
    check(ok, "expected response body to be valid JSON", "expected response body not to be JSON");
  });

  const fn = (names: string[], f: (...a: never[]) => void) => {
    for (const n of names) chain[n] = (...a: never[]) => (f(...a), proxy);
  };
  const eq = (v: unknown) => check(flags.deep ? deepEqual(actual, v) : actual === v, `expected ${s(actual)} to ${flags.deep ? "deeply " : ""}equal ${s(v)}`, `expected ${s(actual)} not to equal ${s(v)}`);
  fn(["equal", "equals", "eq"], eq);
  fn(["eql", "eqls"], (v: unknown) => check(deepEqual(actual, v), `expected ${s(actual)} to deeply equal ${s(v)}`, `expected ${s(actual)} not to deeply equal ${s(v)}`));
  fn(["include", "includes", "contain", "contains"], (v: unknown) => {
    let ok = false;
    if (typeof actual === "string") ok = actual.includes(String(v));
    else if (Array.isArray(actual)) ok = actual.some((x) => (flags.deep || typeof v === "object" ? deepEqual(x, v) : x === v));
    else if (actual && typeof actual === "object" && v && typeof v === "object") ok = Object.entries(v).every(([k, x]) => deepEqual((actual as Record<string, unknown>)[k], x));
    check(ok, `expected ${s(actual)} to include ${s(v)}`, `expected ${s(actual)} not to include ${s(v)}`);
  });
  fn(["property"], (name: string, ...rest: unknown[]) => {
    const obj = actual as Record<string, unknown> | null;
    const path = String(name);
    let has = false;
    let val: unknown;
    if (obj !== null && obj !== undefined) {
      if (flags.own) has = Object.prototype.hasOwnProperty.call(obj, path);
      else has = path in Object(obj);
      val = has ? obj[path] : undefined;
    }
    if (rest.length) check(has && (flags.deep ? deepEqual(val, rest[0]) : val === rest[0]), `expected ${s(actual)} to have property ${s(path)} of ${s(rest[0])}, but got ${s(val)}`, `expected ${s(actual)} not to have property ${s(path)} of ${s(rest[0])}`);
    else check(has, `expected ${s(actual)} to have property ${s(path)}`, `expected ${s(actual)} not to have property ${s(path)}`);
    if (has && !flags.not) actual = val;
  });
  fn(["keys", "key"], (...ks: unknown[]) => {
    const list = (Array.isArray(ks[0]) ? ks[0] : ks) as string[];
    const obj = Object(actual);
    check(list.every((k) => k in obj), `expected ${s(actual)} to have keys ${s(list)}`, `expected ${s(actual)} not to have keys ${s(list)}`);
  });
  fn(["oneOf"], (list: unknown[]) => check(Array.isArray(list) && list.some((x) => (flags.deep ? deepEqual(x, actual) : x === actual)), `expected ${s(actual)} to be one of ${s(list)}`, `expected ${s(actual)} not to be one of ${s(list)}`));
  fn(["below", "lessThan", "lt"], (n: number) => check((actual as number) < n, `expected ${s(actual)} to be below ${n}`, `expected ${s(actual)} not to be below ${n}`));
  fn(["above", "greaterThan", "gt"], (n: number) => check((actual as number) > n, `expected ${s(actual)} to be above ${n}`, `expected ${s(actual)} not to be above ${n}`));
  fn(["least", "gte"], (n: number) => check((actual as number) >= n, `expected ${s(actual)} to be at least ${n}`, `expected ${s(actual)} to be below ${n}`));
  fn(["most", "lte"], (n: number) => check((actual as number) <= n, `expected ${s(actual)} to be at most ${n}`, `expected ${s(actual)} to be above ${n}`));
  fn(["within"], (a: number, b: number) => check((actual as number) >= a && (actual as number) <= b, `expected ${s(actual)} to be within ${a}..${b}`, `expected ${s(actual)} not to be within ${a}..${b}`));
  fn(["a", "an"], (t: string) => {
    const want = String(t).toLowerCase();
    const got = typeOf(actual);
    check(got === want || (want === "object" && got === "object"), `expected ${s(actual)} to be a ${want} but got ${got}`, `expected ${s(actual)} not to be a ${want}`);
  });
  fn(["lengthOf", "length"], (n: number) => {
    const len = (actual as { length?: number })?.length;
    check(len === n, `expected ${s(actual)} to have length ${n} but got ${len}`, `expected ${s(actual)} not to have length ${n}`);
  });
  fn(["match", "matches"], (re: RegExp) => check(re.test(String(actual)), `expected ${s(actual)} to match ${re}`, `expected ${s(actual)} not to match ${re}`));
  fn(["string"], (sub: string) => check(String(actual).includes(sub), `expected ${s(actual)} to contain ${s(sub)}`, `expected ${s(actual)} not to contain ${s(sub)}`));
  fn(["instanceOf", "instanceof"], (c: new () => unknown) => check(actual instanceof c, `expected ${s(actual)} to be an instance of ${c?.name}`, `expected ${s(actual)} not to be an instance of ${c?.name}`));
  fn(["status"], (want: number | string) => {
    const r = actual as { code?: number; status?: string };
    if (typeof want === "number") check(r.code === want, `expected response to have status code ${want} but got ${r.code}`, `expected response not to have status code ${want}`);
    else check(r.status === want, `expected response to have status reason ${want} but got ${r.status}`, `expected response not to have status reason ${want}`);
  });
  fn(["header"], (name: string, value?: string) => {
    const r = actual as { headers?: { get: (k: string) => string | undefined } };
    const got = r.headers?.get(name);
    if (value === undefined) check(got !== undefined, `expected response to have header ${name}`, `expected response not to have header ${name}`);
    else check(got === value, `expected header ${name} to be ${s(value)} but got ${s(got)}`, `expected header ${name} not to be ${s(value)}`);
  });
  fn(["body"], (want?: unknown) => {
    const r = actual as { text?: () => string; json?: () => unknown };
    if (want === undefined) check(!!r.text?.(), "expected response to have a body", "expected response not to have a body");
    else if (typeof want === "string") check(r.text?.() === want, `expected response body to equal ${s(want)}`, `expected response body not to equal ${s(want)}`);
    else {
      let j: unknown;
      try {
        j = r.json?.();
      } catch {}
      check(deepEqual(j, want), `expected response body to deeply equal ${s(want)}`, `expected response body not to deeply equal ${s(want)}`);
    }
  });
  fn(["jsonBody"], (path?: string, value?: unknown) => {
    const r = actual as { json?: () => unknown };
    let j: unknown;
    try {
      j = r.json?.();
    } catch {
      return check(false, "expected response body to be JSON", "");
    }
    if (path === undefined) return check(j !== undefined, "expected a JSON body", "expected no JSON body");
    const got = String(path)
      .split(".")
      .reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), j);
    if (value === undefined) check(got !== undefined, `expected JSON body to have ${path}`, `expected JSON body not to have ${path}`);
    else check(deepEqual(got, value), `expected ${path} to equal ${s(value)} but got ${s(got)}`, `expected ${path} not to equal ${s(value)}`);
  });
  const proxy = chain;
  return proxy;
}

// ---------------------------------------------------------------- run

self.onmessage = async (e: MessageEvent<In>) => {
  const d = e.data;
  const logs: { level: string; text: string; at: number }[] = [];
  const tests: { name: string; pass: boolean; error?: string }[] = [];
  const pending: Promise<void>[] = [];
  const g = { ...d.vars.globals };
  const env = d.vars.environment ? { ...d.vars.environment } : null;
  const col = { ...d.vars.collection };
  const local: Record<string, string> = {};
  const req = { method: d.request.method, url: d.request.url, headers: d.request.headers.map((h) => [...h] as Pair), body: d.request.body };

  const log = (level: string) => (...a: unknown[]) => logs.push({ level, text: a.map((x) => show(x)).join(" "), at: Date.now() });
  const console = { log: log("log"), info: log("info"), warn: log("warn"), error: log("error"), debug: log("log") };
  const str = (v: unknown) => (typeof v === "string" ? v : v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

  const replaceIn = (text: string) => String(text).replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (m, n: string) => (n in local ? local[n] : env && n in env ? env[n] : n in col ? col[n] : n in g ? g[n] : m));
  const varScope = (store: Record<string, string> | null, name: string) => ({
    get: (k: string) => (store && k in store ? store[k] : undefined),
    set: (k: string, v: unknown) => {
      if (!store) return console.warn(`pm.${name}.set("${k}"): no environment is selected, so the value is kept for this run only`), void (local[k] = str(v));
      store[k] = str(v);
    },
    unset: (k: string) => {
      if (store) delete store[k];
    },
    has: (k: string) => !!store && k in store,
    clear: () => {
      if (store) for (const k of Object.keys(store)) delete store[k];
    },
    toObject: () => ({ ...(store ?? {}) }),
    replaceIn,
  });

  const headerApi = (list: Pair[]) => ({
    get: (k: string) => list.find(([x]) => x.toLowerCase() === String(k).toLowerCase())?.[1],
    has: (k: string) => list.some(([x]) => x.toLowerCase() === String(k).toLowerCase()),
    toObject: () => Object.fromEntries(list.map(([k, v]) => [k, v])),
    all: () => list.map(([key, value]) => ({ key, value })),
    each: (fn: (h: { key: string; value: string }) => void) => list.forEach(([key, value]) => fn({ key, value })),
    count: () => list.length,
    add: (h: { key: string; value: string } | string, v?: string) => {
      const [k, val] = typeof h === "string" ? (h.includes(":") && v === undefined ? [h.slice(0, h.indexOf(":")).trim(), h.slice(h.indexOf(":") + 1).trim()] : [h, v ?? ""]) : [h.key, h.value];
      list.push([String(k), str(val)]);
    },
    upsert: (h: { key: string; value: string }) => {
      const i = list.findIndex(([x]) => x.toLowerCase() === String(h.key).toLowerCase());
      if (i >= 0) list[i] = [list[i][0], str(h.value)];
      else list.push([String(h.key), str(h.value)]);
    },
    remove: (k: string) => {
      for (let i = list.length - 1; i >= 0; i--) if (list[i][0].toLowerCase() === String(k).toLowerCase()) list.splice(i, 1);
    },
  });

  const url = {
    toString: () => req.url,
    getHost: () => req.url.replace(/^[a-z]+:\/\//i, "").split(/[/?#]/)[0],
    getPath: () => "/" + (req.url.replace(/^[a-z]+:\/\/[^/]*/i, "").split(/[?#]/)[0].replace(/^\//, "")),
    query: {
      get: (k: string) => new URLSearchParams(req.url.split("?")[1]?.split("#")[0] ?? "").get(k) ?? undefined,
      add: (q: { key: string; value: string } | string) => {
        const pair = typeof q === "string" ? q : `${q.key}=${q.value ?? ""}`;
        req.url += (req.url.includes("?") ? "&" : "?") + pair;
      },
      upsert: (q: { key: string; value: string }) => {
        url.query.remove(q.key);
        url.query.add(q);
      },
      remove: (k: string) => {
        const [base, rest] = req.url.split("?");
        if (rest === undefined) return;
        const [qs, hash] = rest.split("#");
        const kept = qs.split("&").filter((p) => p && p.split("=")[0] !== k);
        req.url = base + (kept.length ? "?" + kept.join("&") : "") + (hash !== undefined ? "#" + hash : "");
      },
      toObject: () => Object.fromEntries(new URLSearchParams(req.url.split("?")[1]?.split("#")[0] ?? "")),
    },
    update: (u: string) => (req.url = String(u)),
  };

  const request = {
    get method() {
      return req.method;
    },
    set method(m: string) {
      req.method = String(m).toUpperCase();
    },
    get url() {
      return url as unknown;
    },
    set url(u: unknown) {
      req.url = String(u);
    },
    headers: headerApi(req.headers),
    addHeader: (h: { key: string; value: string }) => request.headers.upsert(h),
    removeHeader: (k: string) => request.headers.remove(k),
    body: {
      get mode() {
        return req.body === null ? "none" : "raw";
      },
      get raw() {
        return req.body ?? "";
      },
      set raw(v: string) {
        req.body = str(v);
      },
      update: (v: string | { mode?: string; raw?: string }) => {
        req.body = typeof v === "string" ? v : str(v.raw);
      },
      toString: () => req.body ?? "",
    },
  };

  let response: Record<string, unknown> | undefined;
  if (d.response) {
    const r = d.response;
    let parsed: unknown;
    let parsedOk: boolean | null = null;
    const json = () => {
      if (parsedOk === null) {
        try {
          parsed = JSON.parse(r.body);
          parsedOk = true;
        } catch (err) {
          parsedOk = false;
          parsed = err;
        }
      }
      if (!parsedOk) throw new SyntaxError(`Response is not valid JSON: ${(parsed as Error).message}`);
      return parsed;
    };
    response = {
      code: r.code,
      status: r.status,
      responseTime: r.responseTime,
      responseSize: r.size,
      headers: headerApi(r.headers.map((h) => [...h] as Pair)),
      json,
      text: () => r.body,
    };
    Object.defineProperty(response, "to", { get: () => expect(response) });
  }

  const pm = {
    info: { eventName: d.phase === "pre" ? "prerequest" : "test", requestName: d.requestName, iteration: 0, iterationCount: 1 },
    environment: { ...varScope(env, "environment"), name: env ? "environment" : "" },
    globals: varScope(g, "globals"),
    collectionVariables: varScope(col, "collectionVariables"),
    variables: {
      get: (k: string) => (k in local ? local[k] : env && k in env ? env[k] : k in col ? col[k] : g[k]),
      set: (k: string, v: unknown) => (local[k] = str(v)),
      has: (k: string) => k in local || (!!env && k in env) || k in col || k in g,
      unset: (k: string) => delete local[k],
      replaceIn,
      toObject: () => ({ ...g, ...col, ...(env ?? {}), ...local }),
    },
    request,
    response,
    test: (name: string, f?: () => unknown) => {
      const done = (pass: boolean, err?: unknown) => tests.push({ name: String(name), pass, error: err === undefined ? undefined : err instanceof Error ? err.message : show(err) });
      if (typeof f !== "function") return done(false, "skipped: no test function");
      try {
        const out = f();
        if (out && typeof (out as Promise<unknown>).then === "function")
          pending.push(
            (out as Promise<unknown>).then(
              () => void done(true),
              (err) => void done(false, err),
            ),
          );
        else done(true);
      } catch (err) {
        done(false, err);
      }
    },
    expect,
    sendRequest: () => {
      throw new Error("pm.sendRequest is not available here: scripts have no network access");
    },
  };
  (pm.test as unknown as { skip: (n: string) => void }).skip = (n: string) => tests.push({ name: String(n), pass: true, error: "skipped" });

  // Legacy globals
  const tests_: Record<string, boolean> = {};
  const legacy = {
    setEnvironmentVariable: (k: string, v: unknown) => pm.environment.set(k, v),
    getEnvironmentVariable: (k: string) => pm.environment.get(k),
    setGlobalVariable: (k: string, v: unknown) => pm.globals.set(k, v),
    getGlobalVariable: (k: string) => pm.globals.get(k),
    clearEnvironmentVariable: (k: string) => pm.environment.unset(k),
  };

  let error: string | null = null;
  for (const sc of d.scripts) {
    try {
      const run = new Function(
        "pm",
        "console",
        "postman",
        "tests",
        "responseBody",
        "responseCode",
        "responseTime",
        "self",
        "globalThis",
        "postMessage",
        "close",
        "fetch",
        "XMLHttpRequest",
        "WebSocket",
        "importScripts",
        "indexedDB",
        `"use strict";\nreturn (async () => {\n${sc.code}\n})();`,
      );
      await run(pm, console, legacy, tests_, d.response?.body, d.response ? { code: d.response.code, name: d.response.status } : undefined, d.response?.responseTime, undefined, undefined, undefined, undefined);
    } catch (err) {
      error = `${sc.label}: ${err instanceof Error ? `${err.name}: ${err.message}` : show(err)}`;
      logs.push({ level: "error", text: error, at: Date.now() });
      break;
    }
  }
  await Promise.allSettled(pending);
  for (const [k, v] of Object.entries(tests_)) tests.push({ name: k, pass: !!v });
  post({ vars: { globals: g, environment: env, collection: col }, request: req, tests, logs, error });
};
