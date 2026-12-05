// Calculation methods (published angles of each authority) and the default method per country.
import type { Method } from "./astro";

export const METHODS = {
  mwl: { fajr: 18, isha: 17 },
  isna: { fajr: 15, isha: 15 },
  egypt: { fajr: 19.5, isha: 17.5 },
  makkah: { fajr: 18.5, isha: { min: 90, ramadan: 120 } },
  karachi: { fajr: 18, isha: 18 },
  tehran: { fajr: 17.7, isha: 14, maghrib: 4.5, midnight: "jafari" },
  jafari: { fajr: 16, isha: 14, maghrib: 4, midnight: "jafari" },
  gulf: { fajr: 19.5, isha: { min: 90 } },
  kuwait: { fajr: 18, isha: 17.5 },
  qatar: { fajr: 18, isha: { min: 90 } },
  dubai: { fajr: 18.2, isha: 18.2 },
  singapore: { fajr: 20, isha: 18 },
  jakim: { fajr: 20, isha: 18 },
  kemenag: { fajr: 20, isha: 18, tune: { fajr: 2, dhuhr: 2, asr: 2, maghrib: 2, isha: 2 } },
  diyanet: { fajr: 18, isha: 17, tune: { sunrise: -7, dhuhr: 5, asr: 4, maghrib: 7 } },
  france: { fajr: 12, isha: 12 },
  russia: { fajr: 16, isha: 15 },
  morocco: { fajr: 19, isha: 17 },
  algeria: { fajr: 18, isha: 17 },
  tunisia: { fajr: 18, isha: 18 },
  jordan: { fajr: 18, isha: 18 },
} satisfies Record<string, Method>;

export type MethodId = keyof typeof METHODS | "custom";
export const METHOD_IDS = [...(Object.keys(METHODS) as (keyof typeof METHODS)[]), "custom"] as MethodId[];

export function methodOf(id: MethodId, fajr: number, isha: number): Method {
  return id === "custom" ? { fajr, isha } : (METHODS[id] as Method);
}

/** Angles shown in the method picker ("18° / 17°", "18.5° / 90 min"). */
export function methodAngles(id: MethodId) {
  if (id === "custom") return "";
  const m = METHODS[id] as Method;
  return `${m.fajr}° / ${typeof m.isha === "number" ? `${m.isha}°` : `${m.isha.min} min`}`;
}

const BY_COUNTRY: Record<string, MethodId> = {
  PK: "karachi", IN: "karachi", BD: "karachi", AF: "karachi", NP: "karachi", LK: "karachi",
  SA: "makkah", YE: "makkah",
  AE: "dubai", KW: "kuwait", QA: "qatar", BH: "gulf", OM: "gulf",
  EG: "egypt", SD: "egypt", LY: "egypt", SY: "egypt", LB: "egypt", IQ: "egypt", PS: "egypt", SO: "egypt", DJ: "egypt",
  JO: "jordan", TN: "tunisia", DZ: "algeria", MA: "morocco",
  ID: "kemenag", MY: "jakim", BN: "jakim", SG: "singapore",
  TR: "diyanet", AZ: "diyanet", CY: "diyanet",
  IR: "tehran",
  US: "isna", CA: "isna", MX: "isna",
  FR: "france",
  RU: "russia", KZ: "russia", UZ: "mwl",
};
/** Hanafi Asr is the norm in South Asia, Central Asia and Turkey's neighbours. */
const HANAFI = new Set(["PK", "IN", "BD", "AF", "UZ", "TJ", "KG", "TM", "KZ"]);

export const defaultMethod = (cc: string): MethodId => BY_COUNTRY[cc] ?? "mwl";
export const defaultAsr = (cc: string): "standard" | "hanafi" => (HANAFI.has(cc) ? "hanafi" : "standard");
