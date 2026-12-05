// Turns any mathjs value into display text and (optionally) TeX, in the chosen result format.
import type { M } from "./math";

export type ResultFormat = "decimal" | "fraction" | "sci" | "eng";
export type FormatOpts = { fmt: ResultFormat; digits: number };

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Best rational approximation p/q of x with q <= maxDen, or null when none is within tolerance. */
export function toFraction(x: number, maxDen = 1e7, tol = 1e-12): [number, number] | null {
  if (!isFinite(x)) return null;
  if (Number.isInteger(x)) return [x, 1];
  const sign = x < 0 ? -1 : 1;
  let v = Math.abs(x);
  let h0 = 0,
    h1 = 1,
    k0 = 1,
    k1 = 0;
  for (let i = 0; i < 40; i++) {
    const a = Math.floor(v);
    const h2 = a * h1 + h0;
    const k2 = a * k1 + k0;
    if (k2 > maxDen) break;
    h0 = h1;
    h1 = h2;
    k0 = k1;
    k1 = k2;
    if (Math.abs(h1 / k1 - Math.abs(x)) <= tol * Math.max(1, Math.abs(x))) return [sign * h1, k1];
    const frac = v - a;
    if (frac < 1e-15) break;
    v = 1 / frac;
  }
  if (k1 && Math.abs(h1 / k1 - Math.abs(x)) <= tol * Math.max(1, Math.abs(x))) return [sign * h1, k1];
  return null;
}

/** Fraction text for a float, also trying multiples of pi and square roots of rationals. */
function niceExact(x: number): { text: string; tex: string } | null {
  // Small denominators and a tight tolerance, so ordinary decimals are not passed off as fractions.
  const f = toFraction(x, 1e5, 1e-13);
  if (f) return fracOut(f[0], f[1]);
  const p = toFraction(x / Math.PI, 1000);
  if (p && Math.abs(p[0]) < 1000) {
    const [n, d] = p;
    const num = n === 1 ? "π" : n === -1 ? "-π" : `${n}π`;
    const tn = n === 1 ? "\\pi" : n === -1 ? "-\\pi" : `${n}\\pi`;
    return d === 1 ? { text: num, tex: tn } : { text: `${num}/${d}`, tex: `${n < 0 ? "-" : ""}\\frac{${tn.replace("-", "")}}{${d}}` };
  }
  const s = toFraction(x * x, 10000);
  if (s && s[0] < 1e6 && Math.abs(Math.sqrt(s[0] / s[1]) - Math.abs(x)) < 1e-12 * Math.abs(x)) {
    const sign = x < 0 ? "-" : "";
    return s[1] === 1 ? { text: `${sign}√${s[0]}`, tex: `${sign}\\sqrt{${s[0]}}` } : { text: `${sign}√(${s[0]}/${s[1]})`, tex: `${sign}\\sqrt{\\frac{${s[0]}}{${s[1]}}}` };
  }
  return null;
}

function fracOut(n: number | bigint | string, d: number | bigint | string) {
  const ns = String(n);
  const ds = String(d);
  if (ds === "1") return { text: ns, tex: ns };
  const neg = ns.startsWith("-");
  return { text: `${ns}/${ds}`, tex: `${neg ? "-" : ""}\\frac{${neg ? ns.slice(1) : ns}}{${ds}}` };
}

function numOpts(o: FormatOpts) {
  const precision = Math.max(1, Math.min(64, o.digits));
  if (o.fmt === "sci") return { notation: "exponential", precision };
  if (o.fmt === "eng") return { notation: "engineering", precision };
  return { notation: "auto", precision, lowerExp: -9, upperExp: Math.max(precision, 15) };
}

/** "392.500000e+0" -> "392.5e+0", "120.000" -> "120" (BigNumber output pads with zeros). */
export function trimZeros(s: string) {
  return s.replace(/(\d+)\.(\d*?)0+(?=(e[+-]?\d+)?(?![\d.]))/g, (_m, a: string, b: string) => (b ? `${a}.${b}` : a));
}

const texNum = (s: string) =>
  s
    .replace(/e\+?(-?\d+)/, (_, e) => `\\times 10^{${e}}`)
    .replace(/Infinity/g, "\\infty")
    .replace(/π/g, "\\pi")
    .replace(/√\(([^)]*)\)/g, "\\sqrt{$1}")
    .replace(/√(\d+)/g, "\\sqrt{$1}");

export type Shown = { text: string; tex?: string; kind: "number" | "complex" | "unit" | "matrix" | "bool" | "text" | "symbolic" };

