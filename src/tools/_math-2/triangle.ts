// Triangle solver: sides a, b, c opposite angles A, B, C (radians). Returns every valid solution.
export type Tri = { s: [number, number, number]; A: [number, number, number]; steps: string[]; method: string };

const N = ["a", "b", "c"];
const AN = ["A", "B", "C"];
const deg = (r: number) => (r * 180) / Math.PI;
const f = (x: number) => String(Number(x.toPrecision(6)));
const fd = (r: number) => `${f(deg(r))}°`;
const EPS = 1e-9;

export function solveTriangle(sides: (number | null)[], angles: (number | null)[]): { sols: Tri[]; error?: string } {
  const ks = [0, 1, 2].filter((i) => sides[i] != null);
  const ka = [0, 1, 2].filter((i) => angles[i] != null);
  if (ks.length + ka.length !== 3) return { sols: [], error: "count" };
  if (!ks.length) return { sols: [], error: "noSide" };
  if (ks.some((i) => !(sides[i]! > 0))) return { sols: [], error: "positive" };
  if (ka.some((i) => !(angles[i]! > 0 && angles[i]! < Math.PI))) return { sols: [], error: "angleRange" };
  const s = sides.slice() as number[];
  const A = angles.slice() as number[];
  const steps: string[] = [];

  // SSS
  if (ks.length === 3) {
    const [a, b, c] = s;
    if (a + b <= c || a + c <= b || b + c <= a) return { sols: [], error: "inequality" };
    for (let i = 0; i < 3; i++) {
      const [j, k] = [(i + 1) % 3, (i + 2) % 3];
      A[i] = Math.acos(clamp((s[j] ** 2 + s[k] ** 2 - s[i] ** 2) / (2 * s[j] * s[k])));
      if (i < 2) steps.push(`cos ${AN[i]} = (${N[j]}² + ${N[k]}² − ${N[i]}²) / (2·${N[j]}·${N[k]}) = (${f(s[j])}² + ${f(s[k])}² − ${f(s[i])}²) / (2·${f(s[j])}·${f(s[k])})  →  ${AN[i]} = ${fd(A[i])}`);
    }
    A[2] = Math.PI - A[0] - A[1];
    steps.push(`C = 180° − A − B = ${fd(A[2])}`);
    return { sols: [{ s: s as Tri["s"], A: A as Tri["A"], steps, method: "SSS" }] };
  }

  // Two angles known (ASA / AAS)
  if (ka.length === 2) {
    const m = [0, 1, 2].find((i) => angles[i] == null)!;
    A[m] = Math.PI - A[ka[0]] - A[ka[1]];
    if (A[m] <= EPS) return { sols: [], error: "angleSum" };
    steps.push(`${AN[m]} = 180° − ${AN[ka[0]]} − ${AN[ka[1]]} = ${fd(A[m])}`);
    const i = ks[0];
    for (const j of [0, 1, 2]) {
      if (j === i) continue;
      s[j] = (s[i] * Math.sin(A[j])) / Math.sin(A[i]);
      steps.push(`${N[j]} = ${N[i]}·sin ${AN[j]} / sin ${AN[i]} = ${f(s[i])}·sin ${fd(A[j])} / sin ${fd(A[i])} = ${f(s[j])}`);
    }
    return { sols: [{ s: s as Tri["s"], A: A as Tri["A"], steps, method: ka.includes(i) ? "AAS" : "ASA" }] };
  }

  // Two sides and one angle
  const k = ka[0];
  const [i, j] = ks;
  if (k !== i && k !== j) {
    // SAS: the angle is between the known sides.
    s[k] = Math.sqrt(s[i] ** 2 + s[j] ** 2 - 2 * s[i] * s[j] * Math.cos(A[k]));
    steps.push(`${N[k]}² = ${N[i]}² + ${N[j]}² − 2·${N[i]}·${N[j]}·cos ${AN[k]} = ${f(s[i])}² + ${f(s[j])}² − 2·${f(s[i])}·${f(s[j])}·cos ${fd(A[k])}  →  ${N[k]} = ${f(s[k])}`);
    A[i] = Math.acos(clamp((s[j] ** 2 + s[k] ** 2 - s[i] ** 2) / (2 * s[j] * s[k])));
    steps.push(`cos ${AN[i]} = (${N[j]}² + ${N[k]}² − ${N[i]}²) / (2·${N[j]}·${N[k]})  →  ${AN[i]} = ${fd(A[i])}`);
    A[j] = Math.PI - A[i] - A[k];
    steps.push(`${AN[j]} = 180° − ${AN[i]} − ${AN[k]} = ${fd(A[j])}`);
    return { sols: [{ s: s as Tri["s"], A: A as Tri["A"], steps, method: "SAS" }] };
  }
  // SSA: angle opposite one known side (may have 0, 1 or 2 solutions).
  const known = k; // side `known` and its angle are known
  const other = k === i ? j : i;
  const third = 3 - known - other;
  const sinO = (s[other] * Math.sin(A[known])) / s[known];
  const base = `sin ${AN[other]} = ${N[other]}·sin ${AN[known]} / ${N[known]} = ${f(s[other])}·sin ${fd(A[known])} / ${f(s[known])} = ${f(sinO)}`;
  if (sinO > 1 + 1e-12) return { sols: [], error: "ssaNone" };
  const o1 = Math.asin(clamp(sinO));
  const cands = [o1];
  if (Math.abs(o1 - Math.PI / 2) > 1e-9) cands.push(Math.PI - o1);
  const sols: Tri[] = [];
  for (const o of cands) {
    const t = Math.PI - A[known] - o;
    if (t <= 1e-9) continue;
    const S = s.slice(),
      AA = A.slice();
    AA[other] = o;
    AA[third] = t;
    S[third] = (S[known] * Math.sin(t)) / Math.sin(AA[known]);
    sols.push({
      s: S as Tri["s"],
      A: AA as Tri["A"],
      method: "SSA",
      steps: [
        base,
        `${AN[other]} = ${fd(o)}${cands.length > 1 ? (o === o1 ? " (asin)" : " (180° − asin)") : ""}`,
        `${AN[third]} = 180° − ${AN[known]} − ${AN[other]} = ${fd(t)}`,
        `${N[third]} = ${N[known]}·sin ${AN[third]} / sin ${AN[known]} = ${f(S[third])}`,
      ],
    });
  }
  if (!sols.length) return { sols: [], error: "ssaNone" };
  return { sols };
}

const clamp = (x: number) => Math.max(-1, Math.min(1, x));

export function props(t: Tri) {
  const [a, b, c] = t.s;
  const p = a + b + c;
  const sp = p / 2;
  const area = Math.sqrt(Math.max(0, sp * (sp - a) * (sp - b) * (sp - c)));
  const h = t.s.map((x) => (2 * area) / x);
  const m = [Math.sqrt(2 * b * b + 2 * c * c - a * a) / 2, Math.sqrt(2 * a * a + 2 * c * c - b * b) / 2, Math.sqrt(2 * a * a + 2 * b * b - c * c) / 2];
  const r = area / sp;
  const R = a / (2 * Math.sin(t.A[0]));
  const maxA = Math.max(...t.A);
  const angleType = Math.abs(maxA - Math.PI / 2) < 1e-7 ? "right" : maxA > Math.PI / 2 ? "obtuse" : "acute";
  const eq = (x: number, y: number) => Math.abs(x - y) < 1e-9 * Math.max(x, y);
  const sideType = eq(a, b) && eq(b, c) ? "equilateral" : eq(a, b) || eq(b, c) || eq(a, c) ? "isosceles" : "scalene";
  return { p, sp, area, h, m, r, R, angleType, sideType };
}
