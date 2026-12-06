// Pure money math for the tk-finance pack. No React, no DOM. Rates are decimals (0.07 = 7%).
import { INDIA_CG, LOSS_LIMIT, LTCG_TOPS, NIIT, PLAN_LIMITS, ROTH_PHASEOUT, type CgFiling, type LimitYear, type RothFiling } from "./limits";

/** Monthly rate equal to an annual effective rate. */
export const monthlyOf = (annual: number) => Math.pow(1 + annual, 1 / 12) - 1;

/* ---------------- 401(k) ---------------- */

export type K401Input = {
  age: number;
  retireAge: number;
  salary: number;
  raise: number; // yearly raise
  pct: number; // employee contribution, share of salary
  match1: number; // employer match rate on the first tier (1 = 100%)
  upTo1: number; // first tier: share of salary matched
  match2: number;
  upTo2: number; // second tier: next share of salary
  balance: number;
  ret: number; // annual return
  inflation: number;
  year: LimitYear;
  catchUp: boolean; // add catch-up contributions when eligible
};

export type K401Year = { age: number; salary: number; employee: number; employer: number; growth: number; end: number; capped: boolean };

export function catchUpFor(age: number, year: LimitYear): number {
  const L = PLAN_LIMITS[year];
  if (age >= 60 && age <= 63) return L.catchUp6063;
  return age >= 50 ? L.catchUp : 0;
}

/** Employer match on an employee deferral of `empPct` of `comp`, two tiers. */
export function employerMatch(comp: number, empPct: number, m1: number, u1: number, m2: number, u2: number): number {
  const t1 = Math.min(empPct, u1);
  const t2 = Math.max(0, Math.min(empPct - u1, u2));
  return comp * (t1 * m1 + t2 * m2);
}

/** Year-by-year projection. Contributions are spread monthly; limits stay at the chosen year's figures. */
export function project401k(i: K401Input) {
  const L = PLAN_LIMITS[i.year];
  const rm = monthlyOf(i.ret);
  const rows: K401Year[] = [];
  let bal = i.balance,
    salary = i.salary,
    totEmp = 0,
    totEr = 0,
    firstCap = -1;
  const years = Math.max(0, Math.round(i.retireAge - i.age));
  for (let y = 0; y < years; y++) {
    const age = i.age + y;
    const want = salary * i.pct;
    const lim = L.deferral + (i.catchUp ? catchUpFor(age, i.year) : 0);
    const employee = Math.min(want, lim);
    const comp = Math.min(salary, L.comp);
    // Match is figured on the deferral rate actually made (capped deferrals reduce the effective rate).
    const effPct = salary > 0 ? Math.min(i.pct, employee / salary) : 0;
    let employer = employerMatch(comp, effPct, i.match1, i.upTo1, i.match2, i.upTo2);
    const regular = Math.min(employee, L.deferral);
    if (regular + employer > L.total) employer = Math.max(0, L.total - regular);
    const capped = want > lim + 0.005;
    if (capped && firstCap < 0) firstCap = age;
    const start = bal;
    const perMonth = (employee + employer) / 12;
    for (let m = 0; m < 12; m++) bal = bal * (1 + rm) + perMonth;
    rows.push({ age: age + 1, salary, employee, employer, growth: bal - start - employee - employer, end: bal, capped });
    totEmp += employee;
    totEr += employer;
    salary *= 1 + i.raise;
  }
  const real = bal / Math.pow(1 + i.inflation, years);
  // Match left on the table this year: deferral below the full match tiers.
  const fullPct = i.upTo1 + (i.match2 > 0 ? i.upTo2 : 0);
  const missed = i.pct < fullPct ? employerMatch(Math.min(i.salary, L.comp), fullPct, i.match1, i.upTo1, i.match2, i.upTo2) - employerMatch(Math.min(i.salary, L.comp), i.pct, i.match1, i.upTo1, i.match2, i.upTo2) : 0;
  return { rows, start: i.balance, end: bal, real, totEmp, totEr, growth: bal - i.balance - totEmp - totEr, firstCap, missed, years };
}

