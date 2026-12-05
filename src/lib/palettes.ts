/** Colour themes. Values are the light-mode primary, used for the picker swatch. */
export const PALETTES = [
  { id: "orange", swatch: "#ea580c" },
  { id: "rose", swatch: "#e11d48" },
  { id: "fuchsia", swatch: "#c026d3" },
  { id: "violet", swatch: "#7c3aed" },
  { id: "indigo", swatch: "#4f46e5" },
  { id: "blue", swatch: "#2563eb" },
  { id: "teal", swatch: "#0d9488" },
  { id: "emerald", swatch: "#059669" },
  { id: "amber", swatch: "#b45309" },
  { id: "graphite", swatch: "#171717" },
] as const;
export type PaletteId = (typeof PALETTES)[number]["id"];
export const DEFAULT_PALETTE: PaletteId = "orange";

/** FoxReach's alternative icon drawings, loaded as a separate chunk only when one of these themes is picked. */
export const ICON_STYLE_OF: Partial<Record<PaletteId, "ocean" | "forest" | "mono">> = {
  teal: "ocean",
  emerald: "forest",
  graphite: "mono",
};
