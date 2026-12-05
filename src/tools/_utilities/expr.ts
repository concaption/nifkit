// A small, safe expression evaluator for the scientific calculator (no eval).
// Grammar (Pratt parser): + - | * / mod and implicit multiplication | unary +/- | ^ (right assoc) | postfix ! %
// Functions: sin cos tan asin acos atan sinh cosh tanh asinh acosh atanh ln log log2 sqrt cbrt abs exp
// floor ceil round sign fact, and two-argument nCr(n, r), nPr(n, r), root(x, n), logb(x, base).
// Constants: pi π e phi Ans.

export type Angle = "deg" | "rad";
type Tok = { k: "num"; v: number } | { k: "id"; v: string } | { k: "op"; v: string };

export class CalcError extends Error {}

function tokenize(src: string): Tok[] {
  const s = src.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/√/g, " sqrt ").replace(/π/g, "pi").replace(/²/g, "^2").replace(/³/g, "^3");
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
    if (num) {
      out.push({ k: "num", v: parseFloat(num[0]) });
      i += num[0].length;
      continue;
    }
    const id = /^[a-z_][a-z0-9_]*/i.exec(s.slice(i));
    if (id) {
      out.push({ k: "id", v: id[0].toLowerCase() });
      i += id[0].length;
      continue;
    }
    if ("+-*/^()!%,".includes(ch)) {
      out.push({ k: "op", v: ch });
      i++;
      continue;
    }
    throw new CalcError(`Unexpected "${ch}"`);
  }
  return out;
}

/** Lanczos approximation of the gamma function. */
function gamma(z: number): number {
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  const g = 7;
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  z -= 1;
  let x = c[0];
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}

export function factorial(n: number): number {
  if (Number.isInteger(n)) {
    if (n < 0) throw new CalcError("Factorial of a negative integer");
    if (n > 170) return Infinity;
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  }
  return gamma(n + 1);
}

function choose(n: number, r: number, perm: boolean) {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n) throw new CalcError("nCr / nPr need whole numbers with 0 <= r <= n");
  let out = 1;
  const k = perm ? r : Math.min(r, n - r);
  for (let i = 0; i < k; i++) out = perm ? out * (n - i) : (out * (n - i)) / (i + 1);
  return Math.round(out);
}

