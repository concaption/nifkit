// Heat exchanger effectiveness-NTU relations (Incropera / Kays and London) and LMTD helpers.
import { solve } from "./if97";

export type Arr = "counter" | "parallel" | "shell1" | "crossUU" | "crossCmaxMixed" | "crossCminMixed";
export const ARRS: Arr[] = ["counter", "parallel", "shell1", "crossUU", "crossCmaxMixed", "crossCminMixed"];

export function effectiveness(arr: Arr, NTU: number, Cr: number): number {
  if (NTU <= 0) return 0;
  if (Cr < 1e-9) return 1 - Math.exp(-NTU);
  switch (arr) {
    case "parallel":
      return (1 - Math.exp(-NTU * (1 + Cr))) / (1 + Cr);
    case "counter":
      if (Math.abs(1 - Cr) < 1e-9) return NTU / (1 + NTU);
      return (1 - Math.exp(-NTU * (1 - Cr))) / (1 - Cr * Math.exp(-NTU * (1 - Cr)));
    case "shell1": {
      const s = Math.sqrt(1 + Cr * Cr);
      const e = Math.exp(-NTU * s);
      return 2 / (1 + Cr + (s * (1 + e)) / (1 - e));
    }
    case "crossUU":
      return 1 - Math.exp((NTU ** 0.22 / Cr) * (Math.exp(-Cr * NTU ** 0.78) - 1));
    case "crossCmaxMixed":
      return (1 / Cr) * (1 - Math.exp(-Cr * (1 - Math.exp(-NTU))));
    case "crossCminMixed":
      return 1 - Math.exp(-(1 / Cr) * (1 - Math.exp(-Cr * NTU)));
  }
}

/** NTU needed for an effectiveness (numerical inverse). NaN when the arrangement cannot reach it. */
export function ntuFor(arr: Arr, eps: number, Cr: number): number {
  if (!(eps > 0)) return 0;
  const emax = effectiveness(arr, 200, Cr);
  if (eps >= emax * (1 - 1e-9)) return NaN;
  return solve((n) => effectiveness(arr, n, Cr) - eps, 1e-8, 200, { n: 120, log: true });
}

/** Log mean temperature difference for two end differences. */
export function lmtd(d1: number, d2: number): number {
  if (d1 <= 0 || d2 <= 0) return NaN;
  if (Math.abs(d1 - d2) < 1e-9 * Math.max(d1, d2)) return d1;
  return (d1 - d2) / Math.log(d1 / d2);
}
