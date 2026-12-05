// Active filter design math: Butterworth, Chebyshev I and Bessel prototypes, order from a spec,
// LP/HP/BP transformation into second-order sections, and Sallen-Key / MFB component values.
import { type C, cabs, cadd, cdiv, cmul, cx, eNearest, type ESeries } from "./num";

export type Family = "butter" | "cheby" | "bessel";
export type Response = "lp" | "hp" | "bp";
/** Second-order section (w0 normalized, Q) or first-order (q = 0, w0 = real pole magnitude). */
export type Section = { w0: number; q: number };

/** Polynomial roots by Durand-Kerner. coeffs highest power first, monic not required. */
export function polyRoots(coeffs: number[]): C[] {
  const n = coeffs.length - 1;
  const a = coeffs.map((c) => c / coeffs[0]);
  let z: C[] = Array.from({ length: n }, (_, k) => {
    const r = 0.4 + 0.9 * Math.cos(k);
    const th = (2 * Math.PI * k) / n + 0.4;
    return cx(r * Math.cos(th), r * Math.sin(th));
  });
  const ev = (s: C) => a.reduce<C>((acc, c) => cadd(cmul(acc, s), cx(c)), cx(0));
  for (let it = 0; it < 500; it++) {
    let delta = 0;
    z = z.map((zi, i) => {
      let den = cx(1);
      z.forEach((zj, j) => {
        if (j !== i) den = cmul(den, cadd(zi, cx(-zj.re, -zj.im)));
      });
      const step = cdiv(ev(zi), den);
      delta = Math.max(delta, cabs(step));
      return cadd(zi, cx(-step.re, -step.im));
    });
    if (delta < 1e-14) break;
  }
  return z;
}

function factorial(n: number) {
  let f = 1;
  for (let i = 2; i <= n; i++) f *= i;
  return f;
}

/** Normalized low-pass prototype poles (left half plane). Butterworth/Bessel: -3 dB at w = 1; Chebyshev: ripple edge at w = 1. */
export function prototypePoles(fam: Family, n: number, rippleDb = 1): C[] {
  if (fam === "butter") {
    return Array.from({ length: n }, (_, k) => {
      const th = (Math.PI * (2 * k + 1)) / (2 * n) + Math.PI / 2;
      return cx(Math.cos(th), Math.sin(th));
    });
  }
  if (fam === "cheby") {
    const eps = Math.sqrt(10 ** (rippleDb / 10) - 1);
    const mu = Math.asinh(1 / eps) / n;
    return Array.from({ length: n }, (_, k) => {
      const th = (Math.PI * (2 * k + 1)) / (2 * n);
      return cx(-Math.sinh(mu) * Math.sin(th), Math.cosh(mu) * Math.cos(th));
    });
  }
  // Bessel: reverse Bessel polynomial, then scale to -3 dB at w = 1
  const coeffs: number[] = [];
  for (let k = n; k >= 0; k--) coeffs.push(factorial(2 * n - k) / (2 ** (n - k) * factorial(k) * factorial(n - k)));
  const roots = polyRoots(coeffs);
  const mag = (w: number) => {
    let m = 1;
    for (const p of roots) m *= cabs(p) / Math.hypot(p.re, w - p.im);
    return m;
  };
  let lo = 0.01,
    hi = 10;
  for (let i = 0; i < 200; i++) {
    const mid = Math.sqrt(lo * hi);
    if (mag(mid) > Math.SQRT1_2) lo = mid;
    else hi = mid;
  }
  const w3 = Math.sqrt(lo * hi);
  return roots.map((p) => cx(p.re / w3, p.im / w3));
}

/** Group poles into sections, sorted by Q ascending (lowest Q first is the usual cascade order). */
export function toSections(poles: C[]): Section[] {
  const out: Section[] = [];
  for (const p of poles) {
    if (Math.abs(p.im) < 1e-9) out.push({ w0: -p.re, q: 0 });
    else if (p.im > 0) {
      const w0 = cabs(p);
      out.push({ w0, q: w0 / (-2 * p.re) });
    }
  }
  return out.sort((a, b) => a.q - b.q);
}

/** Low-pass prototype magnitude, unity DC gain. Chebyshev even order has passband max 0 dB at the ripple peaks. */
export function protoMag(poles: C[], w: number, fam: Family, n: number, rippleDb: number) {
  let m = 1;
  for (const p of poles) m *= cabs(p) / Math.hypot(p.re, w - p.im);
  if (fam === "cheby" && n % 2 === 0) m /= 10 ** (rippleDb / 20);
  return m;
}

