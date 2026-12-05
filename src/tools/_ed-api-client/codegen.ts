// Code snippets for a resolved request in twelve languages and tools.
import { encodeForm, type Spec } from "./prepare";

export const LANGS = [
  { id: "curl", label: "cURL", cm: "plain", ext: "sh" },
  { id: "fetch", label: "JavaScript fetch", cm: "javascript", ext: "js" },
  { id: "axios", label: "JavaScript axios", cm: "javascript", ext: "js" },
  { id: "node", label: "Node.js https", cm: "javascript", ext: "js" },
  { id: "python", label: "Python requests", cm: "python", ext: "py" },
  { id: "go", label: "Go net/http", cm: "go", ext: "go" },
  { id: "php", label: "PHP cURL", cm: "php", ext: "php" },
  { id: "java", label: "Java HttpClient", cm: "java", ext: "java" },
  { id: "csharp", label: "C# HttpClient", cm: "cpp", ext: "cs" },
  { id: "ruby", label: "Ruby Net::HTTP", cm: "plain", ext: "rb" },
  { id: "powershell", label: "PowerShell", cm: "plain", ext: "ps1" },
  { id: "httpie", label: "HTTPie", cm: "plain", ext: "sh" },
] as const;
export type LangId = (typeof LANGS)[number]["id"];

const shq = (s: string) => (/^[A-Za-z0-9_\-./:=@%+,]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);
const dq = (s: string) => JSON.stringify(s).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const phpq = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
const rbq = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
const psq = (s: string) => `'${s.replace(/'/g, "''")}'`;
const goq = (s: string) => (s.includes("`") ? dq(s) : "`" + s + "`");
const csq = (s: string) => (s.includes("\n") || s.includes('"') ? `@"${s.replace(/"/g, '""')}"` : dq(s));
const javaq = (s: string) => dq(s);
const pad = (s: string, n: number) => s.split("\n").join("\n" + " ".repeat(n));

const noCT = (s: Spec) => s.headers.filter(([k]) => !(s.body?.type === "multipart" && k.toLowerCase() === "content-type"));
const ctOf = (s: Spec) => s.headers.find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "";
/** Body as one string, for the languages that send raw text. */
function textBody(s: Spec): string | null {
  const b = s.body;
  if (!b) return null;
  if (b.type === "text") return b.text;
  if (b.type === "urlencoded") return encodeForm(b.fields);
  return null;
}
const isJsonBody = (s: Spec) => {
  if (s.body?.type !== "text" || !/json/i.test(ctOf(s))) return false;
  try {
    JSON.parse(s.body.text);
    return true;
  } catch {
    return false;
  }
};

function curl(s: Spec): string {
  const p = ["curl"];
  if (s.method === "HEAD") p.push("--head");
  else if (s.method !== "GET" || s.body) p.push(`--request ${s.method}`);
  p.push(shq(s.url));
  for (const [k, v] of noCT(s)) p.push(`--header ${shq(`${k}: ${v}`)}`);
  const b = s.body;
  if (b?.type === "text") p.push(`--data-raw ${shq(b.text)}`);
  if (b?.type === "urlencoded") for (const [k, v] of b.fields) p.push(`--data-urlencode ${shq(`${k}=${v}`)}`);
  if (b?.type === "multipart") for (const f of b.fields) p.push(`--form ${shq(f.fileName !== undefined ? `${f.key}=@${f.fileName}` : `${f.key}=${f.value}`)}`);
  if (b?.type === "binary") p.push(`--data-binary ${shq(`@${b.fileName}`)}`);
  return p.join(" \\\n  ");
}

