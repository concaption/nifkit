// A cURL command parser: shell-style tokenizer (quotes, $'..', escapes, line continuations for bash and cmd)
// plus the flags people actually paste from browser devtools and API docs.
import { kv, newAuth, newRequest, type KV, type Request } from "./types";
import { paramsFromUrl, withScheme } from "./prepare";

export function tokenize(src: string): string[] {
  const s = src.replace(/\\\r?\n/g, " ").replace(/\^\r?\n/g, " ").replace(/`\r?\n/g, " ");
  const out: string[] = [];
  let cur = "";
  let has = false;
  let i = 0;
  const push = () => {
    if (has) out.push(cur);
    cur = "";
    has = false;
  };
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      push();
      i++;
      continue;
    }
    has = true;
    if (ch === "'") {
      const j = s.indexOf("'", i + 1);
      cur += s.slice(i + 1, j < 0 ? s.length : j);
      i = j < 0 ? s.length : j + 1;
    } else if (ch === "$" && s[i + 1] === "'") {
      i += 2;
      while (i < s.length && s[i] !== "'") {
        if (s[i] === "\\" && i + 1 < s.length) {
          const n = s[i + 1];
          const map: Record<string, string> = { n: "\n", t: "\t", r: "\r", "\\": "\\", "'": "'", '"': '"', "0": "\0" };
          if (n === "x") {
            cur += String.fromCharCode(parseInt(s.slice(i + 2, i + 4), 16));
            i += 4;
          } else if (n === "u") {
            cur += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16));
            i += 6;
          } else {
            cur += map[n] ?? n;
            i += 2;
          }
        } else cur += s[i++];
      }
      i++;
    } else if (ch === '"') {
      i++;
      while (i < s.length && s[i] !== '"') {
        if (s[i] === "\\" && i + 1 < s.length && '"\\$`'.includes(s[i + 1])) {
          cur += s[i + 1];
          i += 2;
        } else cur += s[i++];
      }
      i++;
    } else if (ch === "\\" && i + 1 < s.length) {
      cur += s[i + 1];
      i += 2;
    } else {
      cur += ch;
      i++;
    }
  }
  push();
  return out;
}

const WITH_VALUE = new Set([
  "-X", "--request", "-H", "--header", "-d", "--data", "--data-ascii", "--data-binary", "--data-raw", "--data-urlencode", "--json",
  "-F", "--form", "--form-string", "-u", "--user", "-A", "--user-agent", "-e", "--referer", "-b", "--cookie", "--url", "-T", "--upload-file",
  "--oauth2-bearer", "-o", "--output", "-m", "--max-time", "--connect-timeout", "-x", "--proxy", "-w", "--write-out", "--retry", "-c", "--cookie-jar",
  "-r", "--range", "--cacert", "--cert", "--key", "-E", "--resolve", "--limit-rate", "--max-redirs",
]);
const SHORT_VALUE = new Set(["X", "H", "d", "F", "u", "A", "e", "b", "T", "o", "m", "x", "w", "c", "r", "E"]);

export type CurlResult = { req: Request; warnings: string[] };

