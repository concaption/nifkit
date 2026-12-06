"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, ErrorText, Field, Panel, Segmented, Stat, Stats, fmt, useUrlState, type ToolProps } from "./kit";
import { type Field as NumField, type Frac, Q, R, fmtNum, frac, parseFrac } from "./_eng-math/field";
import { addM, charPoly, clone, det, identity, inverse, lu, mul, nullSpace, opText, rowReduce, scaleM, trace, transpose, type Mat, type RowOp } from "./_eng-math/linalg";
import { type C, eigen, eigenvalues } from "./_eng-math/eigen";
import { DecimalsField, MatrixEditor, MatrixView, StepBlock, evalConst } from "./_eng-math/ui";

type Op = "add" | "sub" | "mul" | "scalar" | "transpose" | "det" | "inverse" | "rref" | "rank" | "lu" | "eigen" | "power";
type Mode = "auto" | "frac" | "dec";
type StepOut = { title: string; note?: string; mats?: { m: string[][]; aug?: number; label?: string }[]; lines?: string[] };

const BINARY: Op[] = ["add", "sub", "mul"];
const EXAMPLES: Record<string, { a: string[][]; b?: string[][]; op: Op }> = {
  inv3: { a: [["2", "1", "1"], ["1", "3", "2"], ["1", "0", "0"]], op: "inverse" },
  det4: { a: [["1", "0", "2", "-1"], ["3", "0", "0", "5"], ["2", "1", "4", "-3"], ["1", "0", "5", "0"]], op: "det" },
  eig: { a: [["4", "1"], ["2", "3"]], op: "eigen" },
  rref: { a: [["1", "2", "-1", "3"], ["2", "4", "1", "0"], ["3", "6", "0", "3"]], op: "rref" },
  mul: { a: [["1", "2"], ["3", "4"], ["5", "6"]], b: [["7", "8", "9"], ["10", "11", "12"]], op: "mul" },
};

function polyText<T>(F: NumField<T>, c: T[], d: number, v = "λ"): string {
  const parts: string[] = [];
  for (let k = c.length - 1; k >= 0; k--) {
    if (F.isZero(c[k])) continue;
    const neg = F.num(c[k]) < 0;
    const abs = neg ? F.neg(c[k]) : c[k];
    let s = F.str(abs, d);
    if (s.includes("/") && k > 0) s = `(${s})`;
    const coef = k > 0 && F.isOne(abs) ? "" : s;
    const term = k === 0 ? s : k === 1 ? `${coef}${v}` : `${coef}${v}^${k}`;
    parts.push(parts.length ? `${neg ? "-" : "+"} ${term}` : `${neg ? "-" : ""}${term}`);
  }
  return parts.join(" ") || "0";
}

/** Best rational approximation with a small denominator (continued fraction). */
function toFrac(x: number, maxDen = 1000): Frac | null {
  if (!Number.isFinite(x)) return null;
  let h0 = 1, h1 = 0, k0 = 0, k1 = 1, v = x;
  for (let i = 0; i < 30; i++) {
    const a = Math.floor(v);
    [h0, h1] = [a * h0 + h1, h0];
    [k0, k1] = [a * k0 + k1, k0];
    if (k0 > maxDen) return null;
    if (Math.abs(x - h0 / k0) < 1e-9 * Math.max(1, Math.abs(x))) return frac(BigInt(h0), BigInt(k0));
    v = 1 / (v - a);
    if (!Number.isFinite(v)) break;
  }
  return Math.abs(x - h0 / k0) < 1e-9 ? frac(BigInt(h0), BigInt(k0)) : null;
}

function cStr(c: C, d: number) {
  if (!c.im) return fmtNum(c.re, d);
  const re = fmtNum(c.re, d), im = fmtNum(Math.abs(c.im), d);
  return `${re === "0" ? "" : re + " "}${c.im < 0 ? "-" : re === "0" ? "" : "+"} ${im}i`.trim();
}

