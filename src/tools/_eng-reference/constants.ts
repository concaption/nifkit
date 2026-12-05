// CODATA 2018 recommended values of the fundamental physical constants (NIST, physics.nist.gov/constants),
// public domain. Each row: symbol, name key, mantissa, power of ten, standard uncertainty in the last
// digits of the mantissa (null = exact), unit, category, and whether an exact value is shown truncated.
export type ConstCat = "universal" | "em" | "atomic" | "chem" | "adopted";
export type Constant = { id: string; sym: string; mantissa: string; exp: number; unc: string | null; unit: string; cat: ConstCat; truncated?: boolean };

const C = (id: string, sym: string, mantissa: string, exp: number, unc: string | null, unit: string, cat: ConstCat, truncated = false): Constant => ({ id, sym, mantissa, exp, unc, unit, cat, truncated });

export const CONSTANTS: Constant[] = [
  C("c", "c", "299792458", 0, null, "m s⁻¹", "universal"),
  C("h", "h", "6.62607015", -34, null, "J Hz⁻¹", "universal"),
  C("hbar", "ħ", "1.054571817", -34, null, "J s", "universal", true),
  C("G", "G", "6.67430", -11, "15", "m³ kg⁻¹ s⁻²", "universal"),
  C("mu0", "μ₀", "1.25663706212", -6, "19", "N A⁻²", "universal"),
  C("eps0", "ε₀", "8.8541878128", -12, "13", "F m⁻¹", "universal"),
  C("Z0", "Z₀", "376.730313668", 0, "57", "Ω", "universal"),
  C("lP", "lP", "1.616255", -35, "18", "m", "universal"),
  C("mP", "mP", "2.176434", -8, "24", "kg", "universal"),
  C("e", "e", "1.602176634", -19, null, "C", "em"),
  C("Phi0", "Φ₀", "2.067833848", -15, null, "Wb", "em", true),
  C("G0", "G₀", "7.748091729", -5, null, "S", "em", true),
  C("KJ", "K_J", "483597.8484", 9, null, "Hz V⁻¹", "em", true),
  C("RK", "R_K", "25812.80745", 0, null, "Ω", "em", true),
  C("muB", "μ_B", "9.2740100783", -24, "28", "J T⁻¹", "em"),
  C("muN", "μ_N", "5.0507837461", -27, "15", "J T⁻¹", "em"),
  C("alpha", "α", "7.2973525693", -3, "11", "", "atomic"),
  C("alphaInv", "α⁻¹", "137.035999084", 0, "21", "", "atomic"),
  C("Rinf", "R∞", "10973731.568160", 0, "21", "m⁻¹", "atomic"),
  C("a0", "a₀", "5.29177210903", -11, "80", "m", "atomic"),
  C("me", "mₑ", "9.1093837015", -31, "28", "kg", "atomic"),
  C("meMeV", "mₑc²", "0.51099895000", 0, "15", "MeV", "atomic"),
  C("mp", "mₚ", "1.67262192369", -27, "51", "kg", "atomic"),
  C("mpMeV", "mₚc²", "938.27208816", 0, "29", "MeV", "atomic"),
  C("mn", "mₙ", "1.67492749804", -27, "95", "kg", "atomic"),
  C("mmu", "m_μ", "1.883531627", -28, "42", "kg", "atomic"),
  C("mpme", "mₚ/mₑ", "1836.15267343", 0, "11", "", "atomic"),
  C("re", "rₑ", "2.8179403262", -15, "13", "m", "atomic"),
  C("lambdaC", "λ_C", "2.42631023867", -12, "73", "m", "atomic"),
  C("sigmaT", "σₑ", "6.6524587321", -29, "60", "m²", "atomic"),
  C("Eh", "E_h", "4.3597447222071", -18, "85", "J", "atomic"),
  C("ge", "gₑ", "-2.00231930436256", 0, "35", "", "atomic"),
  C("NA", "N_A", "6.02214076", 23, null, "mol⁻¹", "chem"),
  C("k", "k", "1.380649", -23, null, "J K⁻¹", "chem"),
  C("keV", "k", "8.617333262", -5, null, "eV K⁻¹", "chem", true),
  C("R", "R", "8.314462618", 0, null, "J mol⁻¹ K⁻¹", "chem", true),
  C("F", "F", "96485.33212", 0, null, "C mol⁻¹", "chem", true),
  C("mu", "m_u", "1.66053906660", -27, "50", "kg", "chem"),
  C("Mu", "M_u", "0.99999999965", -3, "30", "kg mol⁻¹", "chem"),
  C("sigma", "σ", "5.670374419", -8, null, "W m⁻² K⁻⁴", "chem", true),
  C("b", "b", "2.897771955", -3, null, "m K", "chem", true),
  C("c1", "c₁", "3.741771852", -16, null, "W m²", "chem", true),
  C("c2", "c₂", "1.438776877", -2, null, "m K", "chem", true),
  C("Vm", "V_m", "22.41396954", -3, null, "m³ mol⁻¹", "chem", true),
  C("eV", "eV", "1.602176634", -19, null, "J", "adopted"),
  C("u", "u", "1.66053906660", -27, "50", "kg", "adopted"),
  C("gn", "g_n", "9.80665", 0, null, "m s⁻²", "adopted"),
  C("atm", "atm", "101325", 0, null, "Pa", "adopted"),
  C("pstd", "p°", "100000", 0, null, "Pa", "adopted"),
  C("dnuCs", "ΔνCs", "9192631770", 0, null, "Hz", "adopted"),
  C("Kcd", "K_cd", "683", 0, null, "lm W⁻¹", "adopted"),
];

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const sup = (n: number) => String(n).replace(/./g, (d) => SUP[d] ?? d);

/** Plain machine value, e.g. "6.67430e-11". */
export function plain(k: Constant) {
  return k.exp ? `${k.mantissa}e${k.exp}` : k.mantissa;
}

/** Human value with concise uncertainty: "6.674 30(15) × 10⁻¹¹". */
export function pretty(k: Constant) {
  const [ip, fp = ""] = k.mantissa.split(".");
  const groupedFrac = fp.replace(/(\d{3})(?=\d)/g, "$1 ");
  const groupedInt = ip.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const m = (fp ? `${groupedInt}.${groupedFrac}` : groupedInt) + (k.unc ? `(${k.unc})` : "") + (k.truncated ? "..." : "");
  return k.exp ? `${m} × 10${sup(k.exp)}` : m;
}

/** Relative standard uncertainty, or 0 for exact values. */
export function relUnc(k: Constant) {
  if (!k.unc) return 0;
  const decimals = (k.mantissa.split(".")[1] ?? "").length;
  return (Number(k.unc) * 10 ** -decimals) / Math.abs(Number(k.mantissa));
}
