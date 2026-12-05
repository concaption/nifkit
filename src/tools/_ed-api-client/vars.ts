// {{variable}} substitution. Precedence (lowest to highest): globals, collection, environment. Dynamic
// variables such as {{$guid}} and {{$timestamp}} are generated on each use.

export const VAR_RE = /\{\{\s*([^{}]+?)\s*\}\}/g;

export type VarMap = Record<string, string>;
export type VarSource = "global" | "collection" | "environment" | "dynamic";
export type VarInfo = { value: string; source: VarSource; secret: boolean };
export type VarScope = Record<string, VarInfo>;

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const WORDS = ["alpha", "bravo", "delta", "echo", "lima", "nova", "orbit", "pixel", "quartz", "sierra", "tango", "zephyr"];

export const DYNAMIC: Record<string, () => string> = {
  $guid: () => crypto.randomUUID(),
  $randomUUID: () => crypto.randomUUID(),
  $timestamp: () => String(Math.floor(Date.now() / 1000)),
  $isoTimestamp: () => new Date().toISOString(),
  $randomInt: () => String(Math.floor(Math.random() * 1001)),
  $randomBoolean: () => String(Math.random() < 0.5),
  $randomWord: () => pick(WORDS),
  $randomEmail: () => `${pick(WORDS)}.${Math.floor(Math.random() * 1000)}@example.com`,
  $randomFirstName: () => pick(["Ada", "Alan", "Grace", "Linus", "Margaret", "Tim", "Hedy", "Dennis"]),
  $randomColor: () => pick(["red", "green", "blue", "orange", "purple", "teal"]),
};

/** Merge the scopes into one lookup table. */
export function buildScope(globals: { key: string; value: string; on: boolean; secret?: boolean }[], collection: typeof globals, env: typeof globals): VarScope {
  const s: VarScope = {};
  const add = (list: typeof globals, source: VarSource) => {
    for (const v of list) if (v.on && v.key.trim()) s[v.key.trim()] = { value: v.value, source, secret: !!v.secret };
  };
  add(globals, "global");
  add(collection, "collection");
  add(env, "environment");
  return s;
}

export function lookup(scope: VarScope, name: string): VarInfo | null {
  if (name in scope) return scope[name];
  if (DYNAMIC[name]) return { value: DYNAMIC[name](), source: "dynamic", secret: false };
  return null;
}

/** Replace every {{name}} (nested values resolve too, up to 8 levels). Unknown names stay as they are. */
export function resolve(text: string, scope: VarScope): string {
  if (!text || !text.includes("{{")) return text;
  let out = text;
  for (let i = 0; i < 8 && out.includes("{{"); i++) {
    const next = out.replace(VAR_RE, (m, name: string) => lookup(scope, name)?.value ?? m);
    if (next === out) break;
    out = next;
  }
  return out;
}

/** Names used in a string that have no value. */
export function unresolved(text: string, scope: VarScope): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(VAR_RE)) if (!lookup(scope, m[1]) && !out.includes(m[1])) out.push(m[1]);
  return out;
}

export type Seg = { text: string; name?: string; known?: boolean };

/** Split a string into plain text and variable segments (for highlighting). */
export function segments(text: string, scope: VarScope): Seg[] {
  const out: Seg[] = [];
  let last = 0;
  for (const m of text.matchAll(VAR_RE)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ text: text.slice(last, i) });
    out.push({ text: m[0], name: m[1], known: m[1] in scope || !!DYNAMIC[m[1]] });
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export const mask = (v: string) => (v ? "\u2022".repeat(Math.min(12, Math.max(6, v.length))) : "");
