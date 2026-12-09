"use client";
// Algebra calculator: solve equations, inequalities and linear systems, simplify, expand and factor, with every
// step explained. Own exact-arithmetic step engine (src/tools/_kit-math/algebra), KaTeX for display, and a
// nerdamer-prime fallback (no steps) for inputs the engine does not cover, such as roots of variables or trig.
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LineChart } from "@/components/icons";
import { ChipGroup, CopyButton, ErrorText, Panel, ResultHero, fmt, useUrlState, type ToolProps } from "./kit";
import { Tex } from "./_kit-math/Tex";
import { NumberLine } from "./_kit-math/NumberLine";
import { type EngineError, type Mode, type Result, isError, previewTex, solve, variablesOf } from "./_kit-math/algebra/engine";
import { type Step } from "./_kit-math/algebra/steps";
import { cas, type CasAnswer } from "./_kit-math/cas";

const EXAMPLES = [
  "2x + 3 = 11",
  "x^2 - 5x + 6 = 0",
  "3(x - 2) + 4 = 2x + 5",
  "1/x + 1/(x - 1) = 1",
  "2x - 3 < 7",
  "(x - 1)/(x + 2) >= 0",
  "x + y = 3, x - y = 1",
  "6x^2 + 11x - 10",
  "(x + 2)(x - 3)",
  "(x^2 - 1)/(x^2 + 2x + 1)",
  "y = m x + b",
];
const KEYS: { ins: string; label: string }[] = [
  { ins: "^", label: "xⁿ" },
  { ins: "^2", label: "x²" },
  { ins: "sqrt(", label: "√" },
  { ins: "(", label: "(" },
  { ins: ")", label: ")" },
  { ins: "/", label: "÷" },
  { ins: "=", label: "=" },
  { ins: "<=", label: "≤" },
  { ins: ">=", label: "≥" },
  { ins: "<", label: "<" },
  { ins: ">", label: ">" },
  { ins: ", ", label: "," },
];
const MODES: Mode[] = ["auto", "solve", "simplify", "expand", "factor"];

const b64e = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

type Fallback = { state: "idle" } | { state: "busy" } | { state: "done"; ans: CasAnswer; op: string } | { state: "fail"; msg: string };