function jsHeaders(h: [string, string][], n: number) {
  if (!h.length) return "{}";
  const sp = " ".repeat(n);
  return `{\n${h.map(([k, v]) => `${sp}  ${/^[A-Za-z_$][\w$]*$/.test(k) ? k : dq(k)}: ${dq(v)}`).join(",\n")}\n${sp}}`;
}
function jsBody(s: Spec): { pre: string; expr: string } | null {
  const b = s.body;
  if (!b) return null;
  if (b.type === "text") return { pre: "", expr: isJsonBody(s) ? `JSON.stringify(${pad(JSON.stringify(JSON.parse(b.text), null, 2), 2)})` : dq(b.text) };
  if (b.type === "urlencoded") return { pre: "", expr: `new URLSearchParams(${pad(JSON.stringify(Object.fromEntries(b.fields), null, 2), 2)})` };
  if (b.type === "binary") return { pre: `// file: ${b.fileName}\nconst file = document.querySelector("input[type=file]").files[0];\n\n`, expr: "file" };
  const lines = b.fields.map((f) => (f.fileName !== undefined ? `form.append(${dq(f.key)}, fileInput.files[0], ${dq(f.fileName)});` : `form.append(${dq(f.key)}, ${dq(f.value ?? "")});`));
  return { pre: `const form = new FormData();\n${lines.join("\n")}\n\n`, expr: "form" };
}

function fetchJs(s: Spec): string {
  const b = jsBody(s);
  const opts = [`  method: ${dq(s.method)}`];
  const h = noCT(s);
  if (h.length) opts.push(`  headers: ${jsHeaders(h, 2)}`);
  if (b) opts.push(`  body: ${b.expr}`);
  return `${b?.pre ?? ""}const res = await fetch(${dq(s.url)}, {\n${opts.join(",\n")},\n});\n\nconsole.log(res.status, await res.text());\n`;
}

function axios(s: Spec): string {
  const b = s.body;
  const cfg = [`  method: ${dq(s.method.toLowerCase())}`, `  url: ${dq(s.url)}`];
  const h = noCT(s).filter(([k, v]) => !(isJsonBody(s) && k.toLowerCase() === "content-type" && v === "application/json"));
  if (h.length) cfg.push(`  headers: ${jsHeaders(h, 2)}`);
  let pre = `import axios from "axios";\n\n`;
  if (b) {
    if (b.type === "text" && isJsonBody(s)) cfg.push(`  data: ${pad(JSON.stringify(JSON.parse(b.text), null, 2), 2)}`);
    else {
      const jb = jsBody(s)!;
      pre += jb.pre;
      cfg.push(`  data: ${jb.expr}`);
    }
  }
  return `${pre}const res = await axios({\n${cfg.join(",\n")},\n});\n\nconsole.log(res.status, res.data);\n`;
}

function node(s: Spec): string {
  let u: URL | null = null;
  try {
    u = new URL(s.url);
  } catch {}
  const mod = u?.protocol === "http:" ? "http" : "https";
  const body = textBody(s);
  const h = noCT(s);
  let pre = "";
  let write = body !== null ? `req.write(${dq(body)});\n` : "";
  if (s.body?.type === "multipart" || s.body?.type === "binary") {
    pre = `// Node 18+: fetch, FormData and Blob are built in and easier for files.\n`;
    write = s.body.type === "binary" ? `req.write(require("fs").readFileSync(${dq(s.body.fileName)}));\n` : `// Build a multipart body with the "form-data" package and pipe it into req.\n`;
  }
  return `${pre}const ${mod} = require("${mod}");\n\nconst options = {\n  method: ${dq(s.method)},\n  hostname: ${dq(u?.hostname ?? "")},\n${u?.port ? `  port: ${u.port},\n` : ""}  path: ${dq(u ? u.pathname + u.search : s.url)},\n  headers: ${jsHeaders(h, 2)},\n};\n\nconst req = ${mod}.request(options, (res) => {\n  let data = "";\n  res.on("data", (chunk) => (data += chunk));\n  res.on("end", () => console.log(res.statusCode, data));\n});\nreq.on("error", (err) => console.error(err));\n${write}req.end();\n`;
}