/* ---------------- Roth IRA vs taxable ---------------- */

/** Allowed Roth IRA contribution after the income phase-out (IRS worksheet: round up to $10, at least $200 if not zero). */
export function rothAllowed(limit: number, magi: number, filing: RothFiling, year: LimitYear): number {
  const [lo, hi] = ROTH_PHASEOUT[year][filing];
  if (magi <= lo) return limit;
  if (magi >= hi) return 0;
  let a = limit * ((hi - magi) / (hi - lo));
  a = Math.ceil(a / 10) * 10;
  return Math.min(limit, Math.max(200, a));
}

export type RothVsTaxableInput = { yearly: number; years: number; ret: number; divYield: number; divTax: number; gainTax: number; start: number };

/**
 * Same after-tax dollars into a Roth IRA (tax-free growth, qualified withdrawal) or a taxable brokerage account
 * (dividends taxed every year and reinvested, capital gains taxed once at the end).
 */
export function rothVsTaxable(i: RothVsTaxableInput) {
  const rows: { y: number; roth: number; taxable: number; taxableAfter: number }[] = [];
  let roth = i.start,
    tax = i.start,
    basis = i.start;
  const price = i.ret - i.divYield; // price growth part of the total return
  for (let y = 1; y <= i.years; y++) {
    roth = (roth + i.yearly) * (1 + i.ret);
    tax += i.yearly;
    basis += i.yearly;
    const div = tax * i.divYield;
    const divNet = div * (1 - i.divTax);
    tax = tax * (1 + price) + divNet;
    basis += divNet; // reinvested dividends were taxed already: they add to the basis
    const after = tax - Math.max(0, tax - basis) * i.gainTax;
    rows.push({ y, roth, taxable: tax, taxableAfter: after });
  }
  const last = rows[rows.length - 1] ?? { roth: i.start, taxable: i.start, taxableAfter: i.start };
  const contributed = i.start + i.yearly * i.years;
  return { rows, roth: last.roth, taxableAfter: last.taxableAfter, taxable: last.taxable, contributed, edge: last.roth - last.taxableAfter, taxDrag: last.roth - last.taxableAfter };
}

/* ---------------- Investment (solve for any one) ---------------- */

export type InvestInput = { start: number; pmt: number; rate: number; years: number; perYear: number; due: boolean };

/** Future value with contributions `pmt` each period, `perYear` periods a year, annual rate compounded at the same frequency. */
export function investFv({ start, pmt, rate, years, perYear, due }: InvestInput): number {
  const r = rate / perYear,
    n = years * perYear;
  const g = Math.pow(1 + r, n);
  const ann = Math.abs(r) < 1e-12 ? pmt * n : pmt * ((g - 1) / r) * (due ? 1 + r : 1);
  return start * g + ann;
}

export function investPmt(target: number, i: Omit<InvestInput, "pmt">): number {
  const one = investFv({ ...i, pmt: 1 }) - investFv({ ...i, pmt: 0 });
  return one > 0 ? (target - investFv({ ...i, pmt: 0 })) / one : NaN;
}

function bisect(f: (x: number) => number, lo: number, hi: number): number {
  let flo = f(lo);
  const fhi = f(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return NaN;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2,
      fm = f(mid);
    if (Math.abs(fm) < 1e-9 || hi - lo < 1e-12) return mid;
    if (fm * flo < 0) hi = mid;
    else {
      lo = mid;
      flo = fm;
    }
  }
  return (lo + hi) / 2;
}

export function investRate(target: number, i: Omit<InvestInput, "rate">): number {
  return bisect((r) => investFv({ ...i, rate: r }) - target, -0.99, 2);
}

export function investYears(target: number, i: Omit<InvestInput, "years">): number {
  return bisect((y) => investFv({ ...i, years: y }) - target, 0, 200);
}

