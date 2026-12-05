// Integer helpers (BigInt) for the math tools.
export function gcd(a: bigint, b: bigint): bigint {
  if (a < 0n) a = -a;
  if (b < 0n) b = -b;
  while (b) [a, b] = [b, a % b];
  return a;
}
export const lcm = (a: bigint, b: bigint): bigint => (a === 0n || b === 0n ? 0n : ((a < 0n ? -a : a) / gcd(a, b)) * (b < 0n ? -b : b));

/** Parse an integer (allowing digit grouping with spaces, commas, underscores). null if not an integer. */
export function parseBig(s: string): bigint | null {
  const x = s.trim().replace(/[\s,_']/g, "");
  if (!/^[+-]?\d+$/.test(x)) return null;
  return BigInt(x);
}

/** Split a list like "12, 18 24\n30" into tokens. */
export const tokens = (s: string) => s.split(/[\s,;|]+/).filter(Boolean);

/** Group digits for display. */
export const group = (n: bigint) => n.toLocaleString();
