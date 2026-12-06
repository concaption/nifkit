// Small exact fractions for the inheritance and zakat maths (denominators stay small, so plain numbers are safe).
export type Q = { n: number; d: number };

const gcd = (a: number, b: number): number => {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a || 1;
};
export const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;

export function q(n: number, d = 1): Q {
  if (d < 0) (n = -n), (d = -d);
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}
export const ZERO = q(0);
export const ONE = q(1);
export const add = (a: Q, b: Q) => q(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Q, b: Q) => q(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d);
export const div = (a: Q, b: Q) => q(a.n * b.d, a.d * b.n);
export const cmp = (a: Q, b: Q) => a.n * b.d - b.n * a.d;
export const sum = (xs: Q[]) => xs.reduce(add, ZERO);
export const isZero = (a: Q) => a.n === 0;
export const val = (a: Q) => a.n / a.d;
export const str = (a: Q) => (a.d === 1 ? String(a.n) : `${a.n}/${a.d}`);
export const max = (...xs: Q[]) => xs.reduce((m, x) => (cmp(x, m) > 0 ? x : m));
