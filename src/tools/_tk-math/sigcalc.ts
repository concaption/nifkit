// Arithmetic with significant-figure rules. Addition and subtraction keep the least precise decimal place;
// multiplication and division keep the fewest significant figures. Values stay exact (rationals) through the
// whole expression and are rounded once at the end, with each operation's rule shown as a step.
import { fixed, formatSig, mag, parseQ, qadd, qdiv, qmul, qsub, roundToPlace, sigInfo, toDecimal, type Q } from "./dec";

export type SigVal = { v: Q; sf: number; lsd: number; text: string; exact: boolean; byPlace?: boolean };
export type SigStep = { kind: "add" | "mul"; expr: string; raw: string; rounded: string; sf: number; lsd: number };

export class SigError extends Error {}

/** Show a value with the precision its sig-fig info allows. */
export function showSig(x: SigVal): string {
  if (x.exact) return toDecimal(x.v, 12).s;
  if (x.byPlace && Number.isFinite(x.lsd)) {
    const r = roundToPlace(x.v, -x.lsd, "halfUp");
    if (x.lsd < 0) return fixed(r, -x.lsd);
    const s = toDecimal(r, 0).s;
    return x.lsd === 0 && /0$/.test(s) ? s + "." : s;
  }
  if (x.v.n === 0n) return x.lsd < 0 ? fixed(x.v, -x.lsd) : "0";
  return formatSig(x.v, Math.max(1, x.sf)).plain;
}

export function evalSig(src: string, exactIntegers: boolean): { value: SigVal; steps: SigStep[]; last: "add" | "mul" | null } {
  const s = src.replace(/[×·]/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-");
  const toks = s.match(/\d*\.?\d+(?:[eE][+-]?\d+)?\.?|[-+*/()]|\S/g) ?? [];
  let i = 0;
  const steps: SigStep[] = [];
  let last: "add" | "mul" | null = null;

  const leaf = (txt: string): SigVal => {
    const v = parseQ(txt),
      info = sigInfo(txt);
    if (!v || !info) throw new SigError(txt);
    const exact = exactIntegers && /^\d+$/.test(txt);
    return { v, sf: exact ? Infinity : info.count, lsd: exact ? -Infinity : info.lsd, text: txt, exact };
  };
  const combine = (a: SigVal, b: SigVal, op: string): SigVal => {
    let v: Q;
    if (op === "+") v = qadd(a.v, b.v);
    else if (op === "-") v = qsub(a.v, b.v);
    else if (op === "*") v = qmul(a.v, b.v);
    else {
      if (b.v.n === 0n) throw new SigError("div0");
      v = qdiv(a.v, b.v);
    }
    const exact = a.exact && b.exact;
    let sf: number, lsd: number;
    if (op === "+" || op === "-") {
      lsd = Math.max(a.lsd, b.lsd);
      sf = v.n === 0n ? 1 : Number.isFinite(lsd) ? Math.max(1, mag(v) - lsd + 1) : Infinity;
      last = "add";
    } else {
      sf = Math.min(a.sf, b.sf);
      lsd = v.n === 0n || !Number.isFinite(sf) ? -Infinity : mag(v) - sf + 1;
      last = "mul";
    }
    const out: SigVal = { v, sf, lsd, text: "", exact, byPlace: op === "+" || op === "-" };
    out.text = showSig(out);
    steps.push({ kind: op === "+" || op === "-" ? "add" : "mul", expr: `${a.text} ${op === "*" ? "×" : op === "/" ? "÷" : op} ${b.text}`, raw: toDecimal(v, 12).s, rounded: out.text, sf, lsd });
    return out;
  };
  function expr(): SigVal {
    let a = term();
    while (toks[i] === "+" || toks[i] === "-") {
      const op = toks[i++];
      a = combine(a, term(), op);
    }
    return a;
  }
  function term(): SigVal {
    let a = factor();
    while (toks[i] === "*" || toks[i] === "/") {
      const op = toks[i++];
      a = combine(a, factor(), op);
    }
    return a;
  }
  function factor(): SigVal {
    const tk = toks[i++];
    if (tk === undefined) throw new SigError("end");
    if (tk === "-") {
      const a = factor();
      return { ...a, v: { n: -a.v.n, d: a.v.d }, text: `-${a.text}` };
    }
    if (tk === "(") {
      const a = expr();
      if (toks[i++] !== ")") throw new SigError(")");
      return { ...a, text: `(${a.text})` };
    }
    if (/^[\d.]/.test(tk)) return leaf(tk);
    throw new SigError(tk);
  }
  const value = expr();
  if (i < toks.length) throw new SigError(toks[i]);
  return { value, steps, last };
}