/** Minimum order from a spec. ratio = stopband edge / passband edge (>1 after LP/HP mapping). */
export function minOrder(fam: Family, ap: number, as: number, ratio: number): number {
  if (!(ratio > 1) || !(as > ap) || !(ap > 0)) return NaN;
  const d = (10 ** (as / 10) - 1) / (10 ** (ap / 10) - 1);
  if (fam === "butter") return Math.ceil(Math.log10(d) / (2 * Math.log10(ratio)) - 1e-9);
  if (fam === "cheby") return Math.ceil(Math.acosh(Math.sqrt(d)) / Math.acosh(ratio) - 1e-9);
  for (let n = 1; n <= 10; n++) {
    const poles = prototypePoles("bessel", n);
    const wp = besselEdge(poles, ap);
    const att = -20 * Math.log10(protoMag(poles, wp * ratio, "bessel", n, 0));
    if (att >= as) return n;
  }
  return NaN;
}

/** Normalized frequency (of a -3 dB prototype) where the attenuation equals ap dB. */
export function besselEdge(poles: C[], ap: number) {
  const target = 10 ** (-ap / 20);
  let lo = 1e-4,
    hi = 10;
  for (let i = 0; i < 200; i++) {
    const mid = Math.sqrt(lo * hi);
    let m = 1;
    for (const p of poles) m *= cabs(p) / Math.hypot(p.re, mid - p.im);
    if (m > target) lo = mid;
    else hi = mid;
  }
  return Math.sqrt(lo * hi);
}

/** Butterworth: normalized passband edge for ap dB (prototype is -3 dB at 1). */
export const butterEdge = (n: number, ap: number) => (10 ** (ap / 10) - 1) ** (1 / (2 * n));

/* ------------------------------------------------------------ realised stages ------------------------------------------------------------ */

export type StageKind = "lp1" | "hp1" | "lp2" | "hp2" | "bp2";
export type Topology = "sk" | "mfb";
export type Stage = {
  kind: StageKind;
  f0: number; // Hz, target
  q: number; // target (0 for first order)
  gain: number; // target passband (or centre) gain magnitude of this stage
  parts: { name: string; ideal: number; value: number; unit: "Ω" | "F" }[];
  actualF0: number;
  actualQ: number;
  actualGain: number;
  inverting: boolean;
};

const round = (v: number, s: ESeries | "none") => (s === "none" ? v : eNearest(v, s).closest);
const capRound = (v: number, s: ESeries | "none") => (s === "none" ? v : eNearest(v, s === "E3" || s === "E6" ? s : "E12").closest);

/**
 * Design one stage. cBase is the starting capacitor value; resistors are rounded to rSeries, extra
 * capacitors to E12 (or E6/E3 when those are chosen). Actual f0/Q/gain come from the rounded parts.
 */
