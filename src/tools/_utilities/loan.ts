// Amortization math shared by the loan and EMI calculators.
export type Row = { n: number; payment: number; principal: number; interest: number; balance: number };

/** Level payment for a loan of `p` at periodic rate `i` over `n` periods. */
export function payment(p: number, i: number, n: number) {
  if (n <= 0) return NaN;
  if (i === 0) return p / n;
  return (p * i) / (1 - Math.pow(1 + i, -n));
}

/** Full schedule with an optional extra principal payment each period. Stops when paid off. */
export function schedule(p: number, i: number, n: number, extra = 0): Row[] {
  const pay = payment(p, i, n);
  const rows: Row[] = [];
  let bal = p;
  for (let k = 1; k <= n + 1 && bal > 1e-9 && k <= 12000; k++) {
    const interest = bal * i;
    let principal = pay - interest + extra;
    if (principal > bal) principal = bal;
    bal -= principal;
    rows.push({ n: k, payment: principal + interest, principal, interest, balance: Math.max(0, bal) });
  }
  return rows;
}
