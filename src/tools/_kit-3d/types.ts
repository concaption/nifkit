// Shared 3D kit: the plain in-memory model every loader produces and every writer, stat and viewer consumes.
// Plain typed arrays only (no three.js objects), so models cross Web Worker boundaries as transferables and the
// math runs in Node tests. Canonical frame: Z up, right-handed, positions in `unit`.

export type Unit = "mm" | "cm" | "m" | "in";

/** One mesh of a model. Triangles: `index` triplets when present, else every 3 vertices of `position`. */
export type MeshPart = {
  name: string;
  /** xyz per vertex. */
  position: Float32Array;
  /** Vertex indices, 3 per triangle. Optional (triangle soup when absent). */
  index?: Uint32Array;
  /** xyz per vertex (optional; the viewer computes them when absent). */
  normal?: Float32Array;
  /** rgb 0..1 per vertex (optional). */
  color?: Float32Array;
  /** uv per vertex (optional). */
  uv?: Float32Array;
  /** Base colour of the part, rgb 0..1. */
  baseColor?: [number, number, number];
  opacity?: number;
  /** "points" for point clouds (PLY without faces, later LAS/XYZ): drawn as dots, no triangles. Default "mesh". */
  kind?: "mesh" | "points";
  /** Texture file name from the source (OBJ map_Kd); the loader resolves it against the dropped files. */
  map?: string;
};

export type ModelData = {
  parts: MeshPart[];
  /** Unit the positions are in. Unitless formats (STL, OBJ, PLY) leave it out and the tool asks. */
  unit?: Unit;
  /** Free-form notes from the loader ("ascii STL", "3 objects", a file comment). */
  notes?: string[];
  /** Up axis of the source file: "z" for print formats (STL, 3MF, PLY), "y" for glTF and most OBJ. */
  up?: "y" | "z";
  /** Texture images by file name (filled on the main thread from the dropped files). */
  textures?: Record<string, Blob>;
};

export type Vec3 = [number, number, number];

export type MeshCheck = {
  /** Edges used by exactly one triangle (holes). */
  openEdges: number;
  /** Edges used by more than two triangles. */
  nonManifoldEdges: number;
  /** Edges whose two triangles disagree on winding (flipped normals). */
  flippedEdges: number;
  /** Zero-area triangles. */
  degenerate: number;
  /** Connected pieces (after welding coincident vertices). */
  shells: number;
  /** True when there are no open, non-manifold or flipped edges. */
  watertight: boolean;
};

export type ModelStats = {
  triangles: number;
  vertices: number;
  parts: number;
  min: Vec3;
  max: Vec3;
  size: Vec3;
  /** Enclosed volume in unit^3 (signed-tetrahedra sum, absolute per part). Meaningful for closed meshes. */
  volume: number;
  /** Surface area in unit^2. */
  area: number;
  check?: MeshCheck;
};