export function investRows(i: InvestInput) {
  const rows: { y: number; contributed: number; value: number }[] = [];
  const whole = Math.ceil(i.years - 1e-9);
  for (let y = 1; y <= whole; y++) {
    const yy = Math.min(y, i.years);
    rows.push({ y: yy, contributed: i.start + i.pmt * Math.round(yy * i.perYear), value: investFv({ ...i, years: yy }) });
  }
  return rows;
}

/* ---------------- CD ---------------- */

export function apyFromApr(apr: number, m: number): number {
  return m === 0 ? Math.exp(apr) - 1 : Math.pow(1 + apr / m, m) - 1;
}
export function aprFromApy(apy: number, m: number): number {
  return m === 0 ? Math.log(1 + apy) : m * (Math.pow(1 + apy, 1 / m) - 1);
}

/* ---------------- Lumpsum vs SIP ---------------- */

/** Lumpsum: annual compounding (the usual Indian calculator convention). */
export const lumpFv = (p: number, r: number, years: number) => p * Math.pow(1 + r, years);

/** SIP: monthly rate r/12, instalment at the start of each month (AMFI-style calculators). */
export function sipFv(monthly: number, r: number, months: number): number {
  const i = r / 12;
  if (Math.abs(i) < 1e-12) return monthly * months;
  return monthly * ((Math.pow(1 + i, months) - 1) / i) * (1 + i);
}

/* ---------------- Gratuity (India) ---------------- */

export type GratuityInput = { wage: number; years: number; months: number; covered: boolean; fixedTerm: boolean };

/**
 * Covered by the law: 15 days' wages per year of service, a month taken as 26 working days; a final part-year of
 * more than 6 months counts as a full year. Not covered: 15 days per completed year, a month of 30 days.
 * Fixed-term employees under the Code on Social Security, 2020: eligible after 1 year, pro rata.
 */
export function gratuity(i: GratuityInput) {
  const totalYears = i.years + i.months / 12;
  let counted: number;
  if (!i.covered) counted = i.years;
  else if (i.fixedTerm) counted = totalYears;
  else counted = i.years + (i.months > 6 ? 1 : 0);
  const amount = (i.wage * 15 * counted) / (i.covered ? 26 : 30);
  const minYears = i.fixedTerm ? 1 : 5;
  return { amount, counted, eligible: totalYears >= minYears, minYears };
}

/** Wages for gratuity under the labour codes: if excluded allowances are more than half of total pay, the excess is added back. */
export function codeWages(basicDa: number, total: number): { wage: number; added: number } {
  if (!(total > 0) || basicDa >= total / 2) return { wage: basicDa, added: 0 };
  return { wage: total / 2, added: total / 2 - basicDa };
}

/* ---------------- US capital gains ---------------- */

export const ORD_RATES = [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];

export function ordinaryTax(taxable: number, tops: number[]): number {
  let tax = 0,
    lower = 0;
  for (let k = 0; k < ORD_RATES.length && taxable > lower; k++) {
    const top = k < tops.length ? tops[k] : Infinity;
    tax += (Math.min(taxable, top) - lower) * ORD_RATES[k];
    lower = top;
  }
  return tax;
}

export type UsCgInput = { year: LimitYear; filing: CgFiling; ordinary: number; st: number; lt: number; magiExtra: number; niit: boolean; state: number; tops: number[] };

/**
 * Federal tax on short- and long-term gains, stacked on top of ordinary taxable income. Gains and losses are netted;
 * a net loss offsets up to $3,000 ($1,500 MFS) of ordinary income and the rest carries forward.
 * `ordinary` is taxable ordinary income after deductions. `tops` = ordinary bracket tops for the year and status.
 */
