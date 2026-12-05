#!/usr/bin/env node
// Builds src/lib/handoff-map.json: what each tool can take as input, for the home page's
// "paste or drop anything" suggestions. Read from the tool sources, best effort:
//   accept   the file types its drop zone takes ("" = any file), only for tools that have a drop zone
//   multi    the drop zone takes several files
//   text     the tool has a text box (textarea / contenteditable, directly or through a shared component)
// Usage: node scripts/gen-handoff.mjs   (runs in prebuild)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const TOOLS = join(ROOT, "src/tools");
const reg = readFileSync(join(ROOT, "src/lib/tools.ts"), "utf8");

// Slugs in registry order (the order is the popularity order the home page uses).
const slugs = [];
for (const m of reg.matchAll(/from "\.\/registry\/([a-z0-9-]+)"/g)) {
  const src = readFileSync(join(ROOT, "src/lib/registry", `${m[1]}.ts`), "utf8");
  for (const s of src.matchAll(/^\s*"([a-z0-9-]+)",/gm)) if (!slugs.includes(s[1])) slugs.push(s[1]);
}

const read = (f) => (existsSync(f) ? readFileSync(f, "utf8") : "");
function resolveImport(from, spec) {
  if (!spec.startsWith(".")) return null;
  const base = resolve(dirname(from), spec);
  for (const ext of [".tsx", ".ts", "/index.tsx", "/index.ts"]) if (existsSync(base + ext)) return base + ext;
  return null;
}
/** Value of `const NAME = "..."` in this file or the files it imports from (one level). */
function constValue(file, src, name) {
  const re = new RegExp(`(?:export )?const ${name}\\s*=\\s*(?:"([^"]*)"|\`([^\`]*)\`)`);
  const own = re.exec(src);
  if (own) return own[1] ?? own[2].replace(/\$\{[^}]*\}/g, "");
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*"([^"]+)"/g)) {
    if (!m[1].split(",").some((x) => x.trim().split(/\s+as\s+/)[0] === name)) continue;
    const f = resolveImport(file, m[2]);
    const hit = f && re.exec(read(f));
    if (hit) return hit[1] ?? hit[2].replace(/\$\{[^}]*\}/g, "");
  }
  return null;
}

/** The props text of a JSX tag starting at `i`, up to its closing ">" outside braces and strings. */
function tagProps(src, i) {
  let depth = 0;
  let q = "";
  const start = i;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === q && src[i - 1] !== "\\") q = "";
    } else if (ch === '"' || ch === "'" || ch === "`") q = ch;
    else if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (ch === ">" && depth === 0) break;
  }
  return src.slice(start, i);
}

// ---- find every component that shows a drop zone or a text box -------------------------------------
// Base cases: FileDrop (kit) takes files; textarea / Textarea / contenteditable take text. Any component
// that renders one of those (or another such component) becomes one too, so wrappers of wrappers resolve.
import { readdirSync, statSync } from "node:fs";
function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const f = join(dir, n);
    if (statSync(f).isDirectory()) walk(f, out);
    else if (/\.tsx$/.test(n) && n !== "kit.tsx" && n !== "ToolLoader.tsx") out.push(f);
  }
  return out;
}
/** Exported (and local) function components in a file, each with its source text. */
function components(file, src) {
  const heads = [...src.matchAll(/^(?:export )?(default )?function ([A-Z]\w*)\s*[(<]/gm)];
  return heads.map((h, i) => ({ name: h[2], isDefault: !!h[1], file, src, body: src.slice(h.index, i + 1 < heads.length ? heads[i + 1].index : src.length) }));
}
const comps = new Map(); // "file#Name" -> { file, src, body, files: {accept|null, needs, any, multi} | null, text: bool }
const defaults = new Map(); // file -> its default-exported component
for (const f of walk(TOOLS)) {
  const src = read(f);
  for (const c of components(f, src)) {
    const k = `${f}#${c.name}`;
    if (!comps.has(k)) comps.set(k, { ...c, files: null, text: false });
    if (c.isDefault) defaults.set(f, k);
  }
}
const FILEDROP = { name: "FileDrop", body: "", files: { accept: null, needs: false, any: true }, text: false };
/** Which component a JSX tag name refers to in this file: a local function or an import. */
const importCache = new Map();
function lookup(file, src, name) {
  if (name === "FileDrop") return FILEDROP;
  const local = comps.get(`${file}#${name}`);
  if (local) return local;
  if (!importCache.has(file)) {
    const m = new Map();
    for (const im of src.matchAll(/import\s+(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*"([^"]+)"/g)) {
      const f = resolveImport(file, im[3]);
      if (!f) continue;
      if (im[1]) m.set(im[1], defaults.get(f));
      for (const part of (im[2] ?? "").split(",")) {
        const [orig, alias] = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/);
        if (orig) m.set(alias || orig, `${f}#${orig}`);
      }
    }
    importCache.set(file, m);
  }
  const key = importCache.get(file).get(name);
  return key ? comps.get(key) : undefined;
}
const TEXT_TAG = /<(textarea|Textarea)\b|contentEditable/;

