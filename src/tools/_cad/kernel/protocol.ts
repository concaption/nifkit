// Messages between the page and the kernel worker. CONTRACT (day 1, lane A owns the implementation).
// Phase 0 ops (load, bench) stay for the device spike page. Phase 1 ops are the regen protocol (plan 2.1, 2.3).
// Rules: every request has a numeric `id`; the worker answers once with the same id (plus any number of
// `progress` messages first). Typed arrays travel as Transferables. Requests carry a `generation`; the worker
// may drop work for an older generation and answer `{type:"stale"}`.
import type { LoadTimings } from "./engine";
import type { BodyKey, EdgeRef, FaceRef, Feature, GeomSig, Id, NifCad, RefResolution, TopoName, VertexRef } from "../core/doc/schema";

export type BenchResult = {
  smoke: { filletMs: number; stepBytes: number; volume: number };
  part: { faces: number; fuseMs: number; filletMs: number; regenFuseMs: number; regenFilletMs: number; meshMs: number; triangles: number };
  heapAfterLoad: number;
  heapAfterPart: number;
};

/** Evaluated params: name -> value in document units (lengths) or degrees (angles). Produced by core/expr. */
export type ParamValues = Record<string, number>;

/** Mesh quality. `coarse` while editing/previewing, `fine` when idle and for export (spike: mesh is the slow step). */
export type MeshQuality = "coarse" | "fine";

/** Render-ready tessellation of one body. faceRanges/edgeRanges are [start, count] pairs into index / edgePositions. */
export type BodyMesh = {
  body: BodyKey;
  /** Content hash of the body (cache key). */
  hash: string;
  positions: Float32Array;
  normals: Float32Array;
  index: Uint32Array;
  /** [triStart, triCount] per face, in face order. */
  faceRanges: Uint32Array;
  faceNames: TopoName[];
  /** Line segment pairs (x,y,z,x,y,z), concatenated per edge. */
  edgePositions: Float32Array;
  /** [segStart, segCount] per edge. */
  edgeRanges: Uint32Array;
  edgeNames: TopoName[];
  vertexPositions: Float32Array;
  vertexNames: TopoName[];
  bbox: { min: [number, number, number]; max: [number, number, number] };
};

/** Per-feature outcome of a regen. */
export type FeatureStatus =
  | { id: Id; state: "ok"; ms: number; bodies: BodyKey[] }
  | { id: Id; state: "error"; message: string /* plain-language, mapped from OCCT */; code?: string }
  | { id: Id; state: "inputFailed"; upstream: Id }
  | { id: Id; state: "needsAttention"; refs: { path: string; res: RefResolution }[] }
  | { id: Id; state: "suppressed" | "rolledBack" };

export type RegenRequest = {
  doc: NifCad;
  studio: Id;
  params: ParamValues;
  /** Index of the first dirty feature (the store's dirty planner). Everything before it may come from cache. */
  fromIndex: number;
  /** Preview a not-yet-committed feature at the rollback position (feature dialog live preview). */
  preview?: Feature;
  quality: MeshQuality;
};

export type RegenResult = { statuses: FeatureStatus[]; meshes: BodyMesh[]; removed: BodyKey[]; ms: number };

export type PickDescribe = { body: BodyKey; kind: "face" | "edge" | "vertex"; index: number };
export type Measure =
  | { kind: "distance"; a: FaceRef | EdgeRef | VertexRef; b: FaceRef | EdgeRef | VertexRef }
  | { kind: "angle"; a: FaceRef | EdgeRef; b: FaceRef | EdgeRef }
  | { kind: "props"; target: FaceRef | EdgeRef | { kind: "body"; id: BodyKey } };
export type MeasureResult = {
  distance?: number; dx?: number; dy?: number; dz?: number; angle?: number; radius?: number;
  length?: number; area?: number; volume?: number; centroid?: [number, number, number];
  /** Closest points for drawing the measure line. */
  p1?: [number, number, number]; p2?: [number, number, number];
};

export type ExportFormat = "step" | "stl" | "3mf" | "glb";
export type ImportFormat = "step" | "stl";

export type KernelIn =
  | { id: number; type: "load"; base?: string }
  | { id: number; type: "bench" }
  | { id: number; type: "regen"; generation: number; req: RegenRequest }
  | { id: number; type: "tessellate"; body: BodyKey; quality: MeshQuality }
  | { id: number; type: "describe"; pick: PickDescribe }
  | { id: number; type: "resolve"; ref: FaceRef | EdgeRef | VertexRef }
  | { id: number; type: "measure"; m: Measure }
  | { id: number; type: "export"; bodies: BodyKey[]; format: ExportFormat; tolerance?: number }
  /** bytes are transferred. Returns a summary the store turns into an `import` feature. */
  | { id: number; type: "import"; name: string; format: ImportFormat; bytes: ArrayBuffer }
  /** Drop every cached shape (new document opened). */
  | { id: number; type: "reset" };

export type KernelOut =
  | { id: number; type: "progress"; loaded: number; total: number }
  | { id: number; type: "ready"; t: LoadTimings }
  | { id: number; type: "bench"; r: BenchResult }
  | { id: number; type: "regen"; generation: number; r: RegenResult }
  | { id: number; type: "stale"; generation: number }
  | { id: number; type: "mesh"; mesh: BodyMesh }
  | { id: number; type: "describe"; name: TopoName; aliases: TopoName[]; sig: GeomSig }
  | { id: number; type: "resolve"; res: RefResolution }
  | { id: number; type: "measure"; r: MeasureResult }
  | { id: number; type: "export"; bytes: ArrayBuffer; mime: string }
  | { id: number; type: "import"; key: string; faces: number; solids: number; bbox: BodyMesh["bbox"] }
  | { id: number; type: "ok" }
  | { id: number; type: "error"; message: string; code?: "not-implemented" | "engine" | "oom" | "bad-input" };
