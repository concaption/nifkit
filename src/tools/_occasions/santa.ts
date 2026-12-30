// Secret Santa logic: a random draw where nobody gets themselves or someone they must not get, and private links.
import { uid } from "../_tk-productivity/store";

/** `wish` is what they would like; only the person who draws them sees it. */
export type Person = { id: string; name: string; wish: string };
/** People who must not draw each other (a couple, a household). */
export type Group = { id: string; ids: string[] };
/** Giver id -> receiver id. */
export type Draw = Record<string, string>;
export type SantaDoc = {
  id: string;
  /** What the exchange is called, for example "Office Secret Santa". */
  name: string;
  /** Draw names in secret, or only a picking order for a gift swap (white elephant). */
  mode: "santa" | "swap";
  budget: string;
  date: string;
  note: string;
  people: Person[];
  groups: Group[];
  /** No two people may draw each other. */
  noSwap: boolean;
  /** Keep the previous draw's pairs from coming up again. */
  fresh: boolean;
  draw: Draw | null;
  last: Draw | null;
  sent: string[];
  /** Picking order for a gift swap. */
  order: string[];
};
export const MAX_PEOPLE = 100;
export const MAX_GROUPS = 40;

export const newSanta = (): SantaDoc => ({ id: uid(), name: "", mode: "santa", budget: "", date: "", note: "", people: [], groups: [], noSwap: false, fresh: true, draw: null, last: null, sent: [], order: [] });

/** Names from pasted text: one per line, or separated by commas. */
export const splitNames = (s: string) => s.split(/[\n,;،、]+/).map((x) => x.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim().slice(0, 60)).filter(Boolean);
const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** Add names; ones already on the list are skipped, because two equal names could not be told apart. */
export function addPeople(list: Person[], names: string[]): { people: Person[]; skipped: string[] } {
  const people = [...list];
  const skipped: string[] = [];
  for (const name of names) {
    if (people.length >= MAX_PEOPLE || people.some((p) => same(p.name, name))) skipped.push(name);
    else people.push({ id: uid(), name, wish: "" });
  }
  return { people, skipped };
}
export const duplicateNames = (list: Person[]) => list.filter((p, i) => p.name.trim() && list.some((q, j) => j < i && same(p.name, q.name))).map((p) => p.name.trim());

/** Who each person may draw. */
export function options(d: SantaDoc, last: Draw | null = d.fresh ? d.last : null): Map<string, string[]> {
  const block = new Map<string, Set<string>>(d.people.map((p) => [p.id, new Set([p.id])]));
  for (const g of d.groups) for (const a of g.ids) for (const b of g.ids) block.get(a)?.add(b);
  if (last) for (const [a, b] of Object.entries(last)) block.get(a)?.add(b);
  return new Map(d.people.map((p) => [p.id, d.people.filter((q) => !block.get(p.id)!.has(q.id)).map((q) => q.id)]));
}

/** A fair random number below n from the browser's secure source. */
export function randInt(n: number): number {
  const top = Math.floor(2 ** 32 / n) * n;
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a);
  while (a[0] >= top);
  return a[0] % n;
}
function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Can everybody be given someone (ignoring the no-swap rule)? Returns a matching, or the people who cannot all be served. */
function match(may: Map<string, string[]>): { draw: Draw } | { stuck: string[] } {
  const by = new Map<string, string>(); // receiver -> giver
  for (const giver of shuffle([...may.keys()])) {
    const seen = new Set<string>();
    const reached = new Set<string>([giver]);
    const go = (g: string): boolean => {
      for (const r of shuffle([...may.get(g)!])) {
        if (seen.has(r)) continue;
        seen.add(r);
        const h = by.get(r);
        if (h === undefined) {
          by.set(r, g);
          return true;
        }
        reached.add(h);
        if (go(h)) {
          by.set(r, g);
          return true;
        }
      }
      return false;
    };
    // The people reached here share too few receivers: exactly the ones whose rules are too strict.
    if (!go(giver)) return { stuck: [...reached] };
  }
  return { draw: Object.fromEntries([...by].map(([r, g]) => [g, r])) };
}
const swaps = (d: Draw) => Object.entries(d).some(([a, b]) => d[b] === a);

