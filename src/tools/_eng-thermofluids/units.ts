// Unit groups for the thermofluids pack. SI value = v * f + o.
export type Unit = { id: string; f: number; o?: number };
export type UnitGroup = { si: string; imp: string; units: Unit[] };

const g0 = 9.80665;
const lbm = 0.45359237;
const ft = 0.3048;
const inch = 0.0254;
const lbf = lbm * g0;
const btu = 1055.05585262;

export const UNITS = {
  T: { si: "°C", imp: "°F", units: [{ id: "°C", f: 1, o: 273.15 }, { id: "K", f: 1 }, { id: "°F", f: 5 / 9, o: 459.67 * (5 / 9) }, { id: "°R", f: 5 / 9 }] },
  dT: { si: "K", imp: "°F", units: [{ id: "K", f: 1 }, { id: "°C", f: 1 }, { id: "°F", f: 5 / 9 }, { id: "°R", f: 5 / 9 }] },
  P: {
    si: "kPa",
    imp: "psi",
    units: [
      { id: "Pa", f: 1 },
      { id: "hPa", f: 100 },
      { id: "kPa", f: 1e3 },
      { id: "MPa", f: 1e6 },
      { id: "bar", f: 1e5 },
      { id: "atm", f: 101325 },
      { id: "psi", f: lbf / inch ** 2 },
      { id: "psf", f: lbf / ft ** 2 },
      { id: "inHg", f: 3386.389 },
      { id: "mmHg", f: 133.322387 },
      { id: "mH2O", f: 9806.65 },
      { id: "ftH2O", f: 2989.067 },
    ],
  },
  L: { si: "m", imp: "ft", units: [{ id: "m", f: 1 }, { id: "mm", f: 1e-3 }, { id: "cm", f: 1e-2 }, { id: "km", f: 1e3 }, { id: "in", f: inch }, { id: "ft", f: ft }, { id: "mi", f: 1609.344 }] },
  Lsmall: { si: "mm", imp: "in", units: [{ id: "mm", f: 1e-3 }, { id: "μm", f: 1e-6 }, { id: "cm", f: 1e-2 }, { id: "m", f: 1 }, { id: "in", f: inch }, { id: "ft", f: ft }] },
  alt: { si: "m", imp: "ft", units: [{ id: "m", f: 1 }, { id: "km", f: 1e3 }, { id: "ft", f: ft }, { id: "kft", f: 1000 * ft }, { id: "mi", f: 1609.344 }, { id: "nmi", f: 1852 }] },
  A: { si: "m²", imp: "ft²", units: [{ id: "m²", f: 1 }, { id: "cm²", f: 1e-4 }, { id: "mm²", f: 1e-6 }, { id: "ft²", f: ft * ft }, { id: "in²", f: inch * inch }] },
  V: { si: "m/s", imp: "ft/s", units: [{ id: "m/s", f: 1 }, { id: "km/h", f: 1 / 3.6 }, { id: "ft/s", f: ft }, { id: "mph", f: 0.44704 }, { id: "kn", f: 1852 / 3600 }] },
  Vfast: { si: "km/s", imp: "ft/s", units: [{ id: "m/s", f: 1 }, { id: "km/s", f: 1e3 }, { id: "ft/s", f: ft }, { id: "mph", f: 0.44704 }] },
  Q: {
    si: "m³/s",
    imp: "gpm",
    units: [
      { id: "m³/s", f: 1 },
      { id: "m³/h", f: 1 / 3600 },
      { id: "L/s", f: 1e-3 },
      { id: "L/min", f: 1e-3 / 60 },
      { id: "gpm", f: 3.785411784e-3 / 60 },
      { id: "ft³/s", f: ft ** 3 },
      { id: "cfm", f: ft ** 3 / 60 },
    ],
  },
  rho: { si: "kg/m³", imp: "lb/ft³", units: [{ id: "kg/m³", f: 1 }, { id: "g/cm³", f: 1000 }, { id: "lb/ft³", f: lbm / ft ** 3 }, { id: "slug/ft³", f: 14.593903 / ft ** 3 }] },
  mu: { si: "Pa·s", imp: "lbf·s/ft²", units: [{ id: "Pa·s", f: 1 }, { id: "mPa·s", f: 1e-3 }, { id: "cP", f: 1e-3 }, { id: "P", f: 0.1 }, { id: "lb/(ft·s)", f: lbm / ft }, { id: "lbf·s/ft²", f: lbf / ft ** 2 }] },
  nu: { si: "m²/s", imp: "ft²/s", units: [{ id: "m²/s", f: 1 }, { id: "mm²/s", f: 1e-6 }, { id: "cSt", f: 1e-6 }, { id: "St", f: 1e-4 }, { id: "ft²/s", f: ft * ft }] },
  pow: { si: "kW", imp: "hp", units: [{ id: "W", f: 1 }, { id: "kW", f: 1e3 }, { id: "MW", f: 1e6 }, { id: "hp", f: 745.69987 }, { id: "BTU/h", f: btu / 3600 }, { id: "ton (refr.)", f: 3516.8528 }] },
  heat: { si: "kW", imp: "BTU/h", units: [{ id: "W", f: 1 }, { id: "kW", f: 1e3 }, { id: "MW", f: 1e6 }, { id: "BTU/h", f: btu / 3600 }, { id: "ton (refr.)", f: 3516.8528 }, { id: "hp", f: 745.69987 }] },
  mdot: { si: "kg/s", imp: "lb/s", units: [{ id: "kg/s", f: 1 }, { id: "kg/h", f: 1 / 3600 }, { id: "t/h", f: 1000 / 3600 }, { id: "lb/s", f: lbm }, { id: "lb/h", f: lbm / 3600 }] },
  mass: { si: "kg", imp: "lb", units: [{ id: "kg", f: 1 }, { id: "t", f: 1000 }, { id: "lb", f: lbm }, { id: "g", f: 1e-3 }] },
  // Specific energy (kJ/kg is the SI base here)
  e: { si: "kJ/kg", imp: "BTU/lb", units: [{ id: "kJ/kg", f: 1 }, { id: "J/kg", f: 1e-3 }, { id: "BTU/lb", f: 2.326 }] },
  s: { si: "kJ/(kg·K)", imp: "BTU/(lb·°R)", units: [{ id: "kJ/(kg·K)", f: 1 }, { id: "J/(kg·K)", f: 1e-3 }, { id: "BTU/(lb·°R)", f: 4.1868 }] },
  v: { si: "m³/kg", imp: "ft³/lb", units: [{ id: "m³/kg", f: 1 }, { id: "L/kg", f: 1e-3 }, { id: "ft³/lb", f: ft ** 3 / lbm }] },
  k: { si: "W/(m·K)", imp: "BTU/(h·ft·°F)", units: [{ id: "W/(m·K)", f: 1 }, { id: "BTU/(h·ft·°F)", f: 1.730735 }] },
  hconv: { si: "W/(m²·K)", imp: "BTU/(h·ft²·°F)", units: [{ id: "W/(m²·K)", f: 1 }, { id: "BTU/(h·ft²·°F)", f: 5.678263 }] },
  UA: { si: "W/K", imp: "BTU/(h·°F)", units: [{ id: "W/K", f: 1 }, { id: "kW/K", f: 1000 }, { id: "BTU/(h·°F)", f: 0.5275281 }] },
  C: { si: "W/K", imp: "BTU/(h·°F)", units: [{ id: "W/K", f: 1 }, { id: "kW/K", f: 1000 }, { id: "BTU/(h·°F)", f: 0.5275281 }] },
  cp: { si: "kJ/(kg·K)", imp: "BTU/(lb·°F)", units: [{ id: "kJ/(kg·K)", f: 1 }, { id: "J/(kg·K)", f: 1e-3 }, { id: "BTU/(lb·°F)", f: 4.1868 }] },
  Rth: { si: "K/W", imp: "h·°F/BTU", units: [{ id: "K/W", f: 1 }, { id: "h·°F/BTU", f: 1 / 0.5275281 }] },
  flux: { si: "W/m²", imp: "BTU/(h·ft²)", units: [{ id: "W/m²", f: 1 }, { id: "kW/m²", f: 1e3 }, { id: "BTU/(h·ft²)", f: 3.154591 }] },
  W: { si: "g/kg", imp: "gr/lb", units: [{ id: "g/kg", f: 1e-3 }, { id: "kg/kg", f: 1 }, { id: "gr/lb", f: 1 / 7000 }] },
  // Moist-air enthalpy: imperial uses the ASHRAE 0 °F datum (0 BTU/lb = dry air at 0 °F = -17.884 kJ/kg).
  hAir: { si: "kJ/kg", imp: "BTU/lb", units: [{ id: "kJ/kg", f: 1 }, { id: "BTU/lb", f: 2.326, o: -17.884 }] },
  pct: { si: "%", imp: "%", units: [{ id: "%", f: 0.01 }] },
  angle: { si: "°", imp: "°", units: [{ id: "°", f: Math.PI / 180 }, { id: "rad", f: 1 }] },
  time: { si: "s", imp: "s", units: [{ id: "s", f: 1 }, { id: "min", f: 60 }, { id: "h", f: 3600 }, { id: "day", f: 86400 }] },
  force: { si: "kN", imp: "lbf", units: [{ id: "N", f: 1 }, { id: "kN", f: 1e3 }, { id: "lbf", f: lbf }, { id: "kip", f: 1000 * lbf }] },
  isp: { si: "s", imp: "s", units: [{ id: "s", f: 1 }] },
  slope: { si: "m/m", imp: "ft/ft", units: [{ id: "m/m", f: 1 }, { id: "ft/ft", f: 1 }, { id: "%", f: 0.01 }, { id: "‰", f: 0.001 }] },
} satisfies Record<string, UnitGroup>;

export type GroupKey = keyof typeof UNITS;
export type Sys = "si" | "imp";

export function unitOf(g: GroupKey, id: string): Unit {
  const list = UNITS[g].units as Unit[];
  return list.find((u) => u.id === id) ?? list[0];
}
export const toSI = (g: GroupKey, v: number, id: string) => {
  const u = unitOf(g, id);
  return v * u.f + (u.o ?? 0);
};
export const fromSI = (g: GroupKey, si: number, id: string) => {
  const u = unitOf(g, id);
  return (si - (u.o ?? 0)) / u.f;
};
export const defaultUnit = (g: GroupKey, sys: Sys) => (sys === "si" ? UNITS[g].si : UNITS[g].imp);
