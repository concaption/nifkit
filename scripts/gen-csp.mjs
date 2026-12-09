#!/usr/bin/env node
// Content-Security-Policy for the key pages: every tool that can use a key from the key vault, and Settings.
// The policy is derived from the code:
//   connect-src  'self' + every provider origin in PROVIDERS (src/lib/key-vault.ts) + the media hosts the image
//                tools download from + localhost for local model servers + the hosts the key tools fetch from
//   pages        KEY_TOOLS (src/lib/tool-meta.ts) + settings, in every locale (src/lib/i18n.ts)
// Analytics is skipped on these pages (src/lib/analytics.ts), so GTM and Mixpanel are not allowed.
//
// Usage:
//   node scripts/gen-csp.mjs [out-file] [--format text|json] [--report-only] [--hashes <export dir>] [--check] [--dev[=<port>]]
//   out-file        where to write (default: stdout)
//   --format        text (default): the page list and the header line; json: {header, value, pathRegexp, paths}
//                   for whatever applies the header on the web server
//   --report-only   Content-Security-Policy-Report-Only instead of the enforcing header
//   --hashes DIR    read the built pages in DIR (the static export) and allow their inline scripts by SHA-256
//                   hash instead of 'unsafe-inline'. Hashes change on every build and differ per page, so this
//                   output must be regenerated and applied together with each deploy (one policy per page).
//                   Without it the policy uses 'unsafe-inline' for scripts (see the note below).
//   --check         list hosts that appear in the key tools' code but not in the policy (links are fine)
//   --dev[=PORT]    adds what `next dev` needs ('unsafe-eval', the HMR websocket). For local tests only.
//
// Why 'unsafe-inline' by default: Next.js static export pages carry about 16 inline scripts (the RSC payload
// self.__next_f.push(...) chunks and the theme script), different on every page and every build. A static header
// cannot list them; --hashes does, per page, when the deploy can regenerate the header each time.
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const root = new URL("..", import.meta.url).pathname;
const require = createRequire(join(root, "package.json"));
const ts = require("typescript");

// ---------- args ----------
const argv = process.argv.slice(2);
const opt = { out: "", format: "text", reportOnly: false, hashes: "", check: false, dev: 0 };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--format") opt.format = argv[++i];
  else if (a.startsWith("--format=")) opt.format = a.slice(9);
  else if (a === "--report-only") opt.reportOnly = true;
  else if (a === "--hashes") opt.hashes = argv[++i];
  else if (a.startsWith("--hashes=")) opt.hashes = a.slice(9);
  else if (a === "--check") opt.check = true;
  else if (a === "--dev") opt.dev = 3000;
  else if (a.startsWith("--dev=")) opt.dev = Number(a.slice(6));
  else if (a === "-h" || a === "--help") {
    console.log(readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(1, 26).join("\n"));
    process.exit(0);
  } else if (!a.startsWith("-")) opt.out = a;
  else throw new Error(`unknown option ${a}`);
}
if (!["text", "json"].includes(opt.format)) throw new Error("--format must be text or json");

// ---------- read the source of truth (TypeScript modules without imports) ----------
const tmp = mkdtempSync(join(tmpdir(), "gen-csp-"));
async function loadTs(rel) {
  const src = readFileSync(join(root, rel), "utf8");
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const f = join(tmp, rel.replace(/[\\/]/g, "_") + ".mjs");
  writeFileSync(f, js);
  return import(pathToFileURL(f).href);
}
let PROVIDERS, KEY_TOOLS, LOCALE_CODES;
try {
  ({ PROVIDERS } = await loadTs("src/lib/key-vault.ts"));
  ({ KEY_TOOLS } = await loadTs("src/lib/tool-meta.ts"));
  ({ LOCALE_CODES } = await loadTs("src/lib/i18n.ts"));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
const SEGMENTS = [...KEY_TOOLS, "settings"]; // keep in sync with KEY_PAGE_SEGMENTS in src/lib/key-pages.ts

// ---------- the policy ----------
const uniq = (xs) => [...new Set(xs)];
const providerOrigins = uniq(Object.values(PROVIDERS).flatMap((p) => p.origins));
// Public media the image tools show and download (src/tools/_tk-byok/gifs.ts mediaHost, photos.ts). No key goes there.
const MEDIA = [
  "https://media.giphy.com",
  "https://media0.giphy.com",
  "https://media1.giphy.com",
  "https://media2.giphy.com",
  "https://media3.giphy.com",
  "https://media4.giphy.com",
  "https://i.giphy.com",
  "https://media.tenor.com",
  "https://c.tenor.com",
  "https://images.unsplash.com",
  "https://images.pexels.com",
];
// Local model servers (Ollama, LM Studio, custom http endpoints on this machine; see customOrigin()). CSP host
// sources cannot express [::1], so IPv6 loopback endpoints are blocked by this policy.
const LOCAL = ["http://localhost:*", "http://127.0.0.1:*"];
// Hosts the key tools fetch from on the page itself (workers fetch under their own, header-less policy):
//   cdn.jsdelivr.net   sql.js WASM (src/tools/_database/sqljs.ts) for ask-your-csv and ai-sql-generator
//   huggingface.co, *.hf.co  open-model weights (src/tools/_open-model): files redirect to the hf.co CDN
const FETCH = ["https://cdn.jsdelivr.net", "https://huggingface.co", "https://*.hf.co"];
// Scripts from other hosts:
//   challenges.cloudflare.com  Turnstile in the Feedback dialog, which is on every page (src/lib/turnstile.ts)
//   cdn.tailwindcss.com        screenshot-to-html's sandboxed srcdoc preview, which inherits the page policy
const SCRIPTS = ["https://challenges.cloudflare.com", "https://cdn.tailwindcss.com"];

function policy({ hashes = null } = {}) {
  const script = ["'self'", ...(hashes ? hashes.map((h) => `'sha256-${h}'`) : []), "'unsafe-inline'", "'wasm-unsafe-eval'", ...SCRIPTS];
  const connect = ["'self'", ...providerOrigins, ...MEDIA, ...FETCH, ...LOCAL];
  if (opt.dev) {
    script.push("'unsafe-eval'");
    connect.push(`ws://localhost:${opt.dev}`, `ws://127.0.0.1:${opt.dev}`);
  }
  const d = {
    "default-src": ["'self'"],
    "script-src": script,
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", ...MEDIA],
    "media-src": ["'self'", "data:", "blob:", ...MEDIA],
    "font-src": ["'self'", "data:"],
    "connect-src": uniq(connect),
    "worker-src": ["'self'", "blob:"],
    "frame-src": ["https://challenges.cloudflare.com"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(d)
    .map(([k, v]) => `${k} ${v.join(" ")}`)
    .join("; ");
}

// ---------- pages ----------
const pages = LOCALE_CODES.flatMap((l) => SEGMENTS.map((s) => `/${l}/${s}/`));
const paths = pages.flatMap((p) => [p, p + "index.html"]);
const header = opt.reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy";
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pathRegexp = `^/(${LOCALE_CODES.map(esc).join("|")})/(${SEGMENTS.map(esc).join("|")})/(index\\.html)?$`;

// ---------- inline script hashes from a static export ----------
function inlineHashes(dir, page) {
  const file = join(dir, page, "index.html");
  if (!existsSync(file)) return null;
  const html = readFileSync(file, "utf8");
  const out = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1];
    if (/\bsrc\s*=/.test(attrs)) continue;
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1]?.toLowerCase();
    if (type && !["text/javascript", "module", "application/javascript"].includes(type)) continue; // JSON-LD etc. never run
    out.push(createHash("sha256").update(m[2], "utf8").digest("base64"));
  }
  return uniq(out);
}

