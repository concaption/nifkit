// Our own MIT adapter between the `.nifcad` sketch model and the planegcs wasm module (FreeCAD's PlaneGCS,
// LGPL-2.0-or-later, loaded at runtime by solver/planegcs.ts). Written from the public GcsSystem embind API
// (gcs_system.d.ts) only; planegcs's own TypeScript wrapper (gcs_wrapper.ts) is not used or copied.
//
// Pure module: no DOM, no worker globals. Runs in the solver worker and in Node tests.
//
// Constraint `refs` order, per type (entity ids; "$O" = sketch origin, "$X" / "$Y" = the sketch axes):
//   coincident      [pointA, pointB]
//   horizontal      [line] | [pointA, pointB]                         vertical: same
//   parallel        [lineA, lineB]                                    lines may be "$X" / "$Y"
//   perpendicular   [lineA, lineB]
//   tangent         [curveA, curveB]       line|arc|circle in any order (not line-line)
//   equal           [lineA, lineB] (length) | [circleOrArcA, circleOrArcB] (radius)
//   midpoint        [point, line]
//   concentric      [circleOrArcA, circleOrArcB]
//   symmetric       [pointA, pointB, line | point]
//   pointOnObject   [point, line | circle | arc]
//   fix             [point] | [line] | [circle] | [arc]               freezes at the current coordinates
//   distance        [pointA, pointB] | [point, line] | [line] (length) | [point, circle] (to the circumference)
//   distanceX       [pointA, pointB] | [point] (from "$O")            value is unsigned; sign follows geometry
//   distanceY       same as distanceX
//   radius          [circle | arc]                                     diameter: same
//   angle           [lineA, lineB] | [line] (to "$X")                  degrees, unsigned; sign follows geometry
//   arcLength       [arc]
//
// Result semantics (see solver/adapter.ts): planegcs's "conflicting" groups on a solve that still converged are
// reported as `redundant`; only a failed solve yields `conflicting`, and then the input positions are returned.
// Drags use a temporary constraint (planegcs tag -1), which planegcs solves as a soft objective after the hard
// constraints (FreeCAD's movePoint behaviour), so a drag never fights a constraint.
import type { Constraint, Id, SketchEntity, SketchStatus, Vec2 } from "../core/doc/schema";
import type { SolveInput, SolveResult } from "./adapter";

/* ------------------------------------------------------------------ the slice of the embind API we use */

type Handle = { delete(): void };
type IntVec = { size(): number; get(i: number): number; delete(): void };
export type GcsSystem = Handle & {
  push_p_param(v: number, fixed: boolean): number;
  get_p_param(i: number): number;
  set_p_param(i: number, v: number, fixed: boolean): void;
  set_max_iterations(n: number): void;
  solve_system(alg: number): number;
  apply_solution(): void;
  dof(): number;
  get_conflicting(): IntVec;
  get_redundant(): IntVec;
  make_point(xi: number, yi: number): Handle;
  make_line(ax: number, ay: number, bx: number, by: number): Handle;
  make_circle(cx: number, cy: number, r: number): Handle;
  make_arc(cx: number, cy: number, sx: number, sy: number, ex: number, ey: number, a0: number, a1: number, r: number): Handle;
} & Record<string, (...a: never[]) => unknown>;
export type GcsModule = { GcsSystem: new () => GcsSystem };

export const ORIGIN = "$O";
export const XAXIS = "$X";
export const YAXIS = "$Y";
const VIRTUAL = new Set([ORIGIN, XAXIS, YAXIS]);

const DOGLEG = 2;
const TEMP_TAG = -1;
/** Internal constraints (arc rules) carry tag 0 and are never reported. */
const INTERNAL_TAG = 0;
const D2R = Math.PI / 180;

/* ------------------------------------------------------------------ building */

type PtH = { id: Id; xi: number; yi: number; h: Handle };
type Geo =
  | { kind: "line"; id: Id; p1: PtH; p2: PtH; h: Handle }
  | { kind: "circle"; id: Id; c: PtH; ri: number; h: Handle }
  | { kind: "arc"; id: Id; c: PtH; s: PtH; e: PtH; ri: number; h: Handle };