/** Take swaps out of a draw by letting random pairs of people trade who they give to. */
function unswap(draw: Draw, may: Map<string, string[]>): Draw | null {
  const d = { ...draw };
  const ids = Object.keys(d);
  const ok = new Map([...may].map(([k, v]) => [k, new Set(v)]));
  for (let i = 0; i < 20_000; i++) {
    const bad = ids.filter((x) => d[d[x]] === x);
    if (!bad.length) return d;
    const a = bad[randInt(bad.length)];
    const c = ids[randInt(ids.length)];
    if (a === c || !ok.get(a)!.has(d[c]) || !ok.get(c)!.has(d[a])) continue;
    [d[a], d[c]] = [d[c], d[a]];
  }
  return null;
}

/** Search for a draw without swaps: the person with the fewest choices left goes first. */
function noSwaps(may: Map<string, string[]>, budget = 60_000): Draw | null {
  const draw: Draw = {};
  const taken = new Set<string>();
  let left = budget;
  const step = (todo: string[]): boolean => {
    if (!todo.length) return true;
    if (--left < 0) return false;
    let best: string[] = [];
    let who = "";
    for (const g of todo) {
      const o = may.get(g)!.filter((r) => !taken.has(r) && draw[r] !== g);
      if (!who || o.length < best.length) [best, who] = [o, g];
      if (!o.length) return false;
    }
    const rest = todo.filter((g) => g !== who);
    for (const r of shuffle(best)) {
      draw[who] = r;
      taken.add(r);
      if (step(rest)) return true;
      delete draw[who];
      taken.delete(r);
    }
    return false;
  };
  return step(shuffle([...may.keys()])) ? draw : null;
}

export type Result = { draw: Draw } | { why: "few" | "blank" | "same" | "rules" | "swap" | "last"; who: string[] };

/** Draw the names. Every allowed result is equally likely in normal groups; very strict rules use a search instead. */
export function drawNames(d: SantaDoc): Result {
  if (d.people.some((p) => !p.name.trim())) return { why: "blank", who: [] };
  const dup = duplicateNames(d.people);
  if (dup.length) return { why: "same", who: dup };
  if (d.people.length < (d.noSwap ? 3 : 2)) return { why: "few", who: [] };
  const attempt = (last: Draw | null): Result => {
    const may = options(d, last);
    const ids = d.people.map((p) => p.id);
    const ok = new Map([...may].map(([k, v]) => [k, new Set(v)]));
    for (let i = 0; i < 400; i++) {
      const to = shuffle([...ids]);
      if (!ids.every((g, j) => ok.get(g)!.has(to[j]))) continue;
      const draw = Object.fromEntries(ids.map((g, j) => [g, to[j]]));
      if (!d.noSwap || !swaps(draw)) return { draw };
    }
    const m = match(may);
    if ("stuck" in m) return { why: "rules", who: m.stuck.map((id) => d.people.find((p) => p.id === id)!.name) };
    if (!d.noSwap || !swaps(m.draw)) return m;
    const n = unswap(m.draw, may) ?? noSwaps(may);
    return n ? { draw: n } : { why: "swap", who: [] };
  };
  const last = d.fresh ? d.last : null;
  const r = attempt(last);
  if ("draw" in r || !last) return r;
  // Would it work if last time's pairs could come up again? Then that is the reason to show.
  return "draw" in attempt(null) ? { why: "last", who: [] } : r;
}

/** A random picking order for a gift swap. */
export const pickOrder = (d: SantaDoc) => shuffle(d.people.map((p) => p.id));
export const orderFits = (d: SantaDoc) => d.order.length === d.people.length && d.people.every((p) => d.order.includes(p.id));

/** Does a saved draw still fit the list of people? */
export function drawFits(d: SantaDoc): boolean {
  if (!d.draw) return false;
  const ids = new Set(d.people.map((p) => p.id));
  const to = Object.values(d.draw);
  return Object.keys(d.draw).length === ids.size && new Set(to).size === ids.size && [...ids].every((i) => d.draw![i] !== undefined && ids.has(d.draw![i]));
}

