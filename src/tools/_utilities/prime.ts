// Primality and factorization with BigInt. Miller-Rabin is deterministic below 3.3e24 (first 13 prime bases);
// above that it is a strong probable-prime test with extra bases. Pollard-Brent factors with a time budget.

const SMALL = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
const DET_LIMIT = 3317044064679887385961981n;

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
  for (const p of SMALL) {
    if (n === p) return true;
    if (n % p === 0n) return false;
  }
  let d = n - 1n,
    s = 0;
  while ((d & 1n) === 0n) {
    d >>= 1n;
    s++;
  }
  const bases = n < DET_LIMIT ? SMALL : [...SMALL, 43n, 47n, 53n, 59n, 61n, 67n, 71n, 73n, 79n, 83n, 89n, 97n];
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

export const isDeterministic = (n: bigint) => n < DET_LIMIT;

function gcd(a: bigint, b: bigint) {
  while (b) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}

function brent(n: bigint, deadline: number): bigint | null {
  if (n % 2n === 0n) return 2n;
  for (let c = 1n; c < 50n; c++) {
    let y = 2n,
      m = 128n,
      g = 1n,
      r = 1n,
      q = 1n,
      x = 0n,
      ys = 0n;
    const f = (v: bigint) => (v * v + c) % n;
    while (g === 1n) {
      x = y;
      for (let i = 0n; i < r; i++) y = f(y);
      let k = 0n;
      while (k < r && g === 1n) {
        ys = y;
        const lim = m < r - k ? m : r - k;
        for (let i = 0n; i < lim; i++) {
          y = f(y);
          q = (q * (x > y ? x - y : y - x)) % n;
        }
        g = gcd(q, n);
        k += m;
        if (performance.now() > deadline) return null;
      }
      r *= 2n;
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

/** Prime factors with exponents. `rest` is a composite part left unfactored when the time budget ran out. */
export function factorize(n: bigint, budgetMs = 1500): { f: [bigint, number][]; rest: bigint | null } {
  const out = new Map<bigint, number>();
  const add = (p: bigint) => out.set(p, (out.get(p) ?? 0) + 1);
  if (n < 0n) n = -n;
  if (n < 2n) return { f: [], rest: null };
  for (const p of [2n, 3n, 5n]) while (n % p === 0n) (add(p), (n /= p));
  // Wheel trial division up to 10^5.
  const inc = [4n, 2n, 4n, 2n, 4n, 6n, 2n, 6n];
  let p = 7n,
    i = 0;
  while (p <= 100000n && p * p <= n) {
    while (n % p === 0n) (add(p), (n /= p));
    p += inc[i++ & 7];
  }
  const deadline = performance.now() + budgetMs;
  let rest: bigint | null = null;
  const stack = n > 1n ? [n] : [];
  while (stack.length) {
    const m = stack.pop()!;
    if (m === 1n) continue;
    if (isPrime(m)) {
      add(m);
      continue;
    }
    const d = brent(m, deadline);
    if (!d) {
      rest = rest ? rest * m : m;
      continue;
    }
    stack.push(d, m / d);
  }
  return { f: [...out].sort((a, b) => (a[0] < b[0] ? -1 : 1)), rest };
}

/** All primes from a to b (segmented sieve). */
export function primesBetween(a: number, b: number) {
  const out: number[] = [];
  const lo = Math.max(2, a);
  if (b < lo) return out;
  const root = Math.floor(Math.sqrt(b));
  const base = new Uint8Array(root + 1);
  const small: number[] = [];
  for (let i = 2; i <= root; i++)
    if (!base[i]) {
      small.push(i);
      for (let j = i * i; j <= root; j += i) base[j] = 1;
    }
  const seg = new Uint8Array(b - lo + 1);
  for (const p of small) for (let j = Math.max(p * p, Math.ceil(lo / p) * p); j <= b; j += p) seg[j - lo] = 1;
  for (let i = 0; i < seg.length; i++) if (!seg[i]) out.push(lo + i);
  return out;
}

export function nextPrime(n: bigint): bigint {
  if (n < 2n) return 2n;
  let k = n + 1n;
  if (k % 2n === 0n && k !== 2n) k++;
  while (!isPrime(k)) k += 2n;
  return k;
}

export function prevPrime(n: bigint): bigint | null {
  if (n <= 2n) return null;
  if (n === 3n) return 2n;
  let k = n - 1n;
  if (k % 2n === 0n) k--;
  while (k > 2n && !isPrime(k)) k -= 2n;
  return k;
}
