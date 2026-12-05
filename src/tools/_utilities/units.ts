// Unit tables for the converters. `f` = how many base units one of this unit is.
// Bases: metre, kilogram, °C (special), m/s, m², litre, byte, second.
export type Unit = { id: string; sym: string; f: number };
export type Group = { id: string; units: Unit[]; from: string; to: string };

const u = (id: string, sym: string, f: number): Unit => ({ id, sym, f });

export const GROUPS: Record<string, Group> = {
  length: {
    id: "length",
    from: "m",
    to: "ft",
    units: [
      u("nm", "nm", 1e-9),
      u("um", "µm", 1e-6),
      u("mm", "mm", 1e-3),
      u("cm", "cm", 1e-2),
      u("dm", "dm", 0.1),
      u("m", "m", 1),
      u("km", "km", 1000),
      u("in", "in", 0.0254),
      u("ft", "ft", 0.3048),
      u("yd", "yd", 0.9144),
      u("mi", "mi", 1609.344),
      u("nmi", "nmi", 1852),
      u("au", "au", 149597870700),
      u("ly", "ly", 9460730472580800),
    ],
  },
  weight: {
    id: "weight",
    from: "kg",
    to: "lb",
    units: [
      u("ug", "µg", 1e-9),
      u("mg", "mg", 1e-6),
      u("g", "g", 1e-3),
      u("kg", "kg", 1),
      u("t", "t", 1000),
      u("gr", "gr", 0.00006479891),
      u("ct", "ct", 0.0002),
      u("oz", "oz", 0.028349523125),
      u("ozt", "oz t", 0.0311034768),
      u("lb", "lb", 0.45359237),
      u("st", "st", 6.35029318),
      u("tonUS", "ton", 907.18474),
      u("tonUK", "ton", 1016.0469088),
    ],
  },
  temperature: {
    id: "temperature",
    from: "C",
    to: "F",
    units: [u("C", "°C", 1), u("F", "°F", 1), u("K", "K", 1), u("R", "°R", 1)],
  },
  speed: {
    id: "speed",
    from: "kmh",
    to: "mph",
    units: [
      u("mps", "m/s", 1),
      u("kmh", "km/h", 1 / 3.6),
      u("mph", "mph", 0.44704),
      u("kn", "kn", 1852 / 3600),
      u("fts", "ft/s", 0.3048),
      u("mach", "Mach", 343),
      u("c", "c", 299792458),
    ],
  },
  area: {
    id: "area",
    from: "m2",
    to: "ft2",
    units: [
      u("mm2", "mm²", 1e-6),
      u("cm2", "cm²", 1e-4),
      u("m2", "m²", 1),
      u("a", "a", 100),
      u("ha", "ha", 1e4),
      u("km2", "km²", 1e6),
      u("in2", "in²", 0.00064516),
      u("ft2", "ft²", 0.09290304),
      u("yd2", "yd²", 0.83612736),
      u("ac", "ac", 4046.8564224),
      u("mi2", "mi²", 2589988.110336),
    ],
  },
  volume: {
    id: "volume",
    from: "l",
    to: "galUS",
    units: [
      u("ml", "ml", 1e-3),
      u("cl", "cl", 1e-2),
      u("dl", "dl", 0.1),
      u("l", "l", 1),
      u("m3", "m³", 1000),
      u("in3", "in³", 0.016387064),
      u("ft3", "ft³", 28.316846592),
      u("tsp", "tsp", 0.00492892159375),
      u("tbsp", "tbsp", 0.0147867647812),
      u("flozUS", "fl oz", 0.0295735295625),
      u("cup", "cup", 0.2365882365),
      u("ptUS", "pt", 0.473176473),
      u("qtUS", "qt", 0.946352946),
      u("galUS", "gal", 3.785411784),
      u("flozUK", "fl oz", 0.0284130625),
      u("ptUK", "pt", 0.56826125),
      u("galUK", "gal", 4.54609),
    ],
  },
  data: {
    id: "data",
    from: "MB",
    to: "MiB",
    units: [
      u("bit", "bit", 0.125),
      u("nibble", "nibble", 0.5),
      u("Kbit", "kbit", 125),
      u("Mbit", "Mbit", 125e3),
      u("Gbit", "Gbit", 125e6),
      u("Tbit", "Tbit", 125e9),
      u("Pbit", "Pbit", 125e12),
      u("Kibit", "Kibit", 1024 / 8),
      u("Mibit", "Mibit", 1024 ** 2 / 8),
      u("Gibit", "Gibit", 1024 ** 3 / 8),
      u("Tibit", "Tibit", 1024 ** 4 / 8),
      u("Pibit", "Pibit", 1024 ** 5 / 8),
      u("B", "B", 1),
      u("KB", "KB", 1e3),
      u("MB", "MB", 1e6),
      u("GB", "GB", 1e9),
      u("TB", "TB", 1e12),
      u("PB", "PB", 1e15),
      u("KiB", "KiB", 1024),
      u("MiB", "MiB", 1024 ** 2),
      u("GiB", "GiB", 1024 ** 3),
      u("TiB", "TiB", 1024 ** 4),
      u("PiB", "PiB", 1024 ** 5),
    ],
  },
  time: {
    id: "time",
    from: "h",
    to: "min",
    units: [
      u("ns", "ns", 1e-9),
      u("us", "µs", 1e-6),
      u("ms", "ms", 1e-3),
      u("s", "s", 1),
      u("min", "min", 60),
      u("h", "h", 3600),
      u("d", "d", 86400),
      u("wk", "wk", 604800),
      u("fortnight", "fn", 1209600),
      u("mo", "mo", 2629800),
      u("yr", "yr", 31557600),
      u("dec", "dec", 315576000),
      u("cent", "cent", 3155760000),
    ],
  },
};

const toC = (v: number, id: string) => (id === "F" ? ((v - 32) * 5) / 9 : id === "K" ? v - 273.15 : id === "R" ? ((v - 491.67) * 5) / 9 : v);
const fromC = (v: number, id: string) => (id === "F" ? (v * 9) / 5 + 32 : id === "K" ? v + 273.15 : id === "R" ? ((v + 273.15) * 9) / 5 : v);

export function convert(group: string, v: number, from: string, to: string): number {
  const g = GROUPS[group];
  if (group === "temperature") return fromC(toC(v, from), to);
  const a = g.units.find((x) => x.id === from)!,
    b = g.units.find((x) => x.id === to)!;
  return (v * a.f) / b.f;
}