export function designStage(kind: StageKind, topo: Topology, f0: number, q: number, cBase: number, rSeries: ESeries | "none"): Stage {
  const w0 = 2 * Math.PI * f0;
  const C0 = cBase;
  if (kind === "lp1" || kind === "hp1") {
    const r = 1 / (w0 * C0);
    const rr = round(r, rSeries);
    return { kind, f0, q: 0, gain: 1, parts: [{ name: "R1", ideal: r, value: rr, unit: "Ω" }, { name: "C1", ideal: C0, value: C0, unit: "F" }], actualF0: 1 / (2 * Math.PI * rr * C0), actualQ: 0, actualGain: 1, inverting: false };
  }
  if (kind === "bp2") {
    // MFB band-pass, C1 = C2 = C, centre gain K = 1 (or 2Q^2 - 0.5 if Q is low)
    const C = C0;
    const K = Math.min(1, 2 * q * q * 0.9);
    const r1 = q / (w0 * C * K);
    const r2 = q / (w0 * C * (2 * q * q - K));
    const r3 = (2 * q) / (w0 * C);
    const [a, b, c] = [round(r1, rSeries), round(r2, rSeries), round(r3, rSeries)];
    const wA = Math.sqrt((1 / a + 1 / b) / (c * C * C));
    const qA = (wA * c * C) / 2;
    return {
      kind,
      f0,
      q,
      gain: K,
      parts: [
        { name: "R1", ideal: r1, value: a, unit: "Ω" },
        { name: "R2", ideal: r2, value: b, unit: "Ω" },
        { name: "R3", ideal: r3, value: c, unit: "Ω" },
        { name: "C1", ideal: C, value: C, unit: "F" },
        { name: "C2", ideal: C, value: C, unit: "F" },
      ],
      actualF0: wA / (2 * Math.PI),
      actualQ: qA,
      actualGain: c / (2 * a),
      inverting: true,
    };
  }
  if (kind === "lp2" && topo === "sk") {
    // unity gain Sallen-Key low-pass: C2 (to ground) = C, C1 (feedback) >= 4Q^2 C
    const c2 = C0;
    let c1 = capRound(4 * q * q * c2 * 1.05, rSeries);
    if (c1 < 4 * q * q * c2) c1 = capRound(4 * q * q * c2 * 1.6, rSeries);
    const S = 1 / (q * w0 * c2);
    const P = 1 / (w0 * w0 * c1 * c2);
    const disc = Math.sqrt(Math.max(0, S * S - 4 * P));
    const r1 = (S + disc) / 2,
      r2 = (S - disc) / 2;
    const [a, b] = [round(r1, rSeries), round(r2, rSeries)];
    const wA = 1 / Math.sqrt(a * b * c1 * c2);
    const qA = Math.sqrt(a * b * c1 * c2) / (c2 * (a + b));
    return {
      kind,
      f0,
      q,
      gain: 1,
      parts: [
        { name: "R1", ideal: r1, value: a, unit: "Ω" },
        { name: "R2", ideal: r2, value: b, unit: "Ω" },
        { name: "C1", ideal: c1, value: c1, unit: "F" },
        { name: "C2", ideal: c2, value: c2, unit: "F" },
      ],
      actualF0: wA / (2 * Math.PI),
      actualQ: qA,
      actualGain: 1,
      inverting: false,
    };
  }
  if (kind === "hp2" && topo === "sk") {
    // unity gain Sallen-Key high-pass, equal C: R1 (to output) = 1/(2 Q w0 C), R2 (to ground) = 2Q/(w0 C)
    const C = C0;
    const r1 = 1 / (2 * q * w0 * C),
      r2 = (2 * q) / (w0 * C);
    const [a, b] = [round(r1, rSeries), round(r2, rSeries)];
    const wA = 1 / (C * Math.sqrt(a * b));
    const qA = Math.sqrt(b / a) / 2;
    return {
      kind,
      f0,
      q,
      gain: 1,
      parts: [
        { name: "R1", ideal: r1, value: a, unit: "Ω" },
        { name: "R2", ideal: r2, value: b, unit: "Ω" },
        { name: "C1", ideal: C, value: C, unit: "F" },
        { name: "C2", ideal: C, value: C, unit: "F" },
      ],
      actualF0: wA / (2 * Math.PI),
      actualQ: qA,
      actualGain: 1,
      inverting: false,
    };
  }
  if (kind === "lp2") {
    // MFB low-pass, gain -1: C2 (feedback) = C, C1 (to ground) >= 4Q^2 (1+K) C
    const K = 1;
    const cb = C0;
    let ca = capRound(4 * q * q * (1 + K) * cb * 1.05, rSeries);
    if (ca < 4 * q * q * (1 + K) * cb) ca = capRound(4 * q * q * (1 + K) * cb * 1.6, rSeries);
    const disc = Math.sqrt(Math.max(0, ((w0 * ca) / q) ** 2 - 4 * (1 + K) * w0 * w0 * ca * cb));
    const g2 = ((w0 * ca) / q + disc) / (2 * (1 + K));
    const g1 = K * g2;
    const g3 = (w0 * w0 * ca * cb) / g2;
    const [a, b, c] = [round(1 / g1, rSeries), round(1 / g2, rSeries), round(1 / g3, rSeries)];
    const wA = Math.sqrt(1 / (b * c * ca * cb));
    const qA = (wA * ca) / (1 / a + 1 / b + 1 / c);
    return {
      kind,
      f0,
      q,
      gain: K,
      parts: [
        { name: "R1", ideal: 1 / g1, value: a, unit: "Ω" },
        { name: "R2", ideal: 1 / g2, value: b, unit: "Ω" },
        { name: "R3", ideal: 1 / g3, value: c, unit: "Ω" },
        { name: "C1", ideal: ca, value: ca, unit: "F" },
        { name: "C2", ideal: cb, value: cb, unit: "F" },
      ],
      actualF0: wA / (2 * Math.PI),
      actualQ: qA,
      actualGain: b / a,
      inverting: true,
    };
  }
  // MFB high-pass, gain -1: C1 = C3 = C, C2 = C/K, R1 = K/(w0 C Q (2K+1)), R2 = Q(2K+1)/(w0 C)
  const K = 1;
  const C = C0;
  const r1 = K / (w0 * C * q * (2 * K + 1)),
    r2 = (q * (2 * K + 1)) / (w0 * C);
  const [a, b] = [round(r1, rSeries), round(r2, rSeries)];
  const c2 = C / K;
  const wA = Math.sqrt(1 / (a * b * c2 * C));
  const qA = wA / ((1 / b) * ((C + c2 + C) / (c2 * C)));
  return {
    kind,
    f0,
    q,
    gain: K,
    parts: [
      { name: "R1", ideal: r1, value: a, unit: "Ω" },
      { name: "R2", ideal: r2, value: b, unit: "Ω" },
      { name: "C1", ideal: C, value: C, unit: "F" },
      { name: "C2", ideal: c2, value: c2, unit: "F" },
      { name: "C3", ideal: C, value: C, unit: "F" },
    ],
    actualF0: wA / (2 * Math.PI),
    actualQ: qA,
    actualGain: K,
    inverting: true,
  };
}