function acceptOf(file, src, props) {
  const lit = /accept=(?:"([^"]*)"|\{`([^`]*)`\})/.exec(props);
  if (lit) return { val: lit[1] ?? lit[2].replace(/\$\{([A-Za-z_]\w*)\}/g, (_, n) => constValue(file, src, n) ?? ""), given: true };
  const ref = /accept=\{([A-Za-z_][\w.]*)\}/.exec(props);
  if (ref) return { val: constValue(file, src, ref[1].split(".").pop()), given: true, name: ref[1] };
  return { val: null, given: false };
}
/** What a component body takes, using what is known about the components it renders. */
function analyse(c) {
  const types = new Set();
  let any = false;
  let needs = false;
  let found = false;
  let multi = false;
  let text = TEXT_TAG.test(c.body);
  // Plain file inputs (open buttons) count as drop zones too: the home page fills them the same way.
  for (const m of c.body.matchAll(/<input\b/g)) {
    const props = tagProps(c.body, m.index + m[0].length);
    if (!/type="file"/.test(props)) continue;
    found = true;
    if (/\bmultiple\b/.test(props)) multi = true;
    const a = acceptOf(c.file, c.src, props);
    if (a.val) for (const t of a.val.split(",")) t.trim() && types.add(t.trim().toLowerCase());
    else if (!a.given) any = true;
    else {
      const def = new RegExp(`\\b${a.name}\\s*=\\s*(?:"([^"]*)"|([A-Z_][A-Z0-9_]*))`).exec(c.body.slice(0, 600));
      const v = def ? (def[1] ?? constValue(c.file, c.src, def[2])) : null;
      if (v) for (const t of v.split(",")) t.trim() && types.add(t.trim().toLowerCase());
      else needs = true;
    }
  }
  for (const m of c.body.matchAll(/<([A-Z]\w*)\b/g)) {
    const inner = lookup(c.file, c.src, m[1]);
    if (!inner || inner === c) continue;
    if (inner.text) text = true;
    if (!inner.files) continue;
    found = true;
    const props = tagProps(c.body, m.index + m[0].length);
    if (/\bmultiple\b/.test(props) || inner.files.multi) multi = true;
    const a = acceptOf(c.file, c.src, props);
    let val = a.val;
    if (a.given && val == null) {
      // accept={accept}: passed through from this component's own props, maybe with a default.
      const def = new RegExp(`\\b${a.name}\\s*=\\s*(?:"([^"]*)"|([A-Z_][A-Z0-9_]*))`).exec(c.body.slice(0, 600));
      val = def ? (def[1] ?? constValue(c.file, c.src, def[2])) : null;
      if (val == null) needs = true;
    }
    if (val == null && !a.given) {
      if (inner.files.accept != null) val = inner.files.accept;
      else if (inner.files.any) any = true;
      else needs = true;
    }
    if (val) for (const t of val.split(",")) t.trim() && types.add(t.trim().toLowerCase());
  }
  const files = found ? { accept: types.size ? [...types].join(",") : null, any: any && !types.size, needs: needs && !types.size && !any, multi } : null;
  return { files, text };
}
// Fixpoint: keep analysing until nothing changes (wrapper chains are short).
for (let pass = 0; pass < 6; pass++) {
  let changed = false;
  for (const c of comps.values()) {
    const r = analyse(c);
    const before = JSON.stringify([c.files, c.text]);
    c.files = r.files;
    c.text = r.text;
    if (JSON.stringify([c.files, c.text]) !== before) changed = true;
  }
  if (!changed) break;
}

// Editors also have "insert image" pickers; list them only for the files they open as documents.
const CODE = "text/*,.txt,.md,.json,.js,.mjs,.cjs,.ts,.tsx,.jsx,.css,.scss,.html,.htm,.xml,.yaml,.yml,.toml,.ini,.env,.sql,.py,.rb,.php,.go,.rs,.java,.kt,.swift,.c,.h,.cpp,.cs,.sh,.ps1,.lua,.r,.dart,.vue,.svelte";
const OVERRIDE = {
  "word-editor": { accept: ".docx,.odt,.rtf,.html,.htm,.md,.markdown,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text,application/rtf,text/rtf,text/html,text/markdown,text/plain" },
  "pdf-editor": { accept: "application/pdf,.pdf" },
  "slides-editor": { accept: ".pptx,.odp,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.oasis.opendocument.presentation" },
  "code-editor": { accept: CODE },
};

const map = {};
for (const slug of slugs) {
  const file = join(TOOLS, `${slug}.tsx`);
  const src = read(file);
  if (!src) continue;
  // The whole tool file counts (local helpers included). A tool file that only re-exports a component uses it.
  const re = /export\s*\{\s*default\s*\}\s*from\s*"([^"]+)"/.exec(src);
  const target = re && comps.get(defaults.get(resolveImport(file, re[1])));
  const r = target ? { files: target.files, text: target.text } : analyse({ name: `tool:${slug}`, file, src, body: src });
  const entry = {};
  if (r.files && !r.files.needs) {
    entry.accept = r.files.any ? "" : r.files.accept;
    if (r.files.multi) entry.multi = true;
  }
  if (r.text) entry.text = true;
  if (OVERRIDE[slug]) Object.assign(entry, OVERRIDE[slug]);
  if (Object.keys(entry).length) map[slug] = entry;
}

const out = join(ROOT, "src/lib/handoff-map.json");
writeFileSync(out, JSON.stringify(map) + "\n");
const files = Object.values(map).filter((e) => "accept" in e).length;
const text = Object.values(map).filter((e) => e.text).length;
console.log(`gen-handoff: ${files} tools take files, ${text} take text`);