export default function AlgebraCalculator({ t, c }: ToolProps) {
  const [q, setQ] = useState(EXAMPLES[1]);
  const [mode, setMode] = useState<Mode>("auto");
  const [want, setWant] = useState("");
  const [deb, setDeb] = useState(q);
  const [loc, setLoc] = useState("en");
  const [fb, setFb] = useState<Fallback>({ state: "idle" });
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setLoc(location.pathname.split("/")[1] || "en"), []);
  useUrlState({
    q: { value: q, set: (v) => (setQ(v), setDeb(v)), default: EXAMPLES[1], maxLen: 600 },
    mode: { value: mode, set: (v) => MODES.includes(v as Mode) && setMode(v as Mode), default: "auto" },
    v: { value: want, set: setWant, default: "", maxLen: 8 },
  });
  useEffect(() => {
    const id = setTimeout(() => setDeb(q), 220);
    return () => clearTimeout(id);
  }, [q]);

  const vars = useMemo(() => variablesOf(deb), [deb]);
  const isRel = /[=<>≤≥≠]/.test(deb);
  const isSystem = useMemo(() => /[\n;]/.test(deb.trim()) || (/,/.test(deb) && deb.split(",").filter((x) => /[=<>]/.test(x)).length > 1), [deb]);
  const res: Result | EngineError | null = useMemo(() => (deb.trim() ? solve(deb, mode, want || undefined) : null), [deb, mode, want]);
  const preview = useMemo(() => (q.trim() ? previewTex(q) : null), [q]);

  // Fallback CAS for inputs without steps.
  useEffect(() => {
    if (!res || !isError(res) || !res.fallback) {
      setFb({ state: "idle" });
      return;
    }
    let live = true;
    setFb({ state: "busy" });
    const src = deb.replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/√/g, "sqrt").replace(/π/g, "pi").replace(/−/g, "-");
    let op: "simplify" | "expand" | "factor" | "solve" | "system";
    let expr = src;
    if (isSystem) {
      op = "system";
      expr = src.split(/[\n;]|,(?![^(]*\))/).join("\n");
    } else if (/[<>]/.test(src)) {
      setFb({ state: "fail", msg: t.errIneqFallback });
      return;
    } else if (src.includes("=") || mode === "solve") op = "solve";
    else op = mode === "expand" ? "expand" : mode === "factor" ? "factor" : "simplify";
    if (op === "solve" && src.includes("=")) {
      const [l, r] = src.split("=");
      expr = `${l}-(${r})`;
    }
    cas(op, expr, want || vars[0] || "x")
      .then((ans) => live && setFb({ state: "done", ans, op }))
      .catch((e: Error) => live && setFb({ state: "fail", msg: e.message === "timeout" ? t.errTimeout : t.errUnsupported }));
    return () => {
      live = false;
    };
  }, [res, deb, mode, want, vars, isSystem, t]);

  function insert(s: string) {
    const el = box.current;
    if (!el) return setQ((v) => v + s);
    const a = el.selectionStart ?? q.length;
    const b = el.selectionEnd ?? q.length;
    const next = q.slice(0, a) + s + q.slice(b);
    setQ(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + s.length, a + s.length);
    });
  }

  const ok = res && !isError(res) ? res : null;
  const err = res && isError(res) && !res.fallback ? res : null;
  const graphRows = ok?.graph && (ok.variable === "x" || (!ok.variable && vars.length <= 2 && vars.every((v) => v === "x" || v === "y"))) ? ok.graph : null;
  const graphHref = graphRows
    ? `/${loc}/graphing-calculator/#g=${b64e(
        JSON.stringify({
          rows: ok?.kind === "system" ? graphRows.map((text) => ({ text })) : graphRows.filter((g) => g !== "0").map((g) => ({ text: `y = ${g}` })),
          view: { cx: 0, cy: 0, s: 40 },
        }),
      )}`
    : null;
  const modeLabel: Record<Mode, string> = { auto: t.modeAuto, solve: t.modeSolve, simplify: t.modeSimplify, expand: t.modeExpand, factor: t.modeFactor };
  const kindLabel = ok ? (t[`kind_${ok.kind}`] ?? t.answer) : t.answer;
  const showVarPick = !isSystem && isRel && vars.length > 1;

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ChipGroup label={t.mode} value={mode} onChange={setMode} options={MODES.map((m) => ({ value: m, label: modeLabel[m] }))} />
        </div>
        <div>
          <label htmlFor="alg-in" className="label">
            {t.inputLabel}
          </label>
          <textarea
            id="alg-in"
            ref={box}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            rows={Math.min(5, Math.max(1, q.split("\n").length))}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            dir="ltr"
            placeholder={t.placeholder}
            className="code-field min-h-[48px] text-[17px] leading-7"
          />
          <p className="mt-1 text-xs text-text-tertiary">{t.inputHint}</p>
        </div>
        <ChipGroup label={t.keys} size="sm" onPick={(v) => insert(v)} options={KEYS.map((k) => ({ value: k.ins, label: k.label, dir: "ltr" as const, title: k.ins }))} />
        {preview && (
          <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl bg-surface-section px-3 py-2">
            <span className="text-xs text-text-tertiary">{t.readAs}</span>
            <Tex tex={preview} fallback={q} className="min-w-0 text-[15px]" />
          </div>
        )}
        {showVarPick && <ChipGroup label={t.solveFor} showLabel="inline" value={ok?.variable ?? (want || vars[0])} onChange={setWant} options={vars.map((v) => ({ value: v, label: v, dir: "ltr" as const }))} />}
        <ChipGroup label={t.examples} showLabel="inline" size="sm" onPick={(v) => (setQ(v), setDeb(v), setWant(""))} options={EXAMPLES.map((e) => ({ value: e, label: e, dir: "ltr" as const }))} />
      </Panel>

      {!q.trim() && <p className="text-sm text-text-secondary">{t.empty}</p>}
      {err && <ErrorText variant="panel" msg={errMsg(t, err)} />}

      {ok && (
        <>
          <ResultHero
            live
            label={kindLabel}
            value={<Tex tex={ok.answerTex} fallback={ok.answerText} display className="block" />}
            sub={ok.notes.length ? ok.notes.map((n) => t[`note_${n}`]).filter(Boolean).join(" ") : undefined}
            action={
              <>
                {ok.answerText && <CopyButton text={ok.answerText} c={c} />}
                <CopyButton text={ok.answerTex} c={c} label={t.copyLatex} />
              </>
            }
          >
            {ok.intervals && (ok.intervals.length > 0 || ok.points?.length) ? (
              <NumberLine
                label={fmt(t.numberLineLabel, { v: ok.variable ?? "x" })}
                intervals={ok.intervals}
                points={(ok.points ?? []).map((p) => ({ x: p.x, filled: p.filled, label: Number(p.x.toPrecision(4)).toString() }))}
              />
            ) : null}
          </ResultHero>
          {(ok.extras.length > 0 || graphHref) && (
            <Panel className="space-y-2">
              {ok.extras.map((x) => (
                <div key={x.key} className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="w-40 shrink-0 text-sm text-text-secondary">{t[`x_${x.key}`] ?? x.key}</span>
                  <Tex tex={x.tex} fallback={x.text} className="min-w-0" />
                </div>
              ))}
              {graphHref && (
                <div className="pt-1">
                  <a href={graphHref} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-primary underline-offset-2 hover:underline">
                    <LineChart size={16} aria-hidden="true" />
                    {t.graphIt}
                  </a>
                </div>
              )}
            </Panel>
          )}
          <StepList steps={ok.steps} t={t} inputTex={ok.inputTex} />
        </>
      )}

      {fb.state !== "idle" && (
        <Panel className="space-y-2" aria-live="polite">
          {fb.state === "busy" && <p className="text-sm text-text-secondary">{t.fallbackBusy}</p>}
          {fb.state === "done" && (
            <>
              <div className="text-sm text-text-secondary">{t[`kind_${fb.op === "system" ? "system" : fb.op}`] ?? t.answer}</div>
              <div className="text-[20px]">
                <Tex tex={fb.ans.tex || fb.ans.text} fallback={fb.ans.text} display className="block" />
              </div>
              {fb.ans.decimals && fb.ans.decimals.filter(Boolean).length > 0 && (
                <p className="text-sm text-text-secondary" dir="ltr">
                  ≈ {fb.ans.decimals.filter(Boolean).join(", ")}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <CopyButton text={fb.ans.text} c={c} />
                <p className="text-xs text-text-tertiary">{t.fallbackNote}</p>
              </div>
            </>
          )}
          {fb.state === "fail" && <ErrorText msg={fb.msg} />}
        </Panel>
      )}

      <p className="text-xs text-text-tertiary">
        {t.related}{" "}
        <a className="text-brand-primary underline-offset-2 hover:underline" href={`/${loc}/graphing-calculator/`}>
          {t.relGraph}
        </a>
        {" · "}
        <a className="text-brand-primary underline-offset-2 hover:underline" href={`/${loc}/linear-equation-solver/`}>
          {t.relLinear}
        </a>
      </p>
    </div>
  );
}

