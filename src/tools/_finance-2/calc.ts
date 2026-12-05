// Pure money math for the finance-2 pack. No React, no DOM: tested with node scripts.
// Rates are decimals (0.07 = 7%) unless a name says Pct.

/** Level payment for a loan of `pv` at periodic rate `r` over `n` periods (end of period). */
export function pmt(pv: number, r: number, n: number): number {
  if (n <= 0) return NaN;
  if (Math.abs(r) < 1e-12) return pv / n;
  return (pv * r) / (1 - Math.pow(1 + r, -n));
}

/** Remaining balance after `k` payments of `pay` on a loan of `pv` at periodic rate `r`. */
export function balanceAfter(pv: number, r: number, pay: number, k: number): number {
  if (Math.abs(r) < 1e-12) return Math.max(0, pv - pay * k);
  const g = Math.pow(1 + r, k);
  return Math.max(0, pv * g - pay * ((g - 1) / r));
}

/** Present value of `n` payments of `p` at periodic rate `r`. `due` = paid at the start of each period. */
export function pvAnnuity(p: number, r: number, n: number, due = false): number {
  const base = Math.abs(r) < 1e-12 ? p * n : (p * (1 - Math.pow(1 + r, -n))) / r;
  return due ? base * (1 + r) : base;
}

/** Future value of `n` payments of `p` at periodic rate `r`. `due` = paid at the start of each period. */
export function fvAnnuity(p: number, r: number, n: number, due = false): number {
  const base = Math.abs(r) < 1e-12 ? p * n : (p * (Math.pow(1 + r, n) - 1)) / r;
  return due ? base * (1 + r) : base;
}

/** Periodic rate equal to an annual nominal rate `annual` compounded `m` times a year, for `p` payments a year. */
export function periodRate(annual: number, m: number, p: number): number {
  return Math.pow(1 + annual / m, m / p) - 1;
}