// ---------- output ----------
let text;
if (opt.hashes) {
  const dir = resolve(opt.hashes);
  const per = [];
  const missing = [];
  for (const p of pages) {
    const h = inlineHashes(dir, p);
    if (!h) missing.push(p);
    else per.push({ page: p, value: policy({ hashes: h }) });
  }
  if (missing.length) console.error(`gen-csp: ${missing.length} pages not in ${dir} (not built?), skipped: ${missing.slice(0, 5).join(" ")}${missing.length > 5 ? " ..." : ""}`);
  if (opt.format === "json") text = JSON.stringify({ header, pages: per.map((x) => ({ paths: [x.page, x.page + "index.html"], value: x.value })) }, null, 2) + "\n";
  else text = per.map((x) => `# ${x.page}\n${header}: ${x.value}`).join("\n\n") + "\n";
} else {
  const value = policy();
  if (opt.format === "json") text = JSON.stringify({ header, value, pathRegexp, paths }, null, 2) + "\n";
  else text = `# Key pages (${pages.length}): ${SEGMENTS.length} pages x ${LOCALE_CODES.length} locales, each as <page>/ and <page>/index.html\n# Path pattern: ${pathRegexp}\n${paths.map((p) => "# " + p).join("\n")}\n${header}: ${value}\n`;
}

if (opt.check) {
  // Hosts referenced by the key tools' code (tool file + its relative imports), compared with the policy.
  const allowed = new Set([...providerOrigins, ...MEDIA, ...FETCH, ...SCRIPTS, "https://challenges.cloudflare.com"].map((o) => new URL(o).host));
  const seen = new Map();
  const visit = (file, from) => {
    if (seen.has(file) || !existsSync(file)) return;
    seen.set(file, from);
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/from\s+["'](\.{1,2}\/[^"']+)["']|import\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/g)) {
      const rel = m[1] || m[2];
      for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
        const f = resolve(dirname(file), rel + ext);
        if (existsSync(f) && !f.endsWith("/")) {
          try {
            if (readFileSync(f)) visit(f, from);
            break;
          } catch {}
        }
      }
    }
  };
  for (const slug of KEY_TOOLS) visit(join(root, "src/tools", slug + ".tsx"), slug);
  const report = new Map();
  for (const [file, slug] of seen) {
    for (const m of readFileSync(file, "utf8").matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
      const host = m[1].toLowerCase();
      if (allowed.has(host) || host === "example.com" || host.endsWith(".example.com")) continue;
      if (!report.has(host)) report.set(host, new Set());
      report.get(host).add(file.replace(root, "") + ` (${slug})`);
    }
  }
  console.error(`gen-csp --check: ${seen.size} files scanned. Hosts in code but not in the policy (fine for links and worker-only fetches; add real page fetches above):`);
  for (const [h, fs] of [...report].sort()) console.error(`  ${h}  ${[...fs].slice(0, 3).join(", ")}${fs.size > 3 ? " ..." : ""}`);
}

if (opt.out) {
  writeFileSync(opt.out, text);
  console.error(`gen-csp: wrote ${opt.out}`);
} else process.stdout.write(text);
