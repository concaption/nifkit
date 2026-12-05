// Number helpers shared by the utilities-2 calculators.

/** Parse a user-typed number. Accepts "1,234.5", "1 234,5" is not supported (ambiguous). Empty -> NaN. */
export function num(s: string | number | null | undefined): number {
  if (typeof s === "number") return s;
  if (s == null) return NaN;
  const t = s.trim().replace(/[\s_]/g, "").replace(/,(?=\d{3}(\D|$))/g, "");
  if (!t) return NaN;
  return Number(t);
}

/** Locale number with up to `d` fraction digits; "-" for non-finite. */
export function nf(x: number, d = 6): string {
  if (!isFinite(x)) return "-";
  return x.toLocaleString(undefined, { maximumFractionDigits: d });
}

/** Fixed fraction digits, locale grouping. */
export function nfx(x: number, d = 2): string {
  if (!isFinite(x)) return "-";
  return x.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function gcdBig(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
}

export function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

/** Cryptographically secure integer in [0, n). */
export function randInt(n: number): number {
  if (n <= 1) return 0;
  const max = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < max) return buf[0] % n;
  }
}

/** Secure Fisher-Yates shuffle (returns a new array). */
export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Pad to 2 digits. */
export const p2 = (n: number) => String(Math.floor(n)).padStart(2, "0");

/** Clock-style duration: [-]H:MM:SS, with optional centiseconds. */
export function clock(ms: number, cs = false): string {
  const neg = ms < 0;
  ms = Math.abs(ms);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const c = Math.floor((ms % 1000) / 10);
  const base = h ? `${h}:${p2(m)}:${p2(s)}` : `${p2(m)}:${p2(s)}`;
  return (neg ? "-" : "") + base + (cs ? `.${p2(c)}` : "");
}