function pyDict(h: [string, string][], n = 0) {
  if (!h.length) return "{}";
  const sp = " ".repeat(n);
  return `{\n${h.map(([k, v]) => `${sp}    ${dq(k)}: ${dq(v)}`).join(",\n")},\n${sp}}`;
}
function python(s: Spec): string {
  const b = s.body;
  const lines = ["import requests", "", `url = ${dq(s.url)}`];
  const h = noCT(s).filter(([k, v]) => !(isJsonBody(s) && k.toLowerCase() === "content-type" && v === "application/json"));
  const args = ["url"];
  if (h.length) {
    lines.push(`headers = ${pyDict(h)}`);
    args.push("headers=headers");
  }
  if (b?.type === "text") {
    if (isJsonBody(s)) {
      const j = JSON.stringify(JSON.parse(b.text), null, 4).replace(/\btrue\b/g, "True").replace(/\bfalse\b/g, "False").replace(/\bnull\b/g, "None");
      lines.push(`payload = ${j}`);
      args.push("json=payload");
    } else {
      lines.push(`payload = ${dq(b.text)}`);
      args.push("data=payload.encode()");
    }
  }
  if (b?.type === "urlencoded") {
    lines.push(`payload = ${pyDict(b.fields)}`);
    args.push("data=payload");
  }
  if (b?.type === "multipart") {
    const text = b.fields.filter((f) => f.fileName === undefined);
    const files = b.fields.filter((f) => f.fileName !== undefined);
    if (text.length) (lines.push(`data = ${pyDict(text.map((f) => [f.key, f.value ?? ""]))}`), args.push("data=data"));
    if (files.length) (lines.push(`files = {\n${files.map((f) => `    ${dq(f.key)}: open(${dq(f.fileName!)}, "rb")`).join(",\n")},\n}`), args.push("files=files"));
  }
  if (b?.type === "binary") (lines.push(`payload = open(${dq(b.fileName)}, "rb")`), args.push("data=payload"));
  lines.push("", `response = requests.request(${dq(s.method)}, ${args.join(", ")})`, "", "print(response.status_code)", "print(response.text)", "");
  return lines.join("\n");
}

function go(s: Spec): string {
  const body = textBody(s);
  const imports = ['"fmt"', '"io"', '"net/http"'];
  let pre = "";
  let reader = "nil";
  if (body !== null) {
    imports.push('"strings"');
    pre = `\tpayload := strings.NewReader(${goq(body)})\n\n`;
    reader = "payload";
  } else if (s.body?.type === "binary") {
    imports.push('"os"');
    pre = `\tpayload, _ := os.Open(${dq(s.body.fileName)})\n\tdefer payload.Close()\n\n`;
    reader = "payload";
  } else if (s.body?.type === "multipart") {
    imports.push('"bytes"', '"mime/multipart"', '"os"');
    pre = `\tpayload := &bytes.Buffer{}\n\twriter := multipart.NewWriter(payload)\n`;
    for (const f of s.body.fields) {
      if (f.fileName !== undefined) pre += `\tif f, err := os.Open(${dq(f.fileName)}); err == nil {\n\t\tpart, _ := writer.CreateFormFile(${dq(f.key)}, ${dq(f.fileName)})\n\t\tio.Copy(part, f)\n\t\tf.Close()\n\t}\n`;
      else pre += `\twriter.WriteField(${dq(f.key)}, ${dq(f.value ?? "")})\n`;
    }
    pre += `\twriter.Close()\n\n`;
    reader = "payload";
  }
  const hs = noCT(s).map(([k, v]) => `\treq.Header.Add(${dq(k)}, ${dq(v)})`);
  if (s.body?.type === "multipart") hs.push(`\treq.Header.Set("Content-Type", writer.FormDataContentType())`);
  return `package main\n\nimport (\n${imports.map((i) => `\t${i}`).join("\n")}\n)\n\nfunc main() {\n${pre}\treq, err := http.NewRequest(${dq(s.method)}, ${dq(s.url)}, ${reader})\n\tif err != nil {\n\t\tpanic(err)\n\t}\n${hs.join("\n")}${hs.length ? "\n" : ""}\n\tres, err := http.DefaultClient.Do(req)\n\tif err != nil {\n\t\tpanic(err)\n\t}\n\tdefer res.Body.Close()\n\n\tbody, _ := io.ReadAll(res.Body)\n\tfmt.Println(res.StatusCode, string(body))\n}\n`;
}

