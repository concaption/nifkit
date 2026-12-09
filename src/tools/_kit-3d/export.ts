// Shared 3D kit: one call to turn ModelData into a downloadable file in any written format.
import { MM_PER, scaleModel } from "./math";
import type { ModelData, Unit } from "./types";
import { write3mf, writeObj, writePly, writeStl } from "./writers";

export type OutFormat = "stl" | "3mf" | "obj" | "ply" | "glb";
export const OUT_FORMATS: { id: OutFormat; label: string }[] = [
  { id: "stl", label: "STL" },
  { id: "3mf", label: "3MF" },
  { id: "obj", label: "OBJ" },
  { id: "ply", label: "PLY" },
  { id: "glb", label: "GLB" },
];

const MIME: Record<OutFormat, string> = {
  stl: "model/stl",
  "3mf": "model/3mf",
  obj: "model/obj",
  ply: "application/octet-stream",
  glb: "model/gltf-binary",
};

/**
 * Writes `data` (positions in `unit`) as a file. STL, 3MF, OBJ and PLY are written in millimetres (the print
 * convention), GLB in metres (the glTF convention).
 */
export async function exportModel(data: ModelData, fmt: OutFormat, unit: Unit, base: string): Promise<{ blob: Blob; filename: string }> {
  const toMm = MM_PER[unit];
  let bytes: BlobPart;
  if (fmt === "glb") {
    const { writeGlb } = await import("./engine");
    bytes = await writeGlb(scaleModel(data, toMm / 1000));
  } else {
    const mm = toMm === 1 ? data : scaleModel(data, toMm);
    if (fmt === "stl") bytes = writeStl(mm) as BlobPart;
    else if (fmt === "3mf") bytes = (await write3mf(mm, base)) as BlobPart;
    else if (fmt === "obj") bytes = writeObj(mm);
    else bytes = writePly(mm) as BlobPart;
  }
  return { blob: new Blob([bytes], { type: MIME[fmt] }), filename: `${base}.${fmt}` };
}
