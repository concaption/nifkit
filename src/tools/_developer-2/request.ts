// Request model shared by the HTTP client and the code generators of pack developer-2.
// Pure functions: no React, no network.

export type KV = { key: string; value: string; on: boolean };
export type BodyType = "none" | "json" | "text" | "form" | "multipart";
export type AuthType = "none" | "bearer" | "basic";

export type Req = {
  method: string;
  url: string;
  query: KV[];
  headers: KV[];
  bodyType: BodyType;
  body: string;
  form: KV[];
  auth: AuthType;
  token: string;
  user: string;
  pass: string;
};

export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

export const emptyKV = (): KV => ({ key: "", value: "", on: true });

export function defaultReq(): Req {
  return {
    method: "POST",
    url: "https://api.example.com/v1/users",
    query: [{ key: "notify", value: "true", on: true }],
    headers: [{ key: "Accept", value: "application/json", on: true }],
    bodyType: "json",
    body: '{\n  "name": "Ada Lovelace",\n  "email": "ada@example.com"\n}',
    form: [emptyKV()],
    auth: "bearer",
    token: "YOUR_TOKEN",
    user: "",
    pass: "",
  };
}

export const active = (l: KV[]) => l.filter((x) => x.on && x.key.trim());

export function utf8b64(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

/** URL with the enabled query rows appended. */
export function fullUrl(r: Req) {
  const q = active(r.query);
  if (!q.length) return r.url.trim();
  const qs = q.map((x) => `${encodeURIComponent(x.key.trim())}=${encodeURIComponent(x.value)}`).join("&");
  const [base, hash] = r.url.trim().split("#");
  return `${base}${base.includes("?") ? (base.endsWith("?") || base.endsWith("&") ? "" : "&") : "?"}${qs}${hash !== undefined ? "#" + hash : ""}`;
}

export const hasBody = (r: Req) => r.bodyType !== "none" && !["GET", "HEAD"].includes(r.method.toUpperCase());

/** Final header list: auth and content type folded in, user headers win. */
export function finalHeaders(r: Req): [string, string][] {
  const out: [string, string][] = active(r.headers).map((h) => [h.key.trim(), h.value]);
  const has = (k: string) => out.some(([x]) => x.toLowerCase() === k.toLowerCase());
  if (r.auth === "bearer" && r.token && !has("authorization")) out.push(["Authorization", `Bearer ${r.token}`]);
  if (r.auth === "basic" && (r.user || r.pass) && !has("authorization")) out.push(["Authorization", `Basic ${utf8b64(`${r.user}:${r.pass}`)}`]);
  if (hasBody(r) && !has("content-type")) {
    if (r.bodyType === "json") out.push(["Content-Type", "application/json"]);
    if (r.bodyType === "form") out.push(["Content-Type", "application/x-www-form-urlencoded"]);
    if (r.bodyType === "text") out.push(["Content-Type", "text/plain"]);
  }
  return out;
}

export function formEncoded(r: Req) {
  return active(r.form)
    .map((x) => `${encodeURIComponent(x.key.trim())}=${encodeURIComponent(x.value)}`)
    .join("&");
}

/** Parsed JSON body, or undefined if the body is not valid JSON. */
export function jsonBody(r: Req): unknown {
  try {
    return JSON.parse(r.body);
  } catch {
    return undefined;
  }
}

// ---------- quoting helpers ----------
export const shq = (s: string) => (/^[A-Za-z0-9_\-./:=@%+,]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);
export const jsq = (s: string) => JSON.stringify(s).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const pyq = (s: string) => JSON.stringify(s);
const phpq = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
const goq = (s: string) => (s.includes("`") ? JSON.stringify(s) : "`" + s + "`");
const indent = (s: string, n: number) => s.split("\n").map((l, i) => (i ? " ".repeat(n) + l : l)).join("\n");

function jsObjectLiteral(pairs: [string, string][], pad = 2) {
  if (!pairs.length) return "{}";
  const sp = " ".repeat(pad);
  return `{\n${pairs.map(([k, v]) => `${sp}  ${/^[A-Za-z_$][\w$]*$/.test(k) ? k : jsq(k)}: ${jsq(v)}`).join(",\n")}\n${sp}}`;
}

// ---------- cURL ----------
export type CurlOpts = { multiline: boolean; long: boolean; follow: boolean; insecure: boolean; compressed: boolean; silent: boolean; include: boolean };

export function toCurl(r: Req, o: CurlOpts): string {
  const f = (s: string, l: string) => (o.long ? l : s);
  const parts: string[] = ["curl"];
  const m = r.method.toUpperCase();
  const body = hasBody(r);
  if (m === "HEAD") parts.push(f("-I", "--head"));
  else if (!(m === "GET" && !body) && !(m === "POST" && body && r.bodyType !== "none")) parts.push(`${f("-X", "--request")} ${m}`);
  if (o.follow) parts.push(f("-L", "--location"));
  if (o.insecure) parts.push(f("-k", "--insecure"));
  if (o.compressed) parts.push("--compressed");
  if (o.silent) parts.push(f("-s", "--silent"));
  if (o.include) parts.push(f("-i", "--include"));
  parts.push(shq(fullUrl(r)));
  const useU = r.auth === "basic" && (r.user || r.pass) && !active(r.headers).some((h) => h.key.toLowerCase() === "authorization");
  const hs = finalHeaders(useU ? { ...r, auth: "none" } : r);
  if (useU) parts.push(`${f("-u", "--user")} ${shq(`${r.user}:${r.pass}`)}`);
  for (const [k, v] of hs) {
    if (r.bodyType === "multipart" && k.toLowerCase() === "content-type") continue;
    parts.push(`${f("-H", "--header")} ${shq(`${k}: ${v}`)}`);
  }
  if (body) {
    if (r.bodyType === "json" || r.bodyType === "text") parts.push(`--data-raw ${shq(r.body)}`);
    if (r.bodyType === "form") parts.push(`${f("-d", "--data")} ${shq(formEncoded(r))}`);
    if (r.bodyType === "multipart") for (const x of active(r.form)) parts.push(`${f("-F", "--form")} ${shq(`${x.key.trim()}=${x.value}`)}`);
  }
  return parts.join(o.multiline ? " \\\n  " : " ");
}

// ---------- fetch ----------
export type FetchOpts = { style: "await" | "then"; response: "json" | "text" | "none"; ts: boolean };

function jsBodyExpr(r: Req): { pre: string; expr: string } | null {
  if (!hasBody(r)) return null;
  if (r.bodyType === "json") {
    const j = jsonBody(r);
    return { pre: "", expr: j === undefined ? jsq(r.body) : `JSON.stringify(${indent(JSON.stringify(j, null, 2), 2)})` };
  }
  if (r.bodyType === "text") return { pre: "", expr: jsq(r.body) };
  const rows = active(r.form).map((x) => [x.key.trim(), x.value] as [string, string]);
  if (r.bodyType === "form") return { pre: "", expr: `new URLSearchParams(${indent(jsObjectLiteral(rows, 0), 2)})` };
  const pre = `const form = new FormData();\n${rows.map(([k, v]) => `form.append(${jsq(k)}, ${jsq(v)});`).join("\n")}\n\n`;
  return { pre, expr: "form" };
}

export function toFetch(r: Req, o: FetchOpts): string {
  const hs = finalHeaders(r).filter(([k]) => !(r.bodyType === "multipart" && k.toLowerCase() === "content-type"));
  const b = jsBodyExpr(r);
  const opts: string[] = [`  method: ${jsq(r.method.toUpperCase())}`];
  if (hs.length) opts.push(`  headers: ${jsObjectLiteral(hs, 2)}`);
  if (b) opts.push(`  body: ${b.expr}`);
  const call = `fetch(${jsq(fullUrl(r))}, {\n${opts.join(",\n")},\n})`;
  const pre = b?.pre ?? "";
  const reader = o.response === "json" ? "json" : "text";
  if (o.style === "then") {
    let s = `${pre}${call}\n  .then((res) => {\n    if (!res.ok) throw new Error(\`HTTP \${res.status}\`);\n`;
    s += o.response === "none" ? `    return res;\n  })\n` : `    return res.${reader}();\n  })\n`;
    s += `  .then((data) => console.log(data))\n  .catch((err) => console.error(err));\n`;
    return s;
  }
  let s = `${pre}const res = await ${call};\n\nif (!res.ok) throw new Error(\`HTTP \${res.status}\`);\n`;
  if (o.response !== "none") s += `const data${o.ts ? (o.response === "json" ? ": unknown" : ": string") : ""} = await res.${reader}();\nconsole.log(data);\n`;
  return s;
}

// ---------- axios ----------
export type AxiosOpts = { style: "await" | "then"; shape: "config" | "shorthand"; module: "esm" | "cjs" };

function axiosData(r: Req): { pre: string; expr: string } | null {
  if (!hasBody(r)) return null;
  if (r.bodyType === "json") {
    const j = jsonBody(r);
    return { pre: "", expr: j === undefined ? jsq(r.body) : JSON.stringify(j, null, 2) };
  }
  return jsBodyExpr(r);
}

export function toAxios(r: Req, o: AxiosOpts): string {
  const m = r.method.toUpperCase();
  // axios sets JSON content type itself, so drop the auto one for JSON bodies.
  const hs = finalHeaders(r).filter(([k, v]) => !(k.toLowerCase() === "content-type" && ((r.bodyType === "json" && v === "application/json" && !active(r.headers).some((h) => h.key.toLowerCase() === "content-type")) || r.bodyType === "multipart")));
  const d = axiosData(r);
  const pre = (o.module === "esm" ? `import axios from "axios";\n\n` : `const axios = require("axios");\n\n`) + (d?.pre ?? "");
  const url = fullUrl(r);
  let call: string;
  const cfg: string[] = [];
  if (hs.length) cfg.push(`  headers: ${jsObjectLiteral(hs, 2)}`);
  if (o.shape === "shorthand") {
    const lower = m.toLowerCase();
    const withData = ["post", "put", "patch"].includes(lower);
    const args = [jsq(url)];
    if (withData) args.push(d ? indent(d.expr, 0) : "undefined");
    else if (d) cfg.push(`  data: ${indent(d.expr, 2)}`);
    if (cfg.length) args.push(`{\n${cfg.join(",\n")},\n}`);
    call = ["get", "post", "put", "patch", "delete", "head", "options"].includes(lower) ? `axios.${lower}(${args.join(", ")})` : `axios.request({ method: ${jsq(m)}, url: ${jsq(url)} })`;
  } else {
    const all = [`  method: ${jsq(lower(m))}`, `  url: ${jsq(url)}`, ...cfg];
    if (d) all.push(`  data: ${indent(d.expr, 2)}`);
    call = `axios({\n${all.join(",\n")},\n})`;
  }
  if (o.style === "then") return `${pre}${call}\n  .then((res) => console.log(res.status, res.data))\n  .catch((err) => console.error(err.response?.status, err.message));\n`;
  return `${pre}try {\n  const res = await ${indent(call, 2)};\n  console.log(res.status, res.data);\n} catch (err) {\n  console.error(err.response?.status, err.message);\n}\n`;
}
const lower = (s: string) => s.toLowerCase();

// ---------- HTTPie ----------
export type HttpieOpts = { https: boolean; follow: boolean; verify: boolean; print: "default" | "hb" | "b" | "HBhb"; offline: boolean; multiline: boolean };

export function toHttpie(r: Req, o: HttpieOpts): string {
  let url = fullUrl(r);
  let cmd = "http";
  if (o.https && url.startsWith("https://")) {
    cmd = "https";
    url = url.slice(8);
  }
  const parts: string[] = [cmd];
  if (o.offline) parts.push("--offline");
  if (o.follow) parts.push("--follow");
  if (!o.verify) parts.push("--verify=no");
  if (o.print !== "default") parts.push(`--print=${o.print}`);
  const body = hasBody(r);
  if (body && r.bodyType === "form") parts.push("--form");
  if (body && r.bodyType === "multipart") parts.push("--multipart");
  let raw: string | null = null;
  const items: string[] = [];
  if (body && r.bodyType === "json") {
    const j = jsonBody(r);
    if (j && typeof j === "object" && !Array.isArray(j)) {
      for (const [k, v] of Object.entries(j as Record<string, unknown>)) {
        items.push(typeof v === "string" ? shq(`${k}=${v}`) : shq(`${k}:=${JSON.stringify(v)}`));
      }
    } else raw = r.body;
  } else if (body && r.bodyType === "text") raw = r.body;
  else if (body) for (const x of active(r.form)) items.push(shq(`${x.key.trim()}=${x.value}`));
  if (raw !== null) parts.push(`--raw ${shq(raw)}`);
  if (r.auth === "basic" && (r.user || r.pass)) parts.push(`--auth ${shq(`${r.user}:${r.pass}`)}`);
  if (r.auth === "bearer" && r.token) parts.push(`--auth-type=bearer --auth ${shq(r.token)}`);
  parts.push(r.method.toUpperCase());
  parts.push(shq(url));
  const hs = finalHeaders(r).filter(([k]) => {
    const l = k.toLowerCase();
    if (l === "authorization" && r.auth !== "none" && !active(r.headers).some((h) => h.key.toLowerCase() === "authorization")) return false;
    if (l === "content-type" && body && ["json", "form", "multipart"].includes(r.bodyType) && !active(r.headers).some((h) => h.key.toLowerCase() === "content-type")) return false;
    return true;
  });
  for (const [k, v] of hs) parts.push(shq(`${k}:${v}`));
  parts.push(...items);
  return parts.join(o.multiline ? " \\\n  " : " ");
}

// ---------- Python / Go / PHP (for the cURL converter) ----------
export function toPython(r: Req): string {
  const hs = finalHeaders(r).filter(([k]) => !(r.bodyType === "multipart" && k.toLowerCase() === "content-type"));
  const lines = ["import requests", ""];
  lines.push(`url = ${pyq(fullUrl(r))}`);
  const args = ["url"];
  if (hs.length) {
    lines.push(`headers = {\n${hs.map(([k, v]) => `    ${pyq(k)}: ${pyq(v)},`).join("\n")}\n}`);
    args.push("headers=headers");
  }
  if (hasBody(r)) {
    const j = r.bodyType === "json" ? jsonBody(r) : undefined;
    if (j !== undefined) {
      lines.push(`payload = ${pyLiteral(j, 0)}`);
      args.push("json=payload");
    } else if (r.bodyType === "form" || r.bodyType === "multipart") {
      const rows = active(r.form);
      lines.push(`data = {\n${rows.map((x) => `    ${pyq(x.key.trim())}: ${pyq(x.value)},`).join("\n")}\n}`);
      args.push(r.bodyType === "form" ? "data=data" : "files={k: (None, v) for k, v in data.items()}");
    } else {
      lines.push(`data = ${pyq(r.body)}`);
      args.push("data=data");
    }
  }
  lines.push("", `response = requests.request(${pyq(r.method.toUpperCase())}, ${args.join(", ")})`, "print(response.status_code)", "print(response.text)");
  return lines.join("\n") + "\n";
}

function pyLiteral(v: unknown, d: number): string {
  const pad = "    ".repeat(d + 1);
  const end = "    ".repeat(d);
  if (v === null) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "string") return pyq(v);
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => pad + pyLiteral(x, d + 1)).join(",\n")},\n${end}]` : "[]";
  const e = Object.entries(v as Record<string, unknown>);
  return e.length ? `{\n${e.map(([k, x]) => `${pad}${pyq(k)}: ${pyLiteral(x, d + 1)}`).join(",\n")},\n${end}}` : "{}";
}

export function toGo(r: Req): string {
  const hs = finalHeaders(r);
  const body = hasBody(r);
  const imports = ['"fmt"', '"io"', '"net/http"'];
  let bodyDecl = "";
  let bodyArg = "nil";
  if (body) {
    if (r.bodyType === "multipart") {
      imports.push('"bytes"', '"mime/multipart"');
      bodyDecl = `\tvar buf bytes.Buffer\n\tw := multipart.NewWriter(&buf)\n${active(r.form).map((x) => `\tw.WriteField(${JSON.stringify(x.key.trim())}, ${JSON.stringify(x.value)})`).join("\n")}\n\tw.Close()\n\n`;
      bodyArg = "&buf";
    } else {
      imports.push('"strings"');
      const s = r.bodyType === "form" ? formEncoded(r) : r.body;
      bodyDecl = `\tbody := strings.NewReader(${goq(s)})\n\n`;
      bodyArg = "body";
    }
  }
  imports.sort();
  let s = `package main\n\nimport (\n${imports.map((i) => "\t" + i).join("\n")}\n)\n\nfunc main() {\n${bodyDecl}`;
  s += `\treq, err := http.NewRequest(${JSON.stringify(r.method.toUpperCase())}, ${JSON.stringify(fullUrl(r))}, ${bodyArg})\n\tif err != nil {\n\t\tpanic(err)\n\t}\n`;
  for (const [k, v] of hs) if (!(r.bodyType === "multipart" && k.toLowerCase() === "content-type")) s += `\treq.Header.Set(${JSON.stringify(k)}, ${JSON.stringify(v)})\n`;
  if (body && r.bodyType === "multipart") s += `\treq.Header.Set("Content-Type", w.FormDataContentType())\n`;
  s += `\n\tres, err := http.DefaultClient.Do(req)\n\tif err != nil {\n\t\tpanic(err)\n\t}\n\tdefer res.Body.Close()\n\n\tdata, _ := io.ReadAll(res.Body)\n\tfmt.Println(res.Status)\n\tfmt.Println(string(data))\n}\n`;
  return s;
}

export function toPhp(r: Req): string {
  const hs = finalHeaders(r).filter(([k]) => !(r.bodyType === "multipart" && k.toLowerCase() === "content-type"));
  let s = `<?php\n\n$ch = curl_init();\n\ncurl_setopt_array($ch, [\n    CURLOPT_URL => ${phpq(fullUrl(r))},\n    CURLOPT_RETURNTRANSFER => true,\n    CURLOPT_CUSTOMREQUEST => ${phpq(r.method.toUpperCase())},\n`;
  if (r.method.toUpperCase() === "HEAD") s += `    CURLOPT_NOBODY => true,\n`;
  if (hs.length) s += `    CURLOPT_HTTPHEADER => [\n${hs.map(([k, v]) => `        ${phpq(`${k}: ${v}`)},`).join("\n")}\n    ],\n`;
  if (hasBody(r)) {
    if (r.bodyType === "multipart") s += `    CURLOPT_POSTFIELDS => [\n${active(r.form).map((x) => `        ${phpq(x.key.trim())} => ${phpq(x.value)},`).join("\n")}\n    ],\n`;
    else s += `    CURLOPT_POSTFIELDS => ${phpq(r.bodyType === "form" ? formEncoded(r) : r.body)},\n`;
  }
  s += `]);\n\n$response = curl_exec($ch);\n\nif ($response === false) {\n    echo 'Error: ' . curl_error($ch);\n} else {\n    echo curl_getinfo($ch, CURLINFO_HTTP_CODE) . PHP_EOL;\n    echo $response;\n}\n\ncurl_close($ch);\n`;
  return s;
}

// ---------- cURL parser ----------
/** Split a shell command into words: quotes, $'..', escapes and line continuations. */
export function shellSplit(cmd: string): string[] {
  const out: string[] = [];
  let cur = "";
  let has = false;
  let i = 0;
  const s = cmd.replace(/\\\r?\n/g, " ").replace(/\^\r?\n/g, " ");
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      if (has) out.push(cur);
      cur = "";
      has = false;
      i++;
      continue;
    }
    has = true;
    if (ch === "'") {
      const j = s.indexOf("'", i + 1);
      if (j < 0) throw new Error("quote");
      cur += s.slice(i + 1, j);
      i = j + 1;
    } else if (ch === "$" && s[i + 1] === "'") {
      i += 2;
      while (i < s.length && s[i] !== "'") {
        if (s[i] === "\\" && i + 1 < s.length) {
          const n = s[i + 1];
          const map: Record<string, string> = { n: "\n", t: "\t", r: "\r", "\\": "\\", "'": "'", '"': '"', "0": "\0" };
          if (n === "x") {
            cur += String.fromCharCode(parseInt(s.slice(i + 2, i + 4), 16));
            i += 4;
            continue;
          }
          if (n === "u") {
            cur += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16));
            i += 6;
            continue;
          }
          cur += map[n] ?? n;
          i += 2;
        } else cur += s[i++];
      }
      if (i >= s.length) throw new Error("quote");
      i++;
    } else if (ch === '"') {
      i++;
      while (i < s.length && s[i] !== '"') {
        if (s[i] === "\\" && i + 1 < s.length && '"\\$`\n'.includes(s[i + 1])) {
          cur += s[i + 1];
          i += 2;
        } else cur += s[i++];
      }
      if (i >= s.length) throw new Error("quote");
      i++;
    } else if (ch === "\\" && i + 1 < s.length) {
      cur += s[i + 1];
      i += 2;
    } else {
      cur += ch;
      i++;
    }
  }
  if (has) out.push(cur);
  return out;
}

