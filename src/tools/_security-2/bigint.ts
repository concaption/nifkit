// BigInt number theory for the RSA and Shor tools.

export function modPow(b: bigint, e: bigint, m: bigint): bigint {
  if (m === 1n) return 0n;
  let r = 1n;
  b %= m;
  if (b < 0n) b += m;
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    e >>= 1n;
    b = (b * b) % m;
  }
  return r;
}

export function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
}

export function modInv(a: bigint, m: bigint): bigint | null {
  let [old_r, r] = [((a % m) + m) % m, m];
  let [old_s, s] = [1n, 0n];
  while (r) {
    const q = old_r / r;
    [old_r, r] = [r, old_r - q * r];
    [old_s, s] = [s, old_s - q * s];
  }
  if (old_r !== 1n) return null;
  return ((old_s % m) + m) % m;
}

export function isqrt(n: bigint): bigint {
  if (n < 0n) throw new Error("negative");
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2) + 1);
  let y = (x + n / x) >> 1n;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1n;
  }
  return x;
}

export const bitLen = (n: bigint) => (n <= 0n ? 0 : n.toString(2).length);

export function randomBig(bits: number): bigint {
  const bytes = crypto.getRandomValues(new Uint8Array(Math.ceil(bits / 8)));
  let v = 0n;
  for (const b of bytes) v = (v << 8n) | BigInt(b);
  const extra = bytes.length * 8 - bits;
  return v >> BigInt(extra);
}
export function randomBelow(n: bigint): bigint {
  const bits = bitLen(n);
  for (;;) {
    const v = randomBig(bits);
    if (v < n) return v;
  }
}

const SMALL = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n, 43n, 47n];
export function isProbablePrime(n: bigint, rounds = 24): boolean {
  if (n < 2n) return false;
  for (const p of SMALL) {
    if (n === p) return true;
    if (n % p === 0n) return false;
  }
  let d = n - 1n;
  let s = 0;
  while (!(d & 1n)) {
    d >>= 1n;
    s++;
  }
  outer: for (let i = 0; i < rounds; i++) {
    const a = i < SMALL.length ? SMALL[i] : 2n + randomBelow(n - 3n);
    let x = modPow(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    for (let r = 1; r < s; r++) {
      x = (x * x) % n;
      if (x === n - 1n) continue outer;
    }
    return false;
  }
  return true;
}

export function randomPrime(bits: number): bigint {
  for (;;) {
    let c = randomBig(bits) | (1n << BigInt(bits - 1)) | 1n;
    if (bits > 2) c |= 1n << BigInt(bits - 2);
    if (isProbablePrime(c)) return c;
  }
}

export function nextPrime(n: bigint): bigint {
  let c = n | 1n;
  while (!isProbablePrime(c)) c += 2n;
  return c;
}

/** Pollard's rho (Brent). Returns a non-trivial factor or null after `limit` steps. */
export function pollardRho(n: bigint, limit = 2_000_000): bigint | null {
  if (n % 2n === 0n) return 2n;
  for (let c = 1n; c < 20n; c++) {
    let y = 2n;
    let r = 1;
    let q = 1n;
    let g = 1n;
    let x = y;
    let ys = y;
    let steps = 0;
    const m = 128;
    const f = (v: bigint) => (v * v + c) % n;
    while (g === 1n) {
      x = y;
      for (let i = 0; i < r; i++) y = f(y);
      let k = 0;
      while (k < r && g === 1n) {
        ys = y;
        for (let i = 0; i < Math.min(m, r - k); i++) {
          y = f(y);
          q = (q * (x > y ? x - y : y - x)) % n;
        }
        g = gcd(q, n);
        k += m;
      }
      r *= 2;
      steps += r;
      if (steps > limit) return null;
    }
    if (g === n) {
      do {
        ys = f(ys);
        g = gcd(x > ys ? x - ys : ys - x, n);
      } while (g === 1n);
    }
    if (g !== n) return g;
  }
  return null;
}

/** Fermat's method: fast when p and q are close. Returns [p, q] or null after `limit` steps. */
export function fermat(n: bigint, limit = 100_000): [bigint, bigint] | null {
  if (n % 2n === 0n) return [2n, n / 2n];
  let a = isqrt(n);
  if (a * a < n) a++;
  for (let i = 0; i < limit; i++) {
    const b2 = a * a - n;
    const b = isqrt(b2);
    if (b * b === b2) return [a - b, a + b];
    a++;
  }
  return null;
}

/** Trial division by small primes. */
export function smallFactor(n: bigint, bound = 100000): bigint | null {
  if (n % 2n === 0n) return 2n;
  for (let p = 3n; p <= BigInt(bound) && p * p <= n; p += 2n) if (n % p === 0n) return p;
  return null;
}

/** Continued fraction convergents of x/y. */
export function convergents(x: bigint, y: bigint): [bigint, bigint][] {
  const out: [bigint, bigint][] = [];
  let [h1, h2, k1, k2] = [1n, 0n, 0n, 1n];
  while (y) {
    const a = x / y;
    [x, y] = [y, x - a * y];
    const h = a * h1 + h2;
    const k = a * k1 + k2;
    out.push([h, k]);
    [h2, h1, k2, k1] = [h1, h, k1, k];
  }
  return out;
}

export function primesUpTo(n: number): number[] {
  const sieve = new Uint8Array(n + 1);
  const out: number[] = [];
  for (let i = 2; i <= n; i++) {
    if (sieve[i]) continue;
    out.push(i);
    for (let j = i * i; j <= n; j += i) sieve[j] = 1;
  }
  return out;
}
