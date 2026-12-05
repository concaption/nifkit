// Student loan schedules for the life-sc pack: grace period, standard / extended / graduated plans, extra payments.

export type LoanRow = { n: number; pay: number; interest: number; principal: number; balance: number };
export type Plan = "standard" | "extended" | "graduated" | "custom";
export type LoanResult = { rows: LoanRow[]; start: number; graceInterest: number; first: number; last: number; totalInterest: number; totalPaid: number; never: boolean };

/** Level payment that clears `b` in `n` months at monthly rate `r`. */
export function annuity(b: number, r: number, n: number) {
  if (n <= 0) return b;
  return r === 0 ? b / n : (b * r) / (1 - Math.pow(1 + r, -n));
}

/** Balance after `n` graduated payments starting at p0 and growing by `g` every `step` months. */
function gradRemain(b: number, r: number, n: number, p0: number, g: number, step: number) {
  let bal = b;
  for (let k = 0; k < n; k++) bal = bal * (1 + r) - p0 * Math.pow(g, Math.floor(k / step));
  return bal;
}

/** First payment of a graduated plan (payments rise by `g` every 24 months) that clears the loan in `n` months. */
export function graduatedFirst(b: number, r: number, n: number, g = 1.15, step = 24) {
  let lo = 0,
    hi = annuity(b, r, n);
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (gradRemain(b, r, n, mid, g, step) > 0) lo = mid;
    else hi = mid;
  }
  return hi;
}

export type LoanInput = {
  balance: number;
  apr: number; // percent
  graceMonths: number;
  subsidized: boolean; // no interest during grace
  capitalize: boolean; // unpaid grace interest added to the balance
  plan: Plan;
  years: number; // used by custom
  extra: number; // monthly extra
};

export const PLAN_YEARS: Record<Exclude<Plan, "custom">, number> = { standard: 10, extended: 25, graduated: 10 };

export function studentLoan(p: LoanInput): LoanResult {
  const r = Math.max(0, p.apr) / 100 / 12;
  const graceInterest = p.subsidized ? 0 : p.balance * r * Math.max(0, p.graceMonths);
  const start = p.balance + (p.capitalize ? graceInterest : 0);
  const years = p.plan === "custom" ? p.years : PLAN_YEARS[p.plan];
  const n = Math.max(1, Math.round(years * 12));
  const base = p.plan === "graduated" ? graduatedFirst(start, r, n) : annuity(start, r, n);
  const rows: LoanRow[] = [];
  let bal = start,
    totalInterest = p.capitalize ? 0 : graceInterest,
    totalPaid = p.capitalize ? 0 : graceInterest;
  for (let k = 0; k < 1200 && bal > 0.005; k++) {
    const sched = p.plan === "graduated" ? base * Math.pow(1.15, Math.floor(k / 24)) : base;
    const interest = bal * r;
    const pay = Math.min(bal + interest, sched + Math.max(0, p.extra));
    if (pay <= interest + 1e-9) return { rows, start, graceInterest, first: base, last: base, totalInterest, totalPaid, never: true };
    bal = bal + interest - pay;
    totalInterest += interest;
    totalPaid += pay;
    rows.push({ n: k + 1, pay, interest, principal: pay - interest, balance: Math.max(0, bal) });
  }
  return { rows, start, graceInterest, first: rows[0]?.pay ?? 0, last: rows[rows.length - 1]?.pay ?? 0, totalInterest, totalPaid, never: bal > 0.005 };
}