function php(s: Spec): string {
  const opts = [`  CURLOPT_URL => ${phpq(s.url)}`, "  CURLOPT_RETURNTRANSFER => true", `  CURLOPT_CUSTOMREQUEST => ${phpq(s.method)}`];
  if (s.method === "HEAD") opts.push("  CURLOPT_NOBODY => true");
  const h = noCT(s);
  if (h.length) opts.push(`  CURLOPT_HTTPHEADER => [\n${h.map(([k, v]) => `    ${phpq(`${k}: ${v}`)}`).join(",\n")},\n  ]`);
  const body = textBody(s);
  if (body !== null) opts.push(`  CURLOPT_POSTFIELDS => ${phpq(body)}`);
  if (s.body?.type === "multipart") opts.push(`  CURLOPT_POSTFIELDS => [\n${s.body.fields.map((f) => `    ${phpq(f.key)} => ${f.fileName !== undefined ? `new CURLFile(${phpq(f.fileName)})` : phpq(f.value ?? "")}`).join(",\n")},\n  ]`);
  if (s.body?.type === "binary") opts.push(`  CURLOPT_POSTFIELDS => file_get_contents(${phpq(s.body.fileName)})`);
  return `<?php\n\n$curl = curl_init();\n\ncurl_setopt_array($curl, [\n${opts.join(",\n")},\n]);\n\n$response = curl_exec($curl);\n$status = curl_getinfo($curl, CURLINFO_HTTP_CODE);\ncurl_close($curl);\n\necho $status . PHP_EOL . $response;\n`;
}

function java(s: Spec): string {
  const body = textBody(s);
  let pub = "HttpRequest.BodyPublishers.noBody()";
  let note = "";
  if (body !== null) pub = `HttpRequest.BodyPublishers.ofString(${javaq(body)})`;
  if (s.body?.type === "binary") pub = `HttpRequest.BodyPublishers.ofFile(java.nio.file.Path.of(${javaq(s.body.fileName)}))`;
  if (s.body?.type === "multipart") note = "        // HttpClient has no multipart builder: assemble the body with a boundary or use a library.\n";
  const hs = noCT(s).filter(([k]) => !["host", "connection", "content-length", "expect", "upgrade"].includes(k.toLowerCase()));
  return `import java.net.URI;\nimport java.net.http.HttpClient;\nimport java.net.http.HttpRequest;\nimport java.net.http.HttpResponse;\n\npublic class Main {\n    public static void main(String[] args) throws Exception {\n${note}        HttpRequest request = HttpRequest.newBuilder()\n            .uri(URI.create(${javaq(s.url)}))\n${hs.map(([k, v]) => `            .header(${javaq(k)}, ${javaq(v)})\n`).join("")}            .method(${javaq(s.method)}, ${pub})\n            .build();\n\n        HttpResponse<String> response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());\n        System.out.println(response.statusCode());\n        System.out.println(response.body());\n    }\n}\n`;
}

function csharp(s: Spec): string {
  const ct = ctOf(s);
  const hs = noCT(s).filter(([k]) => k.toLowerCase() !== "content-type");
  let content = "";
  const b = s.body;
  if (b?.type === "text") content = `request.Content = new StringContent(${csq(b.text)}, System.Text.Encoding.UTF8, ${dq(ct.split(";")[0] || "text/plain")});\n`;
  if (b?.type === "urlencoded") content = `request.Content = new FormUrlEncodedContent(new Dictionary<string, string>\n{\n${b.fields.map(([k, v]) => `    { ${dq(k)}, ${dq(v)} }`).join(",\n")}\n});\n`;
  if (b?.type === "multipart") content = `var form = new MultipartFormDataContent();\n${b.fields.map((f) => (f.fileName !== undefined ? `form.Add(new StreamContent(File.OpenRead(${dq(f.fileName)})), ${dq(f.key)}, ${dq(f.fileName)});` : `form.Add(new StringContent(${dq(f.value ?? "")}), ${dq(f.key)});`)).join("\n")}\nrequest.Content = form;\n`;
  if (b?.type === "binary") content = `request.Content = new ByteArrayContent(File.ReadAllBytes(${dq(b.fileName)}));\nrequest.Content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue(${dq(ct || "application/octet-stream")});\n`;
  return `using System.Net.Http;\n\nvar client = new HttpClient();\nvar request = new HttpRequestMessage(new HttpMethod(${dq(s.method)}), ${dq(s.url)});\n${hs.map(([k, v]) => `request.Headers.TryAddWithoutValidation(${dq(k)}, ${dq(v)});`).join("\n")}${hs.length ? "\n" : ""}${content}\nvar response = await client.SendAsync(request);\nConsole.WriteLine((int)response.StatusCode);\nConsole.WriteLine(await response.Content.ReadAsStringAsync());\n`;
}

