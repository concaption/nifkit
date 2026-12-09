// 3D print quote maths (pure): material, time, electricity, machine wear, labour, failures, markup.
import { fdmUsedVolume, filamentMetres, grams, type PrintMaterial } from "./materials";

export type QuoteItem = { name: string; volume: number; area: number; height: number; qty: number };

export type QuoteSettings = {
  kind: PrintMaterial["kind"];
  density: number;
  pricePerKg: number;
  diameter: number;
  infill: number;
  walls: number;
  lineWidth: number;
  /** FDM average volumetric flow, mm^3/s (time estimate). */
  flow: number;
  /** Resin: layer height (mm) and seconds per layer; supports as % extra resin. */
  layer: number;
  secPerLayer: number;
  supports: number;
  watts: number;
  kwh: number;
  machinePerHour: number;
  labourPerHour: number;
  /** Minutes of hands-on work per plate (setup, removal, cleanup). */
  prepMin: number;
  plates: number;
  failPct: number;
  markupPct: number;
  extra: number;
};

export type QuoteLine = { name: string; qty: number; usedMm3: number; grams: number; metres: number; hours: number; material: number };

export type Quote = {
  lines: QuoteLine[];
  grams: number;
  metres: number;
  hours: number;
  material: number;
  electricity: number;
  machine: number;
  labour: number;
  subtotal: number;
  failure: number;
  markup: number;
  extra: number;
  total: number;
  units: number;
  perUnit: number;
};

/** FDM heat-up and plate overhead per plate, hours. */
const PLATE_OVERHEAD_H = 5 / 60;

export function quote(items: QuoteItem[], s: QuoteSettings): Quote {
  const lines: QuoteLine[] = items.map((it) => {
    const per = s.kind === "resin" ? it.volume * (1 + Math.max(0, s.supports) / 100) : fdmUsedVolume(it.volume, it.area, { infill: s.infill, walls: s.walls, lineWidth: s.lineWidth });
    const used = per * it.qty;
    const g = grams(used, s.density);
    const hours = s.kind === "resin" ? 0 : used / Math.max(0.1, s.flow) / 3600;
    return { name: it.name, qty: it.qty, usedMm3: used, grams: g, metres: s.kind === "resin" ? 0 : filamentMetres(used, s.diameter), hours, material: (g / 1000) * s.pricePerKg };
  });
  const plates = Math.max(1, Math.round(s.plates));
  let hours: number;
  if (s.kind === "resin") {
    // Resin prints a whole plate at once: time follows the tallest part, per plate.
    const tallest = items.reduce((m, it) => Math.max(m, it.height), 0);
    const perPlate = (Math.ceil(tallest / Math.max(0.01, s.layer)) * s.secPerLayer) / 3600;
    hours = perPlate * plates;
    for (const l of lines) l.hours = items.length ? hours / items.length : 0;
  } else {
    hours = lines.reduce((a, l) => a + l.hours, 0) + PLATE_OVERHEAD_H * plates;
  }
  const g = lines.reduce((a, l) => a + l.grams, 0);
  const metres = lines.reduce((a, l) => a + l.metres, 0);
  const material = lines.reduce((a, l) => a + l.material, 0);
  const electricity = hours * (s.watts / 1000) * s.kwh;
  const machine = hours * s.machinePerHour;
  const labour = ((plates * s.prepMin) / 60) * s.labourPerHour;
  const subtotal = material + electricity + machine + labour;
  const failure = subtotal * (Math.max(0, s.failPct) / 100);
  const markup = (subtotal + failure) * (Math.max(0, s.markupPct) / 100);
  const extra = Math.max(0, s.extra);
  const total = subtotal + failure + markup + extra;
  const units = items.reduce((a, it) => a + it.qty, 0);
  return { lines, grams: g, metres, hours, material, electricity, machine, labour, subtotal, failure, markup, extra, total, units, perUnit: units ? total / units : 0 };
}

/** Items to a compact hash string: name~volume~area~height~qty joined by "|". */
export function encodeItems(items: QuoteItem[]) {
  return items.map((i) => [i.name.replace(/[~|]/g, " ").slice(0, 40), Math.round(i.volume), Math.round(i.area), Math.round(i.height * 10) / 10, i.qty].join("~")).join("|");
}

export function decodeItems(s: string): QuoteItem[] {
  if (!s) return [];
  return s
    .split("|")
    .slice(0, 50)
    .map((row) => {
      const [name, v, a, h, q] = row.split("~");
      return { name: name || "part", volume: +v, area: +a, height: +h || 0, qty: Math.max(1, Math.round(+q || 1)) };
    })
    .filter((i) => Number.isFinite(i.volume) && i.volume > 0 && Number.isFinite(i.area));
}
