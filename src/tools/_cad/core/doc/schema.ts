// `.nifcad` document model, schema v1. CONTRACT (day 1): every lane builds against these types.
// Changing a type here needs a note in LANES.md and a ping to every lane. See plan section 2.2 and 2.5.
// Plain JSON only: no class instances, no runtime caches except the explicit `solved` / `sig` snapshots.

export const NIFCAD_FORMAT = "nifcad" as const;
export const NIFCAD_VERSION = 1 as const;

/** Stable short id: 10 chars of Crockford base32 (see `core/doc/ids.ts`, lane D). */
export type Id = string;
/** A number or an expression over params, always stored as a string: "120 mm", "width / 2 + 3", "atan(h / w)". */
export type Expr = string;
export type Units = "mm" | "cm" | "m" | "in";
export type Vec3 = [number, number, number];
export type Vec2 = [number, number];

export type NifCad = {
  format: typeof NIFCAD_FORMAT;
  version: typeof NIFCAD_VERSION;
  /** Nifkit build id that last wrote the file. */
  app: string;
  id: Id;
  name: string;
  units: Units;
  createdAt: number;
  updatedAt: number;
  /** Global variables, ordered. Names are unique, case-sensitive identifiers. */
  params: Param[];
  /** One studio in the MVP; several later (multi-part documents across studios). */
  studios: PartStudio[];
  /** Phase 5. Empty in v1 files written by the MVP. */
  assemblies: unknown[];
  /** Phase 4. Empty in v1 files written by the MVP. */
  drawings: unknown[];
  /** Phase 3. Empty in v1 files written by the MVP. */
  drafts: unknown[];
  /** Original imported bytes (STEP/STL), stored as zip entries `imports/<key>` in the .nifcad file. */
  imports: Record<string, ImportBlob>;
  appearance: { bodyColors: Record<BodyKey, string> };
};

export type ImportBlob = { name: string; mime: string; bytesRef: string };

export type Param = { id: Id; name: string; expr: Expr; unit?: "length" | "angle" | "none"; comment?: string };

export type PartStudio = {
  id: Id;
  name: string;
  features: Feature[];
  /** Index of the last active feature; features after it are rolled back (inactive). -1 = nothing active. */
  rollback: number;
};

/* ------------------------------------------------------------------ topology references (plan 2.5) */

/**
 * Geometric signature taken when an entity was picked. Fallback when the name no longer resolves.
 * Positions are in document units, world space.
 */
export type GeomSig = {
  surf?: "plane" | "cyl" | "cone" | "sphere" | "torus" | "bspline" | "other";
  curve?: "line" | "circle" | "ellipse" | "bspline" | "other";
  /** Centroid. For faces use the area centroid; do NOT rely on face normals from replicad's normalAt, which
   * ignores face orientation (spike finding) — compute `n` from the oriented face in the kernel. */
  c: Vec3;
  /** Plane normal or cylinder/cone axis (unit). */
  n?: Vec3;
  r?: number;
  /** Area for faces, length for edges, 0 for vertices. */
  size: number;
};

/**
 * Generative topological name. Grammar (plan 2.5 + Phase 0 changes):
 *   face   := <featureId> "." <part> ["#" k]           e.g. "f7.side(s3.e12)", "f2.+X", "f12.blend(E{a|b})", "f1.end#1"
 *             | <featureId> "[" i "]." <inherited>     pattern instance
 *             | <featureId> ".m." <inherited>           mirror
 *   edge   := "E{" face "|" face "}" ["#" k]         faces sorted lexically
 *   vertex := "V{" face "|" face "|" face ... "}"
 * `#k` orders split pieces deterministically by centroid along the original face's principal axis, then area.
 * The "root" of a name is the name with every trailing `#k` stripped; the resolver falls back to root match
 * (nearest stored centroid wins) when the exact name is missing.
 */
export type TopoName = string;