function ruby(s: Spec): string {
  const cls: Record<string, string> = { GET: "Get", POST: "Post", PUT: "Put", PATCH: "Patch", DELETE: "Delete", HEAD: "Head", OPTIONS: "Options" };
  const k = cls[s.method] ?? "Get";
  const body = textBody(s);
  let bodyLine = body !== null ? `request.body = ${rbq(body)}\n` : "";
  if (s.body?.type === "multipart") bodyLine = `request.set_form([\n${s.body.fields.map((f) => (f.fileName !== undefined ? `  [${rbq(f.key)}, File.open(${rbq(f.fileName)})]` : `  [${rbq(f.key)}, ${rbq(f.value ?? "")}]`)).join(",\n")}\n], "multipart/form-data")\n`;
  if (s.body?.type === "binary") bodyLine = `request.body = File.binread(${rbq(s.body.fileName)})\n`;
  return `require "uri"\nrequire "net/http"\n\nurl = URI(${rbq(s.url)})\n\nhttp = Net::HTTP.new(url.host, url.port)\nhttp.use_ssl = url.scheme == "https"\n\nrequest = Net::HTTP::${k}.new(url)\n${noCT(s).map(([a, b]) => `request[${rbq(a)}] = ${rbq(b)}`).join("\n")}${noCT(s).length ? "\n" : ""}${bodyLine}\nresponse = http.request(request)\nputs response.code\nputs response.body\n`;
}

function powershell(s: Spec): string {
  const ct = ctOf(s);
  const hs = noCT(s).filter(([k]) => k.toLowerCase() !== "content-type");
  const lines: string[] = [];
  if (hs.length) lines.push(`$headers = @{\n${hs.map(([k, v]) => `    ${psq(k)} = ${psq(v)}`).join("\n")}\n}`);
  const args = [`-Uri ${psq(s.url)}`, `-Method ${s.method[0] + s.method.slice(1).toLowerCase()}`];
  if (hs.length) args.push("-Headers $headers");
  const body = textBody(s);
  if (body !== null) {
    lines.push(`$body = @'\n${body}\n'@`);
    args.push("-Body $body");
    if (ct) args.push(`-ContentType ${psq(ct)}`);
  }
  if (s.body?.type === "multipart") {
    lines.push(`$form = @{\n${s.body.fields.map((f) => `    ${psq(f.key)} = ${f.fileName !== undefined ? `Get-Item -Path ${psq(f.fileName)}` : psq(f.value ?? "")}`).join("\n")}\n}`);
    args.push("-Form $form");
  }
  if (s.body?.type === "binary") args.push(`-InFile ${psq(s.body.fileName)}`, `-ContentType ${psq(ct || "application/octet-stream")}`);
  lines.push(`$response = Invoke-RestMethod ${args.join(" ")}`, "$response | ConvertTo-Json -Depth 10");
  return lines.join("\n\n") + "\n";
}

function httpie(s: Spec): string {
  const b = s.body;
  const p = ["http"];
  if (b?.type === "urlencoded") p.push("--form");
  if (b?.type === "multipart") p.push("--multipart");
  p.push(s.method, shq(s.url));
  for (const [k, v] of noCT(s)) p.push(shq(`${k}:${v}`));
  if (b?.type === "urlencoded") for (const [k, v] of b.fields) p.push(shq(`${k}=${v}`));
  if (b?.type === "multipart") for (const f of b.fields) p.push(shq(f.fileName !== undefined ? `${f.key}@${f.fileName}` : `${f.key}=${f.value}`));
  let cmd = p.join(" \\\n  ");
  if (b?.type === "text") cmd = `printf '%s' ${shq(b.text)} | ${cmd}`;
  if (b?.type === "binary") cmd = `${cmd} < ${shq(b.fileName)}`;
  return cmd + "\n";
}

const GEN: Record<LangId, (s: Spec) => string> = { curl, fetch: fetchJs, axios, node, python, go, php, java, csharp, ruby, powershell, httpie };

export function generate(lang: LangId, s: Spec): string {
  return GEN[lang](s);
}
