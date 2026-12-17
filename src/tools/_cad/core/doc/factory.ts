// Default features for the "new feature" commands. Each starts with sensible values the user edits in the
// properties panel; selection slots (profiles, edges, faces, bodies) start empty and show "Needs input".
import { newId } from "./ids";
import type { Feature, FeatureType, PlaneRef, PrimitiveFeature } from "./schema";

export type NewFeatureType = Exclude<FeatureType, "import"> | "box" | "cylinder" | "sphere" | "patternLinear" | "patternCircular";

export function newFeature(kind: NewFeatureType, name: string, opts: { plane?: PlaneRef } = {}): Feature {
  const id = newId();
  switch (kind) {
    case "sketch":
      return { id, name, type: "sketch", plane: opts.plane ?? { kind: "origin", which: "XY" }, entities: [], constraints: [] };
    case "extrude":
      return { id, name, type: "extrude", profile: [], dir: "normal", end: { kind: "blind", depth: "10 mm" }, op: "new" };
    case "revolve":
      return { id, name, type: "revolve", profile: [], axis: { kind: "origin", which: "Y" }, angle: "360 deg", op: "new" };
    case "fillet":
      return { id, name, type: "fillet", edges: [], radius: "2 mm" };
    case "chamfer":
      return { id, name, type: "chamfer", edges: [], d1: "1 mm" };
    case "shell":
      return { id, name, type: "shell", body: { kind: "body", id: "" }, removeFaces: [], thickness: "2 mm" };
    case "boolean":
      return { id, name, type: "boolean", op: "union", target: { kind: "body", id: "" }, tools: [] };
    case "pattern":
    case "patternLinear":
      return { id, name, type: "pattern", kind: "linear", seeds: [], dir: { kind: "origin", which: "X" }, count: "3", spacing: "20 mm" };
    case "patternCircular":
      return { id, name, type: "pattern", kind: "circular", seeds: [], dir: { kind: "origin", which: "Z" }, count: "6", spacing: "360 deg", equalSpacing: true };
    case "mirror":
      return { id, name, type: "mirror", seeds: [], plane: { kind: "origin", which: "YZ" } };
    case "plane":
      return { id, name, type: "plane", def: { kind: "offset", base: opts.plane ?? { kind: "origin", which: "XY" }, distance: "20 mm" } };
    case "axis":
      return { id, name, type: "axis", def: { kind: "planes", a: { kind: "origin", which: "XY" }, b: { kind: "origin", which: "XZ" } } };
    case "primitive":
    case "box":
      return prim(id, name, "box", { w: "40 mm", d: "30 mm", h: "20 mm" });
    case "cylinder":
      return prim(id, name, "cylinder", { r: "15 mm", h: "30 mm" });
    case "sphere":
      return prim(id, name, "sphere", { r: "20 mm" });
  }
}

function prim(id: string, name: string, shape: PrimitiveFeature["shape"], dims: Record<string, string>): PrimitiveFeature {
  return { id, name, type: "primitive", shape, dims, place: { origin: ["0", "0", "0"] }, op: "new" };
}

/** The base name used for numbering ("Extrude 3"), keyed for the UI strings. */
export function nameKey(kind: NewFeatureType): string {
  return `fn_${kind}`;
}