type Built = {
  g: GcsSystem;
  pts: Map<Id, PtH>;
  geo: Map<Id, Geo>;
  /** planegcs tag -> constraint id. */
  tags: Map<number, Id>;
  handles: Handle[];
  /** Points that are not real entities (virtual axes, fix targets, drag target). */
  hidden: Set<Id>;
};

function call(g: GcsSystem, fn: string, ...args: unknown[]): void {
  const f = (g as unknown as Record<string, (...a: unknown[]) => unknown>)[fn];
  if (typeof f !== "function") throw new Error(`planegcs: missing ${fn}`);
  f.apply(g, args);
}

/** Normalise an arc so planegcs sees it counter-clockwise from start to end. */
function arcAngles(c: Vec2, s: Vec2, e: Vec2): { a0: number; a1: number; r: number } {
  const r = Math.hypot(s[0] - c[0], s[1] - c[1]) || 1e-6;
  let a0 = Math.atan2(s[1] - c[1], s[0] - c[0]);
  let a1 = Math.atan2(e[1] - c[1], e[0] - c[0]);
  if (a1 <= a0) a1 += 2 * Math.PI;
  if (a1 - a0 > 2 * Math.PI) a1 -= 2 * Math.PI;
  return { a0, a1, r };
}

/** Initial coordinates for every point entity (entities carry them; drags override one). */
function startCoords(entities: SketchEntity[]): Map<Id, Vec2> {
  const m = new Map<Id, Vec2>();
  for (const e of entities) if (e.type === "point") m.set(e.id, [e.x, e.y]);
  return m;
}

function build(mod: GcsModule, input: SolveInput, coords: Map<Id, Vec2>, frozen: Set<Id>): Built {
  const g = new mod.GcsSystem();
  g.set_max_iterations(200);
  const b: Built = { g, pts: new Map(), geo: new Map(), tags: new Map(), handles: [g], hidden: new Set() };
  const used = new Set<Id>();
  const solvedKinds = new Set(["line", "circle", "arc"]);
  for (const e of input.entities) {
    if (e.type === "line") used.add(e.p1).add(e.p2);
    else if (e.type === "circle") used.add(e.center);
    else if (e.type === "arc") used.add(e.center).add(e.start).add(e.end);
  }
  // Points owned only by geometry this adapter does not solve (ellipse, spline, external) stay where they are.
  const unsolvedOwner = new Set<Id>();
  for (const e of input.entities) {
    if (e.type === "ellipse") unsolvedOwner.add(e.center).add(e.major);
    else if (e.type === "spline") e.poles.forEach((p) => unsolvedOwner.add(p));
  }

  const point = (id: Id, at: Vec2, fixed: boolean): PtH => {
    const xi = g.push_p_param(at[0], fixed);
    const yi = g.push_p_param(at[1], fixed);
    const h = g.make_point(xi, yi);
    b.handles.push(h);
    const p = { id, xi, yi, h };
    b.pts.set(id, p);
    return p;
  };

  for (const e of input.entities) {
    if (e.type !== "point") continue;
    const at = coords.get(e.id) ?? [e.x, e.y];
    point(e.id, at, frozen.has(e.id) || (unsolvedOwner.has(e.id) && !used.has(e.id)));
  }
  // Virtual origin and axes, always fixed.
  const O = point(ORIGIN, [0, 0], true);
  const X1 = point("$X1", [1, 0], true);
  const Y1 = point("$Y1", [0, 1], true);
  b.hidden.add(ORIGIN).add("$X1").add("$Y1");
  const xl = g.make_line(O.xi, O.yi, X1.xi, X1.yi);
  const yl = g.make_line(O.xi, O.yi, Y1.xi, Y1.yi);
  b.handles.push(xl, yl);
  b.geo.set(XAXIS, { kind: "line", id: XAXIS, p1: O, p2: X1, h: xl });
  b.geo.set(YAXIS, { kind: "line", id: YAXIS, p1: O, p2: Y1, h: yl });

  const pt = (id: Id): PtH => {
    const p = b.pts.get(id);
    if (!p) throw new Error(`sketch: point ${id} is missing`);
    return p;
  };
  for (const e of input.entities) {
    if (!solvedKinds.has(e.type)) continue;
    if (e.type === "line") {
      const p1 = pt(e.p1), p2 = pt(e.p2);
      const h = g.make_line(p1.xi, p1.yi, p2.xi, p2.yi);
      b.handles.push(h);
      b.geo.set(e.id, { kind: "line", id: e.id, p1, p2, h });
    } else if (e.type === "circle") {
      const c = pt(e.center);
      const ri = g.push_p_param(Math.max(Math.abs(e.r), 1e-6), frozen.has(e.id));
      const h = g.make_circle(c.xi, c.yi, ri);
      b.handles.push(h);
      b.geo.set(e.id, { kind: "circle", id: e.id, c, ri, h });
    } else if (e.type === "arc") {
      const c = pt(e.center);
      // planegcs arcs run counter-clockwise from start to end; a clockwise arc swaps its ends.
      const s = pt(e.ccw ? e.start : e.end), en = pt(e.ccw ? e.end : e.start);
      const cv = coords.get(c.id)!, sv = coords.get(s.id)!, ev = coords.get(en.id)!;
      const { a0, a1, r } = arcAngles(cv, sv, ev);
      const a0i = g.push_p_param(a0, false), a1i = g.push_p_param(a1, false), ri = g.push_p_param(r, frozen.has(e.id));
      const h = g.make_arc(c.xi, c.yi, s.xi, s.yi, en.xi, en.yi, a0i, a1i, ri);
      b.handles.push(h);
      call(g, "add_constraint_arc_rules", h, INTERNAL_TAG, true, 1);
      b.geo.set(e.id, { kind: "arc", id: e.id, c, s, e: en, ri, h });
    }
  }
  return b;
}

