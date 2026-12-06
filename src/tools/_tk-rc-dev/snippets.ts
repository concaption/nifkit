// Snippet stash engine: the snippet type, search with tag:/lang: filters, a language guess, {{placeholders}},
// JSON export and import. Pure; unit-checked in node.

export type Snippet = {
  id: string;
  title: string;
  lang: string;
  tags: string[];
  code: string;
  notes: string;
  created: number;
  updated: number;
  used: number;
  pinned: boolean;
  sample?: boolean;
};
export const MAX_CODE = 200_000;

export const newSnippetId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));

export function parseTags(s: string): string[] {
  return [...new Set(s.split(/[,\s]+/).map((x) => x.trim().replace(/^#/, "").toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 20);
}

export const EXT: Record<string, string> = { plain: "txt", shell: "sh", javascript: "js", typescript: "ts", python: "py", json: "json", html: "html", css: "css", sql: "sql", yaml: "yaml", markdown: "md", go: "go", rust: "rs", java: "java", cpp: "cpp", php: "php", xml: "xml" };
export const fileNameOf = (s: Pick<Snippet, "title" | "lang">) => (s.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "snippet") + "." + (EXT[s.lang] ?? "txt");

/** Rough language guess from content; "plain" when nothing stands out. */
export function detectLang(code: string): string {
  const s = code.slice(0, 4000);
  const t = s.trim();
  if (!t) return "plain";
  if (/^[[{]/.test(t)) {
    try {
      JSON.parse(code);
      return "json";
    } catch {}
  }
  if (/^<\?php/.test(t)) return "php";
  if (/^<\?xml|^<svg[\s>]/i.test(t)) return "xml";
  if (/^<!doctype html|^<(html|head|body|div|span|section|template|script|a|p|ul|button)[\s>]/i.test(t)) return "html";
  if (/^#!.*\b(ba|z|)sh\b/.test(t) || /^\s*(\$ )?(sudo |git |npm |pnpm |yarn |docker |kubectl |curl |cd |ls |echo |export |brew |apt(-get)? |ssh |grep |find |chmod |mkdir |rm |cat |tar )/m.test(t)) return "shell";
  if (/^\s*(SELECT|INSERT INTO|UPDATE \w+ SET|DELETE FROM|CREATE (TABLE|INDEX|VIEW)|ALTER TABLE|WITH \w+ AS)\b/im.test(t)) return "sql";
  if (/^\s*package main\b|\bfunc \w*\(.*\)\s*[\w*()\[\], ]*\{|:= /m.test(t)) return "go";
  if (/\bfn \w+\s*[<(]|\blet mut\b|\bimpl\b.*\{|println!\(/.test(t)) return "rust";
  if (/^\s*(def |class \w+(\(.*\))?:|from \w+(\.\w+)* import |import \w+$|if __name__ ==)/m.test(t) || /^\s*print\(/m.test(t)) return "python";
  if (/\b(public|private|protected) (static )?(class|void|int|String)\b|System\.out\.println/.test(t)) return "java";
  if (/^\s*#include\s*[<"]|\bstd::|\bint main\s*\(/m.test(t) || /\busing System;|\bnamespace \w+\s*\{/.test(t)) return "cpp";
  if (/(:\s*(string|number|boolean|unknown|any)\b|\binterface \w+\s*\{|\btype \w+\s*=|\bas const\b|<\w+>\(|\bimplements\b)/.test(t) && /\b(const|let|function|export|import|class)\b/.test(t)) return "typescript";
  if (/\b(const|let|var) \w+\s*=|=>|\bfunction\b|\bconsole\.log\(|\brequire\(|\bimport .* from ['"]|\bexport (default )?/.test(t)) return "javascript";
  if (/^\s*[.#]?[\w-]+(\s*[,>+~]\s*[.#]?[\w-]+)*\s*\{[^}]*:[^}]*\}/m.test(t) || /^\s*@(media|import|keyframes|tailwind)\b/m.test(t)) return "css";
  if (/^\s*#{1,6} \S|^\s*[-*] \[[ x]\] |\[[^\]]+\]\([^)]+\)/m.test(t)) return "markdown";
  if (/^(---\n)?(\s*[\w.-]+:( .*)?\n){2,}/.test(t + "\n") && !/[;{}]/.test(t)) return "yaml";
  return "plain";
}

// ---------- placeholders ----------
export type Placeholder = { name: string; def: string };
const PH = /\{\{\s*([A-Za-z_][\w.-]{0,40})(?::([^}]*))?\s*\}\}/g;
export function placeholders(code: string): Placeholder[] {
  const seen = new Map<string, Placeholder>();
  for (const m of code.matchAll(PH)) if (!seen.has(m[1])) seen.set(m[1], { name: m[1], def: (m[2] ?? "").trim() });
  return [...seen.values()];
}
/** Fill placeholders; an empty value falls back to the default, then to the placeholder left as written. */
export function fill(code: string, vals: Record<string, string>): string {
  return code.replace(PH, (whole, name: string, def?: string) => {
    const v = vals[name];
    if (v) return v;
    if (def !== undefined && def.trim()) return def.trim();
    return whole;
  });
}

// ---------- search ----------
export type Query = { words: string[]; tags: string[]; langs: string[] };
export function parseQuery(q: string): Query {
  const out: Query = { words: [], tags: [], langs: [] };
  for (const part of q.toLowerCase().split(/\s+/).filter(Boolean)) {
    if (part.startsWith("tag:") && part.length > 4) out.tags.push(part.slice(4).replace(/^#/, ""));
    else if (part.startsWith("#") && part.length > 1) out.tags.push(part.slice(1));
    else if (part.startsWith("lang:") && part.length > 5) out.langs.push(part.slice(5));
    else out.words.push(part);
  }
  return out;
}

/** Filtered and ranked: pinned first, then by match score, then most recently used or edited. */
export function searchSnippets(items: Snippet[], q: string, langLabel: (id: string) => string = (x) => x): Snippet[] {
  const p = parseQuery(q);
  const scored: [Snippet, number][] = [];
  for (const s of items) {
    if (p.tags.length && !p.tags.every((t) => s.tags.some((x) => x === t || x.startsWith(t)))) continue;
    if (p.langs.length && !p.langs.some((l) => s.lang === l || langLabel(s.lang).toLowerCase().startsWith(l))) continue;
    let score = 0;
    let ok = true;
    const title = s.title.toLowerCase();
    const code = s.code.toLowerCase();
    const notes = s.notes.toLowerCase();
    for (const w of p.words) {
      let hit = 0;
      if (title.startsWith(w)) hit = 10;
      else if (title.includes(w)) hit = 6;
      if (s.tags.some((t) => t.startsWith(w))) hit = Math.max(hit, 5);
      if (!hit && notes.includes(w)) hit = 2;
      if (!hit && code.includes(w)) hit = 1;
      if (!hit) {
        ok = false;
        break;
      }
      score += hit;
    }
    if (ok) scored.push([s, score]);
  }
  return scored
    .sort((a, b) => Number(b[0].pinned) - Number(a[0].pinned) || b[1] - a[1] || Math.max(b[0].used, b[0].updated) - Math.max(a[0].used, a[0].updated))
    .map((x) => x[0]);
}

export function tagCounts(items: Snippet[]): [string, number][] {
  const m = new Map<string, number>();
  for (const s of items) for (const t of s.tags) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// ---------- export / import ----------
export function exportJson(items: Snippet[]): string {
  return JSON.stringify({ format: "nifkit-snippets", version: 1, exported: new Date().toISOString(), snippets: items.filter((s) => !s.sample).map(({ sample: _s, ...rest }) => rest) }, null, 2);
}

/** Accepts our export, a bare array, or a GitHub Gist API object ({ files: { name: { content, language } } }). */
export function importJson(text: string, knownLangs: string[]): Snippet[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("json");
  }
  const now = Date.now();
  const list: unknown[] = Array.isArray(data) ? data : data && typeof data === "object" && Array.isArray((data as { snippets?: unknown[] }).snippets) ? (data as { snippets: unknown[] }).snippets : [];
  if (!list.length && data && typeof data === "object" && (data as { files?: unknown }).files) {
    const files = (data as { files: Record<string, { content?: string; language?: string; filename?: string }> }).files;
    for (const [name, f] of Object.entries(files)) list.push({ title: name, code: f.content ?? "", lang: (f.language ?? "").toLowerCase() });
  }
  if (!list.length) throw new Error("empty");
  const out: Snippet[] = [];
  for (const raw of list.slice(0, 5000)) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const code = typeof r.code === "string" ? r.code : typeof r.content === "string" ? r.content : "";
    if (!code) continue;
    const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
    const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : now);
    let lang = str(r.lang ?? r.language, 30).toLowerCase();
    if (!knownLangs.includes(lang)) lang = detectLang(code);
    out.push({
      id: str(r.id, 80) || newSnippetId(),
      title: str(r.title ?? r.name, 200) || code.split("\n")[0].slice(0, 60),
      lang,
      tags: Array.isArray(r.tags) ? parseTags(r.tags.filter((x) => typeof x === "string").join(",")) : typeof r.tags === "string" ? parseTags(r.tags) : [],
      code: code.slice(0, MAX_CODE),
      notes: str(r.notes ?? r.description, 5000),
      created: num(r.created),
      updated: num(r.updated),
      used: typeof r.used === "number" ? r.used : 0,
      pinned: r.pinned === true,
    });
  }
  if (!out.length) throw new Error("empty");
  return out;
}

/** Merge imported items: same id keeps the newer copy. Returns the merged list and how many were added or replaced. */
export function mergeSnippets(cur: Snippet[], incoming: Snippet[]): { items: Snippet[]; changed: Snippet[] } {
  const m = new Map(cur.map((s) => [s.id, s]));
  const changed: Snippet[] = [];
  for (const s of incoming) {
    const old = m.get(s.id);
    if (!old || s.updated > old.updated) {
      m.set(s.id, s);
      changed.push(s);
    }
  }
  return { items: [...m.values()], changed };
}

// ---------- samples ----------
const S = (title: string, lang: string, tags: string[], code: string, notes = ""): Snippet => ({ id: "sample-" + title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), title, lang, tags, code, notes, created: 0, updated: 0, used: 0, pinned: false, sample: true });
export const SAMPLES: Snippet[] = [
  S("Run a container on a port", "shell", ["docker"], "docker run --rm -it -p {{port:8080}}:{{containerPort:80}} --name {{name:web}} {{image:nginx:alpine}}", "Placeholders are filled when you copy. Delete this sample any time."),
  S("Find the largest files", "shell", ["unix", "disk"], "du -ah {{dir:.}} 2>/dev/null | sort -rh | head -n {{count:20}}"),
  S("Debounce", "typescript", ["react", "utils"], "export function debounce<T extends (...args: never[]) => void>(fn: T, ms = 250) {\n  let t: ReturnType<typeof setTimeout> | undefined;\n  return (...args: Parameters<T>) => {\n    clearTimeout(t);\n    t = setTimeout(() => fn(...args), ms);\n  };\n}"),
  S("Rows per day", "sql", ["postgres", "reporting"], "SELECT date_trunc('day', created_at) AS day, count(*) AS rows\nFROM {{table:events}}\nWHERE created_at >= now() - interval '{{days:30}} days'\nGROUP BY 1\nORDER BY 1;"),
  S("Read a CSV with pandas", "python", ["data"], "import pandas as pd\n\ndf = pd.read_csv(\"{{file:data.csv}}\", parse_dates=[\"date\"])\nprint(df.describe())"),
];
