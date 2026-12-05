// JSON type inference shared by every json-to-* generator.
// 1. Every JSON value is folded into a structural Shape (unions of kinds, merged object fields with
//    counts, merged array element shapes). Arrays of objects merge into one shape; a key missing from
//    some items becomes optional, a key that is sometimes null becomes nullable.
// 2. Shapes are turned into a Model: named classes (nested objects get names from their key, array
//    items get the singular), identical classes deduplicated, and plain types for everything else.
import { pascal, singularPascal, unique } from "./naming";

export type StrFmt = "date-time" | "date" | "time" | "uuid" | "email" | "uri";

type Shape = {
  str: number;
  int: number;
  float: number;
  bool: number;
  nul: number;
  big: boolean; // an integer outside 32-bit range
  fmts: Set<StrFmt> | null; // formats every string matched (null = no string seen yet)
  obj: { n: number; fields: Map<string, Shape & { seen: number }> } | null;
  arr: { items: Shape | null; n: number } | null;
  total: number;
};

const empty = (): Shape => ({ str: 0, int: 0, float: 0, bool: 0, nul: 0, big: false, fmts: null, obj: null, arr: null, total: 0 });

const FMT: [StrFmt, RegExp][] = [
  ["date-time", /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/],
  ["date", /^\d{4}-\d{2}-\d{2}$/],
  ["time", /^\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/],
  ["uuid", /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i],
  ["email", /^[^\s@]+@[^\s@]+\.[^\s@]+$/],
  ["uri", /^(https?|ftp|wss?):\/\/[^\s]+$/i],
];

function add(sh: Shape, v: unknown) {
  sh.total++;
  if (v === null || v === undefined) sh.nul++;
  else if (typeof v === "string") {
    sh.str++;
    const f = new Set(FMT.filter(([, re]) => re.test(v)).map(([k]) => k));
    sh.fmts = sh.fmts ? new Set([...sh.fmts].filter((x) => f.has(x))) : f;
  } else if (typeof v === "number") {
    if (Number.isInteger(v)) {
      sh.int++;
      if (v > 2147483647 || v < -2147483648) sh.big = true;
    } else sh.float++;
  } else if (typeof v === "boolean") sh.bool++;
  else if (Array.isArray(v)) {
    sh.arr ??= { items: null, n: 0 };
    sh.arr.n++;
    for (const item of v) {
      sh.arr.items ??= empty();
      add(sh.arr.items, item);
    }
  } else if (typeof v === "object") {
    sh.obj ??= { n: 0, fields: new Map() };
    sh.obj.n++;
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      let f = sh.obj.fields.get(k);
      if (!f) sh.obj.fields.set(k, (f = { ...empty(), seen: 0 }));
      f.seen++;
      add(f, x);
    }
  }
}

// ---- model ---------------------------------------------------------------------------------------------
export type Ty =
  | { k: "string"; fmt?: StrFmt }
  | { k: "int"; big?: boolean }
  | { k: "float" }
  | { k: "bool" }
  | { k: "any" }
  | { k: "array"; of: Ty; itemNullable: boolean }
  | { k: "ref"; name: string }
  | { k: "union"; of: Ty[] };

export type Field = { key: string; ty: Ty; optional: boolean; nullable: boolean };
export type ClassDef = { name: string; fields: Field[] };
export type Model = { root: Ty; rootNullable: boolean; rootName: string; classes: ClassDef[] };

export type InferOptions = {
  rootName?: string;
  /** Treat every field as required even if some array items lack it. */
  allRequired?: boolean;
  /** Detect ISO dates, UUIDs and so on in strings (renderers decide whether to use them). */
  formats?: boolean;
};

