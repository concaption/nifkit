// Shared 3D kit: viewer option types and defaults, kept apart from engine.ts so tools can import them without
// pulling three.js into their own chunk.
import type { Vec3 } from "./types";

export type Shading = "color" | "clay" | "normals" | "xray";
export type LightPreset = "studio" | "soft" | "dramatic";
export type ViewPreset = "iso" | "front" | "back" | "left" | "right" | "top" | "bottom";

export type ViewOptions = {
  shading: Shading;
  modelColor: string;
  wireframe: boolean;
  normals: boolean;
  grid: boolean;
  axes: boolean;
  bbox: boolean;
  light: LightPreset;
  /** Highlight faces seen from behind (flipped normals or open shells). */
  backfaces: boolean;
  section: "off" | "x" | "y" | "z";
  /** Section position 0..1 across the model's extent. */
  sectionPos: number;
  sectionFlip: boolean;
  measure: boolean;
  /** Printer bed (width, depth, height) in model units, or null. */
  bed: Vec3 | null;
  /** Keep the model's own materials. */
  ownMaterials?: boolean;
  /** Show vertex colours without lighting (lithophane back-light preview). */
  unlit?: boolean;
  /** Formats a length in model units for labels ("12.5 mm"). */
  formatLength: (v: number) => string;
};

export const DEFAULT_VIEW: Omit<ViewOptions, "formatLength"> = {
  shading: "color",
  modelColor: "#8fa3bf",
  wireframe: false,
  normals: false,
  grid: true,
  axes: false,
  bbox: false,
  light: "studio",
  backfaces: false,
  section: "off",
  sectionPos: 0.5,
  sectionFlip: false,
  measure: false,
  bed: null,
};