export type TopoRef = {
  name: TopoName;
  /**
   * Other names the same entity carried when picked. A face produced by a fuse can come from both the object
   * and the tool: the primary name follows "object before tool, then earlier feature"; the rest are aliases
   * (e.g. name "f1.start#1", aliases ["f2.tool.start#0"]).
   */
  aliases?: TopoName[];
  sig: GeomSig;
  /** Feature id that was active when the user picked it (the ref is resolved against that feature's output). */
  at: Id;
};

export type FaceRef = { kind: "face" } & TopoRef;
export type EdgeRef = { kind: "edge" } & TopoRef;
export type VertexRef = { kind: "vertex" } & TopoRef;
/** "<creating feature id>:<n>" — bodies are named by their creator, Onshape-style. */
export type BodyKey = string;
export type BodyRef = { kind: "body"; id: BodyKey };

/** Result of resolving a ref against a regenerated shape (kernel → store). */
export type RefResolution =
  | { ok: true; index: number; via: "name" | "alias" | "root" | "signature"; score?: number }
  | { ok: false; reason: "missing" | "ambiguous" | "body-gone"; candidates: number };

/* ------------------------------------------------------------------ planes, axes, directions */

export type PlaneRef =
  | { kind: "origin"; which: "XY" | "XZ" | "YZ" }
  | ({ kind: "face" } & TopoRef)
  | { kind: "plane"; feature: Id };

export type AxisRef =
  | { kind: "origin"; which: "X" | "Y" | "Z" }
  | EdgeRef
  /** A sketch line used as an axis (construction or not). */
  | { kind: "sketchLine"; sketch: Id; entity: Id }
  | { kind: "axis"; feature: Id };

export type DirRef = AxisRef | ({ kind: "faceNormal" } & TopoRef);

export type Placement = { origin: [Expr, Expr, Expr]; rotate?: [Expr, Expr, Expr] /* degrees, XYZ */ };

export type PlaneDef =
  | { kind: "offset"; base: PlaneRef; distance: Expr; flip?: boolean }
  | { kind: "angle"; base: PlaneRef; axis: AxisRef; angle: Expr };
export type AxisDef = { kind: "twoPoints"; a: VertexRef; b: VertexRef } | { kind: "planes"; a: PlaneRef; b: PlaneRef };

/* ------------------------------------------------------------------ sketches (plan 2.2) */

/** Stable region key: sorted entity ids of the region's outer loop, then "|" and each hole loop. */
export type RegionKey = string;
export type ProfileRef = { sketch: Id; region: RegionKey };

type EntBase = { id: Id; construction?: boolean };
export type SketchEntity = EntBase &
  (
    | { type: "point"; x: number; y: number }
    | { type: "line"; p1: Id; p2: Id }
    | { type: "arc"; center: Id; start: Id; end: Id; ccw: boolean }
    | { type: "circle"; center: Id; r: number }
    | { type: "ellipse"; center: Id; major: Id /* point on major axis */; rMinor: number }
    | { type: "spline"; poles: Id[]; degree: number }
    /** Projected model geometry (phase 2): reference only, never solved. */
    | { type: "external"; ref: EdgeRef | VertexRef }
  );

export type ConstraintType =
  | "coincident" | "horizontal" | "vertical" | "parallel" | "perpendicular" | "tangent" | "equal" | "midpoint"
  | "concentric" | "symmetric" | "pointOnObject" | "fix"
  | "distance" | "distanceX" | "distanceY" | "radius" | "diameter" | "angle" | "arcLength";

export type Constraint = {
  id: Id;
  type: ConstraintType;
  /** Entity ids, in the order the solver adapter documents for each type. */
  refs: Id[];
  /** Dimensional constraints only. */
  value?: Expr;
  /** false = reference (non-driving) dimension: measured by us, never sent to the solver as a constraint. */
  driving?: boolean;
  /** UI placement of the dimension label, sketch coordinates. */
  labelAt?: Vec2;
};

/** Last solved point coordinates, so a document opens without re-solving and failed sketches still draw. */
export type SolvedCache = { points: Record<Id, Vec2>; radii?: Record<Id, number>; dof: number; status: SketchStatus };
export type SketchStatus = "under" | "full" | "over-redundant" | "over-conflicting" | "failed";

