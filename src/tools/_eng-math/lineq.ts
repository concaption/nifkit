// Parse a system of linear equations written as text ("2x + 3y - z = 5") into an augmented matrix of strings.
import { Q, fracStr, parseFrac, type Frac } from "./field";

export type ParsedSystem = { vars: string[]; rows: string[][] } | { error: string; line: number };

function parseSide(s: string): { coef: Map<string, Frac>; konst: Frac } | null {
  const coef = new Map<string, Frac>();
  let konst = Q.zero;
  const src = s.replace(/−/g, "-").replace(/\s+/g, "");
  if (!src) return { coef, konst };
  const re = /([+-]?)(\d+(?:\.\d+)?(?:\/\d+)?|\.\d+)?\*?([a-zA-Z][a-zA-Z0-9_]*)?/y;
  let i = 0;
  let first = true;
  while (i < src.length) {
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m || m[0] === "" || (!first && !m[1])) return null;
    const [, sign, num, v] = m;
    if (!num && !v) return null;
    let c = num ? parseFrac(num) : Q.one;
    if (!c) return null;
    if (sign === "-") c = Q.neg(c);
    if (v) coef.set(v, Q.add(coef.get(v) ?? Q.zero, c));
    else konst = Q.add(konst, c);
    i = re.lastIndex;
    first = false;
  }
  return { coef, konst };
}

export function parseSystem(text: string): ParsedSystem {
  const lines = text.split(/\r?\n|;/).map((l) => l.trim()).filter(Boolean);
  const eqs: { coef: Map<string, Frac>; rhs: Frac }[] = [];
  const order: string[] = [];
  for (let li = 0; li < lines.length; li++) {
    const parts = lines[li].split("=");
    if (parts.length !== 2) return { error: "e_eq", line: li + 1 };
    const L = parseSide(parts[0]), R = parseSide(parts[1]);
    if (!L || !R) return { error: "e_term", line: li + 1 };
    const coef = new Map(L.coef);
    R.coef.forEach((v, k) => coef.set(k, Q.sub(coef.get(k) ?? Q.zero, v)));
    coef.forEach((_, k) => !order.includes(k) && order.push(k));
    eqs.push({ coef, rhs: Q.sub(R.konst, L.konst) });
  }
  if (!eqs.length) return { error: "e_empty", line: 0 };
  // Natural variable order: x, y, z, w first, then x1, x2... sorted.
  const rank = (v: string) => {
    const base = "xyzwuvabcdst".indexOf(v);
    return base >= 0 && v.length === 1 ? base : 100;
  };
  const vars = [...order].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "en", { numeric: true }));
  return { vars, rows: eqs.map((e) => [...vars.map((v) => fracStr(e.coef.get(v) ?? Q.zero)), fracStr(e.rhs)]) };
}