/** Does the draw follow the rules as they are now? They may have changed since. */
export function followsRules(d: SantaDoc): boolean {
  if (!d.draw) return true;
  const may = options(d);
  return Object.entries(d.draw).every(([a, b]) => may.get(a)?.includes(b)) && !(d.noSwap && swaps(d.draw));
}

/* ------------------------------------------------------------ private links */

export type Secret = { giver: string; receiver: string; title: string; budget: string; date: string; note: string; wish: string };
const b64 = (u: Uint8Array) => btoa(Array.from(u, (x) => String.fromCharCode(x)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (x) => x.charCodeAt(0));
/** Scrambles the text so a name cannot be read by looking at the link. This hides, it does not encrypt. */
function scramble(data: Uint8Array, key: Uint8Array) {
  let a = key.reduce((h, x) => Math.imul(h ^ x, 16777619) >>> 0, 2166136261);
  return data.map((x) => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    return x ^ (a >>> 24);
  });
}
const sum = (u: Uint8Array) => u.reduce((h, x) => (h * 31 + x) % 251, 7);

export function encodeSecret(s: Secret): string {
  const data = new TextEncoder().encode(JSON.stringify([s.giver, s.receiver, s.title, s.budget, s.date, s.note, s.wish]));
  const key = crypto.getRandomValues(new Uint8Array(4));
  return b64(new Uint8Array([...key, sum(data), ...scramble(data, key)]));
}
/** null when the link was cut off or changed. */
export function decodeSecret(code: string): Secret | null {
  try {
    const u = unb64(code);
    const data = scramble(u.slice(5), u.slice(0, 4));
    if (sum(data) !== u[4]) return null;
    const v: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data));
    if (!Array.isArray(v) || v.length !== 7 || v.some((x) => typeof x !== "string") || !v[0] || !v[1]) return null;
    const [giver, receiver, title, budget, date, note, wish] = v as string[];
    return { giver: giver.slice(0, 60), receiver: receiver.slice(0, 60), title: title.slice(0, 80), budget: budget.slice(0, 40), date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "", note: note.slice(0, 400), wish: wish.slice(0, 200) };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------ saved data */

const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
export function parseSanta(v: unknown): SantaDoc | null {
  const o = v as Partial<SantaDoc> | null;
  if (!o || typeof o !== "object" || !Array.isArray(o.people)) return null;
  const seen = new Set<string>();
  const people: Person[] = [];
  for (const p of o.people.slice(0, MAX_PEOPLE)) {
    const id = str(p?.id, 40);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    people.push({ id, name: str(p.name, 60), wish: str(p.wish, 200) });
  }
  const pairs = (x: unknown): Draw | null => {
    if (!x || typeof x !== "object") return null;
    const e = Object.entries(x).filter(([a, b]) => seen.has(a) && typeof b === "string" && seen.has(b));
    return e.length ? Object.fromEntries(e) : null;
  };
  const order = [...new Set(Array.isArray(o.order) ? o.order : [])].filter((x) => seen.has(x));
  return {
    id: str(o.id, 40) || uid(),
    name: str(o.name, 80),
    mode: o.mode === "swap" ? "swap" : "santa",
    budget: str(o.budget, 40),
    date: /^\d{4}-\d{2}-\d{2}$/.test(str(o.date, 10)) ? str(o.date, 10) : "",
    note: str(o.note, 400),
    people,
    groups: (Array.isArray(o.groups) ? o.groups : []).slice(0, MAX_GROUPS).map((g) => ({ id: str(g?.id, 40) || uid(), ids: (Array.isArray(g?.ids) ? g.ids : []).filter((x) => seen.has(x)) })),
    noSwap: !!o.noSwap,
    fresh: o.fresh !== false,
    draw: pairs(o.draw),
    last: pairs(o.last),
    sent: (Array.isArray(o.sent) ? o.sent : []).filter((x) => seen.has(x)),
    order,
  };
}
