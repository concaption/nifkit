// Rational expressions N/D over multivariate polynomials, built from the parser's AST.
import { Q } from "./rational";
import { type Node } from "./parse";
import { type Poly, pAdd, pConst, pConstVal, pContent, pEq, pIsConst, pIsZero, pMul, pNeg, pPow, pScale, pSub, pVar } from "./poly";

export type Rat = { n: Poly; d: Poly };

export class Unsupported extends Error {
  constructor(public why: string) {
    super(why);
  }
}

function norm(r: Rat): Rat {
  if (pIsZero(r.n)) return { n: new Map(), d: pConst(Q.ONE) };
  if (pIsZero(r.d)) throw new Unsupported("divZero");
  const c = pContent(r.d);
  return { n: pScale(r.n, c.inv()), d: pScale(r.d, c.inv()) };
}

export const rAdd = (a: Rat, b: Rat): Rat => (pEq(a.d, b.d) ? norm({ n: pAdd(a.n, b.n), d: a.d }) : norm({ n: pAdd(pMul(a.n, b.d), pMul(b.n, a.d)), d: pMul(a.d, b.d) }));
export const rNeg = (a: Rat): Rat => ({ n: pNeg(a.n), d: a.d });
export const rSub = (a: Rat, b: Rat) => rAdd(a, rNeg(b));
export const rMul = (a: Rat, b: Rat): Rat => norm({ n: pMul(a.n, b.n), d: pMul(a.d, b.d) });
export function rDiv(a: Rat, b: Rat): Rat {
  if (pIsZero(b.n)) throw new Unsupported("divZero");
  return norm({ n: pMul(a.n, b.d), d: pMul(a.d, b.n) });
}
export function rPow(a: Rat, k: number): Rat {
  if (Math.abs(k) > 64) throw new Unsupported("bigPower");
  if (k >= 0) return norm({ n: pPow(a.n, k), d: pPow(a.d, k) });
  if (pIsZero(a.n)) throw new Unsupported("divZero");
  return norm({ n: pPow(a.d, -k), d: pPow(a.n, -k) });
}
export const rIsPoly = (a: Rat) => pIsConst(a.d);
/** The polynomial a.n / a.d when the denominator is a constant. */
export const rAsPoly = (a: Rat): Poly => pScale(a.n, pConstVal(a.d).inv());
export const rConst = (q: Q): Rat => ({ n: pConst(q), d: pConst(Q.ONE) });

export function fromNode(n: Node): Rat {
  switch (n.k) {
    case "num":
      return rConst(n.v);
    case "var":
      return { n: pVar(n.n), d: pConst(Q.ONE) };
    case "const":
      throw new Unsupported("constant");
    case "fn":
      throw new Unsupported("function");
    case "neg":
      return rNeg(fromNode(n.a));
    case "bin": {
      if (n.op === "^") {
        const e = fromNode(n.b);
        if (!rIsPoly(e) || !pIsConst(e.n)) throw new Unsupported("varExponent");
        const q = pConstVal(rAsPoly(e));
        if (!q.isInt()) throw new Unsupported("fracExponent");
        return rPow(fromNode(n.a), Number(q.n));
      }
      const a = fromNode(n.a);
      const b = fromNode(n.b);
      if (n.op === "+") return rAdd(a, b);
      if (n.op === "-") return rSub(a, b);
      if (n.op === "*") return rMul(a, b);
      return rDiv(a, b);
    }
  }
}

/** True when the node is a single term with no sums inside products or powers (already "expanded"). */
export function isExpandedTerm(n: Node): boolean {
  if (n.k === "num" || n.k === "var") return true;
  if (n.k === "neg") return isExpandedTerm(n.a);
  if (n.k === "bin") {
    if (n.op === "+" || n.op === "-") return false;
    if (n.op === "^") return (n.a.k === "var" || n.a.k === "num") && n.b.k === "num";
    if (n.op === "/") return isExpandedTerm(n.a) && n.b.k === "num";
    return isExpandedTerm(n.a) && isExpandedTerm(n.b);
  }
  return false;
}
/** Top-level additive terms with their signs. */
export function addTerms(n: Node, sign = 1, out: { s: number; n: Node }[] = []): { s: number; n: Node }[] {
  if (n.k === "bin" && (n.op === "+" || n.op === "-")) {
    addTerms(n.a, sign, out);
    addTerms(n.b, n.op === "-" ? -sign : sign, out);
  } else if (n.k === "neg" && n.a.k === "bin" && (n.a.op === "+" || n.a.op === "-")) {
    out.push({ s: sign, n });
  } else out.push({ s: sign, n });
  return out;
}
export const isSumNode = (n: Node) => n.k === "bin" && (n.op === "+" || n.op === "-");

export { pSub };