export function formatScalar(m: M, v: any, o: FormatOpts): { text: string; tex: string } {
  const mm = m as any;
  const t = mm.typeOf(v);
  if (o.fmt === "fraction") {
    if (t === "Fraction") {
      const s = v.s < 0 ? "-" : "";
      return fracOut(`${s}${v.n}`, v.d);
    }
    const x = t === "number" ? v : t === "BigNumber" ? v.toNumber() : NaN;
    if (!isNaN(x)) {
      const e = niceExact(x);
      if (e) return e;
    }
  }
  const val = t === "Fraction" ? Number(mm.number(v)) : v;
  const text = clean(mm.format(val, numOpts(o)), o);
  return { text, tex: texNum(text) };
}

function clean(s: string, o: FormatOpts) {
  const out = trimZeros(s);
  return o.fmt === "eng" ? out.replace(/e\+0(?!\d)/g, "") : out;
}

function formatComplex(m: M, v: any, o: FormatOpts) {
  if (o.fmt === "fraction") {
    const re = formatScalar(m, v.re, o);
    const imAbs = formatScalar(m, Math.abs(v.im), o);
    const sign = v.im < 0 ? "-" : "+";
    const imT = imAbs.text === "1" ? "i" : `${imAbs.text}i`;
    const imX = imAbs.tex === "1" ? "i" : `${imAbs.tex}i`;
    if (v.re === 0) return { text: (v.im < 0 ? "-" : "") + imT, tex: (v.im < 0 ? "-" : "") + imX };
    return { text: `${re.text} ${sign} ${imT}`, tex: `${re.tex} ${sign} ${imX}` };
  }
  const text = clean((m as any).format(v, numOpts(o)), o);
  return { text, tex: texNum(text) };
}

export function matrixRows(m: M, v: any): any[][] {
  const arr = (m as any).typeOf(v) === "Matrix" || (m as any).typeOf(v) === "DenseMatrix" ? v.toArray() : v;
  if (!Array.isArray(arr)) return [[arr]];
  if (arr.length === 0) return [];
  return Array.isArray(arr[0]) ? arr : [arr];
}

export function format(m: M, v: any, o: FormatOpts): Shown {
  const mm = m as any;
  if (v === undefined) return { text: "", kind: "text" };
  if (v && v.isNode) return { text: v.toString({ implicit: "hide" }), tex: v.toTex({ parenthesis: "auto", implicit: "hide" }), kind: "symbolic" };
  const t = mm.typeOf(v);
  if (t === "ResultSet") return format(m, v.entries[v.entries.length - 1], o);
  if (t === "boolean") return { text: String(v), kind: "bool" };
  if (t === "string") return { text: v, kind: "text" };
  if (t === "null") return { text: "null", kind: "text" };
  if (t === "number" || t === "BigNumber" || t === "Fraction") {
    const r = formatScalar(m, v, o);
    return { ...r, kind: "number" };
  }
  if (t === "Complex") return { ...formatComplex(m, v, o), kind: "complex" };
  if (t === "Unit") {
    const uo = o.fmt === "fraction" ? { ...o, fmt: "decimal" as const } : o;
    const text = clean(mm.format(v, numOpts(uo)), uo);
    return { text, kind: "unit" };
  }
  if (t === "Matrix" || t === "DenseMatrix" || t === "SparseMatrix" || Array.isArray(v)) {
    const rows = matrixRows(m, t === "SparseMatrix" ? v.toArray() : v);
    const cell = (x: any) => (mm.typeOf(x) === "Complex" ? formatComplex(m, x, o) : x && typeof x === "object" && "re" in x ? formatComplex(m, x, o) : formatScalar(m, x, o));
    const cells = rows.map((r) => r.map(cell));
    const isVec = rows.length === 1 && !(Array.isArray(t === "Matrix" ? v.toArray()[0] : v[0]));
    const text = isVec ? `[${cells[0].map((c) => c.text).join(", ")}]` : `[${cells.map((r) => `[${r.map((c) => c.text).join(", ")}]`).join(", ")}]`;
    const tex = `\\begin{bmatrix}${cells.map((r) => r.map((c) => c.tex).join(" & ")).join(" \\\\ ")}\\end{bmatrix}`;
    return { text, tex, kind: "matrix" };
  }
  if (typeof v === "function") return { text: v.syntax || "function", kind: "text" };
  try {
    return { text: mm.format(v, numOpts(o)), kind: "text" };
  } catch {
    return { text: String(v), kind: "text" };
  }
}

/** Plain number formatting outside mathjs (graph labels, stats). */
export function fmtNum(x: number, digits = 6) {
  if (!isFinite(x)) return isNaN(x) ? "NaN" : x > 0 ? "∞" : "-∞";
  if (x === 0) return "0";
  const a = Math.abs(x);
  if (a >= 1e9 || a < 1e-6) return x.toExponential(Math.max(0, digits - 1)).replace(/\.?0+e/, "e");
  return String(Number(x.toPrecision(digits)));
}
