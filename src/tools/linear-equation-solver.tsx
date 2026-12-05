"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Textarea } from "@/components/ui/Textarea";
import { Controls, CopyButton, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot } from "./eng-plot";
import { type Field as NumField, Q, R, fmtFixed, fmtNum, parseFrac } from "./_eng-math/field";
import { det, opText, rowReduce, type Mat } from "./_eng-math/linalg";
import { eigenvalues } from "./_eng-math/eigen";
import { parseSystem } from "./_eng-math/lineq";
import { DataTable, DecimalsField, ExprField, MatrixEditor, MatrixView, StepBlock, evalConst } from "./_eng-math/ui";

type Input = "eqs" | "matrix";
type Method = "gauss" | "jordan" | "cramer" | "jacobi" | "seidel";
type StepOut = { title: string; note?: string; lines?: string[]; mat?: string[][]; aug?: number };
const EXAMPLES = [
  { key: "three", eqs: "2x + y - z = 8\n-3x - y + 2z = -11\n-2x + y + 2z = -3" },
  { key: "dominant", eqs: "10x - y + 2z = 6\n-x + 11y - z + 3w = 25\n2x - y + 10z - w = -11\n3y - z + 8w = 15" },
  { key: "infinite", eqs: "x + 2y - z = 3\n2x + 4y - 2z = 6\nx - y + z = 1" },
  { key: "none", eqs: "x + y = 2\nx + y = 5" },
];

