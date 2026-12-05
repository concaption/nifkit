// fetch(...) calls -> curl commands. The source is read, never run: string/object literals and simple
// `const x = ...` declarations are resolved; anything computed at run time is kept as a placeholder
// and reported in the notes.
import { isCall, isIdent, isPlainObj, LitError, LitParser, type Lit } from "./jslit";

export type CurlShell = "bash" | "cmd" | "powershell";
export type FetchCurlOptions = { shell: CurlShell; multiline: boolean; longFlags: boolean; compressed: boolean; location: boolean; silent: boolean };

/** Notes come back as codes plus a detail so the tool can translate them. */
export type FetchNote = { code: "unresolved" | "template" | "credentials" | "formFile" | "bodyUnknown" | "parse" | "spread" | "mode"; detail: string; call: number };

const CONCAT = Symbol("concat");
type Concat = { [CONCAT]: Lit[] };
const isConcat = (v: unknown): v is Concat => !!v && typeof v === "object" && CONCAT in (v as object);

/** One expression: a literal, optionally joined with `+`, with `await` and `as T` skipped. */
function expr(p: LitParser): Lit {
  p.ws();
  if (p.s.startsWith("await ", p.i)) p.i += 6;
  const parts: Lit[] = [p.value()];
  for (;;) {
    p.ws();
    if (/^as\s/.test(p.s.slice(p.i, p.i + 3))) {
      p.i += 2;
      p.ws();
      p.ident();
      continue;
    }
    if (p.s[p.i] === "+" && p.s[p.i + 1] !== "+") {
      p.i++;
      parts.push(p.value());
      continue;
    }
    break;
  }
  return parts.length === 1 ? parts[0] : ({ [CONCAT]: parts } as unknown as Lit);
}

type Env = Map<string, Lit>;

function declarations(src: string): Env {
  const env: Env = new Map();
  const re = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::\s*[\w$.<>[\]| ]+)?=\s*/g;
  for (let m; (m = re.exec(src)); ) {
    const p = new LitParser(src);
    p.allowSpread = true;
    p.i = m.index + m[0].length;
    try {
      env.set(m[1], expr(p));
    } catch {
      /* not a literal: stays unresolved */
    }
  }
  return env;
}

