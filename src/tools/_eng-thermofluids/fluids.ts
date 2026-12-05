// Fluid property presets and pipe friction correlations for the thermofluids pack.
import { region1, tsat } from "./if97";

/** Water at 1 atm: density from IAPWS-IF97 region 1, viscosity from the Vogel correlation (typical, about 1%). */
export function water(T: number): { rho: number; mu: number } {
  const Tb = tsat(0.101325);
  const Tl = Math.min(Math.max(T, 273.16), Tb - 0.01);
  return { rho: region1(Tl, 0.101325).rho, mu: 2.414e-5 * 10 ** (247.8 / (Tl - 140)) };
}

/** Dry air: ideal gas density, Sutherland viscosity. */
export function air(T: number, p = 101325): { rho: number; mu: number } {
  return { rho: p / (287.05 * T), mu: (1.716e-5 * (T / 273.15) ** 1.5 * (273.15 + 110.4)) / (T + 110.4) };
}

export type FluidId = "water" | "air" | "seawater" | "glycol50" | "oil" | "glycerin" | "gasoline" | "kerosene" | "diesel" | "ethanol" | "mercury" | "custom";
/** Typical values near 20 °C for fluids without a temperature model (rho kg/m3, mu Pa s). */
export const FIXED: Record<Exclude<FluidId, "water" | "air" | "custom">, { rho: number; mu: number }> = {
  seawater: { rho: 1025, mu: 1.08e-3 },
  glycol50: { rho: 1070, mu: 3.9e-3 },
  oil: { rho: 888, mu: 0.8 },
  glycerin: { rho: 1260, mu: 1.41 },
  gasoline: { rho: 740, mu: 4.6e-4 },
  kerosene: { rho: 810, mu: 1.9e-3 },
  diesel: { rho: 840, mu: 3.0e-3 },
  ethanol: { rho: 789, mu: 1.2e-3 },
  mercury: { rho: 13546, mu: 1.55e-3 },
};
export const FLUID_IDS: FluidId[] = ["water", "air", "seawater", "glycol50", "oil", "glycerin", "gasoline", "kerosene", "diesel", "ethanol", "mercury", "custom"];

export function fluidProps(id: FluidId, T: number, p = 101325): { rho: number; mu: number } | null {
  if (id === "water") return water(T);
  if (id === "air") return air(T, p);
  if (id === "custom") return null;
  return FIXED[id];
}

/** Absolute roughness presets, metres (typical new-pipe values). */
export const ROUGH: { id: string; eps: number }[] = [
  { id: "plastic", eps: 1.5e-6 },
  { id: "copper", eps: 1.5e-6 },
  { id: "steel", eps: 4.5e-5 },
  { id: "stainless", eps: 1.5e-5 },
  { id: "galvanized", eps: 1.5e-4 },
  { id: "castIron", eps: 2.6e-4 },
  { id: "ductile", eps: 1.2e-4 },
  { id: "concrete", eps: 1e-3 },
  { id: "riveted", eps: 3e-3 },
  { id: "custom", eps: NaN },
];

/** Colebrook-White, solved by fixed-point iteration on 1/sqrt(f). */
export function colebrook(Re: number, rr: number): number {
  let x = -2 * Math.log10(rr / 3.7 + 5.74 / Re ** 0.9); // Swamee-Jain start
  for (let i = 0; i < 50; i++) {
    const nx = -2 * Math.log10(rr / 3.7 + (2.51 * x) / Re);
    if (Math.abs(nx - x) < 1e-12) {
      x = nx;
      break;
    }
    x = nx;
  }
  return 1 / (x * x);
}
export const haaland = (Re: number, rr: number) => 1 / (-1.8 * Math.log10((rr / 3.7) ** 1.11 + 6.9 / Re)) ** 2;
export const swameeJain = (Re: number, rr: number) => 0.25 / Math.log10(rr / 3.7 + 5.74 / Re ** 0.9) ** 2;
/** Churchill (1977): one formula for laminar, transition and turbulent flow. */
export function churchill(Re: number, rr: number) {
  const A = (2.457 * Math.log(1 / ((7 / Re) ** 0.9 + 0.27 * rr))) ** 16;
  const B = (37530 / Re) ** 16;
  return 8 * ((8 / Re) ** 12 + 1 / (A + B) ** 1.5) ** (1 / 12);
}
/** Darcy friction factor: laminar 64/Re below 2300, Colebrook above. */
export const darcyF = (Re: number, rr: number) => (Re < 2300 ? 64 / Re : colebrook(Re, rr));

export function regime(Re: number): "laminar" | "transitional" | "turbulent" {
  return Re < 2300 ? "laminar" : Re < 4000 ? "transitional" : "turbulent";
}

export const G0 = 9.80665;
