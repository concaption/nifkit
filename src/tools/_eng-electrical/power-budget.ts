// Power budget maths: battery capacity, loads, runtime, charge time and series/parallel packs. No React, no imports, so
// other power tools can reuse it and plain node can test it. Ratios (depth of discharge, efficiency, duty) are 0 to 1,
// times are hours, energy is watt hours.

export type CapacityUnit = "mAh" | "Ah" | "Wh";
export type Capacity = { mah: number; ah: number; wh: number };
export type Chemistry = "liion" | "lifepo4" | "lead";
export type Load = { watts: number; qty: number; duty: number };

/** Share of the rated capacity that is usually drained, per battery type. */
export const DEFAULT_DOD: Record<Chemistry, number> = { liion: 0.8, lifepo4: 0.9, lead: 0.5 };

/**
 * Read a typed number. "20,000", "20 000" and "1,00,000" are grouped digits, "3,7" is a decimal. One separator with
 * exactly three digits after it is grouping unless it is the page language's own `decimal` sign. NaN when unreadable.
 */
export function readNumber(raw: string, decimal: "." | "," = "."): number {
  let s = "";
  for (const ch of raw.trim()) {
    const n = ch.codePointAt(0)!;
    // Arabic-Indic, Persian and Devanagari digits, then the Arabic decimal and thousands signs
    if (n >= 0x660 && n <= 0x669) s += n - 0x660;
    else if (n >= 0x6f0 && n <= 0x6f9) s += n - 0x6f0;
    else if (n >= 0x966 && n <= 0x96f) s += n - 0x966;
    else if (n === 0x66b) s += decimal;
    else if (n === 0x66c) s += decimal === "." ? "," : ".";
    else if (!/[\s'_]/.test(ch) && n !== 0x2019) s += ch;
  }
  const grouped = (x: string, sep: string) => {
    const parts = x.split(sep);
    const ok = /^[-+]?\d{1,3}$/.test(parts[0]) && parts.slice(1, -1).every((p) => /^\d{2,3}$/.test(p)) && /^\d{3}$/.test(parts[parts.length - 1]);
    return ok ? parts.join("") : "x";
  };
  const comma = s.lastIndexOf(",");
  const dot = s.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) {
    const at = Math.max(comma, dot);
    s = `${grouped(s.slice(0, at), comma > dot ? "." : ",")}.${s.slice(at + 1)}`;
  } else if (comma >= 0 || dot >= 0) {
    const sep = comma >= 0 ? "," : ".";
    const many = s.split(sep).length > 2;
    const looksGrouped = sep !== decimal && /^[-+]?[1-9]\d{0,2}[.,]\d{3}$/.test(s);
    s = many || looksGrouped ? grouped(s, sep) : s.replace(",", ".");
  }
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
}

/** The same capacity in all three units at a nominal voltage. */
export function capacity(amount: number, unit: CapacityUnit, volts: number): Capacity {
  const ah = unit === "mAh" ? amount / 1000 : unit === "Ah" ? amount : amount / volts;
  return { mah: unit === "mAh" ? amount : ah * 1000, ah, wh: unit === "Wh" ? amount : ah * volts };
}

/**
 * A number as text for an input: 10 significant digits, no grouping, no exponent, with the given decimal sign. The tiny
 * error left by an earlier rounding is dropped, so converting there and back gives the number that was typed.
 */
export function writeNumber(n: number, decimal: "." | "," = "."): string {
  const short = Number(n.toPrecision(8));
  const x = Math.abs(short - n) <= Math.abs(n) * 2e-9 ? short : n;
  return new Intl.NumberFormat("en", { maximumSignificantDigits: 10, useGrouping: false }).format(x).replace(".", decimal);
}

/**
 * The text of a capacity box after its unit changes, for the same battery. Text that is not a number stays as it is;
 * the box is emptied when the new amount cannot be known (to or from Wh without a voltage).
 */
export function changeCapacityUnit(text: string, from: CapacityUnit, to: CapacityUnit, volts: number, decimal: "." | "," = "."): string {
  const amount = readNumber(text, decimal);
  if (from === to || Number.isNaN(amount)) return text;
  if ((from === "Wh" || to === "Wh") && !(volts > 0)) return "";
  const r = capacity(amount, from, volts);
  return writeNumber(to === "mAh" ? r.mah : to === "Ah" ? r.ah : r.wh, decimal);
}

/** Real power in watts from watts or volt-amps with a power factor. */
export const realWatts = (amount: number, unit: "W" | "VA", powerFactor = 1) => (unit === "VA" ? amount * powerFactor : amount);

/** Average draw, draw with everything on, and energy over 24 hours. */
export function loadTotals(loads: readonly Load[]): { average: number; peak: number; whPerDay: number } {
  let average = 0;
  let peak = 0;
  for (const l of loads) {
    peak += l.watts * l.qty;
    average += l.watts * l.qty * l.duty;
  }
  return { average, peak, whPerDay: average * 24 };
}

/** Energy that reaches the load. */
export const usableWh = (wh: number, dod: number, efficiency: number) => wh * dod * efficiency;

/** Hours of runtime; NaN without a load. */
export const runtimeHours = (usable: number, watts: number) => (watts > 0 ? usable / watts : NaN);

/**
 * Runtime of a lead-acid battery after high-rate losses (Peukert's law). `drainWatts` is the power taken from the
 * battery. The rated capacity holds at `ratedHours` or slower, so the result is never longer than `hours`.
 */
export function leadAcidHours(hours: number, wh: number, drainWatts: number, exponent = 1.2, ratedHours = 20): number {
  const rate = (drainWatts / wh) * ratedHours;
  return rate > 1 ? hours * rate ** (1 - exponent) : hours;
}

/** Time to go from one charge level to another at a steady charging power. `cRate` is power over capacity. */
export function chargePlan(wh: number, chargerWatts: number, from: number, to: number, efficiency: number): { hours: number; whAdded: number; cRate: number } {
  const whAdded = wh * (to - from);
  return { hours: whAdded / (chargerWatts * efficiency), whAdded, cRate: chargerWatts / wh };
}

/** A pack of `series` groups, each with `parallel` cells. */
export function buildPack(cell: { volts: number; ah: number; amps: number }, series: number, parallel: number) {
  const volts = cell.volts * series;
  const ah = cell.ah * parallel;
  const amps = cell.amps * parallel;
  return { volts, ah, wh: volts * ah, cells: series * parallel, amps, watts: volts * amps };
}

export type FlightTier = "ok" | "approval" | "no";
/** Airline passenger limits for lithium batteries: up to 100 Wh, over 100 to 160 Wh, over 160 Wh. */
export function flightTier(wh: number): FlightTier {
  const x = Math.round(wh * 1e6) / 1e6;
  return x <= 100 ? "ok" : x <= 160 ? "approval" : "no";
}

/** Hours split for display: days and hours from 48 hours up, else hours and minutes. */
export function splitHours(hours: number): { d: number; h: number; m: number } {
  if (hours >= 48) {
    const h = Math.round(hours);
    return { d: Math.floor(h / 24), h: h % 24, m: 0 };
  }
  const m = Math.round(hours * 60);
  return { d: 0, h: Math.floor(m / 60), m: m % 60 };
}