export type ParseResult = { req: Req; warnings: string[] };

/** Parse a cURL command into a Req. Throws "nocurl" or "nourl" or "quote". */
export function parseCurl(cmd: string): ParseResult {
  const words = shellSplit(cmd.trim());
  const start = words.findIndex((w) => /(^|\/)curl(\.exe)?$/.test(w));
  if (start < 0) throw new Error("nocurl");
  const args = words.slice(start + 1);
  const r: Req = { ...defaultReq(), method: "", url: "", query: [], headers: [], bodyType: "none", body: "", form: [], auth: "none", token: "", user: "", pass: "" };
  const warnings: string[] = [];
  const data: string[] = [];
  let getMode = false;
  let jsonFlag = false;
  const need = new Set(["-X", "--request", "-H", "--header", "-d", "--data", "--data-raw", "--data-binary", "--data-ascii", "--data-urlencode", "-F", "--form", "--form-string", "-u", "--user", "-A", "--user-agent", "-b", "--cookie", "-e", "--referer", "--url", "--json", "-o", "--output", "-m", "--max-time", "--connect-timeout", "-x", "--proxy", "--cacert", "--cert", "--key", "-w", "--write-out", "--retry", "-c", "--cookie-jar", "-T", "--upload-file", "-r", "--range", "--oauth2-bearer", "--resolve", "--limit-rate", "-E"]);
  const ignored = new Set(["-o", "--output", "-m", "--max-time", "--connect-timeout", "-x", "--proxy", "--cacert", "--cert", "--key", "-w", "--write-out", "--retry", "-c", "--cookie-jar", "--resolve", "--limit-rate", "-E", "-T", "--upload-file"]);
  for (let i = 0; i < args.length; i++) {
    let a = args[i];
    let val: string | undefined;
    if (a.startsWith("--") && a.includes("=")) {
      const eq = a.indexOf("=");
      val = a.slice(eq + 1);
      a = a.slice(0, eq);
    } else if (/^-[A-Za-z]./.test(a) && need.has(a.slice(0, 2))) {
      val = a.slice(2);
      a = a.slice(0, 2);
    }
    if (a.startsWith("-") && need.has(a) && val === undefined) val = args[++i] ?? "";
    switch (a) {
      case "-X":
      case "--request":
        r.method = (val ?? "").toUpperCase();
        break;
      case "-H":
      case "--header": {
        const v = val ?? "";
        const c = v.indexOf(":");
        if (c > 0) r.headers.push({ key: v.slice(0, c).trim(), value: v.slice(c + 1).trim(), on: true });
        break;
      }
      case "-d":
      case "--data":
      case "--data-ascii":
      case "--data-binary":
      case "--data-raw":
        if (val?.startsWith("@") && a !== "--data-raw") warnings.push(`file:${val.slice(1)}`);
        data.push(a === "-d" || a === "--data" || a === "--data-ascii" ? (val ?? "").replace(/[\r\n]/g, "") : val ?? "");
        break;
      case "--data-urlencode": {
        const v = val ?? "";
        const eq = v.indexOf("=");
        data.push(eq < 0 ? encodeURIComponent(v) : `${v.slice(0, eq)}${eq ? "=" : ""}${encodeURIComponent(v.slice(eq + 1))}`);
        break;
      }
      case "--json":
        jsonFlag = true;
        data.push(val ?? "");
        break;
      case "-F":
      case "--form":
      case "--form-string": {
        const v = val ?? "";
        const eq = v.indexOf("=");
        const value = eq < 0 ? "" : v.slice(eq + 1);
        if (value.startsWith("@") || value.startsWith("<")) warnings.push(`file:${value.slice(1).split(";")[0]}`);
        r.form.push({ key: eq < 0 ? v : v.slice(0, eq), value, on: true });
        r.bodyType = "multipart";
        break;
      }
      case "-u":
      case "--user": {
        const v = val ?? "";
        const c = v.indexOf(":");
        r.auth = "basic";
        r.user = c < 0 ? v : v.slice(0, c);
        r.pass = c < 0 ? "" : v.slice(c + 1);
        break;
      }
      case "--oauth2-bearer":
        r.auth = "bearer";
        r.token = val ?? "";
        break;
      case "-A":
      case "--user-agent":
        r.headers.push({ key: "User-Agent", value: val ?? "", on: true });
        break;
      case "-b":
      case "--cookie":
        r.headers.push({ key: "Cookie", value: val ?? "", on: true });
        break;
      case "-e":
      case "--referer":
        r.headers.push({ key: "Referer", value: val ?? "", on: true });
        break;
      case "-r":
      case "--range":
        r.headers.push({ key: "Range", value: `bytes=${val ?? ""}`, on: true });
        break;
      case "--url":
        r.url = val ?? "";
        break;
      case "-G":
      case "--get":
        getMode = true;
        break;
      case "-I":
      case "--head":
        r.method = "HEAD";
        break;
      default:
        if (ignored.has(a)) break;
        if (!a.startsWith("-") && !r.url) r.url = a;
        else if (/^-[a-zA-Z]+$/.test(a) && a.includes("I") && !a.startsWith("--")) r.method = "HEAD";
    }
  }
  if (!r.url) throw new Error("nourl");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(r.url)) r.url = "http://" + r.url;
  // Split the URL's own query into rows so it can be edited.
  try {
    const u = new URL(r.url);
    u.searchParams.forEach((value, key) => r.query.push({ key, value, on: true }));
    r.url = u.origin + u.pathname + u.hash;
  } catch {
    /* keep as typed */
  }
  if (getMode && data.length) {
    for (const part of data.join("&").split("&")) {
      if (!part) continue;
      const eq = part.indexOf("=");
      const dec = (x: string) => {
        try {
          return decodeURIComponent(x.replace(/\+/g, " "));
        } catch {
          return x;
        }
      };
      r.query.push({ key: dec(eq < 0 ? part : part.slice(0, eq)), value: dec(eq < 0 ? "" : part.slice(eq + 1)), on: true });
    }
  } else if (data.length) {
    const body = data.join("&");
    const ct = r.headers.find((h) => h.key.toLowerCase() === "content-type")?.value.toLowerCase() ?? "";
    if (jsonFlag) {
      if (!r.headers.some((h) => h.key.toLowerCase() === "content-type")) r.headers.push({ key: "Content-Type", value: "application/json", on: true });
      if (!r.headers.some((h) => h.key.toLowerCase() === "accept")) r.headers.push({ key: "Accept", value: "application/json", on: true });
    }
    if (jsonFlag || ct.includes("json")) {
      r.bodyType = "json";
      r.body = body;
    } else if (!ct || ct.includes("x-www-form-urlencoded")) {
      r.bodyType = "form";
      r.form = body.split("&").filter(Boolean).map((p) => {
        const eq = p.indexOf("=");
        const dec = (x: string) => {
          try {
            return decodeURIComponent(x.replace(/\+/g, " "));
          } catch {
            return x;
          }
        };
        return { key: dec(eq < 0 ? p : p.slice(0, eq)), value: dec(eq < 0 ? "" : p.slice(eq + 1)), on: true };
      });
    } else {
      r.bodyType = "text";
      r.body = body;
    }
  }
  if (!r.method) r.method = r.bodyType !== "none" && !getMode ? "POST" : "GET";
  // A bearer token in a header becomes the auth setting so generators render it idiomatically.
  const auth = r.headers.find((h) => h.key.toLowerCase() === "authorization" && /^bearer\s+/i.test(h.value));
  if (auth && r.auth === "none") {
    r.auth = "bearer";
    r.token = auth.value.replace(/^bearer\s+/i, "");
    r.headers = r.headers.filter((h) => h !== auth);
  }
  return { req: r, warnings };
}
