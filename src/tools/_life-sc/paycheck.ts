// US take-home pay for the life-sc pack: federal income tax (annualised, as the W-4 2020+ method does),
// Social Security, Medicare (with the additional 0.9%), a state rate and a local rate. Pure, no React.

export type Filing = "single" | "mfj" | "hoh";
export type TaxYear = 2025 | 2026;

type Table = { std: Record<Filing, number>; brackets: Record<Filing, number[]>; ssBase: number; ctc: number };
const RATES = [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];

/** Bracket tops (the 37% bracket has no top). IRS Rev. Proc. 2024-40 (2025, as amended in 2025) and 2025-32 (2026). */
export const TABLES: Record<TaxYear, Table> = {
  2025: {
    std: { single: 15750, mfj: 31500, hoh: 23625 },
    brackets: {
      single: [11925, 48475, 103350, 197300, 250525, 626350],
      mfj: [23850, 96950, 206700, 394600, 501050, 751600],
      hoh: [17000, 64850, 103350, 197300, 250500, 626350],
    },
    ssBase: 176100,
    ctc: 2200,
  },
  2026: {
    std: { single: 16100, mfj: 32200, hoh: 24150 },
    brackets: {
      single: [12400, 50400, 105700, 201775, 256225, 640600],
      mfj: [24800, 100800, 211400, 403550, 512450, 768700],
      hoh: [17700, 67450, 105700, 201750, 256200, 640600],
    },
    ssBase: 184500,
    ctc: 2200,
  },
};

/** Additional Medicare tax threshold (not indexed). */
const ADD_MEDICARE: Record<Filing, number> = { single: 200000, mfj: 250000, hoh: 200000 };

/** Federal income tax on a taxable income, plus the marginal rate. */
export function federalTax(taxable: number, year: TaxYear, filing: Filing) {
  const tops = TABLES[year].brackets[filing];
  let tax = 0,
    lower = 0,
    marginal = taxable > 0 ? RATES[0] : 0;
  for (let i = 0; i < RATES.length; i++) {
    const top = i < tops.length ? tops[i] : Infinity;
    if (taxable <= lower) break;
    const chunk = Math.min(taxable, top) - lower;
    tax += chunk * RATES[i];
    marginal = RATES[i];
    lower = top;
  }
  return { tax, marginal };
}

export type PayInput = {
  year: TaxYear;
  filing: Filing;
  gross: number; // annual gross wages
  periods: number; // pay periods per year
  pretax401k: number; // annual, reduces federal + state income tax, not FICA
  pretaxHealth: number; // annual section 125 (health, HSA, FSA): reduces income tax and FICA
  posttax: number; // annual after-tax deductions
  children: number; // under 17
  otherDependents: number;
  stateRate: number; // percent, applied to wages after pre-tax deductions
  localRate: number; // percent
  extraWithholding: number; // per period
};

export type PayResult = {
  gross: number;
  federal: number;
  ss: number;
  medicare: number;
  state: number;
  local: number;
  pretax: number;
  posttax: number;
  extra: number;
  net: number;
  taxable: number;
  marginal: number;
  effective: number;
};

export function paycheck(p: PayInput): PayResult {
  const T = TABLES[p.year];
  const gross = Math.max(0, p.gross);
  const pretax = Math.max(0, p.pretax401k) + Math.max(0, p.pretaxHealth);
  const incomeWages = Math.max(0, gross - pretax);
  const ficaWages = Math.max(0, gross - Math.max(0, p.pretaxHealth));
  const taxable = Math.max(0, incomeWages - T.std[p.filing]);
  const fed = federalTax(taxable, p.year, p.filing);
  const credits = Math.max(0, p.children) * T.ctc + Math.max(0, p.otherDependents) * 500;
  const federal = Math.max(0, fed.tax - credits);
  const ss = Math.min(ficaWages, T.ssBase) * 0.062;
  // Employers withhold the extra 0.9% above $200,000 of wages whatever the filing status.
  const medicare = ficaWages * 0.0145 + Math.max(0, ficaWages - 200000) * 0.009;
  const state = (incomeWages * Math.max(0, p.stateRate)) / 100;
  const local = (incomeWages * Math.max(0, p.localRate)) / 100;
  const extra = Math.max(0, p.extraWithholding) * p.periods;
  const posttax = Math.max(0, p.posttax);
  const net = gross - pretax - federal - ss - medicare - state - local - extra - posttax;
  const taxes = federal + ss + medicare + state + local;
  return { gross, federal, ss, medicare, state, local, pretax, posttax, extra, net, taxable, marginal: fed.marginal, effective: gross > 0 ? taxes / gross : 0 };
}

/** Additional Medicare actually owed on the return (for the note). */
export const addMedicareThreshold = (f: Filing) => ADD_MEDICARE[f];

/**
 * State presets: no wage income tax, or a flat rate (tax year 2025). Progressive states are not tabled here;
 * the user types an effective rate for them.
 */
export const STATES: { code: string; rate: number | null }[] = [
  { code: "AK", rate: 0 },
  { code: "FL", rate: 0 },
  { code: "NV", rate: 0 },
  { code: "NH", rate: 0 },
  { code: "SD", rate: 0 },
  { code: "TN", rate: 0 },
  { code: "TX", rate: 0 },
  { code: "WA", rate: 0 },
  { code: "WY", rate: 0 },
  { code: "AZ", rate: 2.5 },
  { code: "CO", rate: 4.4 },
  { code: "GA", rate: 5.19 },
  { code: "ID", rate: 5.3 },
  { code: "IL", rate: 4.95 },
  { code: "IN", rate: 3.0 },
  { code: "IA", rate: 3.8 },
  { code: "KY", rate: 4.0 },
  { code: "LA", rate: 3.0 },
  { code: "MI", rate: 4.25 },
  { code: "MS", rate: 4.4 },
  { code: "NC", rate: 4.25 },
  { code: "PA", rate: 3.07 },
  { code: "UT", rate: 4.5 },
];