/* ------------------------------------------------------------------ constraints */

function curveOf(b: Built, id: Id): Geo {
  const gm = b.geo.get(id);
  if (!gm) throw new Error(`sketch: curve ${id} is missing`);
  return gm;
}
function pointOf(b: Built, id: Id): PtH {
  const p = b.pts.get(id);
  if (!p) throw new Error(`sketch: point ${id} is missing`);
  return p;
}
const isPoint = (b: Built, id: Id) => b.pts.has(id);
const val = (b: Built, i: number) => b.g.get_p_param(i);
const pxy = (b: Built, p: PtH): Vec2 => [val(b, p.xi), val(b, p.yi)];

function addConstraint(b: Built, c: SolveInput["constraints"][number], tag: number): void {
  const g = b.g;
  const fixedParam = (v: number) => g.push_p_param(v, true);
  const r = c.refs;
  const v = c.value ?? 0;
  switch (c.type) {
    case "coincident": {
      call(g, "add_constraint_p2p_coincident", pointOf(b, r[0]).h, pointOf(b, r[1]).h, tag, true, 1);
      return;
    }
    case "horizontal":
    case "vertical": {
      const fn = c.type === "horizontal" ? "horizontal" : "vertical";
      if (r.length >= 2 && isPoint(b, r[0])) call(g, `add_constraint_${fn}_pp`, pointOf(b, r[0]).h, pointOf(b, r[1]).h, tag, true, 1);
      else call(g, `add_constraint_${fn}_l`, lineOf(b, r[0]).h, tag, true, 1);
      return;
    }
    case "parallel":
      call(g, "add_constraint_parallel", lineOf(b, r[0]).h, lineOf(b, r[1]).h, tag, true, 1);
      return;
    case "perpendicular": {
      const a = curveOf(b, r[0]), bb = curveOf(b, r[1]);
      if (a.kind === "line" && bb.kind === "line") call(g, "add_constraint_perpendicular_ll", a.h, bb.h, tag, true, 1);
      else throw new Error("perpendicular needs two lines");
      return;
    }
    case "tangent": {
      const a = curveOf(b, r[0]), bb = curveOf(b, r[1]);
      const pair = [a, bb].sort((x, y) => order(x.kind) - order(y.kind));
      const [p, q] = pair;
      const k = p.kind + "-" + q.kind;
      if (k === "line-circle") call(g, "add_constraint_tangent_lc", p.h, q.h, tag, true, 1);
      else if (k === "line-arc") call(g, "add_constraint_tangent_la", p.h, q.h, tag, true, 1);
      else if (k === "circle-circle") call(g, "add_constraint_tangent_cc", p.h, q.h, tag, true, 1);
      else if (k === "circle-arc") call(g, "add_constraint_tangent_ca", p.h, q.h, tag, true, 1);
      else if (k === "arc-arc") call(g, "add_constraint_tangent_aa", p.h, q.h, tag, true, 1);
      else throw new Error("tangent needs a line, circle or arc pair (not two lines)");
      return;
    }
    case "equal": {
      const a = curveOf(b, r[0]), bb = curveOf(b, r[1]);
      if (a.kind === "line" && bb.kind === "line") call(g, "add_constraint_equal_length", a.h, bb.h, tag, true, 1);
      else if (a.kind !== "line" && bb.kind !== "line") call(g, "add_constraint_equal", a.ri, bb.ri, tag, true, 0, 1);
      else throw new Error("equal needs two lines or two circles/arcs");
      return;
    }
    case "midpoint": {
      const p = pointOf(b, r[0]), l = lineOf(b, r[1]);
      call(g, "add_constraint_point_on_line_pl", p.h, l.h, tag, true, 1);
      call(g, "add_constraint_point_on_perp_bisector_pl", p.h, l.h, tag, true, 1);
      return;
    }
    case "concentric": {
      const a = curveOf(b, r[0]), bb = curveOf(b, r[1]);
      if (a.kind === "line" || bb.kind === "line") throw new Error("concentric needs circles or arcs");
      call(g, "add_constraint_p2p_coincident", a.c.h, bb.c.h, tag, true, 1);
      return;
    }
    case "symmetric": {
      const p1 = pointOf(b, r[0]), p2 = pointOf(b, r[1]);
      if (isPoint(b, r[2])) call(g, "add_constraint_p2p_symmetric_ppp", p1.h, p2.h, pointOf(b, r[2]).h, tag, true, 1);
      else call(g, "add_constraint_p2p_symmetric_ppl", p1.h, p2.h, lineOf(b, r[2]).h, tag, true, 1);
      return;
    }
    case "pointOnObject": {
      const p = pointOf(b, r[0]);
      if (isPoint(b, r[1])) {
        call(g, "add_constraint_p2p_coincident", p.h, pointOf(b, r[1]).h, tag, true, 1);
        return;
      }
      const o = curveOf(b, r[1]);
      if (o.kind === "line") call(g, "add_constraint_point_on_line_pl", p.h, o.h, tag, true, 1);
      else if (o.kind === "circle") call(g, "add_constraint_point_on_circle", p.h, o.h, tag, true, 1);
      else call(g, "add_constraint_point_on_arc", p.h, o.h, tag, true, 1);
      return;
    }
    case "fix": {
      const pin = (p: PtH) => {
        const [x, y] = pxy(b, p);
        call(g, "add_constraint_equal", p.xi, fixedParam(x), tag, true, 0, 1);
        call(g, "add_constraint_equal", p.yi, fixedParam(y), tag, true, 0, 1);
      };
      for (const id of r) {
        if (isPoint(b, id)) pin(pointOf(b, id));
        else {
          const o = curveOf(b, id);
          if (o.kind === "line") (pin(o.p1), pin(o.p2));
          else {
            pin(o.c);
            call(g, "add_constraint_equal", o.ri, fixedParam(val(b, o.ri)), tag, true, 0, 1);
            if (o.kind === "arc") (pin(o.s), pin(o.e));
          }
        }
      }
      return;
    }
    case "distance": {
      if (r.length === 1) {
        const o = curveOf(b, r[0]);
        if (o.kind !== "line") throw new Error("distance on one entity needs a line (use radius / diameter for curves)");
        call(g, "add_constraint_p2p_distance", o.p1.h, o.p2.h, fixedParam(v), tag, true, 1);
        return;
      }
      const a = pointOf(b, r[0]);
      if (isPoint(b, r[1])) call(g, "add_constraint_p2p_distance", a.h, pointOf(b, r[1]).h, fixedParam(v), tag, true, 1);
      else {
        const o = curveOf(b, r[1]);
        if (o.kind === "line") call(g, "add_constraint_p2l_distance", a.h, o.h, fixedParam(v), tag, true, 1);
        else if (o.kind === "circle") call(g, "add_constraint_p2cdistance", a.h, o.h, fixedParam(v), tag, true, 1);
        else throw new Error("distance from a point to an arc is not supported; dimension the arc's centre instead");
      }
      return;
    }
    case "distanceX":
    case "distanceY": {
      const a = r.length === 1 ? pointOf(b, ORIGIN) : pointOf(b, r[0]);
      const p = r.length === 1 ? pointOf(b, r[0]) : pointOf(b, r[1]);
      const axis = c.type === "distanceX" ? "xi" : "yi";
      // Keep the side the geometry is on: the stored value is unsigned.
      const sign = val(b, p[axis]) - val(b, a[axis]) < 0 ? -1 : 1;
      call(g, "add_constraint_difference", a[axis], p[axis], fixedParam(sign * Math.abs(v)), tag, true, 1);
      return;
    }
    case "radius":
    case "diameter": {
      const o = curveOf(b, r[0]);
      if (o.kind === "line") throw new Error(`${c.type} needs a circle or arc`);
      const fn = `add_constraint_${o.kind}_${c.type}`;
      call(g, fn, o.h, fixedParam(Math.abs(v)), tag, true, 1);
      return;
    }
    case "angle": {
      const l1 = r.length === 1 ? lineOf(b, XAXIS) : lineOf(b, r[0]);
      const l2 = r.length === 1 ? lineOf(b, r[0]) : lineOf(b, r[1]);
      // planegcs measures the signed angle from l1 to l2. Keep the current turning direction and pick the
      // value (a or 180 - a) closest to the present geometry, so applying a dimension never flips a line.
      const d1 = dirOf(b, l1), d2 = dirOf(b, l2);
      const cur = Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]);
      const a = Math.abs(v) * D2R;
      const cands = [a, -a, Math.PI - a, a - Math.PI];
      let best = cands[0];
      for (const x of cands) if (angDist(x, cur) < angDist(best, cur)) best = x;
      call(g, "add_constraint_l2l_angle_ll", l1.h, l2.h, fixedParam(best), tag, true, 1);
      return;
    }
    case "arcLength": {
      const o = curveOf(b, r[0]);
      if (o.kind !== "arc") throw new Error("arc length needs an arc");
      call(g, "add_constraint_arc_length", o.h, fixedParam(Math.abs(v)), tag, true, 1);
      return;
    }
  }
}