export function parseCurl(src: string): CurlResult {
  let toks = tokenize(src.trim());
  if (toks[0]?.toLowerCase() === "curl" || toks[0]?.toLowerCase() === "curl.exe") toks = toks.slice(1);
  else throw new Error("not curl");

  // Expand "-XPOST", "-sSL", "--header=X".
  const args: string[] = [];
  for (const t of toks) {
    if (/^--[\w-]+=/.test(t) && WITH_VALUE.has(t.slice(0, t.indexOf("=")))) {
      args.push(t.slice(0, t.indexOf("=")), t.slice(t.indexOf("=") + 1));
    } else if (/^-[A-Za-z]{2,}/.test(t)) {
      for (let i = 1; i < t.length; i++) {
        const f = t[i];
        if (SHORT_VALUE.has(f)) {
          args.push(`-${f}`);
          if (i + 1 < t.length) args.push(t.slice(i + 1));
          break;
        }
        args.push(`-${f}`);
      }
    } else args.push(t);
  }

  let method = "";
  let url = "";
  const headers: KV[] = [];
  const data: string[] = [];
  const form: KV[] = [];
  let user: string | null = null;
  let get = false;
  let head = false;
  let upload: string | null = null;
  let isJson = false;
  let bearer = "";
  let follow = false;
  const warnings: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const val = () => args[++i] ?? "";
    switch (a) {
      case "-X": case "--request": method = val().toUpperCase(); break;
      case "-H": case "--header": {
        const h = val();
        const c = h.indexOf(":");
        if (c > 0) {
          const k = h.slice(0, c).trim();
          const v = h.slice(c + 1).trim();
          headers.push(kv(k, v));
        } else if (h.endsWith(";")) headers.push(kv(h.slice(0, -1).trim(), ""));
        break;
      }
      case "-d": case "--data": case "--data-ascii": case "--data-binary": case "--data-raw": {
        const v = val();
        if (v.startsWith("@") && a !== "--data-raw") warnings.push(`file:${v.slice(1)}`);
        data.push(a === "--data-raw" || a === "--data-binary" ? v : v.replace(/\r?\n/g, ""));
        break;
      }
      case "--data-urlencode": {
        const v = val();
        const e = v.indexOf("=");
        data.push(e < 0 ? encodeURIComponent(v) : `${v.slice(0, e)}=${encodeURIComponent(v.slice(e + 1))}`);
        break;
      }
      case "--json": data.push(val()); isJson = true; break;
      case "-F": case "--form": case "--form-string": {
        const v = val();
        const e = v.indexOf("=");
        const k = e < 0 ? v : v.slice(0, e);
        let value = e < 0 ? "" : v.slice(e + 1);
        if (a !== "--form-string" && value.startsWith("@")) {
          const name = value.slice(1).split(";")[0];
          form.push(kv(k, "", true, { type: "file", fileName: name.split(/[\\/]/).pop() || name, file: null }));
          warnings.push(`file:${name}`);
        } else {
          if (a !== "--form-string" && value.startsWith("<")) value = "";
          form.push(kv(k, value.replace(/;type=[^;]*$/, ""), true, { type: "text" }));
        }
        break;
      }
      case "-u": case "--user": user = val(); break;
      case "-A": case "--user-agent": headers.push(kv("User-Agent", val())); break;
      case "-e": case "--referer": headers.push(kv("Referer", val())); break;
      case "-b": case "--cookie": {
        const v = val();
        if (v.includes("=")) headers.push(kv("Cookie", v));
        break;
      }
      case "--url": url = val(); break;
      case "-G": case "--get": get = true; break;
      case "-I": case "--head": head = true; break;
      case "-L": case "--location": follow = true; break;
      case "-T": case "--upload-file": upload = val(); break;
      case "--oauth2-bearer": bearer = val(); break;
      default:
        if (WITH_VALUE.has(a)) i++;
        else if (!a.startsWith("-") && !url) url = a;
    }
  }
  if (!url) throw new Error("no url");
  url = withScheme(url);

  const req = newRequest({ url, name: url.replace(/^[a-z]+:\/\//i, "").split("?")[0].slice(0, 80) });
  req.settings.follow = follow || req.settings.follow;
  req.headers = headers;
  if (user !== null) {
    const c = user.indexOf(":");
    req.auth = { ...newAuth("basic"), user: c < 0 ? user : user.slice(0, c), pass: c < 0 ? "" : user.slice(c + 1) };
  } else if (bearer) req.auth = { ...newAuth("bearer"), bearer };
  else req.auth = newAuth("none");

  const ctype = headers.find((h) => h.key.toLowerCase() === "content-type")?.value.toLowerCase() ?? "";
  if (isJson) {
    if (!ctype) req.headers.push(kv("Content-Type", "application/json"));
    if (!headers.some((h) => h.key.toLowerCase() === "accept")) req.headers.push(kv("Accept", "application/json"));
  }

  if (get && data.length) {
    req.url += (req.url.includes("?") ? "&" : "?") + data.join("&");
  } else if (form.length) {
    req.body.mode = "formdata";
    req.body.formdata = form;
    req.headers = req.headers.filter((h) => !(h.key.toLowerCase() === "content-type" && h.value.toLowerCase().startsWith("multipart/")));
  } else if (data.length) {
    const text = data.join("&");
    const looksJson = /^\s*[[{]/.test(text);
    if (isJson || ctype.includes("json") || (!ctype && looksJson)) {
      req.body.mode = "json";
      try {
        req.body.json = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        req.body.json = text;
      }
    } else if ((!ctype || ctype.includes("x-www-form-urlencoded")) && /^[^=&\s]+=[^&]*(&[^=&\s]+=[^&]*)*$/.test(text)) {
      req.body.mode = "urlencoded";
      req.body.urlencoded = text.split("&").map((p) => {
        const e = p.indexOf("=");
        const dec = (s: string) => {
          try {
            return decodeURIComponent(s.replace(/\+/g, " "));
          } catch {
            return s;
          }
        };
        return kv(dec(p.slice(0, e)), dec(p.slice(e + 1)));
      });
    } else {
      req.body.mode = "raw";
      req.body.raw = text;
      req.body.rawLang = ctype.includes("xml") ? "xml" : ctype.includes("html") ? "html" : "text";
    }
  } else if (upload) {
    req.body.mode = "binary";
    req.body.binaryName = upload.split(/[\\/]/).pop() || upload;
    warnings.push(`file:${upload}`);
  }

  req.method = method || (head ? "HEAD" : upload ? "PUT" : !get && (data.length || form.length) ? "POST" : "GET");
  req.params = paramsFromUrl(req.url, []);
  return { req, warnings };
}
