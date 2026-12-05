// Minimal complex arithmetic for the control and signals tools. Plain objects, no classes.
export type C = { re: number; im: number };

export const cx = (re: number, im = 0): C => ({ re, im });
export const cadd = (a: C, b: C): C => ({ re: a.re + b.re, im: a.im + b.im });
export const csub = (a: C, b: C): C => ({ re: a.re - b.re, im: a.im - b.im });
export const cmul = (a: C, b: C): C => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
export const cscale = (a: C, k: number): C => ({ re: a.re * k, im: a.im * k });
export const cneg = (a: C): C => ({ re: -a.re, im: -a.im });
export const cconj = (a: C): C => ({ re: a.re, im: -a.im });
export const cabs = (a: C): number => Math.hypot(a.re, a.im);
export const carg = (a: C): number => Math.atan2(a.im, a.re);
export const cpolar = (r: number, th: number): C => ({ re: r * Math.cos(th), im: r * Math.sin(th) });
export const cexp = (a: C): C => cpolar(Math.exp(a.re), a.im);

/** Division with Smith's scaling (no overflow for large magnitudes). */
export function cdiv(a: C, b: C): C {
  if (Math.abs(b.re) >= Math.abs(b.im)) {
    if (b.re === 0) return { re: a.re / 0, im: a.im / 0 };
    const r = b.im / b.re, d = b.re + b.im * r;
    return { re: (a.re + a.im * r) / d, im: (a.im - a.re * r) / d };
  }
  const r = b.re / b.im, d = b.re * r + b.im;
  return { re: (a.re * r + a.im) / d, im: (a.im * r - a.re) / d };
}

/** Integer power by repeated squaring. */
export function cpowi(a: C, n: number): C {
  let r = cx(1), b = a, k = Math.abs(n);
  while (k > 0) {
    if (k & 1) r = cmul(r, b);
    b = cmul(b, b);
    k >>= 1;
  }
  return n < 0 ? cdiv(cx(1), r) : r;
}

/** Round to `d` significant digits and drop float noise. */
export function num(v: number, d = 4): string {
  if (!Number.isFinite(v)) return v > 0 ? "∞" : v < 0 ? "-∞" : "NaN";
  if (v === 0 || Math.abs(v) < 1e-12) return "0";
  const a = Math.abs(v);
  if (a >= 1e7 || a < 1e-4) {
    const s = v.toExponential(d - 1);
    const [m, e] = s.split("e");
    return `${+m}e${+e}`;
  }
  return String(+v.toPrecision(d));
}

/** "a + bj" with tiny parts suppressed relative to the magnitude. */
export function fmtC(z: C, d = 4, unit = "j"): string {
  const m = Math.max(1e-300, cabs(z));
  const re = Math.abs(z.re) < 1e-9 * m ? 0 : z.re;
  const im = Math.abs(z.im) < 1e-9 * m ? 0 : z.im;
  if (im === 0) return num(re, d);
  const ims = num(Math.abs(im), d);
  const imPart = (ims === "1" ? "" : ims) + unit;
  if (re === 0) return (im < 0 ? "-" : "") + imPart;
  return `${num(re, d)} ${im < 0 ? "-" : "+"} ${imPart}`;
}
