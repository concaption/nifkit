// Official figures used by the tk-finance pack, with their source. Checked 2026-12-06.
// Only figures read from the primary source (or confirmed by several sources) are here; see memory/features/tools-tk-finance.md.

export const CHECKED = "2026-12-06";

export type LimitYear = "2026" | "2027";

/**
 * US retirement plan limits. 2026: IRS IR-2025-111 and Notice 2025-67. 2027: IRS IR-2026-136 and Notice 2026-66.
 * deferral = 402(g) elective deferral; catchUp = age 50+ catch-up; catchUp6063 = higher catch-up for ages 60 to 63
 * (SECURE 2.0); total = 415(c) annual additions (employee + employer, catch-up not counted); comp = 401(a)(17).
 */
export const PLAN_LIMITS: Record<LimitYear, { deferral: number; catchUp: number; catchUp6063: number; total: number; comp: number; ira: number; iraCatchUp: number; source: string }> = {
  "2026": { deferral: 24500, catchUp: 8000, catchUp6063: 11250, total: 72000, comp: 360000, ira: 7500, iraCatchUp: 1100, source: "IRS IR-2025-111, Notice 2025-67" },
  "2027": { deferral: 25500, catchUp: 8500, catchUp6063: 11750, total: 75000, comp: 375000, ira: 7500, iraCatchUp: 1100, source: "IRS IR-2026-136, Notice 2026-66" },
};

export type RothFiling = "single" | "mfj" | "mfs";

/** Roth IRA contribution phase-out ranges (modified AGI). Single covers head of household. Same IRS releases. */
export const ROTH_PHASEOUT: Record<LimitYear, Record<RothFiling, [number, number]>> = {
  "2026": { single: [153000, 168000], mfj: [242000, 252000], mfs: [0, 10000] },
  "2027": { single: [158000, 173000], mfj: [250000, 260000], mfs: [0, 10000] },
};

export type CgFiling = "single" | "mfj" | "mfs" | "hoh";

/**
 * Long-term capital gains: taxable income where the 0% rate ends and where the 15% rate ends (20% above).
 * Rev. Proc. 2025-32 section 4.03 (2026) and Rev. Proc. 2026-35 section 3.03 (2027).
 */
export const LTCG_TOPS: Record<LimitYear, Record<CgFiling, [number, number]>> = {
  "2026": { single: [49450, 545500], mfj: [98900, 613700], mfs: [49450, 306850], hoh: [66200, 579600] },
  "2027": { single: [51050, 563200], mfj: [102100, 633600], mfs: [51050, 316800], hoh: [68350, 598400] },
};

/** Net investment income tax: 3.8% above these modified AGI thresholds (IRC 1411, fixed in law, not indexed). */
export const NIIT: Record<CgFiling, number> = { single: 200000, hoh: 200000, mfj: 250000, mfs: 125000 };

/** Capital loss deduction against ordinary income per year (IRC 1211(b)). */
export const LOSS_LIMIT: Record<CgFiling, number> = { single: 3000, hoh: 3000, mfj: 3000, mfs: 1500 };

/**
 * India capital gains on transfers on or after 23 July 2024 (Finance (No. 2) Act, 2024), carried into the
 * Income-tax Act, 2025 from 1 April 2026. Listed equity / equity funds: short term (12 months or less) 20%,
 * long term 12.5% on gains above Rs 1.25 lakh a year. Other assets: long term after 24 months, 12.5% without
 * indexation. Debt funds bought on or after 1 April 2023: always taxed at the slab rate. 4% health and education cess.
 */
export const INDIA_CG = { stcgEquity: 0.2, ltcg: 0.125, exemption: 125000, cess: 0.04 };

/** Gratuity: ceiling Rs 20 lakh (also the income tax exemption for non-government employees). */
export const GRATUITY_CAP = 2000000;
