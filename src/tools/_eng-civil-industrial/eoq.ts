// Inventory models for eoq-calculator: classic EOQ, EPQ (finite production rate), all-units quantity
// discounts, reorder point and safety stock. No imports (testable in node).

/** Inverse standard normal CDF (Acklam), for service level to z. */
export function zFor(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p <= 1 - pl) {
    const q = p - 0.5;
    const r = q * q;
    return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}

export type EoqInput = {
  /** Annual demand D (units/year). */
  D: number;
  /** Cost per order or setup S. */
  S: number;
  /** Holding: either a fixed cost per unit per year, or a rate i of the unit price (fraction per year). */
  holdMode: "fixed" | "rate";
  H: number;
  i: number;
  /** Unit price (used for purchase cost and rate-based holding). */
  C: number;
  /** "eoq" or "epq" (finite production rate p in units/year). */
  model: "eoq" | "epq";
  p: number;
};

export const holding = (inp: EoqInput, price: number) => (inp.holdMode === "fixed" ? inp.H : inp.i * price);

/** Holding factor: 1 for EOQ, (1 - D/p) for EPQ (average inventory is Qmax/2 with Qmax = Q(1 - D/p)). */
export const hFactor = (inp: EoqInput) => (inp.model === "epq" ? 1 - inp.D / inp.p : 1);

export function eoqQ(inp: EoqInput, price: number): number {
  return Math.sqrt((2 * inp.D * inp.S) / (holding(inp, price) * hFactor(inp)));
}

export type Cost = { Q: number; ordering: number; holdingCost: number; purchase: number; total: number };
export function costAt(inp: EoqInput, Q: number, price: number, safety = 0): Cost {
  const ordering = (inp.D / Q) * inp.S;
  const h = holding(inp, price);
  const holdingCost = (Q / 2) * hFactor(inp) * h + safety * h;
  const purchase = inp.D * price;
  return { Q, ordering, holdingCost, purchase, total: ordering + holdingCost + purchase };
}

export type Tier = { min: number; price: number };
export type TierEval = { tier: Tier; eoq: number; Q: number; feasible: boolean; adjusted: boolean; cost: Cost | null };

/**
 * All-units discount: for each price tier compute the EOQ at that price; if it falls below the tier minimum, raise Q to
 * the minimum; if it is above the next tier's minimum the tier is skipped (a cheaper tier covers that quantity).
 */
export function discounts(inp: EoqInput, tiers: Tier[], safety = 0): { evals: TierEval[]; best: TierEval | null } {
  const ts = [...tiers].filter((t) => t.min >= 0 && t.price > 0).sort((a, b) => a.min - b.min);
  const evals: TierEval[] = ts.map((tier, k) => {
    const next = ts[k + 1]?.min ?? Infinity;
    const e = eoqQ(inp, tier.price);
    let Q = e, adjusted = false;
    if (Q < tier.min) {
      Q = tier.min;
      adjusted = true;
    }
    const feasible = Q < next && Q > 0;
    return { tier, eoq: e, Q, feasible, adjusted, cost: feasible ? costAt(inp, Q, tier.price, safety) : null };
  });
  let best: TierEval | null = null;
  for (const e of evals) if (e.cost && (!best || e.cost.total < best.cost!.total - 1e-9)) best = e;
  return { evals, best };
}

export type RopInput = {
  /** Working days per year (to convert annual demand to daily). */
  days: number;
  /** Lead time in days. */
  L: number;
  /** Std dev of daily demand. */
  sd: number;
  /** Std dev of lead time (days). */
  sL: number;
  /** Cycle service level (probability of no stockout per cycle). */
  service: number;
};
export type Rop = { d: number; z: number; sigmaLT: number; SS: number; ROP: number; demandLT: number };
/** Safety stock SS = z·sqrt(L·σd² + d²·σL²); ROP = d·L + SS. */
export function reorderPoint(D: number, r: RopInput): Rop {
  const d = D / r.days;
  const z = Math.max(0, zFor(r.service));
  const sigmaLT = Math.sqrt(r.L * r.sd * r.sd + d * d * r.sL * r.sL);
  const SS = z * sigmaLT;
  return { d, z, sigmaLT, SS, ROP: d * r.L + SS, demandLT: d * r.L };
}
