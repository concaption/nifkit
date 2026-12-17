// Reading documents from storage or files: validate the shape and migrate older versions (v1 is current, so the
// migration is a no-op that only fills defaults for optional top-level fields).
import { NIFCAD_FORMAT, NIFCAD_VERSION, type NifCad } from "./schema";

export class DocError extends Error {
  constructor(readonly code: "notNifcad" | "newer" | "corrupt", message: string) {
    super(message);
  }
}

export function migrate(raw: unknown): NifCad {
  if (!raw || typeof raw !== "object") throw new DocError("corrupt", "not an object");
  const d = raw as Partial<NifCad> & Record<string, unknown>;
  if (d.format !== NIFCAD_FORMAT) throw new DocError("notNifcad", "not a .nifcad document");
  if (typeof d.version !== "number") throw new DocError("corrupt", "missing version");
  if (d.version > NIFCAD_VERSION) throw new DocError("newer", `made by a newer version (v${d.version})`);
  if (!Array.isArray(d.studios) || !d.studios.length) throw new DocError("corrupt", "no part studio");
  for (const s of d.studios) {
    if (!s || !Array.isArray(s.features) || typeof s.id !== "string") throw new DocError("corrupt", "bad part studio");
    if (typeof s.rollback !== "number") s.rollback = s.features.length - 1;
    s.rollback = Math.max(-1, Math.min(s.rollback, s.features.length - 1));
  }
  return {
    ...(d as NifCad),
    params: Array.isArray(d.params) ? d.params : [],
    assemblies: Array.isArray(d.assemblies) ? d.assemblies : [],
    drawings: Array.isArray(d.drawings) ? d.drawings : [],
    drafts: Array.isArray(d.drafts) ? d.drafts : [],
    imports: d.imports && typeof d.imports === "object" ? d.imports : {},
    appearance: d.appearance && typeof d.appearance === "object" ? { bodyColors: d.appearance.bodyColors ?? {} } : { bodyColors: {} },
    units: d.units ?? "mm",
    name: typeof d.name === "string" && d.name ? d.name : "Untitled part",
  };
}