export function usCapGains(i: UsCgInput) {
  let st = i.st,
    lt = i.lt;
  if (st < 0 && lt > 0) {
    lt += st;
    st = 0;
    if (lt < 0) {
      st = lt;
      lt = 0;
    }
  } else if (lt < 0 && st > 0) {
    st += lt;
    lt = 0;
    if (st < 0) {
      lt = st;
      st = 0;
    }
  }
  const net = st + lt;
  let lossUsed = 0,
    carry = 0;
  if (net < 0) {
    lossUsed = Math.min(LOSS_LIMIT[i.filing], -net, Math.max(0, i.ordinary));
    carry = -net - lossUsed;
    st = 0;
    lt = 0;
  }
  const ordinary = Math.max(0, i.ordinary - lossUsed);
  const stG = Math.max(0, st),
    ltG = Math.max(0, lt);
  const baseTax = ordinaryTax(ordinary, i.tops);
  const withSt = ordinaryTax(ordinary + stG, i.tops);
  const stTax = withSt - baseTax;
  const [zeroTop, fifteenTop] = LTCG_TOPS[i.year][i.filing];
  const base = ordinary + stG;
  const in0 = Math.max(0, Math.min(ltG, zeroTop - base));
  const in15 = Math.max(0, Math.min(ltG - in0, fifteenTop - Math.max(base, zeroTop)));
  const in20 = Math.max(0, ltG - in0 - in15);
  const ltTax = in15 * 0.15 + in20 * 0.2;
  const magi = ordinary + stG + ltG + i.magiExtra;
  const nii = stG + ltG;
  const niitTax = i.niit ? Math.min(nii, Math.max(0, magi - NIIT[i.filing])) * 0.038 : 0;
  const stateTax = (stG + ltG) * i.state;
  const lossSaving = ordinaryTax(i.ordinary, i.tops) - baseTax;
  const total = stTax + ltTax + niitTax + stateTax;
  return { st: stG, lt: ltG, stTax, ltTax, in0, in15, in20, niitTax, stateTax, total, lossUsed, carry, lossSaving, gains: stG + ltG, zeroTop, fifteenTop };
}

/* ---------------- India capital gains ---------------- */

export type IndiaAsset = "equity" | "debtNew" | "other";

export function indiaCapGains(asset: IndiaAsset, months: number, gain: number, slab: number, exemptionUsed: number) {
  const { stcgEquity, ltcg, exemption, cess } = INDIA_CG;
  let term: "short" | "long";
  let rate: number;
  let taxable = Math.max(0, gain);
  let exempt = 0;
  if (asset === "debtNew") {
    term = "short";
    rate = slab;
  } else if (asset === "equity") {
    term = months > 12 ? "long" : "short";
    rate = term === "long" ? ltcg : stcgEquity;
    if (term === "long") {
      exempt = Math.min(taxable, Math.max(0, exemption - exemptionUsed));
      taxable -= exempt;
    }
  } else {
    term = months > 24 ? "long" : "short";
    rate = term === "long" ? ltcg : slab;
  }
  const tax = taxable * rate;
  return { term, rate, exempt, taxable, tax, cess: tax * cess, total: tax * (1 + cess) };
}

/* ---------------- Late payment ---------------- */

/** Whole days from `a` to `b` (ISO dates, UTC so time zones do not shift the count). */
export function daysBetween(a: string, b: string): number {
  const p = (s: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
  };
  return Math.round((p(b) - p(a)) / 86400000);
}

/** Interest on `amount` for `days`: simple (annual rate / basis days per day) or compounded monthly. */
export function lateInterest(amount: number, annual: number, days: number, basis: number, compound: boolean): number {
  if (days <= 0) return 0;
  if (!compound) return (amount * annual * days) / basis;
  const months = days / (basis / 12);
  return amount * (Math.pow(1 + annual / 12, months) - 1);
}

/** UK Late Payment of Commercial Debts (Interest) Act: fixed compensation by debt size. */
export function ukCompensation(debt: number): number {
  return debt < 1000 ? 40 : debt < 10000 ? 70 : 100;
}