/* ------------------------------------------------------------------ features */

export type BoolOp = "new" | "add" | "cut" | "intersect";
export type EndCond =
  | { kind: "blind"; depth: Expr }
  | { kind: "throughAll" }
  | { kind: "upToFace"; face: FaceRef } /* phase 2 */
  | { kind: "upToNext" } /* phase 2 */;

type FeatBase = { id: Id; name: string; suppressed?: boolean };

export type SketchFeature = FeatBase & { type: "sketch"; plane: PlaneRef; entities: SketchEntity[]; constraints: Constraint[]; solved?: SolvedCache };
export type ExtrudeFeature = FeatBase & {
  type: "extrude";
  profile: ProfileRef[];
  dir: "normal" | "symmetric" | "reverse" | DirRef;
  end: EndCond;
  /** Two-sided extrude: the second side. */
  end2?: EndCond;
  op: BoolOp;
  targets?: BodyRef[];
  draft?: Expr;
};
export type RevolveFeature = FeatBase & { type: "revolve"; profile: ProfileRef[]; axis: AxisRef; angle: Expr; symmetric?: boolean; op: BoolOp; targets?: BodyRef[] };
export type FilletFeature = FeatBase & { type: "fillet"; edges: EdgeRef[]; radius: Expr };
export type ChamferFeature = FeatBase & { type: "chamfer"; edges: EdgeRef[]; d1: Expr; d2?: Expr; angle?: Expr };
export type ShellFeature = FeatBase & { type: "shell"; body: BodyRef; removeFaces: FaceRef[]; thickness: Expr; outward?: boolean };
export type BooleanFeature = FeatBase & { type: "boolean"; op: "union" | "subtract" | "intersect"; target: BodyRef; tools: BodyRef[]; keepTools?: boolean };
export type PatternFeature = FeatBase & {
  type: "pattern";
  kind: "linear" | "circular";
  seeds: (Id | BodyRef)[];
  dir: DirRef;
  count: Expr;
  /** Linear: distance between instances. Circular: total angle (degrees). */
  spacing: Expr;
  dir2?: DirRef;
  count2?: Expr;
  spacing2?: Expr;
  equalSpacing?: boolean;
};
export type MirrorFeature = FeatBase & { type: "mirror"; seeds: (Id | BodyRef)[]; plane: PlaneRef };
export type PlaneFeature = FeatBase & { type: "plane"; def: PlaneDef };
export type AxisFeature = FeatBase & { type: "axis"; def: AxisDef };
export type PrimitiveFeature = FeatBase & {
  type: "primitive";
  shape: "box" | "cylinder" | "sphere" | "cone" | "torus";
  /** box: w,d,h; cylinder: r,h; sphere: r; cone: r1,r2,h; torus: R,r. */
  dims: Record<string, Expr>;
  place: Placement;
  op: BoolOp;
  targets?: BodyRef[];
};
export type ImportFeature = FeatBase & { type: "import"; ref: string; format: "step" | "stl" | "brep"; place: Placement };

export type Feature =
  | SketchFeature | ExtrudeFeature | RevolveFeature | FilletFeature | ChamferFeature | ShellFeature | BooleanFeature
  | PatternFeature | MirrorFeature | PlaneFeature | AxisFeature | PrimitiveFeature | ImportFeature;
export type FeatureType = Feature["type"];

/* ------------------------------------------------------------------ helpers shared by every lane */

export function emptyDoc(id: Id, name: string, now: number, app = "dev"): NifCad {
  return {
    format: NIFCAD_FORMAT, version: NIFCAD_VERSION, app, id, name, units: "mm", createdAt: now, updatedAt: now,
    params: [], studios: [{ id: "st0", name: "Part Studio 1", features: [], rollback: -1 }],
    assemblies: [], drawings: [], drafts: [], imports: {}, appearance: { bodyColors: {} },
  };
}

/** Strip every "#k" split index, including inside E{..|..} (plan 2.5 root-match resolver). */
export function topoRoot(name: TopoName): TopoName {
  return name.replace(/#\d+/gu, "");
}
