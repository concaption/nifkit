// Print materials and the FDM material estimate shared by the STL viewer and the print cost calculator. Pure.

export type PrintMaterial = {
  id: string;
  /** Short display name (generic material names, no brands). */
  label: string;
  /** g/cm^3 */
  density: number;
  kind: "fdm" | "resin";
  /** Typical price per kg in USD, a starting point only. */
  pricePerKg: number;
};

export const MATERIALS: PrintMaterial[] = [
  { id: "pla", label: "PLA", density: 1.24, kind: "fdm", pricePerKg: 20 },
  { id: "petg", label: "PETG", density: 1.27, kind: "fdm", pricePerKg: 22 },
  { id: "abs", label: "ABS", density: 1.04, kind: "fdm", pricePerKg: 20 },
  { id: "asa", label: "ASA", density: 1.07, kind: "fdm", pricePerKg: 28 },
  { id: "tpu", label: "TPU", density: 1.21, kind: "fdm", pricePerKg: 35 },
  { id: "nylon", label: "Nylon", density: 1.14, kind: "fdm", pricePerKg: 45 },
  { id: "pc", label: "PC", density: 1.2, kind: "fdm", pricePerKg: 40 },
  { id: "pla-cf", label: "PLA-CF", density: 1.3, kind: "fdm", pricePerKg: 35 },
  { id: "resin", label: "Standard resin", density: 1.12, kind: "resin", pricePerKg: 30 },
  { id: "resin-tough", label: "Tough resin", density: 1.15, kind: "resin", pricePerKg: 50 },
  { id: "resin-water", label: "Water-washable resin", density: 1.1, kind: "resin", pricePerKg: 35 },
];

export const materialById = (id: string) => MATERIALS.find((m) => m.id === id) ?? MATERIALS[0];

export type FdmSettings = {
  /** 0..100 */
  infill: number;
  walls: number;
  /** Extrusion line width in mm. */
  lineWidth: number;
};

export const DEFAULT_FDM: FdmSettings = { infill: 20, walls: 2, lineWidth: 0.42 };

/**
 * Plastic actually printed (mm^3) for a solid of `volume` mm^3 and `area` mm^2: a shell of walls x line width over the
 * whole surface, plus infill of the rest. A model-only estimate; slicers add supports, brims and purge.
 */
export function fdmUsedVolume(volume: number, area: number, s: FdmSettings = DEFAULT_FDM) {
  if (volume <= 0) return 0;
  const shell = Math.min(volume, area * Math.max(0, s.walls) * Math.max(0, s.lineWidth));
  const inner = Math.max(0, volume - shell);
  return shell + inner * Math.min(1, Math.max(0, s.infill / 100));
}

/** Grams from mm^3 and g/cm^3. */
export const grams = (mm3: number, density: number) => (mm3 / 1000) * density;

/** Filament length in metres for mm^3 of plastic and a filament diameter in mm. */
export function filamentMetres(mm3: number, diameter = 1.75) {
  const a = Math.PI * (diameter / 2) ** 2;
  return mm3 / a / 1000;
}

/** Common build volumes (mm), named by size only. */
export const BEDS: { id: string; size: [number, number, number] }[] = [
  { id: "180", size: [180, 180, 180] },
  { id: "220", size: [220, 220, 250] },
  { id: "235", size: [235, 235, 250] },
  { id: "256", size: [256, 256, 256] },
  { id: "300", size: [300, 300, 400] },
  { id: "350", size: [350, 350, 350] },
  { id: "resin-s", size: [143, 89, 175] },
  { id: "resin-m", size: [218, 123, 260] },
];
