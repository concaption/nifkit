"use client";
// Derivative calculator: symbolic first, second or third derivative of a function, with every rule used
// (power, product, quotient, chain, exponential, logarithm, trig) shown step by step, and the value at a point.
// The symbolic engine (src/tools/_tk-math/sym.ts) loads on demand.
import { useMemo, useState } from "react";
import { ChipGroup, ErrorText, Field, KeyValue, fmt, useUrlState, type ToolProps } from "./kit";
import { Num } from "./_utilities/ui";
import { FunctionInput, MathCard, RuleSteps, useSym, type RuleStep } from "./_tk-math/calculus";

const PRIMES = ["′", "″", "‴"];

export default function DerivativeCalculator({ t, c }: ToolProps) {
  const S = useSym();
  const [f, setF] = useState("x^2 sin(x)");
  const [v, setV] = useState("x");
  const [order, setOrder] = useState(1);
  const [at, setAt] = useState("");
  useUrlState({
    f: { value: f.trim(), set: setF, default: "x^2 sin(x)", maxLen: 300 },
    v: { value: v, set: (x: string) => /^[a-z]$/i.test(x) && setV(x), default: "x" },
    n: { value: order, set: (n: number) => [1, 2, 3].includes(n) && setOrder(n), default: 1 },
    at: { value: at.trim(), set: setAt, default: "" },
  });

  const vars = useMemo(() => (S ? S.letters(f) : []), [S, f]);
  const out = useMemo(() => {
    if (!S || !f.trim()) return null;
    try {
      const expr = S.parse(f, [v]);
      const steps: RuleStep[] = [];
      let cur = expr;
      for (let k = 1; k <= order; k++) {
        const raw: import("./_tk-math/sym").Step[] = [];
        const d = S.derivative(cur, v, raw);
        const lift = order > 1 ? 1 : 0;
        if (lift) steps.push({ rule: `order${k}`, lhs: `d/d${v} [${S.print(cur)}]`, rhs: S.print(S.tidy(d)), depth: 0 });
        for (const s of raw) {
          if (s.depth > 0 && s.rule === "constant") continue;
          steps.push({ rule: s.rule, lhs: `d/d${v} [${S.print(s.expr)}]`, rhs: S.print(S.tidy(s.result)), note: s.note, depth: s.depth + lift });
        }
        cur = S.tidy(d);
      }
      let value: number | null = null as number | null;
      if (at.trim()) {
        const p = S.parse(at, []);
        const xv = S.evaluate(p, {});
        value = Number.isFinite(xv) ? S.evaluate(cur, { [v]: xv }) : NaN;
      }
      return { expr, d: cur, steps, value, error: "" };
    } catch (e) {
      const err = e as { code?: string; pos?: number };
      return { expr: null, d: null, steps: [] as RuleStep[], value: null, error: err.code ? fmt(t[`e_${err.code}`] ?? t.e_unexpected, { pos: (err.pos ?? 0) + 1 }) : fmt(t.e_unexpected, { pos: "?" }) };
    }
  }, [S, f, v, order, at, t]);

  const ruleName = (r: string) => t[`r_${r}`] ?? r;
  const mark = PRIMES[order - 1];

  return (
    <div className="space-y-4">
      <FunctionInput
        id="deriv-f"
        label={t.function}
        value={f}
        onChange={setF}
        hint={t.hint}
        examples={["x^2 sin(x)", "(x^2+1)/(x-1)", "e^(3x) cos(x)", "ln(x^2+1)", "sqrt(1 - x^2)", "x^x", "tan(2x)^3"]}
        examplesLabel={t.examples}
        prefix={`f(${v}) =`}
        variable={v}
        setVariable={setV}
        vars={vars}
        varLabel={t.variable}
      />
      <div className="flex flex-wrap items-end gap-4">
        <Field label={t.order}>
          <ChipGroup label={t.order} value={order} onChange={setOrder} options={[1, 2, 3].map((n) => ({ value: n, label: t[`o${n}`] }))} />
        </Field>
        <Num className="w-44" label={fmt(t.evalAt, { v })} value={at} onChange={setAt} placeholder="1" />
      </div>
      {!S && <p className="text-sm text-text-tertiary">{t.loading}</p>}
      {out?.error && <ErrorText msg={out.error} />}
      {out && !out.error && out.d && S && (
        <>
          <MathCard
            label={fmt(t.result, { f: `f${mark}(${v})` })}
            tex={`f${order === 1 ? "'" : order === 2 ? "''" : "'''"}(${v}) = ${S.print(out.d, "tex")}`}
            text={S.print(out.d)}
            copyTex={t.copyLatex}
            c={c}
          />
          {out.value !== null && out.value !== undefined && (
            <KeyValue framed items={[[fmt(t.valueAt, { f: `f${mark}`, a: at.trim() }), <span key="v" dir="ltr" className="font-mono">{Number.isFinite(out.value) ? String(+out.value.toPrecision(12)) : t.undefinedHere}</span>]]} />
          )}
          <RuleSteps
            title={t.steps}
            c={c}
            ruleName={ruleName}
            steps={out.steps ?? []}
          />
        </>
      )}
    </div>
  );
}