export default function LinearEquationSolver({ t, c }: ToolProps) {
  const [input, setInput] = useState<Input>("eqs");
  const [eqs, setEqs] = useState(EXAMPLES[0].eqs);
  const [mat, setMat] = useState<string[][]>([["2", "1", "-1", "8"], ["-3", "-1", "2", "-11"], ["-2", "1", "2", "-3"]]);
  const [method, setMethod] = useState<Method>("gauss");
  const [tolS, setTol] = useState("1e-6");
  const [maxIt, setMaxIt] = useState<number | null>(50);
  const [omegaS, setOmega] = useState("1");
  const [dec, setDec] = useState(4);

  const sys = useMemo(() => {
    if (input === "eqs") {
      const p = parseSystem(eqs);
      if ("error" in p) return { error: fmt(t[p.error], { l: p.line }) };
      return { vars: p.vars, rows: p.rows };
    }
    const n = mat[0].length - 1;
    return { vars: Array.from({ length: n }, (_, i) => `x${i + 1}`), rows: mat };
  }, [input, eqs, mat, t]);

  const res = useMemo(() => {
    if ("error" in sys) return { error: sys.error as string };
    const { vars, rows } = sys as { vars: string[]; rows: string[][] };
    const n = vars.length, m = rows.length;
    for (let i = 0; i < m; i++) for (let j = 0; j <= n; j++) if (parseFrac(rows[i][j]) === null && evalConst(rows[i][j]) === null) return { error: fmt(t.e_cell, { r: i + 1, c: j + 1 }) };
    const exact = rows.flat().every((s) => parseFrac(s) !== null) && method !== "jacobi" && method !== "seidel";
    return exact ? solve(Q, true) : solve(R, false);

    function solve<T>(F: NumField<T>, isExact: boolean) {
      const conv = (s: string): T => (isExact ? (parseFrac(s) as unknown as T) : (evalConst(s) as unknown as T));
      const Aug: Mat<T> = rows.map((r) => r.map(conv));
      const S = (M: Mat<T>) => M.map((r) => r.map((v) => F.str(v, dec)));
      const steps: StepOut[] = [];
      const show = (v: T) => {
        const s = F.str(v, dec);
        return s.startsWith("-") || s.includes("/") ? `(${s})` : s;
      };
      steps.push({ title: t.s_aug, mat: S(Aug), aug: n });

      if (method === "jacobi" || method === "seidel") {
        if (m !== n) return { error: t.e_squareIter };
        const A = Aug.map((r) => r.slice(0, n).map((v) => F.num(v)));
        const b = Aug.map((r) => F.num(r[n]));
        if (A.some((r, i) => r[i] === 0)) return { error: t.e_zeroDiag };
        const tol = evalConst(tolS) ?? 1e-6;
        const omega = method === "seidel" ? (evalConst(omegaS) ?? 1) : 1;
        const dominant = A.every((r, i) => Math.abs(r[i]) > r.reduce((s, v, j) => (j === i ? s : s + Math.abs(v)), 0));
        // Iteration matrix spectral radius.
        let T: number[][];
        if (method === "jacobi") T = A.map((r, i) => r.map((v, j) => (i === j ? 0 : -v / r[i])));
        else {
          // T = (D/ω + L)^-1 ((1/ω - 1) D - U), column by column.
          const M = A.map((r, i) => r.map((v, j) => (j < i ? v : j === i ? v / omega : 0)));
          const N = A.map((r, i) => r.map((v, j) => (j > i ? -v : j === i ? (1 / omega - 1) * v : 0)));
          T = Array.from({ length: n }, () => Array(n).fill(0));
          for (let col = 0; col < n; col++) {
            const y = Array(n).fill(0);
            for (let i = 0; i < n; i++) {
              let s = N[i][col];
              for (let j = 0; j < i; j++) s -= M[i][j] * y[j];
              y[i] = s / M[i][i];
            }
            for (let i = 0; i < n; i++) T[i][col] = y[i];
          }
        }
        let rho = NaN;
        try {
          rho = Math.max(...eigenvalues(T).map((e) => Math.hypot(e.re, e.im)));
        } catch {
          /* leave NaN */
        }
        let x = Array(n).fill(0);
        const iters: { k: number; x: number[]; err: number }[] = [{ k: 0, x: x.slice(), err: NaN }];
        const first: string[] = [];
        let converged = false;
        for (let k = 1; k <= (maxIt ?? 50); k++) {
          const xn = x.slice();
          for (let i = 0; i < n; i++) {
            const src = method === "jacobi" ? x : xn;
            let s = b[i];
            for (let j = 0; j < n; j++) if (j !== i) s -= A[i][j] * src[j];
            const gs = s / A[i][i];
            xn[i] = method === "seidel" ? (1 - omega) * x[i] + omega * gs : gs;
            if (k === 1)
              first.push(
                `${vars[i]}⁽¹⁾ = (${fmtNum(b[i], dec)}${A[i].map((a, j) => (j === i ? "" : ` ${a < 0 ? "+" : "-"} ${fmtNum(Math.abs(a), dec)}·${fmtNum(src[j], dec)}`)).join("")}) / ${fmtNum(A[i][i], dec)} = ${fmtNum(gs, dec)}${omega !== 1 ? `,  ω-blend → ${fmtNum(xn[i], dec)}` : ""}`,
              );
          }
          const err = Math.max(...xn.map((v, i) => Math.abs(v - x[i])));
          x = xn;
          iters.push({ k, x: x.slice(), err });
          if (!Number.isFinite(err) || err > 1e100) break;
          if (err < tol) {
            converged = true;
            break;
          }
        }
        steps.push({ title: t[`s_formula_${method}`], note: t[`n_formula_${method}`], lines: first });
        return { kind: "iter" as const, vars, iters, converged, dominant, rho, x, steps };
      }

      if (method === "cramer") {
        if (m !== n) return { error: t.e_squareCramer };
        if (n > 8) return { error: t.e_big };
        const A = Aug.map((r) => r.slice(0, n));
        const D = det(F, A).value;
        steps.push({ title: `det(A) = ${F.str(D, dec)}`, mat: S(A) });
        if (F.isZero(D)) return { error: t.e_cramerSingular, steps, exact: isExact };
        const sol: T[] = [];
        for (let i = 0; i < n; i++) {
          const Ai = A.map((r, k) => r.map((v, j) => (j === i ? Aug[k][n] : v)));
          const Di = det(F, Ai).value;
          sol.push(F.div(Di, D));
          steps.push({ title: `${vars[i]} = det(A${i + 1})/det(A) = ${F.str(Di, dec)} / ${F.str(D, dec)} = ${F.str(sol[i], dec)}`, note: fmt(t.n_cramer, { i: i + 1 }), mat: S(Ai) });
        }
        return { kind: "direct" as const, vars, status: "unique" as const, sol: sol.map((v) => F.str(v, dec)), steps, exact: isExact };
      }

      const full = method === "jordan";
      const red = rowReduce(F, Aug, { cols: n, full, normalize: full });
      red.steps.forEach((s, i) => steps.push({ title: `${fmt(t.stepN, { n: i + 1 })}: ${(s.op ?? []).map((o) => opText(F, o, dec)).join(",  ")}`, mat: S(s.m), aug: n }));
      const M = red.M;
      const rank = red.pivots.length;
      const inconsistent = M.some((r) => r.slice(0, n).every((v) => F.isZero(v)) && !F.isZero(r[n]));
      if (inconsistent) {
        steps.push({ title: t.s_inconsistent });
        return { kind: "direct" as const, vars, status: "none" as const, steps, rank, exact: isExact };
      }
      if (rank < n) {
        const rr = full ? red : rowReduce(F, Aug, { cols: n, full: true });
        if (!full) steps.push({ title: t.s_toRref, mat: S(rr.M), aug: n });
        const free = vars.map((_, j) => j).filter((j) => !rr.pivots.includes(j));
        const names = free.map((_, k) => `t${k + 1}`);
        const lines = rr.pivots.map((pc, r) => {
          const terms = free.map((fj, k) => {
            const cf = F.neg(rr.M[r][fj]);
            if (F.isZero(cf)) return "";
            return ` ${F.num(cf) < 0 ? "-" : "+"} ${F.isOne(F.num(cf) < 0 ? F.neg(cf) : cf) ? "" : show(F.num(cf) < 0 ? F.neg(cf) : cf)}${names[k]}`;
          });
          return `${vars[pc]} = ${F.str(rr.M[r][n], dec)}${terms.join("")}`;
        });
        free.forEach((fj, k) => lines.push(`${vars[fj]} = ${names[k]}`));
        steps.push({ title: t.s_param, lines });
        return { kind: "direct" as const, vars, status: "infinite" as const, steps, rank, param: lines, exact: isExact };
      }
      // Unique solution.
      const sol: T[] = Array(n).fill(F.zero);
      if (full) {
        red.pivots.forEach((pc, r) => (sol[pc] = M[r][n]));
        steps.push({ title: t.s_read, lines: vars.map((v, i) => `${v} = ${F.str(sol[i], dec)}`) });
      } else {
        const lines: string[] = [];
        for (let r = n - 1; r >= 0; r--) {
          let s = M[r][n];
          const parts: string[] = [];
          for (let j = r + 1; j < n; j++) {
            if (F.isZero(M[r][j])) continue;
            s = F.sub(s, F.mul(M[r][j], sol[j]));
            parts.push(`${show(M[r][j])}·${show(sol[j])}`);
          }
          sol[r] = F.div(s, M[r][r]);
          lines.push(`${vars[r]} = (${F.str(M[r][n], dec)}${parts.map((p) => ` - ${p}`).join("")}) / ${show(M[r][r])} = ${F.str(sol[r], dec)}`);
        }
        steps.push({ title: t.s_back, lines });
      }
      return { kind: "direct" as const, vars, status: "unique" as const, sol: sol.map((v) => F.str(v, dec)), steps, rank, exact: isExact };
    }
  }, [sys, method, tolS, maxIt, omegaS, dec, t]);

  type Res = {
    error?: string;
    kind?: "direct" | "iter";
    vars: string[];
    status?: "unique" | "none" | "infinite";
    sol?: string[];
    param?: string[];
    steps?: StepOut[];
    iters?: { k: number; x: number[]; err: number }[];
    converged?: boolean;
    dominant?: boolean;
    rho?: number;
    x?: number[];
    exact?: boolean;
  };
  const r = res as Res;
  const resultText = r.error
    ? ""
    : r.kind === "iter"
      ? r.vars.map((v, i) => `${v} = ${fmtNum(r.x![i], dec)}`).join("\n")
      : r.status === "unique"
        ? r.vars.map((v, i) => `${v} = ${r.sol![i]}`).join("\n")
        : r.status === "infinite"
          ? r.param!.join("\n")
          : t.noSolution;
  const stepsText = (r.steps ?? []).map((s) => [s.title, s.note, ...(s.lines ?? []), ...(s.mat ? [s.mat.map((row) => row.join("\t")).join("\n")] : [])].filter(Boolean).join("\n")).join("\n\n");

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.input}
          showLabel
          value={input}
          onChange={setInput}
          options={[
            { value: "eqs", label: t.i_eqs },
            { value: "matrix", label: t.i_matrix },
          ]}
        />
        <Segmented label={t.method} showLabel value={method} onChange={setMethod} options={(["gauss", "jordan", "cramer", "jacobi", "seidel"] as Method[]).map((v) => ({ value: v, label: t[`m_${v}`] }))} />
      </Controls>

      <Panel className="space-y-3">
        {input === "eqs" ? (
          <>
            <Textarea label={t.equations} value={eqs} onChange={(e) => setEqs(e.target.value)} rows={5} dir="ltr" className="font-mono text-sm" spellCheck={false} />
            <p className="text-xs text-text-tertiary">{t.eqHint}</p>
          </>
        ) : (
          <MatrixEditor label={t.augmented} value={mat} onChange={setMat} rowsLabel={t.equationsN} colsLabel={t.unknowns} augmented />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-text-secondary">{t.examples}</span>
          {EXAMPLES.map((e) => (
            <Button
              key={e.key}
              size="sm"
              variant="secondary"
              onClick={() => {
                setInput("eqs");
                setEqs(e.eqs);
                if (e.key === "dominant") setMethod("seidel");
                else if (method === "jacobi" || method === "seidel") setMethod("gauss");
              }}
            >
              {t[`eg_${e.key}`]}
            </Button>
          ))}
        </div>
      </Panel>

      <Controls>
        {(method === "jacobi" || method === "seidel") && (
          <>
            <ExprField className="w-32" label={t.tol} value={tolS} onChange={setTol} />
            <div className="w-36">
              <NumberField label={t.maxIt} value={maxIt} min={1} max={1000} onChange={setMaxIt} />
            </div>
            {method === "seidel" && <ExprField className="w-28" label={t.omega} value={omegaS} onChange={setOmega} />}
          </>
        )}
        <DecimalsField label={t.decimals} value={dec} onChange={setDec} />
      </Controls>

      {r.error ? (
        <Panel>
          <ErrorText msg={r.error} />
        </Panel>
      ) : (
        <Panel className="space-y-3" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-text-primary">
              {t.solution}
              <span className="ms-2 text-xs font-normal text-text-tertiary">{r.kind === "iter" ? t.iterNote : r.exact ? t.exactNote : t.decimalNote}</span>
            </h2>
            <CopyButton text={resultText} c={c} />
          </div>
          {r.kind === "direct" && r.status === "unique" && (
            <Stats>
              {r.vars.map((v, i) => (
                <Stat key={v} label={<span dir="ltr">{v}</span>} value={<span dir="ltr">{r.sol![i]}</span>} />
              ))}
            </Stats>
          )}
          {r.kind === "direct" && r.status === "none" && <p className="text-sm font-medium text-semantic-error">{t.noSolution}</p>}
          {r.kind === "direct" && r.status === "infinite" && (
            <div className="space-y-1">
              <p className="text-sm font-medium text-text-primary">{t.infinite}</p>
              {r.param!.map((l, i) => (
                <p key={i} className="font-mono text-sm" dir="ltr">
                  {l}
                </p>
              ))}
            </div>
          )}
          {r.kind === "iter" && (
            <>
              <Stats>
                {r.vars.map((v, i) => (
                  <Stat key={v} label={<span dir="ltr">{v}</span>} value={<span dir="ltr">{fmtNum(r.x![i], dec)}</span>} />
                ))}
              </Stats>
              <p className={"text-sm " + (r.converged ? "text-semantic-success" : "text-semantic-warning")}>{r.converged ? fmt(t.converged, { k: r.iters!.length - 1 }) : t.notConverged}</p>
              <p className="text-sm text-text-secondary">
                {r.dominant ? t.dominantYes : t.dominantNo} {Number.isFinite(r.rho) ? fmt(r.rho! < 1 ? t.rhoOk : t.rhoBad, { r: fmtNum(r.rho!, 4) }) : ""}
              </p>
            </>
          )}
        </Panel>
      )}

      {r.kind === "iter" && r.iters && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-text-primary">{t.iterTable}</h2>
              <CopyButton text={[["k", ...r.vars, "max|Δ|"].join("\t"), ...r.iters.map((it) => [it.k, ...it.x.map((v) => fmtFixed(v, dec)), Number.isNaN(it.err) ? "" : fmtNum(it.err, 3)].join("\t"))].join("\n")} c={c} />
            </div>
            <DataTable head={["k", ...r.vars, "max|Δ|"]} rows={r.iters.map((it) => [String(it.k), ...it.x.map((v) => fmtFixed(v, dec)), Number.isNaN(it.err) ? "-" : fmtNum(it.err, 3)])} highlight={(i) => i === r.iters!.length - 1} />
          </Panel>
          <Panel className="space-y-3">
            <h2 className="text-sm font-medium text-text-primary">{t.convergence}</h2>
            <Plot series={[{ points: r.iters.slice(1).map((it) => [it.k, Math.max(it.err, 1e-17)] as [number, number]), label: "max|Δ|" }]} yLog xLabel="k" yLabel="max|Δ|" height={280} legend={false} exportName="iteration-error" />
          </Panel>
        </div>
      )}

      {!!r.steps?.length && (
        <Panel className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-text-primary">{t.steps}</h2>
            <CopyButton text={stepsText} c={c} />
          </div>
          {r.steps.map((s, i) => (
            <StepBlock key={i} title={s.title} note={s.note}>
              {s.lines?.map((l, j) => (
                <p key={j} className="font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                  {l}
                </p>
              ))}
              {s.mat && <MatrixView m={s.mat} aug={s.aug} />}
            </StepBlock>
          ))}
        </Panel>
      )}
    </div>
  );
}
