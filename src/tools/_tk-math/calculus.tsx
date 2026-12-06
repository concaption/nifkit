"use client";
// Shared parts of the derivative and integral calculators: on-demand loading of the symbolic engine,
// the function input with variable picker, a TeX result card and the rule-by-rule steps list.
import { useEffect, useState, type ReactNode } from "react";
import { Select } from "@/components/ui/Select";
import { CopyButton, type Common } from "../kit";
import { Tex } from "../_ed-advanced-calculator/Tex";
import { Examples } from "./ui";

export type Sym = typeof import("./sym");

let symP: Promise<Sym> | null = null;
/** The engine module, loaded the first time a calculus tool renders. */
export function useSym(): Sym | null {
  const [m, setM] = useState<Sym | null>(null);
  useEffect(() => {
    let live = true;
    symP ??= import("./sym");
    symP.then((x) => live && setM(x));
    return () => {
      live = false;
    };
  }, []);
  return m;
}

export function FunctionInput({ id, label, value, onChange, hint, examples, examplesLabel, prefix, variable, setVariable, vars, varLabel }: { id: string; label: string; value: string; onChange: (v: string) => void; hint: string; examples: string[]; examplesLabel: string; prefix: string; variable: string; setVariable: (v: string) => void; vars: string[]; varLabel: string }) {
  const opts = [...new Set([variable, ...vars, "x"])].map((v) => ({ value: v, label: v }));
  return (
    <div className="panel space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <label className="label" htmlFor={id}>
            {label}
          </label>
          <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-card px-4 shadow-xs focus-within:border-brand-primary focus-within:shadow-focus hover:border-border-hover">
            <span className="shrink-0 font-mono text-sm text-text-tertiary" dir="ltr">
              {prefix}
            </span>
            <input id={id} dir="ltr" spellCheck={false} autoComplete="off" autoCapitalize="off" className="h-10 min-w-0 flex-1 bg-transparent font-mono text-sm text-text-primary focus:outline-none touch:min-h-11 touch:text-base" value={value} onChange={(e) => onChange(e.target.value)} />
          </div>
        </div>
        <Select label={varLabel} containerClassName="w-28" value={variable} onChange={setVariable} options={opts} />
      </div>
      <p className="text-xs text-text-tertiary">{hint}</p>
      <Examples label={examplesLabel} items={examples} onPick={onChange} />
    </div>
  );
}

/** Big rendered formula with copy (plain text and LaTeX). */
export function MathCard({ label, tex, text, c, copyTex, sub, children }: { label: ReactNode; tex: string; text: string; c: Common; copyTex: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <section className="panel space-y-3 border-brand-primary/30 bg-brand-primary-light/30" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm text-text-secondary">{label}</div>
        <div className="flex flex-wrap gap-1.5">
          <CopyButton text={text} c={c} />
          <CopyButton text={tex} c={c} label={copyTex} />
        </div>
      </div>
      <div className="overflow-x-auto py-1 text-lg text-text-primary">
        <Tex tex={tex} fallback={text} display />
      </div>
      <div className="font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
        {text}
      </div>
      {sub && <div className="text-[13px] text-text-secondary">{sub}</div>}
      {children}
    </section>
  );
}

export type RuleStep = { rule: string; lhs: string; rhs: string; note?: string; depth: number };

export function RuleSteps({ title, steps, ruleName, c }: { title: string; steps: RuleStep[]; ruleName: (r: string) => string; c: Common }) {
  if (!steps.length) return null;
  const copy = steps.map((s, i) => `${i + 1}. ${ruleName(s.rule)}: ${s.lhs} = ${s.rhs}${s.note ? `  (${s.note})` : ""}`).join("\n");
  return (
    <section className="panel space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        <CopyButton text={copy} c={c} />
      </div>
      <ol className="space-y-2 text-sm">
        {steps.map((s, i) => (
          <li key={i} className="border-s-2 border-border ps-3" style={{ marginInlineStart: `${Math.min(s.depth, 6) * 12}px` }}>
            <div className="text-xs font-medium text-brand-primary">{ruleName(s.rule)}</div>
            <div className="overflow-x-auto font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]" dir="ltr">
              {s.lhs} = {s.rhs}
            </div>
            {s.note && (
              <div className="font-mono text-xs text-text-tertiary [overflow-wrap:anywhere]" dir="ltr">
                {s.note}
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