export default function MatrixCalculator({ t, c }: ToolProps) {
  const [a, setA] = useState<string[][]>(EXAMPLES.inv3.a);
  const [b, setB] = useState<string[][]>([["1", "0", "2"], ["0", "1", "0"], ["3", "1", "1"]]);
  const [op, setOp] = useState<Op>("inverse");
  const [mode, setMode] = useState<Mode>("auto");
  const [k, setK] = useState("2");
  const [pow, setPow] = useState<number | null>(3);
  const [dec, setDec] = useState(4);
  // ?op=det opens the determinant directly (linked from search pages and other tools).
  useUrlState({
    op: { value: op, set: (v: Op) => { setOp(v); if (v === "det") setA(EXAMPLES.det4.a); }, default: "inverse" as Op, parse: (v) => (["add", "sub", "mul", "scalar", "transpose", "det", "inverse", "rref", "rank", "lu", "eigen", "power"].includes(v) ? (v as Op) : null) },
  });

  const result = useMemo(() => {
    const cells = BINARY.includes(op) ? [...a.flat(), ...b.flat()] : a.flat();
    const scalarStr = op === "scalar" ? [k] : [];
    const allRational = [...cells, ...scalarStr].every((s) => parseFrac(s) !== null);
    const exact = mode === "frac" ? allRational : mode === "auto" ? allRational : false;
    const bad = (m: string[][], name: string) => {
      for (let i = 0; i < m.length; i++) for (let j = 0; j < m[0].length; j++) if (parseFrac(m[i][j]) === null && evalConst(m[i][j]) === null) return fmt(t.e_cell, { m: name, r: i + 1, c: j + 1 });
      return null;
    };
    const err = bad(a, "A") ?? (BINARY.includes(op) ? bad(b, "B") : null);
    if (err) return { error: err };
    if (mode === "frac" && !allRational) return run(R, false, t.n_notRational);
    return exact ? run(Q, true) : run(R, false);

    function run<T>(F: NumField<T>, isExact: boolean, warn?: string) {
      const conv = (s: string): T => (isExact ? (parseFrac(s) as unknown as T) : (evalConst(s) as unknown as T));
      const A: Mat<T> = a.map((r) => r.map(conv));
      const B: Mat<T> = b.map((r) => r.map(conv));
      const S = (m: Mat<T>) => m.map((r) => r.map((v) => F.str(v, dec)));
      const n = A.length, cols = A[0].length;
      const steps: StepOut[] = [];
      const stats: { label: string; value: string }[] = [];
      let out: string[][] | null = null;
      let extra: { label: string; m: string[][] }[] = [];
      const square = n === cols;
      const needSquare = ["det", "inverse", "eigen", "power", "lu"].includes(op);
      if (needSquare && !square) return { error: t.e_square, warn };
      const opSteps = (st: { op?: RowOp<T>[]; m: Mat<T> }[], aug?: number) =>
        st.forEach((s, i) => steps.push({ title: `${fmt(t.stepN, { n: i + 1 })}: ${(s.op ?? []).map((o) => opText(F, o, dec)).join(",  ")}`, mats: [{ m: S(s.m), aug }] }));

      switch (op) {
        case "add":
        case "sub": {
          if (A.length !== B.length || A[0].length !== B[0].length) return { error: t.e_sameSize, warn };
          const sign = op === "add" ? 1 : -1;
          const R0 = addM(F, A, B, sign);
          steps.push({ title: t.s_entrywise, mats: [{ m: A.map((r, i) => r.map((v, j) => `${F.str(v, dec)} ${sign > 0 ? "+" : "-"} ${F.str(B[i][j], dec)}`)) }] });
          out = S(R0);
          break;
        }
        case "mul": {
          if (A[0].length !== B.length) return { error: fmt(t.e_mulSize, { a: `${A.length}×${A[0].length}`, b: `${B.length}×${B[0].length}` }), warn };
          const P = mul(F, A, B);
          const lines: string[] = [];
          P.forEach((r, i) =>
            r.forEach((v, j) => {
              if (lines.length < 64) lines.push(`c${i + 1}${j + 1} = ${A[i].map((x, kk) => `(${F.str(x, dec)})(${F.str(B[kk][j], dec)})`).join(" + ")} = ${F.str(v, dec)}`);
            }),
          );
          steps.push({ title: fmt(t.s_rowCol, { a: `${A.length}×${A[0].length}`, b: `${B.length}×${B[0].length}`, c: `${P.length}×${P[0].length}` }), lines });
          out = S(P);
          break;
        }
        case "scalar": {
          const kv = isExact ? (parseFrac(k) as unknown as T) : (evalConst(k) as unknown as T);
          if (kv === null) return { error: t.e_scalar, warn };
          out = S(scaleM(F, A, kv));
          steps.push({ title: fmt(t.s_scalar, { k: F.str(kv, dec) }) });
          break;
        }
        case "transpose":
          out = S(transpose(A));
          steps.push({ title: t.s_transpose });
          break;
        case "det": {
          const r = det(F, A);
          if (n === 2) steps.push({ title: t.s_det2, lines: [`det = (${F.str(A[0][0], dec)})(${F.str(A[1][1], dec)}) - (${F.str(A[0][1], dec)})(${F.str(A[1][0], dec)}) = ${F.str(r.value, dec)}`] });
          if (n >= 3 && n <= 5) {
            // Laplace (cofactor) expansion along the row with the most zeros.
            const zeros = A.map((row) => row.filter((v) => F.isZero(v)).length);
            const ri = zeros.indexOf(Math.max(...zeros));
            const minor = (j: number) => det(F, A.filter((_, i) => i !== ri).map((row) => row.filter((_, jj) => jj !== j))).value;
            const terms = A[ri].map((v, j) => ({ j, v, sign: (ri + j) % 2 ? "-" : "+" })).filter((x) => !F.isZero(x.v));
            steps.push({
              title: fmt(t.s_cofactorRow, { r: ri + 1 }),
              lines: terms
                .map(({ j, v, sign }) => `${sign} (${F.str(v, dec)}) × M${ri + 1}${j + 1},  M${ri + 1}${j + 1} = ${F.str(minor(j), dec)}`)
                .concat([`det = ${F.str(r.value, dec)}`]),
              note: terms.length < n ? t.n_zeroTerms : undefined,
            });
          }
          steps.push({ title: t.s_elim, mats: [{ m: S(A) }] });
          opSteps(r.steps);
          const diag = r.upper.map((row, i) => F.str(row[i], dec));
          steps.push({ title: t.s_detProduct, lines: [`det = ${r.swaps % 2 ? "(-1) × " : ""}${diag.map((x) => `(${x})`).join(" × ")} = ${F.str(r.value, dec)}`], note: r.swaps ? fmt(t.n_swaps, { n: r.swaps }) : undefined });
          stats.push({ label: t.determinant, value: F.str(r.value, dec) });
          break;
        }
        case "inverse": {
          const r = inverse(F, A);
          if (n === 2) {
            const d = det(F, A).value;
            steps.push({ title: t.s_inv2, lines: [`A⁻¹ = 1/(${F.str(d, dec)}) × [${F.str(A[1][1], dec)}, ${F.str(F.neg(A[0][1]), dec)}; ${F.str(F.neg(A[1][0]), dec)}, ${F.str(A[0][0], dec)}]`] });
          }
          steps.push({ title: t.s_augment, mats: [{ m: S(r.start), aug: n }] });
          opSteps(r.steps, n);
          if (!r.ok) return { error: t.e_singular, steps, warn };
          out = S(r.inv!);
          steps.push({ title: t.s_readInverse });
          stats.push({ label: t.determinant, value: F.str(det(F, A).value, dec) });
          break;
        }
        case "rref":
        case "rank": {
          const r = rowReduce(F, A, { full: op === "rref" });
          steps.push({ title: t.s_start, mats: [{ m: S(A) }] });
          opSteps(r.steps);
          out = S(r.M);
          stats.push({ label: t.rank, value: String(r.pivots.length) });
          stats.push({ label: t.pivotCols, value: r.pivots.map((p) => p + 1).join(", ") || "-" });
          if (square) stats.push({ label: t.nullity, value: String(cols - r.pivots.length) });
          if (op === "rank") steps.push({ title: fmt(t.s_rank, { n: r.pivots.length }) });
          break;
        }
        case "lu": {
          const r = lu(F, A);
          r.steps.forEach((s, i) => {
            const tx = s.text.swap ? `R${s.text.swap[0] + 1} ↔ R${s.text.swap[1] + 1}` : `l${s.text.i! + 1}${s.text.k + 1} = ${F.str(s.text.l!, dec)},  R${s.text.i! + 1} → R${s.text.i! + 1} - l${s.text.i! + 1}${s.text.k + 1}·R${s.text.k + 1}`;
            steps.push({ title: `${fmt(t.stepN, { n: i + 1 })}: ${tx}`, mats: [{ m: S(s.L.map((row, x) => row.map((v, y) => (x === y ? F.one : v)))), label: "L" }, { m: S(s.U), label: "U" }] });
          });
          if (r.singular) steps.push({ title: t.n_luSingular });
          extra = [
            ...(r.pivoted ? [{ label: "P", m: S(r.P) }] : []),
            { label: "L", m: S(r.L) },
            { label: "U", m: S(r.U) },
          ];
          steps.push({ title: r.pivoted ? t.s_luP : t.s_lu });
          break;
        }
        case "power": {
          const p = pow ?? 1;
          let base = A;
          if (p < 0) {
            const inv = inverse(F, A);
            if (!inv.ok) return { error: t.e_singular, warn };
            base = inv.inv!;
            steps.push({ title: t.s_powInv, mats: [{ m: S(base) }] });
          }
          let P = identity(F, n);
          const e = Math.abs(p);
          for (let i = 1; i <= e; i++) {
            P = mul(F, P, base);
            if (i > 1 && i <= 12) steps.push({ title: `A^${p < 0 ? -i : i}`, mats: [{ m: S(P) }] });
          }
          out = S(P);
          break;
        }
        case "eigen": {
          const An = A.map((r) => r.map((v) => F.num(v)));
          const cp = charPoly(F, A);
          steps.push({ title: t.s_charPoly, lines: [`det(λI - A) = ${polyText(F, cp, dec)}`] });
          let raw: C[];
          let list;
          try {
            raw = eigenvalues(An);
            list = eigen(An);
          } catch {
            return { error: t.e_eigen, warn };
          }
          const scale = Math.max(1, ...An.flat().map(Math.abs));
          const rows: string[][] = [];
          for (const e of list) {
            const mult = raw.filter((w) => Math.hypot(w.re - e.value.re, w.im - e.value.im) < 1e-6 * scale).length;
            let lam = cStr(e.value, dec);
            let vecs = e.vectors.map((v) => v.map((x) => cStr(x, dec)));
            // Exact eigenvectors for rational eigenvalues of rational matrices.
            if (isExact && !e.value.im) {
              const fq = toFrac(e.value.re);
              if (fq) {
                const cpv = (cp as unknown as Frac[]).reduceRight((s, cv) => Q.add(Q.mul(s, fq), cv), Q.zero);
                if (Q.isZero(cpv)) {
                  lam = Q.str(fq, dec);
                  const AL = (A as unknown as Mat<Frac>).map((r, i) => r.map((v, j) => (i === j ? Q.sub(v, fq) : v)));
                  const rr = rowReduce(Q, AL, { full: true });
                  const ns = nullSpace(Q, AL).map((v) => {
                    // Clear denominators for a tidy integer vector.
                    let l = 1n;
                    v.forEach((x) => {
                      const g = (p: bigint, q: bigint): bigint => (q ? g(q, p % q) : p);
                      l = (l * x.d) / g(l, x.d);
                    });
                    return v.map((x) => Q.mul(x, { n: l, d: 1n }));
                  });
                  vecs = ns.map((v) => v.map((x) => Q.str(x, dec)));
                  steps.push({ title: fmt(t.s_eigFor, { l: lam }), mats: [{ m: AL.map((r) => r.map((v) => Q.str(v, dec))), label: "A - λI" }, { m: rr.M.map((r) => r.map((v) => Q.str(v, dec))), label: "RREF" }], lines: vecs.map((v, i) => `v${i + 1} = (${v.join(", ")})`) });
                  rows.push([lam, String(mult), String(vecs.length), vecs.map((v) => `(${v.join(", ")})`).join("  ")]);
                  continue;
                }
              }
            }
            if (!e.value.im) {
              const AL = An.map((r, i) => r.map((v, j) => (i === j ? v - e.value.re : v)));
              steps.push({ title: fmt(t.s_eigFor, { l: lam }), mats: [{ m: AL.map((r) => r.map((v) => fmtNum(v, dec))), label: "A - λI" }], lines: vecs.map((v, i) => `v${i + 1} ≈ (${v.join(", ")})`) });
            } else steps.push({ title: fmt(t.s_eigFor, { l: lam }), note: t.n_complexVec, lines: vecs.map((v, i) => `v${i + 1} ≈ (${v.join(", ")})`) });
            rows.push([lam, String(mult), String(vecs.length), vecs.map((v) => `(${v.join(", ")})`).join("  ")]);
          }
          stats.push({ label: t.trace, value: F.str(trace(F, A), dec) });
          stats.push({ label: t.determinant, value: F.str(det(F, A).value, dec) });
          return { steps, stats, eig: rows, warn, exact: isExact };
        }
      }
      return { out, steps, stats, extra, warn, exact: isExact };
    }
  }, [a, b, op, mode, k, pow, dec, t]);

  const opOptions: { value: Op; label: string }[] = (["det", "inverse", "rref", "rank", "eigen", "lu", "mul", "add", "sub", "scalar", "transpose", "power"] as Op[]).map((v) => ({ value: v, label: t[`op_${v}`] }));
  const res = result as { error?: string; warn?: string; out?: string[][] | null; steps?: StepOut[]; stats?: { label: string; value: string }[]; extra?: { label: string; m: string[][] }[]; eig?: string[][]; exact?: boolean };
  const matText = (m: string[][]) => m.map((r) => r.join("\t")).join("\n");
  const stepsText = (res.steps ?? [])
    .map((s) => [s.title, s.note, ...(s.lines ?? []), ...(s.mats ?? []).map((x) => (x.label ? x.label + "\n" : "") + matText(x.m))].filter(Boolean).join("\n"))
    .join("\n\n");
  const resultText = res.out ? matText(res.out) : res.extra?.length ? res.extra.map((x) => `${x.label}\n${matText(x.m)}`).join("\n\n") : res.eig ? res.eig.map((r) => `λ = ${r[0]}  v: ${r[3]}`).join("\n") : (res.stats ?? []).map((s) => `${s.label}: ${s.value}`).join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-64">
          <Select label={t.operation} value={op} onChange={(v) => setOp(v as Op)} options={opOptions} />
        </div>
        <Segmented
          label={t.numbers}
          showLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: "auto", label: t.m_auto },
            { value: "frac", label: t.m_frac },
            { value: "dec", label: t.m_dec },
          ]}
        />
        <DecimalsField label={t.decimals} value={dec} onChange={setDec} />
        {op === "scalar" && (
          <Field label={t.scalarK} className="w-28">
            <input className="field font-mono" dir="ltr" value={k} onChange={(e) => setK(e.target.value)} />
          </Field>
        )}
        {op === "power" && (
          <div className="w-32">
            <NumberField label={t.exponent} value={pow} min={-12} max={50} onChange={setPow} />
          </div>
        )}
      </Controls>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-text-secondary">{t.examples}</span>
          {Object.entries(EXAMPLES).map(([key, ex]) => (
            <Button
              key={key}
              size="sm"
              variant="secondary"
              onClick={() => {
                setA(clone(ex.a));
                if (ex.b) setB(clone(ex.b));
                setOp(ex.op);
              }}
            >
              {t[`eg_${key}`]}
            </Button>
          ))}
        </div>
        <p className="text-xs text-text-tertiary">{t.hint}</p>
      </Panel>

      <div className={BINARY.includes(op) ? "grid gap-4 lg:grid-cols-2" : ""}>
        <Panel>
          <MatrixEditor label="A" value={a} onChange={setA} rowsLabel={t.rows} colsLabel={t.cols} />
        </Panel>
        {BINARY.includes(op) && (
          <Panel>
            <MatrixEditor label="B" value={b} onChange={setB} rowsLabel={t.rows} colsLabel={t.cols} />
          </Panel>
        )}
      </div>

      {res.error && (
        <ErrorText variant="panel" msg={res.error} />
      )}
      {!res.error && (
        <Panel className="space-y-4" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-text-primary">
              {t.result} <span className="ms-2 text-xs font-normal text-text-tertiary">{res.exact ? t.exactNote : t.decimalNote}</span>
            </h2>
            <CopyButton text={resultText} c={c} />
          </div>
          {res.warn && <p className="text-sm text-semantic-warning">{res.warn}</p>}
          {res.out && <MatrixView m={res.out} />}
          {!!res.extra?.length && (
            <div className="flex flex-wrap gap-6">
              {res.extra.map((x) => (
                <div key={x.label} className="space-y-1">
                  <p className="font-mono text-sm text-text-secondary" dir="ltr">
                    {x.label}
                  </p>
                  <MatrixView m={x.m} />
                </div>
              ))}
            </div>
          )}
          {res.eig && (
            <div className="overflow-auto rounded-xl border border-border" dir="ltr">
              <table className="w-full text-[13px]">
                <thead className="bg-surface-section text-text-secondary">
                  <tr>
                    <th className="px-3 py-2 text-start font-medium">λ</th>
                    <th className="px-3 py-2 text-start font-medium">{t.algMult}</th>
                    <th className="px-3 py-2 text-start font-medium">{t.geoMult}</th>
                    <th className="px-3 py-2 text-start font-medium">{t.eigenvectors}</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {res.eig.map((r, i) => (
                    <tr key={i} className="border-t border-border">
                      {r.map((v, j) => (
                        <td key={j} className="whitespace-nowrap px-3 py-1.5">
                          {v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!!res.stats?.length && (
            <Stats>
              {res.stats.map((s) => (
                <Stat key={s.label} label={s.label} value={<span dir="ltr">{s.value}</span>} />
              ))}
            </Stats>
          )}
        </Panel>
      )}

      {!!res.steps?.length && (
        <Panel className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-text-primary">{t.steps}</h2>
            <CopyButton text={stepsText} c={c} />
          </div>
          {res.steps.map((s, i) => (
            <StepBlock key={i} title={s.title} note={s.note}>
              {s.lines?.map((l, j) => (
                <p key={j} className="font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                  {l}
                </p>
              ))}
              {!!s.mats?.length && (
                <div className="flex flex-wrap gap-6">
                  {s.mats.map((m, j) => (
                    <div key={j} className="min-w-0 space-y-1">
                      {m.label && (
                        <p className="font-mono text-xs text-text-tertiary" dir="ltr">
                          {m.label}
                        </p>
                      )}
                      <MatrixView m={m.m} aug={m.aug} />
                    </div>
                  ))}
                </div>
              )}
            </StepBlock>
          ))}
        </Panel>
      )}
    </div>
  );
}