const order = (k: Geo["kind"]) => (k === "line" ? 0 : k === "circle" ? 1 : 2);
function lineOf(b: Built, id: Id): Extract<Geo, { kind: "line" }> {
  const o = curveOf(b, id);
  if (o.kind !== "line") throw new Error(`sketch: ${id} is not a line`);
  return o;
}
function dirOf(b: Built, l: Extract<Geo, { kind: "line" }>): Vec2 {
  const [ax, ay] = pxy(b, l.p1), [bx, by] = pxy(b, l.p2);
  return [bx - ax, by - ay];
}
function angDist(a: number, b: number): number {
  let d = Math.abs(a - b) % (2 * Math.PI);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return d;
}

/* ------------------------------------------------------------------ solving */

function vec(v: IntVec): number[] {
  const out: number[] = [];
  for (let i = 0; i < v.size(); i++) out.push(v.get(i));
  v.delete();
  return out;
}

type Run = { ok: boolean; dof: number; conflictTags: number[]; redundantTags: number[]; badInput: Id[] };

function runSolve(b: Built, input: SolveInput, drag?: { point: Id; to: Vec2 }): Run {
  const badInput: Id[] = [];
  let tag = 1;
  for (const c of input.constraints) {
    if (c.driving === false) continue;
    const t = tag++;
    b.tags.set(t, c.id);
    try {
      addConstraint(b, c, t);
    } catch {
      badInput.push(c.id);
    }
  }
  if (drag && b.pts.has(drag.point)) {
    const target = b.g.push_p_param(drag.to[0], true);
    const target2 = b.g.push_p_param(drag.to[1], true);
    const th = b.g.make_point(target, target2);
    b.handles.push(th);
    call(b.g, "add_constraint_p2p_coincident", pointOf(b, drag.point).h, th, TEMP_TAG, true, 1);
  }
  const st = b.g.solve_system(DOGLEG);
  const ok = st === 0 || st === 1;
  const conflictTags = vec(b.g.get_conflicting()).filter((t) => t > 0);
  const redundantTags = vec(b.g.get_redundant()).filter((t) => t > 0);
  if (ok) b.g.apply_solution();
  return { ok, dof: b.g.dof(), conflictTags, redundantTags, badInput };
}

