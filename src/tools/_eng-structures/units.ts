// Unit systems for the structural solvers. Each factor converts a displayed value to SI base units.
export type UnitSys = "si" | "imp";
export type UnitKey = "len" | "force" | "dist" | "moment" | "E" | "I" | "defl" | "spring" | "area" | "stress";

const LBF = 4.4482216152605;
const FT = 0.3048;
const IN = 0.0254;
export const UNITS: Record<UnitSys, Record<UnitKey, { f: number; u: string }>> = {
  si: {
    len: { f: 1, u: "m" },
    force: { f: 1e3, u: "kN" },
    dist: { f: 1e3, u: "kN/m" },
    moment: { f: 1e3, u: "kN·m" },
    E: { f: 1e9, u: "GPa" },
    I: { f: 1e-12, u: "mm⁴" },
    defl: { f: 1e-3, u: "mm" },
    spring: { f: 1e3, u: "kN/m" },
    area: { f: 1e-6, u: "mm²" },
    stress: { f: 1e6, u: "MPa" },
  },
  imp: {
    len: { f: FT, u: "ft" },
    force: { f: 1e3 * LBF, u: "kip" },
    dist: { f: (1e3 * LBF) / FT, u: "kip/ft" },
    moment: { f: 1e3 * LBF * FT, u: "kip·ft" },
    E: { f: (1e3 * LBF) / (IN * IN), u: "ksi" },
    I: { f: IN ** 4, u: "in⁴" },
    defl: { f: IN, u: "in" },
    spring: { f: (1e3 * LBF) / IN, u: "kip/in" },
    area: { f: IN * IN, u: "in²" },
    stress: { f: (1e3 * LBF) / (IN * IN), u: "ksi" },
  },
};

/** Convert a displayed value from one system to the other, rounded to 4 significant digits. */
export function convertUnit(v: number, key: UnitKey, from: UnitSys, to: UnitSys): number {
  if (from === to) return v;
  const si = v * UNITS[from][key].f;
  return +(si / UNITS[to][key].f).toPrecision(4);
}
