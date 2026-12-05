// Complex numbers for the complex number calculator.
export type C = { re: number; im: number };

const num = (s: string) => {
  if (s === "" || s === "+") return 1;
  if (s === "-") return -1;
  return Number(s);
};

/**
 * Parse "3+4i", "3 - 4i", "-2i", "i", "5", "4i+3", "2.5e3-1j", or polar "5∠53.13" / "5 cis 53.13" (degrees),
 * "5∠0.927rad". Returns null when invalid.
 */
export function parseC(raw: string): C | null {
  const s = raw.replace(/\s+/g, "").replace(/[−–]/g, "-").replace(/j/gi, "i").replace(/\*/g, "");
  if (!s) return null;
  const polar = /^([+-]?[\d.]+(?:e[+-]?\d+)?)(?:∠|<|cis|@)([+-]?[\d.]+(?:e[+-]?\d+)?)(°|deg|rad|r)?$/i.exec(s);
  if (polar) {
    const r = Number(polar[1]);
    let th = Number(polar[2]);
    if (!Number.isFinite(r) || !Number.isFinite(th)) return null;
    if (!/^r/i.test(polar[3] ?? "")) th = (th * Math.PI) / 180;
    return { re: r * Math.cos(th), im: r * Math.sin(th) };
  }
  const n = "(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?";
  const parts = s.match(new RegExp(`[+-]?(?:${n})?i|[+-]?${n}`, "gi"));
  if (!parts || parts.join("") !== s) return null;
  let re = 0, im = 0, seenRe = false, seenIm = false;
  for (const p of parts) {
    if (/i$/i.test(p)) {
      if (seenIm) return null;
      seenIm = true;
      im = num(p.slice(0, -1));
    } else {
      if (seenRe) return null;
      seenRe = true;
      re = Number(p);
    }
  }
  if (!Number.isFinite(re) || !Number.isFinite(im)) return null;
  return { re, im };
}

export const add = (a: C, b: C): C => ({ re: a.re + b.re, im: a.im + b.im });
export const sub = (a: C, b: C): C => ({ re: a.re - b.re, im: a.im - b.im });
export const mul = (a: C, b: C): C => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
export function div(a: C, b: C): C {
  const d = b.re * b.re + b.im * b.im;
  return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
}
export const abs = (a: C) => Math.hypot(a.re, a.im);
export const arg = (a: C) => Math.atan2(a.im, a.re);
export const conj = (a: C): C => ({ re: a.re, im: -a.im });
export const fromPolar = (r: number, th: number): C => ({ re: r * Math.cos(th), im: r * Math.sin(th) });

/** De Moivre power for real exponent (principal value). */
export function pow(a: C, n: number): C {
  if (a.re === 0 && a.im === 0) return n === 0 ? { re: 1, im: 0 } : { re: 0, im: 0 };
  if (Number.isInteger(n) && Math.abs(n) <= 64) {
    // Exact-ish repeated multiplication for small integer powers.
    let r: C = { re: 1, im: 0 };
    for (let i = 0; i < Math.abs(n); i++) r = mul(r, a);
    return n < 0 ? div({ re: 1, im: 0 }, r) : r;
  }
  return fromPolar(abs(a) ** n, arg(a) * n);
}

/** All n complex n-th roots. */
export function roots(a: C, n: number): C[] {
  const r = abs(a) ** (1 / n), th = arg(a);
  return Array.from({ length: n }, (_, k) => fromPolar(r, (th + 2 * Math.PI * k) / n));
}

/** Clean display: rounds to `d` decimals and drops -0. */
export function show(z: C, d = 6): string {
  const f = (x: number) => {
    const v = Number(x.toFixed(d));
    return Object.is(v, -0) ? 0 : v;
  };
  const re = f(z.re), im = f(z.im);
  if (!Number.isFinite(re) || !Number.isFinite(im)) return "undefined";
  if (im === 0) return String(re);
  const ai = Math.abs(im) === 1 ? "i" : `${Math.abs(im)}i`;
  if (re === 0) return (im < 0 ? "-" : "") + ai;
  return `${re} ${im < 0 ? "-" : "+"} ${ai}`;
}
export const r6 = (x: number, d = 6) => {
  const v = Number(x.toFixed(d));
  return Object.is(v, -0) ? 0 : v;
};
