// Feature dependencies and the dirty planner (plan 2.3). Order is the list order, so a feature can only depend on
// earlier features. A feature depends on: the sketches its profiles use, plane/axis features it references, the
// feature its topology refs were picked at, bodies (named after their creating feature) and pattern/mirror seeds.
// It also depends on params through the identifiers in its expressions.
import { identifiersSafe } from "../expr/expr";
import type { Feature, NifCad, PartStudio } from "./schema";

/** Feature ids a feature references directly. */
export function featureRefs(f: Feature): string[] {
  const out = new Set<string>();
  const body = (k: string) => out.add(k.split(":")[0]);
  const topo = (r: { at?: string } | undefined) => r?.at && out.add(r.at);
  const plane = (p: { kind: string; feature?: string; at?: string } | undefined) => {
    if (!p) return;
    if (p.kind === "plane" && p.feature) out.add(p.feature);
    if (p.kind === "face") topo(p);
  };
  const axis = (a: { kind: string; feature?: string; sketch?: string; at?: string } | undefined) => {
    if (!a || typeof a !== "object") return;
    if (a.kind === "axis" && a.feature) out.add(a.feature);
    if (a.kind === "sketchLine" && a.sketch) out.add(a.sketch);
    if (a.kind === "edge" || a.kind === "faceNormal") topo(a);
  };
  switch (f.type) {
    case "sketch":
      plane(f.plane);
      for (const e of f.entities) if (e.type === "external") topo(e.ref);
      break;
    case "extrude":
      f.profile.forEach((p) => out.add(p.sketch));
      if (typeof f.dir === "object") axis(f.dir as never);
      if (f.end.kind === "upToFace") topo(f.end.face);
      f.targets?.forEach((b) => body(b.id));
      break;
    case "revolve":
      f.profile.forEach((p) => out.add(p.sketch));
      axis(f.axis as never);
      f.targets?.forEach((b) => body(b.id));
      break;
    case "fillet":
    case "chamfer":
      f.edges.forEach(topo);
      break;
    case "shell":
      body(f.body.id);
      f.removeFaces.forEach(topo);
      break;
    case "boolean":
      body(f.target.id);
      f.tools.forEach((b) => body(b.id));
      break;
    case "pattern":
      f.seeds.forEach((s) => (typeof s === "string" ? out.add(s) : body(s.id)));
      axis(f.dir as never);
      if (f.dir2) axis(f.dir2 as never);
      break;
    case "mirror":
      f.seeds.forEach((s) => (typeof s === "string" ? out.add(s) : body(s.id)));
      plane(f.plane);
      break;
    case "plane":
      plane(f.def.base);
      if (f.def.kind === "angle") axis(f.def.axis as never);
      break;
    case "axis":
      if (f.def.kind === "twoPoints") {
        topo(f.def.a);
        topo(f.def.b);
      } else {
        plane(f.def.a);
        plane(f.def.b);
      }
      break;
    case "primitive":
      f.targets?.forEach((b) => body(b.id));
      break;
    case "import":
      break;
  }
  out.delete(f.id);
  return [...out];
}

/** Every expression string in a feature (numeric fields and dimensional constraints). */
export function featureExprs(f: Feature): string[] {
  const out: string[] = [];
  const add = (s: unknown) => typeof s === "string" && s.trim() && out.push(s);
  const end = (e: { kind: string; depth?: string } | undefined) => e?.kind === "blind" && add(e.depth);
  switch (f.type) {
    case "sketch":
      f.constraints.forEach((c) => c.driving !== false && add(c.value));
      break;
    case "extrude":
      end(f.end);
      end(f.end2);
      add(f.draft);
      break;
    case "revolve":
      add(f.angle);
      break;
    case "fillet":
      add(f.radius);
      break;
    case "chamfer":
      add(f.d1);
      add(f.d2);
      add(f.angle);
      break;
    case "shell":
      add(f.thickness);
      break;
    case "pattern":
      [f.count, f.spacing, f.count2, f.spacing2].forEach(add);
      break;
    case "plane":
      add(f.def.kind === "offset" ? f.def.distance : f.def.angle);
      break;
    case "primitive":
      Object.values(f.dims).forEach(add);
      f.place.origin.forEach(add);
      f.place.rotate?.forEach(add);
      break;
    case "import":
      f.place.origin.forEach(add);
      f.place.rotate?.forEach(add);
      break;
  }
  return out;
}