function read(b: Built, input: SolveInput): { points: Record<Id, Vec2>; radii: Record<Id, number> } {
  const points: Record<Id, Vec2> = {};
  for (const [id, p] of b.pts) if (!b.hidden.has(id)) points[id] = [val(b, p.xi), val(b, p.yi)];
  const radii: Record<Id, number> = {};
  for (const e of input.entities) {
    const o = b.geo.get(e.id);
    if (o && o.kind !== "line") radii[e.id] = Math.abs(val(b, o.ri));
  }
  return { points, radii };
}

function free(b: Built): void {
  // Delete child handles before the system that owns their params.
  for (let i = b.handles.length - 1; i >= 0; i--) {
    try {
      b.handles[i].delete();
    } catch {
      /* already gone */
    }
  }
  b.handles.length = 0;
}

const uniq = (a: Id[]) => [...new Set(a)];

export type SolveOptions = {
  /** Point being dragged and where to. */
  drag?: { point: Id; to: Vec2 };
  /** Probe each entity's remaining freedom (colouring). Skipped above `probeLimit` points. */
  entityDof?: boolean;
  probeLimit?: number;
};

/** Solve a sketch. Never throws for bad sketch data: unusable constraints come back as `conflicting`. */
export function solveSketch(mod: GcsModule, input: SolveInput, opts: SolveOptions = {}): SolveResult {
  const t0 = now();
  const coords = startCoords(input.entities);
  const inputPoints: Record<Id, Vec2> = {};
  for (const [id, p] of coords) inputPoints[id] = [p[0], p[1]];
  const inputRadii: Record<Id, number> = {};
  for (const e of input.entities) if (e.type === "circle") inputRadii[e.id] = e.r;

  let b: Built | null = null;
  try {
    b = build(mod, input, coords, new Set());
    for (const e of input.entities) if (e.type === "arc") inputRadii[e.id] = Math.abs(val(b, (b.geo.get(e.id) as { ri: number }).ri));
    const run = runSolve(b, input, opts.drag);
    const tagIds = (ts: number[]) => uniq(ts.map((t) => b!.tags.get(t)).filter((x): x is Id => !!x));
    if (!run.ok || run.badInput.length) {
      const conflicting = uniq([...tagIds(run.conflictTags), ...run.badInput]);
      // A failed drag keeps the last good shape; a failed solve leaves the geometry as it was.
      return {
        ok: false,
        points: inputPoints,
        radii: inputRadii,
        dof: Math.max(0, run.dof),
        status: conflicting.length ? "over-conflicting" : "failed",
        redundant: tagIds(run.redundantTags),
        conflicting,
        ms: now() - t0,
      };
    }
    const { points, radii } = read(b, input);
    const redundant = uniq([...tagIds(run.conflictTags), ...tagIds(run.redundantTags)]);
    const status: SketchStatus = redundant.length ? "over-redundant" : run.dof === 0 ? "full" : "under";
    const res: SolveResult = { ok: true, points, radii, dof: run.dof, status, redundant, conflicting: [], ms: 0 };
    free(b);
    b = null;
    if (opts.entityDof && !opts.drag) res.entityDof = probeFreedom(mod, input, res, opts.probeLimit ?? 150);
    res.ms = now() - t0;
    return res;
  } catch (err) {
    return { ok: false, points: inputPoints, radii: inputRadii, dof: -1, status: "failed", redundant: [], conflicting: [], ms: now() - t0, ...(err ? {} : {}) };
  } finally {
    if (b) free(b);
  }
}

