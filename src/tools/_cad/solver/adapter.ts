// Sketch solver interface. CONTRACT (day 1, lane B implements on planegcs in a worker; plan 1.3, 2.2, Phase 0).
// planegcs (@salusoft89/planegcs, LGPL-2.0-or-later) is fetched at runtime as separate unmodified files with our
// own adapter: never bundled, never imported from npm. ezpz (MIT) may replace it in phase 2 behind this interface.
//
// Semantics the UI relies on:
// - Driving dimensions and geometric constraints go to the solver. Non-driving (reference) dimensions are NOT
//   sent: we measure them ourselves from the solved geometry (planegcs's own non-driving support is buggy).
// - Redundant vs conflicting: planegcs reports a duplicate-but-consistent constraint as "conflicting" while the
//   solve still succeeds. The adapter re-classifies: solve succeeded + reported conflict => `redundant`;
//   solve failed => `conflicting`. Conflicting solves leave the geometry unchanged (return the input positions).
// - Warm-up: the first solve costs ~10 ms (spike); the adapter runs a tiny dummy solve when the worker starts.
// - Drag: solveDrag() pins the dragged point near the cursor with a soft (weak) constraint so drags stay
//   responsive (spike: 0.29 ms typical on 31 constraints).
import type { Constraint, Id, SketchEntity, SketchStatus, Vec2 } from "../core/doc/schema";

export const PLANEGCS_PKG = "@salusoft89/planegcs@1.3.0";
export const PLANEGCS_LICENCE = { name: "GNU LGPL v2.0 or later", url: "https://www.gnu.org/licenses/old-licenses/lgpl-2.0.html", source: "https://github.com/Salusoft89/planegcs" };

/** Entities with numeric values already evaluated (Expr -> number) by core/expr. Point coords are the start guess. */
export type SolveInput = {
  entities: SketchEntity[];
  /** Constraints with `value` already evaluated to a number, in document units / degrees. Non-driving ones excluded. */
  constraints: (Omit<Constraint, "value"> & { value?: number })[];
};

export type SolveResult = {
  ok: boolean;
  /** Solved point coordinates (all points, including arc/circle centres and line endpoints). */
  points: Record<Id, Vec2>;
  /** Solved circle/arc radii where the entity carries its own radius. */
  radii: Record<Id, number>;
  dof: number;
  status: SketchStatus;
  /** Constraint ids reported redundant (consistent duplicates) — UI shows them amber, not red. */
  redundant: Id[];
  /** Constraint ids in conflict — UI shows them red and the edit that caused them can be undone. */
  conflicting: Id[];
  /** Per-entity freedom for colouring: entity id -> remaining DOF (0 = fully constrained). */
  entityDof?: Record<Id, number>;
  ms: number;
};

export interface SketchSolver {
  /** Fetch planegcs (first time), compile, warm up. Safe to call repeatedly. */
  ready(onProgress?: (loaded: number, total: number) => void): Promise<void>;
  solve(input: SolveInput): Promise<SolveResult>;
  /** Interactive drag of one point toward `to`. Same result shape; status may be "under". */
  solveDrag(input: SolveInput, point: Id, to: Vec2): Promise<SolveResult>;
  dispose(): void;
}

/** Placeholder until lane B lands: reports "failed" and echoes the input points. Lets other lanes compile and run. */
export class NullSolver implements SketchSolver {
  async ready() {}
  async solve(input: SolveInput): Promise<SolveResult> {
    const points: Record<Id, Vec2> = {};
    for (const e of input.entities) if (e.type === "point") points[e.id] = [e.x, e.y];
    return { ok: false, points, radii: {}, dof: -1, status: "failed", redundant: [], conflicting: [], ms: 0 };
  }
  solveDrag(input: SolveInput): Promise<SolveResult> {
    return this.solve(input);
  }
  dispose() {}
}
