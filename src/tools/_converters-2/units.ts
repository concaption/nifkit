// Unit tables for the converters-2 pack. Factors are exact definitions (NIST SP 811 / SI) where one exists.
// A unit converts to and from the family's base unit. Linear units only need `f` (base units per unit).
export type Unit = { id: string; sym: string; f?: number; to?: (x: number) => number; from?: (b: number) => number };

export const toBase = (u: Unit, x: number) => (u.to ? u.to(x) : x * (u.f as number));
export const fromBase = (u: Unit, b: number) => (u.from ? u.from(b) : b / (u.f as number));

const u = (id: string, sym: string, f: number): Unit => ({ id, sym, f });
/** Reciprocal unit: value = k / base (period from frequency, L/100 km from km/L). */
const inv = (id: string, sym: string, k: number): Unit => ({ id, sym, to: (x) => k / x, from: (b) => k / b });

// Exact building blocks.
const G = 9.80665; // standard gravity, m/s²
const LB = 0.45359237; // kg
const LBF = LB * G; // 4.4482216152605 N
const IN = 0.0254;
const FT = 0.3048;
const MI = 1609.344;
const GAL_US = 3.785411784; // L
const GAL_UK = 4.54609; // L
const BTU = 1055.05585262; // J, International Table
const CAL = 4.184; // J, thermochemical
const CAL_IT = 4.1868;

// Base: pascal.
export const PRESSURE: Unit[] = [
  u("Pa", "Pa", 1),
  u("hPa", "hPa", 100),
  u("kPa", "kPa", 1e3),
  u("MPa", "MPa", 1e6),
  u("bar", "bar", 1e5),
  u("mbar", "mbar", 100),
  u("psi", "psi", LBF / (IN * IN)),
  u("ksi", "ksi", (1000 * LBF) / (IN * IN)),
  u("psf", "psf", LBF / (FT * FT)),
  u("atm", "atm", 101325),
  u("at", "at", G * 1e4),
  u("torr", "Torr", 101325 / 760),
  u("mmHg", "mmHg", 13595.1 * G * 1e-3),
  u("inHg", "inHg", 13595.1 * G * IN),
  u("inH2O", "inH₂O", 1000 * G * IN),
  u("mmH2O", "mmH₂O", 1000 * G * 1e-3),
];

// Base: joule.
export const ENERGY: Unit[] = [
  u("J", "J", 1),
  u("kJ", "kJ", 1e3),
  u("MJ", "MJ", 1e6),
  u("GJ", "GJ", 1e9),
  u("cal", "cal", CAL),
  u("kcal", "kcal", CAL * 1e3),
  u("calIT", "cal (IT)", CAL_IT),
  u("kcalIT", "kcal (IT)", CAL_IT * 1e3),
  u("Wh", "Wh", 3600),
  u("kWh", "kWh", 3.6e6),
  u("MWh", "MWh", 3.6e9),
  u("BTU", "BTU", BTU),
  u("therm", "thm", 1.054804e8),
  u("eV", "eV", 1.602176634e-19),
  u("keV", "keV", 1.602176634e-16),
  u("ftlbf", "ft·lbf", FT * LBF),
  u("erg", "erg", 1e-7),
];

// Base: watt.
export const POWER: Unit[] = [
  u("mW", "mW", 1e-3),
  u("W", "W", 1),
  u("kW", "kW", 1e3),
  u("MW", "MW", 1e6),
  u("GW", "GW", 1e9),
  u("hp", "hp", 550 * FT * LBF),
  u("PS", "PS", 75 * G),
  u("hpE", "hp (E)", 746),
  u("hpBoiler", "hp (S)", 9809.5),
  u("BTUh", "BTU/h", BTU / 3600),
  u("ftlbfs", "ft·lbf/s", FT * LBF),
  u("kcalh", "kcal/h", (CAL_IT * 1000) / 3600),
  u("TR", "TR", (12000 * BTU) / 3600),
  u("ergs", "erg/s", 1e-7),
];

// Base: newton.
export const FORCE: Unit[] = [
  u("mN", "mN", 1e-3),
  u("N", "N", 1),
  u("kN", "kN", 1e3),
  u("MN", "MN", 1e6),
  u("lbf", "lbf", LBF),
  u("ozf", "ozf", LBF / 16),
  u("kip", "kip", 1000 * LBF),
  u("kgf", "kgf", G),
  u("gf", "gf", G / 1000),
  u("tf", "tf", 1000 * G),
  u("tonf", "tonf (US)", 2000 * LBF),
  u("pdl", "pdl", LB * FT),
  u("dyn", "dyn", 1e-5),
];

// Base: newton metre.
export const TORQUE: Unit[] = [
  u("Nm", "N·m", 1),
  u("Ncm", "N·cm", 0.01),
  u("Nmm", "N·mm", 0.001),
  u("kNm", "kN·m", 1000),
  u("lbfft", "lbf·ft", LBF * FT),
  u("lbfin", "lbf·in", LBF * IN),
  u("ozfin", "ozf·in", (LBF / 16) * IN),
  u("kgfm", "kgf·m", G),
  u("kgfcm", "kgf·cm", G / 100),
  u("dyncm", "dyn·cm", 1e-7),
];

// Base: hertz. Period units are reciprocal.
export const FREQUENCY: Unit[] = [
  u("mHz", "mHz", 1e-3),
  u("Hz", "Hz", 1),
  u("kHz", "kHz", 1e3),
  u("MHz", "MHz", 1e6),
  u("GHz", "GHz", 1e9),
  u("THz", "THz", 1e12),
  u("rpm", "rpm", 1 / 60),
  u("rph", "rph", 1 / 3600),
  u("bpm", "bpm", 1 / 60),
  u("rads", "rad/s", 1 / (2 * Math.PI)),
  u("degs", "°/s", 1 / 360),
  inv("s", "s", 1),
  inv("ms", "ms", 1e3),
  inv("us", "µs", 1e6),
  inv("ns", "ns", 1e9),
];

// Base: degree.
export const ANGLE: Unit[] = [
  u("deg", "°", 1),
  u("rad", "rad", 180 / Math.PI),
  u("mrad", "mrad", 180 / Math.PI / 1000),
  u("grad", "gon", 0.9),
  u("arcmin", "′", 1 / 60),
  u("arcsec", "″", 1 / 3600),
  u("turn", "tr", 360),
  u("quadrant", "quadrant", 90),
  u("mil", "mil", 360 / 6400),
  u("hourAngle", "h", 15),
];

// Base: km/L. L/100 km and gal/100 mi are reciprocal.
export const FUEL: Unit[] = [
  u("mpgUS", "mpg (US)", MI / 1000 / GAL_US),
  u("mpgUK", "mpg (UK)", MI / 1000 / GAL_UK),
  inv("l100km", "L/100 km", 100),
  u("kmL", "km/L", 1),
  u("miL", "mi/L", MI / 1000),
  inv("gal100miUS", "gal (US)/100 mi", (100 * MI) / 1000 / GAL_US),
  inv("gal100miUK", "gal (UK)/100 mi", (100 * MI) / 1000 / GAL_UK),
  u("kmgalUS", "km/gal (US)", 1 / GAL_US),
  u("kmgalUK", "km/gal (UK)", 1 / GAL_UK),
];