function errMsg(t: Record<string, string>, e: EngineError) {
  const m = t[`err_${e.error}`] ?? t.err_parse;
  return e.pos != null && e.pos >= 0 ? `${m} ${fmt(t.errAt, { n: e.pos + 1 })}` : m;
}

function StepList({ steps, t, inputTex }: { steps: Step[]; t: Record<string, string>; inputTex: string }) {
  const [open, setOpen] = useState(true);
  if (!steps.length) return null;
  return (
    <Panel className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-text-primary">{fmt(t.stepsTitle, { n: steps.length })}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? t.hideSteps : t.showSteps}
        </Button>
      </div>
      {open && (
        <ol className="space-y-3">
          <li className="flex gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-surface-section text-[13px] font-semibold text-text-secondary">0</span>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[14px] leading-6 text-text-secondary">{t.s_given}</p>
              <Tex tex={inputTex} fallback="" display className="block overflow-x-auto" />
            </div>
          </li>
          {steps.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-primary-light text-[13px] font-semibold text-brand-primary">{i + 1}</span>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-[14px] leading-6 text-text-primary">{fmt(t[`s_${s.key}`] ?? s.key, s.vars ?? {})}</p>
                {s.tex?.map((line, j) => <Tex key={j} tex={line} fallback={line} display className="block overflow-x-auto py-0.5" />)}
                {s.table && <SignChart table={s.table} t={t} />}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function SignChart({ table, t }: { table: NonNullable<Step["table"]>; t: Record<string, string> }) {
  // Columns: interval, point, interval, point, ..., interval.
  const cols: { kind: "iv" | "pt"; i: number }[] = [];
  table.intervals.forEach((_, i) => {
    cols.push({ kind: "iv", i });
    if (i < table.points.length) cols.push({ kind: "pt", i });
  });
  const tone = (s: string) => (s === "+" ? "text-semantic-success" : s === "-" ? "text-semantic-error" : "text-text-secondary");
  return (
    <div className="overflow-x-auto rounded-xl border border-border" dir="ltr">
      <table className="w-full min-w-max border-collapse text-center text-[13px]">
        <thead>
          <tr className="bg-surface-section">
            <th scope="col" className="px-3 py-2 text-start font-medium text-text-secondary">
              {t.signTest}
            </th>
            {cols.map((col, k) =>
              col.kind === "iv" ? (
                <th key={k} scope="col" className="px-3 py-2 font-medium text-text-tertiary">
                  {table.intervals[col.i]}
                </th>
              ) : (
                <th key={k} scope="col" className="px-2 py-2 font-semibold text-text-primary">
                  <Tex tex={table.points[col.i]} fallback={table.points[col.i]} />
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, ri) => (
            <tr key={ri} className={ri === table.rows.length - 1 ? "border-t border-border font-semibold" : "border-t border-border"}>
              <th scope="row" className="px-3 py-1.5 text-start font-normal">
                <Tex tex={r.label} fallback={r.label} />
              </th>
              {cols.map((col, k) => (col.kind === "iv" ? <td key={k} className={`px-3 py-1.5 text-[15px] ${tone(r.signs[col.i])}`}>{r.signs[col.i] === "-" ? "−" : r.signs[col.i]}</td> : <td key={k} className="px-2 py-1.5 text-text-tertiary">|</td>))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
