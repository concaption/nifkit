// Multi-debt payoff simulation (snowball / avalanche) for the life-sc pack. Pure, no React.

export type Debt = { name: string; balance: number; apr: number; min: number };
export type Strategy = "avalanche" | "snowball";
export type MonthRow = { n: number; paid: number; interest: number; balance: number; balances: number[] };
export type PayoffResult = {
  months: MonthRow[];
  /** Month (1-based) each debt was cleared, or 0 if never. Same order as the input. */
  clearedAt: number[];
  /** Input indexes in the order they were cleared. */
  order: number[];
  totalInterest: number;
  totalPaid: number;
  never: boolean;
};

const MAX_MONTHS = 1200;

/** Focus order: avalanche = highest APR first (ties: smaller balance); snowball = smallest balance first (ties: higher APR). */
export function focusOrder(debts: Debt[], s: Strategy): number[] {
  const idx = debts.map((_, i) => i);
  return idx.sort((a, b) => {
    const A = debts[a], B = debts[b];
    if (s === "avalanche") return B.apr - A.apr || A.balance - B.balance || a - b;
    return A.balance - B.balance || B.apr - A.apr || a - b;
  });
}

/**
 * Every month: interest accrues on each balance, every debt gets its minimum, and the budget left over
 * (extra + minimums freed by paid-off debts) goes to the focus debt, then the next one.
 */
export function simulatePayoff(debts: Debt[], extra: number, s: Strategy): PayoffResult {
  const bal = debts.map((d) => Math.max(0, d.balance));
  const rate = debts.map((d) => Math.max(0, d.apr) / 100 / 12);
  const budget = debts.reduce((a, d) => a + Math.max(0, d.min), 0) + Math.max(0, extra);
  const order = focusOrder(debts, s);
  const clearedAt: number[] = debts.map((d) => (d.balance <= 0 ? 0 : -1));
  const cleared: number[] = [];
  const months: MonthRow[] = [];
  let totalInterest = 0,
    totalPaid = 0;
  for (let n = 1; n <= MAX_MONTHS; n++) {
    if (bal.every((b) => b <= 0.005)) break;
    let interest = 0;
    for (let i = 0; i < bal.length; i++) {
      if (bal[i] <= 0.005) continue;
      const x = bal[i] * rate[i];
      bal[i] += x;
      interest += x;
    }
    let left = budget,
      paid = 0;
    // Minimums first.
    for (let i = 0; i < bal.length; i++) {
      if (bal[i] <= 0.005) continue;
      const p = Math.min(bal[i], Math.max(0, debts[i].min), left);
      bal[i] -= p;
      left -= p;
      paid += p;
    }
    // Then everything left to the focus debts in order.
    for (const i of order) {
      if (left <= 0.005) break;
      if (bal[i] <= 0.005) continue;
      const p = Math.min(bal[i], left);
      bal[i] -= p;
      left -= p;
      paid += p;
    }
    for (let i = 0; i < bal.length; i++) {
      if (bal[i] <= 0.005 && clearedAt[i] === -1) {
        bal[i] = 0;
        clearedAt[i] = n;
        cleared.push(i);
      }
    }
    totalInterest += interest;
    totalPaid += paid;
    const total = bal.reduce((a, b) => a + Math.max(0, b), 0);
    months.push({ n, paid, interest, balance: total, balances: bal.map((b) => Math.max(0, b)) });
    // Not shrinking: payments do not cover the interest.
    if (paid <= interest + 1e-9 && n > 1) return { months, clearedAt: clearedAt.map((x) => Math.max(0, x)), order: cleared, totalInterest, totalPaid, never: true };
  }
  const never = bal.some((b) => b > 0.005);
  return { months, clearedAt: clearedAt.map((x) => Math.max(0, x)), order: cleared, totalInterest, totalPaid, never };
}
