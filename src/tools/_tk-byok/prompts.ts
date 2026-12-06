// Prompt library helpers: the bundled CC0 collection (prompt-library.json, loaded on demand), {{variables}},
// "My first request is ..." detection, search, and import/export of the user's own prompts (kept encrypted with
// store.ts). No network. Node-tested (t/prompts.test.mjs).
export type LibPrompt = { id: string; title: string; body: string; cat: string; source: "library" };
export type MyPrompt = { id: string; title: string; body: string; tags: string[]; fav?: boolean; uses?: number; updated: number; created: number };
export const CATS = ["writing", "code", "business", "learning", "language", "career", "health", "fun", "other"] as const;

let cache: LibPrompt[] | null = null;
export async function loadLibrary(): Promise<LibPrompt[]> {
  if (cache) return cache;
  const j = (await import("./prompt-library.json")).default as unknown as { prompts: [string, string, string][] };
  cache = j.prompts.map(([title, body, cat], i) => ({ id: `lib-${i}`, title, body, cat, source: "library" as const }));
  return cache;
}

/** Variables written as {{name}} (letters, digits, spaces, - and _), unique, in order of appearance. */
export function variables(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\{\{\s*([\p{L}\p{N} _-]{1,40}?)\s*\}\}/gu)) if (!out.includes(m[1])) out.push(m[1]);
  return out.slice(0, 20);
}

/** Replace {{name}} with values; unknown or empty variables stay as they are. */
export function fill(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{\s*([\p{L}\p{N} _-]{1,40}?)\s*\}\}/gu, (all, k: string) => (values[k]?.trim() ? values[k] : all));
}

/**
 * Library prompts end with an example like: My first request is "I need help with X". Returns the example and a
 * function that swaps in the user's own request (or the prompt unchanged when there is none).
 */
export function firstRequest(body: string): { example: string; withRequest: (req: string) => string } | null {
  const re = /(my first (?:request|sentence|command|question|suggestion request|suggestion|task|topic|prompt|line|word|input|message|query|statement)[^"“]{0,40}?(?:is|will be|would be)?\s*[:]?\s*)["“]([^"”]{1,400})["”]/i;
  const m = body.match(re);
  if (!m) return null;
  return { example: m[2], withRequest: (req: string) => (req.trim() ? body.replace(re, (_a, lead: string) => `${lead}"${req.trim().replace(/"/g, "'")}"`) : body) };
}

/** Case- and accent-insensitive search over title, body and tags; title matches rank first. */
export function searchPrompts<T extends { title: string; body: string; tags?: string[] }>(list: T[], q: string): T[] {
  const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  const scored: [T, number][] = [];
  for (const p of list) {
    const t = norm(p.title);
    const all = `${t} ${norm(p.body)} ${norm((p.tags ?? []).join(" "))}`;
    if (!words.every((w) => all.includes(w))) continue;
    scored.push([p, words.reduce((n, w) => n + (t.includes(w) ? 10 : 0) + (t.startsWith(w) ? 5 : 0), 0)]);
  }
  return scored.sort((a, b) => b[1] - a[1]).map(([p]) => p);
}

export function parseTags(s: string): string[] {
  return [...new Set(s.split(/[,#]+/).map((x) => x.trim().toLowerCase()).filter((x) => x && x.length <= 30))].slice(0, 10);
}

/** Export the user's prompts as JSON (prompts are not secrets; nothing from the key vault is included). */
export function exportJson(list: MyPrompt[]): string {
  return JSON.stringify({ format: "nifkit-prompts", version: 1, prompts: list.map(({ title, body, tags, fav, created, updated }) => ({ title, body, tags, fav: !!fav, created, updated })) }, null, 2);
}

/** Import from our JSON, a plain array of {title|act|name, body|prompt|content}, or a CSV with act,prompt columns. */
export function importPrompts(text: string, makeId: () => string): MyPrompt[] {
  const now = Date.now();
  const mk = (title: unknown, body: unknown, tags?: unknown, fav?: unknown): MyPrompt | null => {
    const b = typeof body === "string" ? body.trim() : "";
    if (!b) return null;
    const t = (typeof title === "string" && title.trim()) || b.split("\n")[0].slice(0, 60);
    return { id: makeId(), title: t.slice(0, 120), body: b.slice(0, 20000), tags: Array.isArray(tags) ? parseTags(tags.join(",")) : [], fav: fav === true, created: now, updated: now };
  };
  const s = text.trim();
  if (s.startsWith("{") || s.startsWith("[")) {
    const j = JSON.parse(s) as unknown;
    const arr = (Array.isArray(j) ? j : ((j as { prompts?: unknown[] }).prompts ?? [])) as Record<string, unknown>[];
    return arr.map((x) => mk(x.title ?? x.act ?? x.name, x.body ?? x.prompt ?? x.content, x.tags, x.fav)).filter((x): x is MyPrompt => !!x).slice(0, 2000);
  }
  // CSV: act,prompt (quoted fields with "" escapes)
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') (cur += '"'), i++;
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") row.push(cur), (cur = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
    } else cur += ch;
  }
  row.push(cur);
  rows.push(row);
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const ti = head.findIndex((h) => h === "act" || h === "title" || h === "name");
  const bi = head.findIndex((h) => h === "prompt" || h === "body" || h === "content");
  if (bi < 0) throw new Error("no prompt column");
  return rows
    .slice(1)
    .map((r) => mk(ti >= 0 ? r[ti] : "", r[bi]))
    .filter((x): x is MyPrompt => !!x)
    .slice(0, 2000);
}