/** Param names a feature uses. */
export function featureParams(f: Feature): string[] {
  return [...new Set(featureExprs(f).flatMap(identifiersSafe))];
}

/** Params that a param depends on, transitively (name -> set of names). */
export function paramClosure(doc: NifCad): Map<string, Set<string>> {
  const direct = new Map(doc.params.map((p) => [p.name, new Set(identifiersSafe(p.expr))]));
  const out = new Map<string, Set<string>>();
  const visit = (n: string, seen: Set<string>): Set<string> => {
    if (out.has(n)) return out.get(n)!;
    const acc = new Set<string>();
    for (const d of direct.get(n) ?? []) {
      if (seen.has(d)) continue;
      acc.add(d);
      for (const x of visit(d, new Set([...seen, d]))) acc.add(x);
    }
    out.set(n, acc);
    return acc;
  };
  for (const p of doc.params) visit(p.name, new Set([p.name]));
  return out;
}

/** Later features that depend on `id`, directly or transitively. */
export function dependants(studio: PartStudio, id: string): string[] {
  const hit = new Set([id]);
  const out: string[] = [];
  for (const f of studio.features) {
    if (hit.has(f.id)) continue;
    if (featureRefs(f).some((r) => hit.has(r))) {
      hit.add(f.id);
      out.push(f.id);
    }
  }
  return out;
}

export type DirtyPlan = {
  /** Feature ids that must regenerate. */
  dirty: Set<string>;
  /** Index of the first dirty feature (features.length when nothing is dirty). */
  fromIndex: number;
  /** Params whose expression changed (directly or through another param). */
  params: Set<string>;
};

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Compare two versions of a document and decide which features of a studio regenerate:
 * features that changed (or moved), features using a changed param, and everything downstream of those.
 * A param edit therefore only regenerates what uses it (plan 2.3), not "everything after".
 */
export function planDirty(prev: NifCad | null, next: NifCad, studioId: string): DirtyPlan {
  const ns = next.studios.find((s) => s.id === studioId);
  if (!ns) return { dirty: new Set(), fromIndex: 0, params: new Set() };
  const ps = prev?.studios.find((s) => s.id === studioId);
  if (!prev || !ps || prev.units !== next.units) {
    return { dirty: new Set(ns.features.map((f) => f.id)), fromIndex: 0, params: new Set(next.params.map((p) => p.name)) };
  }
  // Changed params, then everything that depends on them.
  const before = new Map(prev.params.map((p) => [p.name, p]));
  const changed = new Set<string>();
  for (const p of next.params) {
    const b = before.get(p.name);
    if (!b || b.expr !== p.expr || b.unit !== p.unit) changed.add(p.name);
  }
  for (const p of prev.params) if (!next.params.some((q) => q.name === p.name)) changed.add(p.name);
  const closure = paramClosure(next);
  for (const [name, uses] of closure) if ([...uses].some((u) => changed.has(u))) changed.add(name);

  const dirty = new Set<string>();
  const prevAt = new Map(ps.features.map((f, i) => [f.id, { f, i }]));
  ns.features.forEach((f, i) => {
    const old = prevAt.get(f.id);
    if (!old || old.i !== i || !same(old.f, f)) dirty.add(f.id);
    else if (featureParams(f).some((n) => changed.has(n))) dirty.add(f.id);
  });
  // A removed feature dirties everything that referenced it (they now fail with "input missing").
  const removed = new Set(ps.features.filter((f) => !ns.features.some((g) => g.id === f.id)).map((f) => f.id));
  for (const f of ns.features) if (featureRefs(f).some((r) => dirty.has(r) || removed.has(r))) dirty.add(f.id);
  if (ps.rollback !== ns.rollback) {
    // Rolling forward exposes features that were inactive; they must be (re)built.
    for (let i = Math.min(ps.rollback, ns.rollback) + 1; i < ns.features.length; i++) if (i <= ns.rollback) dirty.add(ns.features[i].id);
  }
  let fromIndex = ns.features.length;
  ns.features.forEach((f, i) => {
    if (dirty.has(f.id)) fromIndex = Math.min(fromIndex, i);
  });
  return { dirty, fromIndex, params: changed };
}
