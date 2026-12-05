// mathjs loader: one configured instance per (number type, precision, angle unit), loaded on demand.
// Trig functions are wrapped so DEG / RAD / GRAD apply everywhere (worksheet, graph, keypad).
import type { MathJsInstance } from "mathjs";

export type NumMode = "float" | "fraction" | "big";
export type Angle = "deg" | "rad" | "grad";
export type M = MathJsInstance;

type MathModule = typeof import("mathjs");
let modP: Promise<MathModule> | null = null;
export function loadMathModule() {
  if (!modP) modP = import("mathjs");
  return modP;
}

const cache = new Map<string, M>();

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyFn = (...a: any[]) => any;

function primesUpTo(n: number) {
  n = Math.floor(n);
  if (n > 1e7) throw new Error("primes: limit is 10,000,000");
  const sieve = new Uint8Array(n + 1);
  const out: number[] = [];
  for (let i = 2; i <= n; i++) {
    if (sieve[i]) continue;
    out.push(i);
    for (let j = i * i; j <= n; j += i) sieve[j] = 1;
  }
  return out;
}
function isPrimeNum(n: number) {
  if (!Number.isInteger(n) || n < 2) return false;
  if (n % 2 === 0) return n === 2;
  for (let i = 3; i * i <= n; i += 2) if (n % i === 0) return false;
  return true;
}
function primeFactors(n: number) {
  n = Math.floor(Math.abs(n));
  const out: number[] = [];
  for (let p = 2; p * p <= n; p++)
    while (n % p === 0) {
      out.push(p);
      n /= p;
    }
  if (n > 1) out.push(n);
  return out;
}

/** Snap tiny float noise from trig in degree/grad mode: sin(180) = 0, cos(60) = 0.5. */
function snap(r: unknown) {
  if (typeof r !== "number" || !isFinite(r)) return r;
  if (Math.abs(r) < 1e-15) return 0;
  const h = Math.round(r * 2) / 2;
  if (Math.abs(r - h) < 4e-16 * Math.max(1, Math.abs(r))) return h;
  return r;
}

function build(mod: MathModule, num: NumMode, precision: number, angle: Angle): M {
  const cfg: Record<string, unknown> = num === "big" ? { number: "BigNumber", precision } : num === "fraction" ? { number: "Fraction" } : {};
  const m = mod.create(mod.all, cfg) as M;
  const mm = m as any;
  const num1 = (x: unknown) => (typeof x === "number" ? x : Number(mm.number(x)));
  // Helpers and aliases calculator users expect.
  const extras: Record<string, AnyFn> = {
    ln: (x: unknown) => mm.log(x),
    nCr: (n: unknown, k: unknown) => mm.combinations(n, k),
    nPr: (n: unknown, k: unknown) => mm.permutations(n, k),
    root: (x: unknown, n: unknown) => mm.nthRoot(x, n),
    logn: (x: unknown, b: unknown) => mm.log(x, b),
    fact: (x: unknown) => mm.factorial(x),
    primes: (n: unknown) => mm.matrix(primesUpTo(num1(n))),
    primeFactors: (n: unknown) => mm.matrix(primeFactors(num1(n))),
    nextPrime: (n: unknown) => {
      let k = Math.floor(num1(n)) + 1;
      while (!isPrimeNum(k)) k++;
      return k;
    },
    prevPrime: (n: unknown) => {
      let k = Math.ceil(num1(n)) - 1;
      while (k >= 2 && !isPrimeNum(k)) k--;
      if (k < 2) throw new Error("No prime below this number");
      return k;
    },
    rand: () => Math.random(),
    randInt: (a: unknown, b: unknown) => {
      const lo = Math.ceil(num1(a));
      const hi = Math.floor(num1(b));
      return lo + Math.floor(Math.random() * (hi - lo + 1));
    },
  };
  m.import(extras as any, { override: false, silent: true } as any);

  if (angle !== "rad") {
    const k = mm.divide(mm.pi, angle === "deg" ? 180 : 200);
    const kNum = Math.PI / (angle === "deg" ? 180 : 200);
    const toRad = (x: any) => (num === "fraction" && mm.typeOf(x) === "Fraction" ? num1(x) * kNum : mm.multiply(x, k));
    const fromRad = (r: any) => (typeof r === "number" ? r / kNum : mm.divide(r, k));
    const fwd: Record<string, AnyFn> = {};
    const inv: Record<string, AnyFn> = {};
    for (const n of ["sin", "cos", "tan", "sec", "csc", "cot"]) fwd[n] = mm[n];
    for (const n of ["asin", "acos", "atan", "asec", "acsc", "acot"]) inv[n] = mm[n];
    const atan2 = mm.atan2;
    const over: Record<string, unknown> = {};
    for (const [n, f] of Object.entries(fwd)) {
      over[n] = mm.typed(n, {
        "number | BigNumber | Complex | Fraction": (x: any) => snap(f(toRad(x))),
        Unit: (x: any) => f(x),
      });
    }
    for (const [n, f] of Object.entries(inv)) {
      over[n] = mm.typed(n, {
        "number | BigNumber | Complex": (x: any) => snap(fromRad(f(x))),
        Fraction: (x: any) => snap(fromRad(f(num1(x)))),
      });
    }
    over.atan2 = mm.typed("atan2", {
      "any, any": (y: any, x: any) => snap(fromRad(atan2(y, x))),
    });
    m.import(over as any, { override: true });
  }
  return m;
}

export async function getMath(num: NumMode, precision: number, angle: Angle): Promise<M> {
  const key = `${num}|${num === "big" ? precision : 0}|${angle}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const mod = await loadMathModule();
  const m = build(mod, num, precision, angle);
  cache.set(key, m);
  if (cache.size > 8) cache.delete(cache.keys().next().value as string);
  return m;
}

/** Synchronous variant when the module is already loaded (graph redraws). */
export function getMathSync(num: NumMode, precision: number, angle: Angle): M | null {
  const key = `${num}|${num === "big" ? precision : 0}|${angle}`;
  return cache.get(key) ?? null;
}

/** A plain float instance with the given angle unit (graphing, statistics, units). */
export function floatMath(angle: Angle = "rad") {
  return getMath("float", 64, angle);
}

/** Scope view used when an exact or BigNumber evaluation has to fall back to floats: such values read as numbers. */
export class FloatScope {
  constructor(
    private base: Map<string, unknown>,
    private m: M,
  ) {}
  get(k: string) {
    const v = this.base.get(k);
    const t = (this.m as any).typeOf(v);
    return t === "Fraction" || t === "BigNumber" ? Number((this.m as any).number(v)) : v;
  }
  set(k: string, v: unknown) {
    this.base.set(k, v);
    return this;
  }
  has(k: string) {
    return this.base.has(k);
  }
  keys() {
    return this.base.keys();
  }
  delete(k: string) {
    return this.base.delete(k);
  }
  clear() {
    this.base.clear();
  }
  get size() {
    return this.base.size;
  }
  forEach(cb: (v: unknown, k: string) => void) {
    this.base.forEach((v, k) => cb(this.get(k), k));
  }
  entries() {
    return this.base.entries();
  }
  [Symbol.iterator]() {
    return this.base.entries();
  }
}