/**
 * Remaining freedom per entity, for colouring (0 = fully constrained). Each movable parameter is nudged with a
 * temporary constraint; if the solved sketch follows the nudge, that direction is free. One system is built and
 * re-used: the probe constraint is cleared by tag after each test.
 */
function probeFreedom(mod: GcsModule, input: SolveInput, solved: SolveResult, limit: number): Record<Id, number> | undefined {
  const out: Record<Id, number> = {};
  const entities = input.entities.map((e) => (e.type === "point" && solved.points[e.id] ? { ...e, x: solved.points[e.id][0], y: solved.points[e.id][1] } : e.type === "circle" && solved.radii[e.id] != null ? { ...e, r: solved.radii[e.id] } : e));
  const pointIds = entities.filter((e) => e.type === "point").map((e) => e.id);
  if (solved.dof === 0) {
    for (const e of entities) out[e.id] = 0;
    return out;
  }
  if (pointIds.length > limit) return undefined;
  const pfree = new Map<Id, number>();
  const rfree = new Map<Id, number>();
  const base: SolveInput = { entities, constraints: input.constraints };
  const step = 1e-3 * Math.max(1, scaleOf(solved.points));
  // One build per probe keeps planegcs's internal subsystem split correct; sketches are small enough (<1 ms each).
  const moved = (probe: (b: Built) => void, check: (b: Built) => boolean): boolean => {
    let b: Built | null = null;
    try {
      b = build(mod, base, startCoords(entities), new Set());
      let tag = 1;
      for (const c of base.constraints) {
        if (c.driving === false) continue;
        try {
          addConstraint(b, c, tag++);
        } catch {
          /* ignored while probing */
        }
      }
      probe(b);
      const st = b.g.solve_system(DOGLEG);
      if (st !== 0 && st !== 1) return false;
      b.g.apply_solution();
      return check(b);
    } finally {
      if (b) free(b);
    }
  };
  for (const id of pointIds) {
    const p0 = solved.points[id];
    if (!p0) continue;
    let n = 0;
    for (const axis of [0, 1] as const) {
      const ok = moved(
        (b) => {
          const p = pointOf(b, id);
          const ti = b.g.push_p_param(p0[axis] + step, true);
          call(b.g, "add_constraint_equal", axis === 0 ? p.xi : p.yi, ti, TEMP_TAG, true, 0, 1);
        },
        (b) => Math.abs(val(b, axis === 0 ? pointOf(b, id).xi : pointOf(b, id).yi) - p0[axis]) > step * 0.5,
      );
      if (ok) n++;
    }
    pfree.set(id, n);
  }
  for (const e of entities) {
    if (e.type !== "circle" && e.type !== "arc") continue;
    const r0 = solved.radii[e.id];
    if (r0 == null) continue;
    const ok = moved(
      (b) => {
        const o = curveOf(b, e.id) as { ri: number };
        call(b.g, "add_constraint_equal", o.ri, b.g.push_p_param(r0 + step, true), TEMP_TAG, true, 0, 1);
      },
      (b) => Math.abs(Math.abs(val(b, (curveOf(b, e.id) as { ri: number }).ri)) - r0) > step * 0.5,
    );
    rfree.set(e.id, ok ? 1 : 0);
  }
  for (const e of entities) {
    if (e.type === "point") out[e.id] = pfree.get(e.id) ?? 0;
    else if (e.type === "line") out[e.id] = Math.max(pfree.get(e.p1) ?? 0, pfree.get(e.p2) ?? 0);
    else if (e.type === "circle") out[e.id] = Math.max(pfree.get(e.center) ?? 0, rfree.get(e.id) ?? 0);
    else if (e.type === "arc") out[e.id] = Math.max(pfree.get(e.center) ?? 0, pfree.get(e.start) ?? 0, pfree.get(e.end) ?? 0, rfree.get(e.id) ?? 0);
  }
  return out;
}

function scaleOf(points: Record<Id, Vec2>): number {
  let m = 0;
  for (const k in points) m = Math.max(m, Math.abs(points[k][0]), Math.abs(points[k][1]));
  return m;
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** Tiny dummy solve: pays planegcs's first-solve warm-up (~10 ms) before the user's first edit. */
export function warmUp(mod: GcsModule): number {
  const r = solveSketch(mod, {
    entities: [
      { id: "a", type: "point", x: 0.1, y: 0.2 },
      { id: "b", type: "point", x: 9, y: 1 },
      { id: "l", type: "line", p1: "a", p2: "b" },
      { id: "c", type: "point", x: 5, y: 5 },
      { id: "k", type: "circle", center: "c", r: 2 },
    ],
    constraints: [
      { id: "h", type: "horizontal", refs: ["l"] },
      { id: "o", type: "coincident", refs: ["a", ORIGIN] },
      { id: "d", type: "distance", refs: ["l"], value: 10 },
      { id: "t", type: "tangent", refs: ["l", "k"] },
    ],
  });
  return r.ms;
}

/** Is this id one of the virtual references ($O, $X, $Y)? */
export const isVirtual = (id: Id) => VIRTUAL.has(id);
export type { Constraint };