/** Complex response of one stage (using its actual or target f0/Q/gain). */
export function stageH(kind: StageKind, f0: number, q: number, gain: number, f: number): C {
  const s = cx(0, f / f0);
  if (kind === "lp1") return cdiv(cx(gain), cadd(s, cx(1)));
  if (kind === "hp1") return cdiv(cmul(cx(gain), s), cadd(s, cx(1)));
  const s2 = cmul(s, s);
  const den = cadd(cadd(s2, cmul(s, cx(1 / q))), cx(1));
  if (kind === "lp2") return cdiv(cx(gain), den);
  if (kind === "hp2") return cdiv(cmul(cx(gain), s2), den);
  return cdiv(cmul(cx(gain / q), s), den);
}

/** Map prototype sections to frequency-scaled stage specs for the chosen response. */
export function stageSpecs(resp: Response, protoSecs: Section[], fScale: number, bwHz: number): { kind: StageKind; f0: number; q: number }[] {
  if (resp === "lp") return protoSecs.map((s) => ({ kind: s.q ? "lp2" : "lp1", f0: fScale * s.w0, q: s.q }));
  if (resp === "hp") return protoSecs.map((s) => ({ kind: s.q ? "hp2" : "hp1", f0: fScale / s.w0, q: s.q }));
  // band-pass: LP->BP transformation. Each prototype pole p gives roots of s^2 - p B s + w0^2 = 0.
  const w0 = 1; // normalized centre, scaled by fScale (centre frequency) below
  const B = bwHz / fScale;
  const out: { kind: StageKind; f0: number; q: number }[] = [];
  for (const sec of protoSecs) {
    const im = sec.q ? sec.w0 * Math.sqrt(Math.max(0, 1 - 1 / (4 * sec.q * sec.q))) : 0;
    const re = sec.q ? -sec.w0 / (2 * sec.q) : -sec.w0;
    const poles: C[] = sec.q ? [cx(re, im), cx(re, -im)] : [cx(re, 0)];
    for (const p of poles) {
      const pb = cx(p.re * B, p.im * B);
      const disc = csqrt(cadd(cmul(pb, pb), cx(-4 * w0 * w0)));
      for (const sgn of [1, -1]) {
        const r = cx((pb.re + sgn * disc.re) / 2, (pb.im + sgn * disc.im) / 2);
        if (r.im > 1e-12) {
          const m = cabs(r);
          out.push({ kind: "bp2", f0: fScale * m, q: m / (-2 * r.re) });
        }
      }
    }
  }
  return out.sort((a, b) => a.f0 - b.f0);
}

function csqrt(z: C): C {
  const r = cabs(z);
  const re = Math.sqrt(Math.max(0, (r + z.re) / 2));
  const im = Math.sign(z.im || 1) * Math.sqrt(Math.max(0, (r - z.re) / 2));
  return cx(re, im);
}