export function infer(value: unknown, opts: InferOptions = {}): Model {
  const sh = empty();
  add(sh, value);
  const rootName = pascal(opts.rootName || "Root") || "Root";
  const classes: ClassDef[] = [];
  const used = new Set<string>();
  const bySig = new Map<string, string>();
  let rootTaken = false;
  let level = 0;

  function toTy(s: Shape, hint: string): { ty: Ty; nullable: boolean } {
    const nullable = s.nul > 0;
    const parts: Ty[] = [];
    if (s.str) {
      const fmts = opts.formats !== false && s.fmts ? [...s.fmts] : [];
      parts.push(fmts.length ? { k: "string", fmt: fmts[0] } : { k: "string" });
    }
    if (s.float) parts.push({ k: "float" });
    else if (s.int) parts.push({ k: "int", big: s.big });
    if (s.bool) parts.push({ k: "bool" });
    if (s.obj) parts.push(classFor(s.obj, hint));
    if (s.arr) {
      const items = s.arr.items;
      if (!items || items.total === items.nul) parts.push({ k: "array", of: { k: "any" }, itemNullable: !!items });
      else {
        const it = toTy(items, singularPascal(hint) === hint ? hint + "Item" : singularPascal(hint));
        parts.push({ k: "array", of: it.ty, itemNullable: it.nullable });
      }
    }
    if (!parts.length) return { ty: { k: "any" }, nullable };
    return { ty: parts.length === 1 ? parts[0] : { k: "union", of: parts }, nullable };
  }

  function classFor(o: NonNullable<Shape["obj"]>, hint: string): Ty {
    // Placeholder index so parents come before children in `classes` (root first, reading order).
    const at = classes.length;
    classes.push({ name: "", fields: [] });
    const fields: Field[] = [];
    const depth = level++;
    for (const [key, f] of o.fields) {
      const { ty, nullable } = toTy(f, pascal(key) || "Field");
      fields.push({ key, ty, nullable, optional: !opts.allRequired && f.seen < o.n });
    }
    level--;
    const sig = JSON.stringify(fields);
    const existing = bySig.get(sig);
    if (existing) {
      classes.splice(at, 1);
      return { k: "ref", name: existing };
    }
    const name = depth === 0 && hint === rootName && !rootTaken ? ((rootTaken = true), rootName) : unique(hint || "Item", used);
    bySig.set(sig, name);
    classes[at] = { name, fields };
    return { k: "ref", name };
  }

  used.add(rootName); // reserved: the root object (or root array item) always gets the root name
  let root: Ty;
  let rootNullable = false;
  if (sh.arr && !sh.obj && sh.arr.items?.obj) {
    const r = toTy(sh.arr.items, rootName);
    root = { k: "array", of: r.ty, itemNullable: r.nullable };
  } else {
    const r = toTy(sh, rootName);
    root = r.ty;
    rootNullable = r.nullable;
  }
  return { root, rootNullable, rootName, classes };
}

/** Classes children-first, for languages that must declare a thing before using it (Zod consts). */
export function dependencyOrder(classes: ClassDef[]): ClassDef[] {
  const byName = new Map(classes.map((c) => [c.name, c]));
  const out: ClassDef[] = [];
  const seen = new Set<string>();
  const refs = (t: Ty, acc: string[]) => {
    if (t.k === "ref") acc.push(t.name);
    else if (t.k === "array") refs(t.of, acc);
    else if (t.k === "union") t.of.forEach((x) => refs(x, acc));
    return acc;
  };
  const visit = (c: ClassDef) => {
    if (seen.has(c.name)) return;
    seen.add(c.name);
    for (const f of c.fields) for (const r of refs(f.ty, [])) {
      const d = byName.get(r);
      if (d) visit(d);
    }
    out.push(c);
  };
  classes.forEach(visit);
  return out;
}

/** True when any field anywhere uses a type matching `pred` (renderers use it to add imports). */
export function uses(m: Model, pred: (t: Ty) => boolean): boolean {
  const walk = (t: Ty): boolean => pred(t) || (t.k === "array" && walk(t.of)) || (t.k === "union" && t.of.some(walk));
  return walk(m.root) || m.classes.some((c) => c.fields.some((f) => walk(f.ty)));
}

/** Common sample used by every json-to-* tool. */
export const JSON_SAMPLE = JSON.stringify(
  {
    id: 1024,
    name: "Ada Lovelace",
    email: "ada@example.com",
    isActive: true,
    balance: 1520.75,
    created_at: "2026-11-30T09:15:00Z",
    tags: ["admin", "beta"],
    address: { street: "12 Analytical Way", city: "London", "post-code": "N1 9GU" },
    orders: [
      { orderId: "A-100", total: 49.9, items: [{ sku: "BK-1", qty: 2 }], shippedAt: null },
      { orderId: "A-101", total: 12, items: [{ sku: "PN-7", qty: 1, giftWrap: true }], coupon: "WELCOME" },
    ],
    manager: null,
  },
  null,
  2,
);
