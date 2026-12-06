"use client";
// Integral calculator: antiderivatives of common forms (powers, exponentials, logs, trig, inverse trig) by the
// table, linear substitution, u-substitution, integration by parts and expansion, with the steps; and definite
// integrals by adaptive Gauss-Kronrod quadrature (infinite limits too), plus the exact value when an
// antiderivative is known. Every antiderivative is verified by differentiating it back before it is shown.
import { useMemo, useState } from "react";
import { ErrorText, KeyValue, ResultHero, CopyButton, Segmented, fmt, useUrlState, type ToolProps } from "./kit";
import { Num } from "./_utilities/ui";
import { FunctionInput, MathCard, RuleSteps, useSym, type RuleStep } from "./_tk-math/calculus";
import type { Node, Step } from "./_tk-math/sym";

type Kind = "indef" | "def";

function bound(S: NonNullable<ReturnType<typeof useSym>>, s: string): { node: Node | null; value: number } | null {
  const x = s.trim().toLowerCase().replace(/\s/g, "");
  if (["inf", "infinity", "∞", "+inf", "+∞", "oo"].includes(x)) return { node: null, value: Infinity };
  if (["-inf", "-infinity", "-∞", "-oo"].includes(x)) return { node: null, value: -Infinity };
  try {
    const node = S.parse(s, []);
    const value = S.evaluate(node, {});
    return Number.isFinite(value) ? { node, value } : null;
  } catch {
    return null;
  }
}

export default function IntegralCalculator({ t, c }: ToolProps) {
  const S = useSym();
  const [f, setF] = useState("x^2 sin(x)");
  const [v, setV] = useState("x");
  const [kind, setKind] = useState<Kind>("indef");
  const [lo, setLo] = useState("0");
  const [hi, setHi] = useState("pi");
  useUrlState({
    f: { value: f.trim(), set: setF, default: "x^2 sin(x)", maxLen: 300 },
    v: { value: v, set: (x: string) => /^[a-z]$/i.test(x) && setV(x), default: "x" },
    k: { value: kind, set: setKind, default: "indef" as Kind, parse: (x) => (x === "def" || x === "indef" ? x : null) },
    a: { value: lo.trim(), set: setLo, default: "0" },
    b: { value: hi.trim(), set: setHi, default: "pi" },
  });

  const vars = useMemo(() => (S ? S.letters(f) : []), [S, f]);
  const out = useMemo(() => {
    if (!S || !f.trim()) return null;
    let expr: Node;
    try {
      expr = S.parse(f, [v]);
    } catch (e) {
      const err = e as { code?: string; pos?: number };
      return { error: fmt(t[`e_${err.code}`] ?? t.e_unexpected, { pos: (err.pos ?? 0) + 1 }), F: null, steps: [] as RuleStep[], def: null, boundErr: "" };
    }
    const raw: Step[] = [];
    let F: Node | null = null;
    try {
      F = S.integrate(expr, v, raw);
    } catch {
      F = null;
    }
    if (F && !S.checkAntiderivative(F, expr, v)) F = null;
    if (F) F = S.tidy(F);
    const steps: RuleStep[] = F ? raw.map((s) => ({ rule: s.rule, lhs: `∫ ${S.print(s.expr)} d${v}`, rhs: S.print(S.tidy(s.result)), note: s.note, depth: s.depth })) : [];

    let def = null as { value: number; error: number; ok: boolean; exact: string | null; exactTex: string | null } | null;
    let boundErr = "";
    if (kind === "def") {
      const A = bound(S, lo),
        B = bound(S, hi);
      if (!A || !B) boundErr = t.badBound;
      else {
        const g = (x: number) => S.evaluate(expr, { [v]: x });
        const num = S.integrateNumeric(g, A.value, B.value);
        let exact: string | null = null,
          exactTex: string | null = null;
        if (F && A.node && B.node) {
          const X = S.sym(v);
          const ex = S.tidy(S.sub(S.subst(F, X, B.node), S.subst(F, X, A.node)));
          const ev = S.evaluate(ex, {});
          if (Number.isFinite(ev) && num.ok && Math.abs(ev - num.value) <= 1e-6 * Math.max(1, Math.abs(ev))) {
            exact = S.print(ex);
            exactTex = S.print(ex, "tex");
          }
        }
        def = { ...num, exact, exactTex };
      }
    }
    return { error: "", F, steps, def, boundErr };
  }, [S, f, v, kind, lo, hi, t]);

  const ruleName = (r: string) => t[`r_${r}`] ?? r;
  const valueText = (n: number) => String(+n.toPrecision(14));

  return (
    <div className="space-y-4">
      <FunctionInput
        id="integral-f"
        label={t.function}
        value={f}
        onChange={setF}
        hint={t.hint}
        examples={["x^2 sin(x)", "x e^x", "1/(x^2+4)", "2x cos(x^2)", "ln(x)", "e^x sin(x)", "sec(x)^2", "e^(-x^2)"]}
        examplesLabel={t.examples}
        prefix="∫"
        variable={v}
        setVariable={setV}
        vars={vars}
        varLabel={t.variable}
      />
      <div className="flex flex-wrap items-end gap-3">
        <Segmented label={t.kind} size="field" value={kind} onChange={setKind} options={[{ value: "indef", label: t.indef }, { value: "def", label: t.def }]} />
        {kind === "def" && (
          <>
            <Num className="w-32" label={t.lower} value={lo} onChange={setLo} />
            <Num className="w-32" label={t.upper} value={hi} onChange={setHi} />
          </>
        )}
      </div>
      {kind === "def" && <p className="-mt-2 text-xs text-text-tertiary">{t.boundHint}</p>}
      {!S && <p className="text-sm text-text-tertiary">{t.loading}</p>}
      {out?.error && <ErrorText msg={out.error} />}
      {out && !out.error && S && (
        <>
          {kind === "def" && out.boundErr && <ErrorText msg={out.boundErr} />}
          {kind === "def" && out.def && (
            <ResultHero
              live
              label={fmt(t.defResult, { a: lo.trim(), b: hi.trim() })}
              value={out.def.exact && out.def.exact !== valueText(out.def.value) ? `${out.def.exact} ≈ ${valueText(out.def.value)}` : valueText(out.def.value)}
              sub={out.def.ok ? fmt(t.errorEst, { e: out.def.error.toExponential(1) }) : t.notConverged}
              action={<CopyButton text={valueText(out.def.value)} c={c} />}
            />
          )}
          {out.F ? (
            <MathCard label={t.antiderivative} tex={`\\int ${S.print(S.parse(f, [v]), "tex")}\\,d${v} = ${S.print(out.F, "tex")} + C`} text={`${S.print(out.F)} + C`} copyTex={t.copyLatex} c={c} sub={t.verified} />
          ) : (
            <KeyValue framed items={[[t.antiderivative, <span key="n" className="text-sm text-text-secondary">{kind === "def" ? t.noClosedDef : t.noClosed}</span>]]} />
          )}
          {out.F && <RuleSteps title={t.steps} steps={out.steps ?? []} ruleName={ruleName} c={c} />}
        </>
      )}
    </div>
  );
}
