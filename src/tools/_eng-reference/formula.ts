// Chemical formula parser: elements, counts, nested (), [] and {}, hydrate dots (· . * •) with
// leading coefficients ("CuSO4·5H2O"), and a leading coefficient on the whole formula ("2H2O").
import { BY_SYMBOL } from "./elements";

export type Counts = Map<string, number>;
export type ParseError = { code: "empty" | "unknownElement" | "unbalanced" | "unexpected"; detail: string };

const OPEN = "([{";
const CLOSE = ")]}";

function add(into: Counts, from: Counts, mult: number) {
  for (const [k, v] of from) into.set(k, (into.get(k) ?? 0) + v * mult);
}

function parsePart(s: string): Counts {
  let i = 0;
  const readNum = (): number | null => {
    const m = /^\d+(\.\d+)?/.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const group = (close: string | null): Counts => {
    const out: Counts = new Map();
    while (i < s.length) {
      const ch = s[i];
      if (CLOSE.includes(ch)) {
        if (close === null || ch !== close) throw { code: "unbalanced", detail: ch } as ParseError;
        i++;
        return out;
      }
      if (OPEN.includes(ch)) {
        i++;
        const inner = group(CLOSE[OPEN.indexOf(ch)]);
        add(out, inner, readNum() ?? 1);
        continue;
      }
      const m = /^[A-Z][a-z]?/.exec(s.slice(i));
      if (m) {
        const sym = m[0]; // case matters: "Co" is cobalt, "CO" is carbon + oxygen
        if (!BY_SYMBOL[sym]) throw { code: "unknownElement", detail: m[0] } as ParseError;
        i += sym.length;
        const n = readNum() ?? 1;
        out.set(sym, (out.get(sym) ?? 0) + n);
        continue;
      }
      if (/[a-z]/.test(ch)) {
        const w = /^[a-z]+/.exec(s.slice(i))![0];
        throw { code: "unknownElement", detail: w } as ParseError;
      }
      throw { code: "unexpected", detail: ch } as ParseError;
    }
    if (close !== null) throw { code: "unbalanced", detail: OPEN[CLOSE.indexOf(close)] } as ParseError;
    return out;
  };
  return group(null);
}

export function parseFormula(input: string): Counts {
  const clean = input.replace(/\s+/g, "").replace(/[₀-₉]/g, (d) => String(d.charCodeAt(0) - 0x2080));
  if (!clean) throw { code: "empty", detail: "" } as ParseError;
  const total: Counts = new Map();
  for (const part of clean.split(/[·•*.⋅]/)) {
    if (!part) continue;
    const m = /^(\d+(?:\.\d+)?)(?=[A-Z([{])/.exec(part);
    const coef = m ? parseFloat(m[1]) : 1;
    add(total, parsePart(m ? part.slice(m[0].length) : part), coef);
  }
  if (!total.size) throw { code: "empty", detail: "" } as ParseError;
  return total;
}

export function molarMass(counts: Counts) {
  let m = 0;
  for (const [sym, n] of counts) m += BY_SYMBOL[sym].mass * n;
  return m;
}

/** Hill order: C, then H, then the rest alphabetically (alphabetical for everything when there is no C). */
export function hillFormula(counts: Counts) {
  const keys = [...counts.keys()];
  const hasC = counts.has("C");
  keys.sort((a, b) => {
    if (hasC) {
      const r = (k: string) => (k === "C" ? 0 : k === "H" ? 1 : 2);
      if (r(a) !== r(b)) return r(a) - r(b);
    }
    return a.localeCompare(b);
  });
  return keys.map((k) => k + (counts.get(k) === 1 ? "" : +counts.get(k)!.toFixed(4))).join("");
}