function findCalls(src: string): number[] {
  const out: number[] = [];
  const re = /(?:^|[^\w$.])(?:(?:window|globalThis|self)\.)?fetch\s*\(/g;
  for (let m; (m = re.exec(src)); ) out.push(m.index + m[0].length);
  return out;
}

type Req = { url: string; method: string; headers: [string, string][]; data: string | null; form: [string, string][]; credentials: string | null };

export function fetchToCurl(src: string, o: FetchCurlOptions): { code: string; notes: FetchNote[]; count: number } {
  const env = declarations(src);
  const notes: FetchNote[] = [];
  const calls = findCalls(src);
  const blocks: string[] = [];
  calls.forEach((start, idx) => {
    const call = idx + 1;
    const note = (code: FetchNote["code"], detail: string) => {
      if (!notes.some((n) => n.code === code && n.detail === detail && n.call === call)) notes.push({ code, detail, call });
    };
    const resolve = (v: Lit, depth = 0): Lit => {
      if (depth > 20) return v;
      if (isIdent(v) && env.has(v.$ident)) return resolve(env.get(v.$ident), depth + 1);
      return v;
    };
    /** A value as a string, substituting what we can and noting what we cannot. */
    const str = (v0: Lit): string => {
      const v = resolve(v0);
      if (typeof v === "string") {
        return v.replace(/\$\{\s*([^}]*?)\s*\}/g, (all, inner: string) => {
          const r = /^[A-Za-z_$][\w$]*$/.test(inner) ? resolve({ $ident: inner }) : undefined;
          if (typeof r === "string" || typeof r === "number" || typeof r === "boolean") return String(r);
          note("template", all);
          return all;
        });
      }
      if (typeof v === "number" || typeof v === "boolean") return String(v);
      if (v === null || v === undefined) return "";
      if (isConcat(v)) return v[CONCAT].map(str).join("");
      if (isIdent(v)) {
        note("unresolved", v.$ident);
        return "${" + v.$ident + "}";
      }
      if (isCall(v)) {
        if (v.$call === "String" && v.args.length) return str(v.args[0]);
        if (v.$call === "encodeURIComponent" && v.args.length) return encodeURIComponent(str(v.args[0]));
        if (v.$call === "JSON.stringify" && v.args.length) return JSON.stringify(plain(v.args[0]));
        if (v.$call === "new URL" && v.args.length) return v.args[1] !== undefined ? new URL(str(v.args[0]), str(v.args[1])).href : str(v.args[0]);
        if (v.$call === "new URLSearchParams") return params(v).toString();
        if (/\.toString$/.test(v.$call)) return str({ $ident: v.$call.replace(/\.toString$/, "") });
        note("unresolved", `${v.$call}(...)`);
        return "${" + v.$call + "()}";
      }
      return JSON.stringify(plain(v));
    };
    /** A literal with identifiers resolved, ready for JSON.stringify. */
    const plain = (v0: Lit): unknown => {
      const v = resolve(v0);
      if (Array.isArray(v)) return v.map(plain);
      if (isPlainObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
      if (isIdent(v) || isCall(v) || isConcat(v)) return str(v);
      return v;
    };
    /** Merge `...name` entries whose value we can resolve; note the rest. */
    const spreadOut = (obj: { [k: string]: Lit }): { [k: string]: Lit } => {
      const out: { [k: string]: Lit } = {};
      for (const [k, x] of Object.entries(obj)) {
        if (!k.startsWith("...")) {
          out[k] = x;
          continue;
        }
        const r = resolve(x);
        if (isPlainObj(r)) Object.assign(out, spreadOut(r));
        else note("spread", k);
      }
      return out;
    };
    const params = (v: Lit) => {
      const sp = new URLSearchParams();
      const arg = v && isCall(v) ? resolve(v.args[0]) : undefined;
      if (typeof arg === "string" || isConcat(arg)) return new URLSearchParams(str(arg));
      if (Array.isArray(arg)) for (const pair of arg) Array.isArray(pair) && sp.append(str(pair[0]), str(pair[1]));
      else if (isPlainObj(arg)) for (const [k, x] of Object.entries(arg)) sp.append(k, str(x));
      return sp;
    };
    const appends = (name: string, method: "append" | "set"): [Lit, Lit][] => {
      const out: [Lit, Lit][] = [];
      const re = new RegExp(`\\b${name.replace(/\$/g, "\\$")}\\.${method}\\s*\\(`, "g");
      for (let m; (m = re.exec(src)); ) {
        const p = new LitParser(src);
        p.i = m.index + m[0].length;
        try {
          const k = expr(p);
          p.eat(",");
          const val = expr(p);
          out.push([k, val]);
        } catch {
          /* skip */
        }
      }
      return out;
    };
    const headerPairs = (h0: Lit, holder?: string): [string, string][] => {
      const h = resolve(h0);
      const out: [string, string][] = [];
      if (isCall(h) && h.$call === "new Headers") {
        out.push(...headerPairs(h.args[0]));
      } else if (Array.isArray(h)) {
        for (const pair of h) if (Array.isArray(pair)) out.push([str(pair[0]), str(pair[1])]);
      } else if (isPlainObj(h)) {
        for (const [k, x] of Object.entries(spreadOut(h))) if (x !== undefined) out.push([k, str(x)]);
      } else if (h !== undefined && h !== null) note("unresolved", isIdent(h) ? h.$ident : "headers");
      if (holder) for (const [k, x] of [...appends(holder, "append"), ...appends(holder, "set")]) out.push([str(k), str(x)]);
      return out;
    };

    const p = new LitParser(src);
    p.allowSpread = true;
    p.i = start;
    let a1: Lit;
    let a2: Lit = undefined;
    try {
      a1 = expr(p);
      if (p.peek() === ",") {
        p.i++;
        if (p.peek() !== ")") a2 = expr(p);
      }
    } catch (e) {
      const msg = e instanceof LitError ? e.message : String(e);
      note(/Spread/.test(msg) ? "spread" : "parse", msg);
      return;
    }
    // fetch(new Request(url, init)) and fetch(request, init)
    let initLit = resolve(a2);
    let urlLit = a1;
    const r1 = resolve(a1);
    if (isCall(r1) && r1.$call === "new Request") {
      urlLit = r1.args[0];
      const inner = resolve(r1.args[1]);
      initLit = isPlainObj(inner) ? { ...inner, ...(isPlainObj(initLit) ? initLit : {}) } : initLit;
    }
    const init: { [k: string]: Lit } = isPlainObj(initLit) ? spreadOut(initLit) : {};
    if (initLit !== undefined && !isPlainObj(initLit)) note("unresolved", isIdent(initLit) ? initLit.$ident : "init");
    const req: Req = { url: str(urlLit), method: init.method !== undefined ? str(init.method).toUpperCase() : "GET", headers: [], data: null, form: [], credentials: null };
    const headersHolder = isIdent(init.headers) ? init.headers.$ident : undefined;
    req.headers = headerPairs(init.headers, headersHolder);
    const hasHeader = (n: string) => req.headers.some(([k]) => k.toLowerCase() === n.toLowerCase());
    // Body
    if (init.body !== undefined && init.body !== null) {
      const raw = init.body;
      const b = resolve(raw);
      const holder = isIdent(raw) ? raw.$ident : undefined;
      if (isCall(b) && b.$call === "new FormData") {
        const pairs = holder ? appends(holder, "append").concat(appends(holder, "set")) : [];
        for (const [k, v] of pairs) {
          const rv = resolve(v);
          if (typeof rv === "string" || typeof rv === "number" || typeof rv === "boolean" || isConcat(rv)) req.form.push([str(k), str(rv)]);
          else {
            const name = isIdent(rv) ? rv.$ident : "file";
            note("formFile", `${str(k)} (${name})`);
            req.form.push([str(k), "@" + name]);
          }
        }
        if (!pairs.length) note("bodyUnknown", "FormData");
      } else if (isCall(b) && b.$call === "new URLSearchParams") {
        const sp = params(b);
        if (holder) for (const [k, v] of [...appends(holder, "append"), ...appends(holder, "set")]) sp.append(str(k), str(v));
        req.data = sp.toString();
      } else if (typeof b === "string" || isConcat(b) || (isCall(b) && b.$call === "JSON.stringify")) {
        req.data = str(b);
        // fetch sends string bodies as text/plain unless told otherwise; curl would say form-urlencoded.
        if (!hasHeader("content-type")) req.headers.push(["Content-Type", "text/plain;charset=UTF-8"]);
      } else if (isPlainObj(b) || Array.isArray(b)) {
        // Passing an object to fetch sends "[object Object]"; most people meant JSON.
        req.data = JSON.stringify(plain(b));
        note("bodyUnknown", "object body (sent as JSON)");
      } else {
        note("bodyUnknown", isIdent(b) ? b.$ident : isCall(b) ? b.$call : "body");
        req.data = "@" + (isIdent(b) ? b.$ident : "body.bin");
      }
    }
    if (init.credentials !== undefined) {
      const cr = str(init.credentials);
      if (cr === "include" || cr === "same-origin") {
        req.credentials = cr;
        note("credentials", cr);
      }
    }
    if (init.referrer !== undefined && !hasHeader("referer")) {
      const ref = str(init.referrer);
      if (ref && ref !== "about:client") req.headers.push(["Referer", ref]);
    }
    if (init.mode !== undefined && str(init.mode) === "no-cors") note("mode", "no-cors");
    const follow = init.redirect === undefined || str(init.redirect) === "follow";
    blocks.push(render(req, o, follow, call, calls.length));
  });
  return { code: blocks.join("\n\n") + (blocks.length ? "\n" : ""), notes, count: calls.length };
}

function quote(s: string, shell: CurlShell) {
  if (shell === "bash") return /^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
  if (shell === "powershell") return `'${s.replace(/'/g, "''")}'`;
  // cmd.exe: double quotes, inner quotes escaped for curl's own argument parser
  return `"${s.replace(/"/g, '\\"').replace(/%/g, "%%")}"`;
}

function render(r: Req, o: FetchCurlOptions, follow: boolean, call: number, total: number) {
  const f = (short: string, long: string) => (o.longFlags ? long : short);
  const q = (s: string) => quote(s, o.shell);
  const args: string[] = [];
  if (o.silent) args.push(o.longFlags ? "--silent --show-error" : "-sS");
  if (follow && o.location) args.push(f("-L", "--location"));
  const hasBody = r.data !== null || r.form.length > 0;
  const implied = hasBody ? "POST" : "GET";
  if (r.method !== implied) args.push(`${f("-X", "--request")} ${r.method}`);
  for (const [k, v] of r.headers) {
    if (o.compressed && k.toLowerCase() === "accept-encoding") continue;
    args.push(`${f("-H", "--header")} ${q(`${k}: ${v}`)}`);
  }
  if (r.credentials) args.push(`${f("-b", "--cookie")} ${q("name=value")}`);
  if (r.data !== null) args.push(r.data.startsWith("@") && !r.data.includes(" ") ? `--data-binary ${q(r.data)}` : `--data-raw ${q(r.data)}`);
  for (const [k, v] of r.form) args.push(`${f("-F", "--form")} ${q(`${k}=${v}`)}`);
  if (o.compressed) args.push("--compressed");
  const exe = o.shell === "powershell" ? "curl.exe" : "curl";
  const head = `${exe} ${q(r.url)}`;
  const cont = o.shell === "bash" ? " \\" : o.shell === "cmd" ? " ^" : " `";
  const body = o.multiline && args.length ? [head + cont, ...args.map((a, i) => `  ${a}${i < args.length - 1 ? cont : ""}`)].join("\n") : [head, ...args].join(" ");
  const comment = o.shell === "cmd" ? "REM" : "#";
  return total > 1 ? `${comment} fetch ${call}\n${body}` : body;
}

export const FETCH_SAMPLE = `const API = "https://api.example.com/v1";
const token = "YOUR_TOKEN";

// JSON POST
await fetch(\`\${API}/orders\`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: \`Bearer \${token}\`,
  },
  body: JSON.stringify({ sku: "A-100", qty: 2, gift: false }),
});

// Form post with URLSearchParams
fetch("https://example.com/login", {
  method: "POST",
  body: new URLSearchParams({ user: "ada", remember: "1" }),
  credentials: "include",
});
`;
