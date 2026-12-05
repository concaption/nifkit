// Integer factorization with BigInt: trial division by small primes, Miller-Rabin, then Pollard-Brent rho.
// Miller-Rabin with the first 13 prime bases is deterministic below 3.3e24; above that it is a strong
// probable-prime test with extra bases.
const BASES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
const DET = 3317044064679887385961981n;

export function modpow(b: bigint, e: bigint, m: bigint): bigint {
  let r = 1n;
  b %= m;
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return r;
}

export function isPrime(n: bigint): boolean {
  if (n < 2n) return false;
  for (const p of BASES) {
    if (n === p) return true;
    if (n % p === 0n) return false;
  }
  let d = n - 1n,
    s = 0;
  while ((d & 1n) === 0n) {
    d >>= 1n;
    s++;
  }
  const bases = n < DET ? BASES : [...BASES, 43n, 47n, 53n, 59n, 61n, 67n, 71n, 73n, 79n, 83n, 89n, 97n];
  outer: for (const a of bases) {
    let x = modpow(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    for (let r = 1; r < s; r++) {
      x = (x * x) % n;
      if (x === n - 1n) continue outer;
    }
    return false;
  }
  return true;
}

const gcd = (a: bigint, b: bigint) => {
  while (b) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
};

/** One non-trivial factor of composite n (Pollard-Brent). Throws "timeout" past the deadline. */
function rho(n: bigint, deadline: number): bigint {
  if (n % 2n === 0n) return 2n;
  for (let c = 1n; ; c++) {
    let y = 2n,
      r = 1,
      q = 1n,
      g = 1n,
      x = 0n,
      ys = 0n;
    const m = 128;
    const f = (v: bigint) => (v * v + c) % n;
    do {
      x = y;
      for (let i = 0; i < r; i++) y = f(y);
      let k = 0;
      do {
        ys = y;
        for (let i = 0; i < Math.min(m, r - k); i++) {
          y = f(y);
          q = (q * (x > y ? x - y : y - x)) % n;
        }
        g = gcd(q, n);
        k += m;
        if (Date.now() > deadline) throw new Error("timeout");
      } while (k < r && g === 1n);
      r *= 2;
    } while (g === 1n);
    if (g === n) {
      do {
        ys = f(ys);
        g = gcd(x > ys ? x - ys : ys - x, n);
      } while (g === 1n);
    }
    if (g !== n) return g;
  }
}

/** Prime factors with exponents, ascending. */
export function factorize(n: bigint, budgetMs = 20000): [bigint, number][] {
  const deadline = Date.now() + budgetMs;
  const out = new Map<bigint, number>();
  const add = (p: bigint) => out.set(p, (out.get(p) ?? 0) + 1);
  for (let p = 2n; p < 1000n; p += p === 2n ? 1n : 2n) {
    if (p * p > n) break;
    while (n % p === 0n) {
      add(p);
      n /= p;
    }
  }
  const stack = n > 1n ? [n] : [];
  while (stack.length) {
    const x = stack.pop()!;
    if (x === 1n) continue;
    if (isPrime(x)) {
      add(x);
      continue;
    }
    // Perfect squares make rho slow; peel them first.
    const r = isqrt(x);
    if (r * r === x) {
      stack.push(r, r);
      continue;
    }
    const d = rho(x, deadline);
    stack.push(d, x / d);
  }
  return [...out.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

export function isqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = n,
    y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2n;
  }
  return x;
}