/** Root of f on [lo, hi] by bisection (f(lo) and f(hi) must differ in sign). */
export function bisect(f: (x: number) => number, lo: number, hi: number, tol = 1e-12, iter = 300): number {
  let flo = f(lo);
  const fhi = f(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return NaN;
  for (let i = 0; i < iter; i++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (Math.abs(fm) < tol || hi - lo < tol) return mid;
    if (fm * flo < 0) hi = mid;
    else {
      lo = mid;
      flo = fm;
    }
  }
  return (lo + hi) / 2;
}

/** Newton's method with a bisection fallback over a bracket scan. */
export function solveRate(f: (r: number) => number, guess = 0.01, lo = -0.9999, hi = 10): number {
  let r = guess;
  for (let i = 0; i < 60; i++) {
    const y = f(r);
    if (!Number.isFinite(y)) break;
    if (Math.abs(y) < 1e-10) return r;
    const h = Math.max(1e-7, Math.abs(r) * 1e-6);
    const d = (f(r + h) - f(r - h)) / (2 * h);
    if (!Number.isFinite(d) || d === 0) break;
    const next = r - y / d;
    if (!Number.isFinite(next) || next <= lo || next >= hi) break;
    if (Math.abs(next - r) < 1e-13) return next;
    r = next;
  }
  // Scan for a sign change, then bisect.
  const steps = 400;
  let prevX = lo + 1e-9,
    prevY = f(prevX);
  for (let i = 1; i <= steps; i++) {
    const x = lo + ((hi - lo) * i) / steps;
    const y = f(x);
    if (Number.isFinite(prevY) && Number.isFinite(y) && prevY * y <= 0) return bisect(f, prevX, x);
    prevX = x;
    prevY = y;
  }
  return NaN;
}

// ---------- Cash flows ----------

export function npv(rate: number, flows: number[]): number {
  return flows.reduce((s, cf, t) => s + cf / Math.pow(1 + rate, t), 0);
}

/** Internal rate of return per period. NaN when there is no sign change. */
export function irr(flows: number[]): number {
  const pos = flows.some((x) => x > 0),
    neg = flows.some((x) => x < 0);
  if (!pos || !neg) return NaN;
  return solveRate((r) => npv(r, flows), 0.1, -0.9999, 100);
}

/** Number of sign changes in the flow list (more than one means several IRRs may exist). */
export function signChanges(flows: number[]): number {
  let n = 0,
    last = 0;
  for (const x of flows) {
    if (x === 0) continue;
    const s = Math.sign(x);
    if (last && s !== last) n++;
    last = s;
  }
  return n;
}

/** Modified IRR: negatives financed at `fin`, positives reinvested at `re`. */
export function mirr(flows: number[], fin: number, re: number): number {
  const n = flows.length - 1;
  if (n < 1) return NaN;
  let pvNeg = 0,
    fvPos = 0;
  flows.forEach((cf, t) => {
    if (cf < 0) pvNeg += cf / Math.pow(1 + fin, t);
    else fvPos += cf * Math.pow(1 + re, n - t);
  });
  if (pvNeg >= 0 || fvPos <= 0) return NaN;
  return Math.pow(fvPos / -pvNeg, 1 / n) - 1;
}

/** Periods until cumulative (optionally discounted) cash flow turns non-negative, interpolated. NaN if never. */
export function payback(flows: number[], rate = 0): number {
  let cum = 0;
  for (let t = 0; t < flows.length; t++) {
    const cf = flows[t] / Math.pow(1 + rate, t);
    const prev = cum;
    cum += cf;
    if (t > 0 && prev < 0 && cum >= 0) return t - 1 + -prev / cf;
    if (t === 0 && cum >= 0) return 0;
  }
  return NaN;
}

// ---------- APR ----------

/**
 * APR (annual, nominal, `ppy` payments a year) for a loan of `amount` at nominal annual rate `rate`, `n` payments,
 * `fees` paid up front. `financed` = fees are added to the loan balance instead of paid in cash.
 * Regulation Z style: the rate at which the payments discount to the amount actually received.
 */
export function aprFromLoan(amount: number, rate: number, n: number, fees: number, financed: boolean, ppy = 12) {
  const principal = financed ? amount + fees : amount;
  const payment = pmt(principal, rate / ppy, n);
  const received = financed ? amount : amount - fees;
  const r = solveRate((i) => pvAnnuity(payment, i, n) - received, rate / ppy || 0.005, -0.99, 5);
  return { payment, principal, received, apr: r * ppy, total: payment * n, financeCharge: payment * n - received };
}

// ---------- Bonds ----------

/** Price per `face` of a bond on a coupon date: annual coupon rate `c`, yield `y`, `f` coupons a year, `years`. */
export function bondPrice(face: number, c: number, y: number, f: number, years: number): number {
  const n = Math.round(years * f);
  const cpn = (face * c) / f;
  const r = y / f;
  return pvAnnuity(cpn, r, n) + face / Math.pow(1 + r, n);
}

export function bondYtm(face: number, c: number, price: number, f: number, years: number): number {
  const g = solveRate((r) => bondPrice(face, c, r * f, f, years) - price, (c || 0.05) / f, -0.99, 5);
  return g * f;
}

/** Macaulay duration (years), modified duration and convexity (years^2) at yield `y`. */
export function bondRisk(face: number, c: number, y: number, f: number, years: number) {
  const n = Math.round(years * f);
  const cpn = (face * c) / f;
  const r = y / f;
  let price = 0,
    wt = 0,
    cx = 0;
  for (let k = 1; k <= n; k++) {
    const cf = cpn + (k === n ? face : 0);
    const pv = cf / Math.pow(1 + r, k);
    price += pv;
    wt += k * pv;
    cx += (cf * k * (k + 1)) / Math.pow(1 + r, k + 2);
  }
  const mac = wt / price / f;
  return { price, macaulay: mac, modified: mac / (1 + r), convexity: cx / price / (f * f) };
}

// ---------- Depreciation ----------

export type DepRow = { year: number; start: number; dep: number; acc: number; end: number };

export function depStraight(cost: number, salvage: number, life: number): DepRow[] {
  const rows: DepRow[] = [];
  const d = (cost - salvage) / life;
  let book = cost,
    acc = 0;
  for (let y = 1; y <= life; y++) {
    const dep = y === life ? book - salvage : d;
    acc += dep;
    rows.push({ year: y, start: book, dep, acc, end: book - dep });
    book -= dep;
  }
  return rows;
}

/** Declining balance at `factor`/life per year, never below salvage. `switchToSL` = switch when straight-line on the rest is larger (the usual DDB rule). */
export function depDeclining(cost: number, salvage: number, life: number, factor = 2, switchToSL = true): DepRow[] {
  const rows: DepRow[] = [];
  const rate = factor / life;
  let book = cost,
    acc = 0;
  for (let y = 1; y <= life; y++) {
    let dep = book * rate;
    const left = life - y + 1;
    const sl = (book - salvage) / left;
    if (switchToSL && sl > dep) dep = sl;
    if (y === life && switchToSL) dep = book - salvage;
    dep = Math.max(0, Math.min(dep, book - salvage));
    acc += dep;
    rows.push({ year: y, start: book, dep, acc, end: book - dep });
    book -= dep;
  }
  return rows;
}

export function depSyd(cost: number, salvage: number, life: number): DepRow[] {
  const rows: DepRow[] = [];
  const sum = (life * (life + 1)) / 2;
  let book = cost,
    acc = 0;
  for (let y = 1; y <= life; y++) {
    const dep = ((cost - salvage) * (life - y + 1)) / sum;
    acc += dep;
    rows.push({ year: y, start: book, dep, acc, end: book - dep });
    book -= dep;
  }
  return rows;
}

// ---------- US federal income tax ----------

export type Filing = "single" | "mfj" | "mfs" | "hoh";
type YearData = { std: Record<Filing, number>; brackets: Record<Filing, number[]>; ssBase: number };
export const TAX_RATES = [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];

/**
 * Bracket tops (taxable income where each rate ends; the last rate has no top). Sources: IRS Rev. Proc. 2024-40 as
 * amended by the One Big Beautiful Bill Act (2025), Rev. Proc. 2025-32 (2026), Rev. Proc. 2026-35 (2027).
 * Social Security wage base from SSA announcements. Checked 2026-12-05.
 */
export const US_TAX: Record<string, YearData> = {
  "2025": {
    std: { single: 15750, mfj: 31500, mfs: 15750, hoh: 23625 },
    brackets: {
      single: [11925, 48475, 103350, 197300, 250525, 626350],
      mfj: [23850, 96950, 206700, 394600, 501050, 751600],
      mfs: [11925, 48475, 103350, 197300, 250525, 375800],
      hoh: [17000, 64850, 103350, 197300, 250500, 626350],
    },
    ssBase: 176100,
  },
  "2026": {
    std: { single: 16100, mfj: 32200, mfs: 16100, hoh: 24150 },
    brackets: {
      single: [12400, 50400, 105700, 201775, 256225, 640600],
      mfj: [24800, 100800, 211400, 403550, 512450, 768700],
      mfs: [12400, 50400, 105700, 201775, 256225, 384350],
      hoh: [17700, 67450, 105700, 201750, 256200, 640600],
    },
    ssBase: 184500,
  },
  "2027": {
    std: { single: 16600, mfj: 33200, mfs: 16600, hoh: 24925 },
    brackets: {
      single: [12800, 52025, 109125, 208325, 264550, 661375],
      mfj: [25600, 104050, 218250, 416650, 529100, 793650],
      mfs: [12800, 52025, 109125, 208325, 264550, 396825],
      hoh: [18250, 69650, 109100, 208300, 264550, 661350],
    },
    ssBase: 192300,
  },
};

export type BracketPart = { rate: number; from: number; to: number; amount: number; tax: number };

export function bracketTax(taxable: number, tops: number[]) {
  const parts: BracketPart[] = [];
  let tax = 0,
    prev = 0,
    marginal = TAX_RATES[0];
  for (let i = 0; i < TAX_RATES.length; i++) {
    const top = i < tops.length ? tops[i] : Infinity;
    const amt = Math.max(0, Math.min(taxable, top) - prev);
    const tx = amt * TAX_RATES[i];
    parts.push({ rate: TAX_RATES[i], from: prev, to: top, amount: amt, tax: tx });
    tax += tx;
    if (taxable > prev) marginal = TAX_RATES[i];
    prev = top;
  }
  return { tax, parts, marginal };
}

/** Employee FICA: 6.2% Social Security up to the wage base, 1.45% Medicare, 0.9% additional Medicare above the threshold. */
export function fica(wages: number, ssBase: number, filing: Filing) {
  const ss = Math.min(wages, ssBase) * 0.062;
  const thr = filing === "mfj" ? 250000 : filing === "mfs" ? 125000 : 200000;
  const med = wages * 0.0145 + Math.max(0, wages - thr) * 0.009;
  return { ss, med, total: ss + med };
}

// ---------- India savings schemes ----------

/** Yearly-compounded scheme with a deposit at the start of each deposit year (PPF, SSY). */
export function yearlyScheme(deposit: (year: number) => number, rate: number, years: number) {
  const rows: { year: number; deposit: number; interest: number; end: number }[] = [];
  let bal = 0;
  for (let y = 1; y <= years; y++) {
    const d = deposit(y);
    const interest = (bal + d) * rate;
    bal += d + interest;
    rows.push({ year: y, deposit: d, interest, end: bal });
  }
  return rows;
}

/**
 * Same schemes with the deposit spread over 12 monthly instalments paid before the 5th: interest is worked out on each
 * month's balance at rate/12 and credited once at the end of the year (the PPF and SSY rule).
 */
export function monthlyScheme(deposit: (year: number) => number, rate: number, years: number) {
  const rows: { year: number; deposit: number; interest: number; end: number }[] = [];
  let bal = 0;
  for (let y = 1; y <= years; y++) {
    const d = deposit(y);
    let interest = 0;
    for (let m = 0; m < 12; m++) {
      bal += d / 12;
      interest += (bal * rate) / 12;
    }
    bal += interest;
    rows.push({ year: y, deposit: d, interest, end: bal });
  }
  return rows;
}

/** FD maturity: `m` compounding periods a year (0 = simple interest), tenure in years (fractional allowed). */
export function fdMaturity(p: number, rate: number, years: number, m: number) {
  if (m === 0) return p * (1 + rate * years);
  return p * Math.pow(1 + rate / m, m * years);
}

/** HRA exemption under section 10(13A): least of HRA received, rent minus 10% of salary, and 50% (metro) or 40% of salary. Salary = basic + DA. */
export function hraExemption(salary: number, hra: number, rent: number, metro: boolean) {
  const a = hra;
  const b = Math.max(0, rent - 0.1 * salary);
  const c = (metro ? 0.5 : 0.4) * salary;
  const exempt = Math.max(0, Math.min(a, b, c));
  return { a, b, c, exempt, taxable: Math.max(0, hra - exempt) };
}

// ---------- Savings and FI ----------

/** Months to grow `start` to `target` adding `monthly` at end of month and earning annual rate `annual` (monthly compounding). Infinity if never (capped). */
export function monthsToTarget(start: number, monthly: number, target: number, annual: number, cap = 1200): number {
  if (start >= target) return 0;
  const r = annual / 12;
  let bal = start;
  for (let m = 1; m <= cap; m++) {
    bal = bal * (1 + r) + monthly;
    if (bal >= target - 1e-9) return m;
  }
  return Infinity;
}

/** Years to financial independence: savings grow at real return `r`, target = expenses / withdrawal rate. */
export function yearsToFi(savingsRate: number, r: number, wr: number, startMultiple = 0): number {
  // Work in units of yearly income. Save s per year, spend 1 - s.
  const s = savingsRate;
  if (s <= 0) return Infinity;
  if (s >= 1) return 0;
  const target = (1 - s) / wr;
  let bal = startMultiple;
  if (bal >= target) return 0;
  for (let y = 1; y <= 200; y++) {
    const prev = bal;
    bal = bal * (1 + r) + s;
    if (bal >= target) return y - 1 + (target - prev) / (bal - prev);
  }
  return Infinity;
}

/** Shares to buy at `price` to move an average cost of `avg` on `shares` to `target`. NaN when impossible. */
export function sharesForTarget(shares: number, avg: number, price: number, target: number): number {
  const d = target - price;
  if (Math.abs(d) < 1e-12) return NaN;
  const n = (shares * (avg - target)) / d;
  return n >= 0 && Number.isFinite(n) ? n : NaN;
}