export function evaluate(src: string, opts: { angle: Angle; ans: number }): number {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.k === "op" && peek()!.v === v;
  const toRad = (x: number) => (opts.angle === "deg" ? (x * Math.PI) / 180 : x);
  const fromRad = (x: number) => (opts.angle === "deg" ? (x * 180) / Math.PI : x);
  // Exact zeros for sin(180°) etc.
  const clean = (x: number) => (Math.abs(x) < 1e-15 ? 0 : x);

  const F1: Record<string, (x: number) => number> = {
    sin: (x) => clean(Math.sin(toRad(x))),
    cos: (x) => clean(Math.cos(toRad(x))),
    tan: (x) => {
      if (opts.angle === "deg" && Math.abs(((x % 180) + 180) % 180 - 90) < 1e-12) throw new CalcError("tan is undefined here");
      return clean(Math.tan(toRad(x)));
    },
    asin: (x) => fromRad(Math.asin(x)),
    acos: (x) => fromRad(Math.acos(x)),
    atan: (x) => fromRad(Math.atan(x)),
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
    asinh: Math.asinh,
    acosh: Math.acosh,
    atanh: Math.atanh,
    ln: Math.log,
    log: Math.log10,
    log2: Math.log2,
    sqrt: Math.sqrt,
    cbrt: Math.cbrt,
    abs: Math.abs,
    exp: Math.exp,
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    sign: Math.sign,
    fact: factorial,
  };
  const F2: Record<string, (a: number, b: number) => number> = {
    ncr: (a, b) => choose(a, b, false),
    npr: (a, b) => choose(a, b, true),
    root: (x, n) => (x < 0 && Number.isInteger(n) && Math.abs(n) % 2 === 1 ? -Math.pow(-x, 1 / n) : Math.pow(x, 1 / n)),
    logb: (x, b) => Math.log(x) / Math.log(b),
  };
  const CONST: Record<string, number> = { pi: Math.PI, e: Math.E, phi: (1 + Math.sqrt(5)) / 2, ans: opts.ans, tau: 2 * Math.PI };

  // Does the next token start an operand (for implicit multiplication)?
  const startsOperand = () => {
    const t = peek();
    return !!t && (t.k === "num" || t.k === "id" || (t.k === "op" && t.v === "("));
  };

  function primary(): number {
    const t = toks[p++];
    if (!t) throw new CalcError("Incomplete expression");
    if (t.k === "num") return t.v;
    if (t.k === "op" && t.v === "(") {
      const v = expr(0);
      if (isOp(")")) p++;
      // A missing closing bracket at the very end is forgiven.
      else if (p < toks.length) throw new CalcError("Missing )");
      return v;
    }
    if (t.k === "op" && (t.v === "-" || t.v === "+")) {
      const v = expr(3);
      return t.v === "-" ? -v : v;
    }
    if (t.k === "id") {
      if (t.v === "mod") throw new CalcError("mod needs a number before it");
      if (t.v in CONST) return CONST[t.v];
      if (t.v in F2) {
        if (!isOp("(")) throw new CalcError(`${t.v} needs (a, b)`);
        p++;
        const a = expr(0);
        if (!isOp(",")) throw new CalcError(`${t.v} needs two values`);
        p++;
        const b = expr(0);
        if (isOp(")")) p++;
        return F2[t.v](a, b);
      }
      if (t.v in F1) {
        // sin 30 or sin(30); also sin^2(x) is not supported to keep it unambiguous.
        const arg = isOp("(") ? primaryWithPostfix() : expr(3);
        return F1[t.v](arg);
      }
      throw new CalcError(`Unknown name "${t.v}"`);
    }
    throw new CalcError(`Unexpected "${t.v}"`);
  }

  function postfix(v: number): number {
    for (;;) {
      if (isOp("!")) {
        p++;
        v = factorial(v);
      } else if (isOp("%")) {
        p++;
        v = v / 100;
      } else return v;
    }
  }
  function primaryWithPostfix() {
    return postfix(primary());
  }

  // Binding powers: +,- 1 | *,/,mod,implicit 2 | unary 3 | ^ 4 (right)
  function expr(minBp: number): number {
    let lhs = primaryWithPostfix();
    for (;;) {
      const t = peek();
      if (!t) break;
      let op: string | null = null;
      if (t.k === "op" && "+-*/^".includes(t.v)) op = t.v;
      else if (t.k === "id" && t.v === "mod") op = "mod";
      else if (startsOperand()) op = "imp";
      if (!op) break;
      const bp = op === "+" || op === "-" ? 1 : op === "^" ? 4 : 2;
      if (bp < minBp || (bp === minBp && op !== "^")) break;
      if (op !== "imp") p++;
      const rhs = expr(op === "^" ? bp : bp + 0.5);
      switch (op) {
        case "+":
          lhs += rhs;
          break;
        case "-":
          lhs -= rhs;
          break;
        case "*":
        case "imp":
          lhs *= rhs;
          break;
        case "/":
          if (rhs === 0) throw new CalcError("Division by zero");
          lhs /= rhs;
          break;
        case "mod":
          lhs = ((lhs % rhs) + rhs) % rhs;
          break;
        case "^":
          lhs = Math.pow(lhs, rhs);
          break;
      }
    }
    return lhs;
  }

  if (!toks.length) throw new CalcError("Empty");
  const v = expr(0);
  if (p < toks.length) throw new CalcError(`Unexpected "${(toks[p] as { v: unknown }).v}"`);
  return v;
}

/** Format a result: up to 12 significant digits, exponent for very big/small. */
export function show(x: number): string {
  if (Number.isNaN(x)) return "NaN";
  if (!Number.isFinite(x)) return x > 0 ? "∞" : "-∞";
  if (x === 0) return "0";
  const a = Math.abs(x);
  if (a >= 1e15 || a < 1e-10) return x.toExponential(10).replace(/\.?0+e/, "e");
  return String(Number(x.toPrecision(12)));
}
