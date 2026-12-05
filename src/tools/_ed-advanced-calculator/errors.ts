// Maps library error messages to plain-language explanations (strings come from the tool's `t`).
import { fmt } from "../kit";

export function explain(e: unknown, t: Record<string, string>): string {
  const msg = e instanceof Error ? e.message : String(e);
  let m: RegExpMatchArray | null;
  if ((m = msg.match(/Undefined symbol (\S+)/))) return fmt(t.errUndefinedSymbol, { name: m[1] });
  if ((m = msg.match(/Undefined function (\S+)/))) return fmt(t.errUndefinedFunction, { name: m[1] });
  if (/Unexpected end of expression/i.test(msg)) return t.errEnd;
  if (/Parenthesis \) expected|Parenthesis \] expected|Unexpected end of matrix/i.test(msg)) return t.errParen;
  if ((m = msg.match(/Too (many|few) arguments in function (\w+)/))) return fmt(t.errArgs, { name: m[2] });
  if (/Wrong number of arguments|Too (many|few) arguments/i.test(msg)) return fmt(t.errArgs, { name: "?" });
  if (/Value expected/i.test(msg)) return t.errValue;
  if (/Unexpected operator/i.test(msg)) return t.errOperator;
  if (/Unexpected type of argument/i.test(msg)) return t.errType;
  if (/Dimension mismatch|dimensions? (do not|don't) match|Matrix dimensions/i.test(msg)) return t.errDims;
  if (/Units do not match|Cannot convert|is no angle|not compatible/i.test(msg)) return t.errUnits;
  if (/determinant is zero|singular/i.test(msg)) return t.errSingular;
  if (/must be square|square matrix/i.test(msg)) return t.errSquare;
  if (/Unexpected character|Syntax error|Invalid|Unexpected part/i.test(msg)) return t.errSyntax;
  if (/Integer .*expected|must be an integer|non-negative integer/i.test(msg)) return t.errInteger;
  if (/took too long|timeout/i.test(msg)) return t.errTimeout;
  if (/primes: limit/.test(msg)) return t.errPrimeLimit;
  if (/division by zero/i.test(msg)) return t.errDivZero;
  return fmt(t.errGeneric, { msg: msg.slice(0, 160) });
}
